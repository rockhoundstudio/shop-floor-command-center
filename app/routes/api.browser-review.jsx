// ============================================================================
// FILE: app/routes/api.browser-review.jsx
// ROCKHOUND STUDIO — THIN SERVER ROUTE ADAPTER FOR BENCH V2 BROWSER REVIEW
//
// Thin HTTP boundary over app/utils/bench-v2.browser-review.server.js:
// - POST-only, strict SHOPIFY_APP_URL Origin enforcement, zero query params,
//   zero permissive CORS headers, and strict private/no-store responses.
// - Separates JSON control/status/revoke operations (<= 16 KiB) from explicit
//   multipart/form-data single-attempt frame analysis (<= 2 MiB image + 64 KiB
//   envelope overhead), bounding raw request streams BEFORE buffering/parsing.
// - Admin-scoped operations (mint_pairing, shop_status, revoke_by_shop) require
//   authenticate.admin(request) and derive shop/admin strictly from session.
// - Paired-tab operations (exchange_pairing, session_status, revoke_by_token,
//   analyze_frame) delegate identity, server-loaded baseline, monotonic
//   revision reservation, frame verification, single-attempt Vision dispatch,
//   revoke/late-result discard, and telemetry publication to the coordinator.
// ============================================================================

import { Buffer } from "node:buffer";
import { authenticate } from "../shopify.server";
import {
  ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS,
  mintBrowserReviewPairingCode,
  exchangeBrowserReviewPairingCode,
  getBrowserReviewStatusByShop,
  getBrowserReviewSessionStatusByToken,
  revokeBrowserReviewByShop,
  revokeBrowserReviewByToken,
  analyzeBrowserReviewFrame,
} from "../utils/bench-v2.browser-review.server.js";

const MAX_JSON_BODY_BYTES = 16 * 1024;
const MAX_FRAME_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_MULTIPART_ENVELOPE_OVERHEAD_BYTES = 64 * 1024;
const MAX_MULTIPART_TOTAL_BYTES =
  MAX_FRAME_IMAGE_BYTES + MAX_MULTIPART_ENVELOPE_OVERHEAD_BYTES;
const MAX_MULTIPART_JSON_FIELD_UTF8_BYTES = 4 * 1024;
const MAX_RESPONSE_UTF8_BYTES = 128 * 1024;

const ALLOWED_ANALYSIS_INTENTS_SET = new Set(
  ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS
);

const ALLOWED_JSON_OPS = new Set([
  "mint_pairing",
  "exchange_pairing",
  "shop_status",
  "session_status",
  "revoke_by_shop",
  "revoke_by_token",
]);

const ALLOWED_KEYS_BY_JSON_OP = Object.freeze({
  mint_pairing: new Set(["op", "productId", "operatorContextNote"]),
  exchange_pairing: new Set(["op", "pairingCode", "clientClaims"]),
  shop_status: new Set(["op", "productId"]),
  session_status: new Set(["op", "observationSessionId", "reviewToken"]),
  revoke_by_shop: new Set(["op", "observationSessionId", "productId"]),
  revoke_by_token: new Set(["op", "observationSessionId", "reviewToken"]),
});

const ALLOWED_ANALYZE_MULTIPART_KEYS = new Set([
  "op",
  "observationSessionId",
  "reviewToken",
  "frameRevision",
  "analysisIntent",
  "frame",
  "declaredMimeType",
  "comparedAgainstReportId",
  "operatorReviewFocus",
  "operatorDeclaredAction",
  "actionEvidence",
  "clientClaims",
]);

const FORBIDDEN_AUTHORITY_CLAIM_KEYS = new Set([
  "shop",
  "sourceContext",
  "currentBaseline",
  "baselineSnapshot",
]);

const RESPONSE_CREDENTIAL_GUARD_PATTERNS = Object.freeze([
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/i,
  /\bshpat_[a-fA-F0-9]{32,}\b/,
  /\bshpca_[a-fA-F0-9]{32,}\b/,
  /\bshpss_[a-fA-F0-9]{32,}\b/,
  /\bshpua_[a-fA-F0-9]{32,}\b/,
  /\bshprt_[a-fA-F0-9]{32,}\b/,
  /\bbrtok_[A-Za-z0-9_-]{20,}\b/,
  /\bgh[pousr]_[A-Za-z0-9_]{36,}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/i,
]);

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isResponseInstance(err) {
  return (
    err instanceof Response ||
    (err !== null &&
      typeof err === "object" &&
      typeof err.status === "number" &&
      typeof err.headers === "object" &&
      typeof err.text === "function")
  );
}

function isBinaryFormBlob(value) {
  return Boolean(
    value !== null &&
      typeof value === "object" &&
      typeof value.arrayBuffer === "function" &&
      typeof value.size === "number" &&
      Number.isFinite(value.size)
  );
}

function utf8ByteLength(value) {
  return Buffer.byteLength(String(value ?? ""), "utf8");
}

function containsDisallowedResponseSecret(serializedText) {
  if (typeof serializedText !== "string" || serializedText.length === 0) {
    return false;
  }
  const rawGeminiKey =
    typeof process.env.GEMINI_API_KEY === "string"
      ? process.env.GEMINI_API_KEY.trim()
      : "";
  if (rawGeminiKey.length >= 6 && serializedText.includes(rawGeminiKey)) {
    return true;
  }
  for (let i = 0; i < RESPONSE_CREDENTIAL_GUARD_PATTERNS.length; i += 1) {
    if (RESPONSE_CREDENTIAL_GUARD_PATTERNS[i].test(serializedText)) {
      return true;
    }
  }
  return false;
}

function buildNoStoreJsonResponse(
  payload,
  status = 200,
  extraHeaders = null,
  options = {}
) {
  const allowIssuedReviewToken = Boolean(options?.allowIssuedReviewToken);
  let effectiveStatus = status;
  let effectivePayload = payload;
  let serialized = "";

  try {
    serialized = JSON.stringify(effectivePayload);
    if (typeof serialized !== "string") {
      throw new Error("non_string_json");
    }
  } catch {
    effectiveStatus = 500;
    effectivePayload = {
      ok: false,
      status: "error",
      code: "serialization_failure",
      message: "Failed to serialize browser-review response payload.",
    };
    serialized = JSON.stringify(effectivePayload);
  }

  // Verify no secret material leaks out (excluding the newly minted reviewToken
  // on a successful exchange_pairing response, which is checked on all other fields).
  let textForSecretScan = serialized;
  if (
    allowIssuedReviewToken &&
    isPlainObject(effectivePayload) &&
    effectivePayload.ok === true &&
    typeof effectivePayload.reviewToken === "string"
  ) {
    const copyWithoutToken = { ...effectivePayload };
    delete copyWithoutToken.reviewToken;
    textForSecretScan = JSON.stringify(copyWithoutToken);
  }

  if (containsDisallowedResponseSecret(textForSecretScan)) {
    effectiveStatus = 500;
    effectivePayload = {
      ok: false,
      status: "error",
      code: "response_credential_guard_triggered",
      message:
        "Response blocked by server credential safety guard; no data was returned.",
    };
    serialized = JSON.stringify(effectivePayload);
  } else if (Buffer.byteLength(serialized, "utf8") > MAX_RESPONSE_UTF8_BYTES) {
    effectiveStatus = 500;
    effectivePayload = {
      ok: false,
      status: "error",
      code: "response_too_large",
      message:
        "Browser-review response exceeded the maximum allowed response byte ceiling.",
    };
    serialized = JSON.stringify(effectivePayload);
  }

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
  });

  if (extraHeaders && typeof extraHeaders === "object") {
    for (const [key, value] of Object.entries(extraHeaders)) {
      headers.set(key, value);
    }
  }

  return new Response(serialized, { status: effectiveStatus, headers });
}

function verifyConfiguredAppOrigin(request) {
  const secFetchMode = request.headers.get("sec-fetch-mode");
  if (
    typeof secFetchMode === "string" &&
    secFetchMode.trim().toLowerCase() === "navigate"
  ) {
    return {
      ok: false,
      status: 403,
      code: "navigation_post_forbidden",
      message:
        "Browser navigation POST requests are not permitted on /api/browser-review.",
    };
  }

  const rawConfiguredUrl = process.env.SHOPIFY_APP_URL;
  if (typeof rawConfiguredUrl !== "string" || !rawConfiguredUrl.trim()) {
    return {
      ok: false,
      status: 500,
      code: "misconfigured_app_origin",
      message: "SHOPIFY_APP_URL is missing or not configured on the server.",
    };
  }

  let expectedOrigin = null;
  try {
    const parsedAppUrl = new URL(rawConfiguredUrl.trim());
    if (
      (parsedAppUrl.protocol !== "https:" &&
        parsedAppUrl.protocol !== "http:") ||
      !parsedAppUrl.host
    ) {
      return {
        ok: false,
        status: 500,
        code: "misconfigured_app_origin",
        message: "SHOPIFY_APP_URL does not have a valid HTTP/HTTPS origin.",
      };
    }
    expectedOrigin = parsedAppUrl.origin;
  } catch {
    return {
      ok: false,
      status: 500,
      code: "misconfigured_app_origin",
      message: "SHOPIFY_APP_URL is not a valid URL.",
    };
  }

  const rawRequestOrigin = request.headers.get("origin");
  if (typeof rawRequestOrigin !== "string" || !rawRequestOrigin.trim()) {
    return {
      ok: false,
      status: 403,
      code: "missing_origin",
      message: "Origin header is required on /api/browser-review.",
    };
  }

  const trimmedOrigin = rawRequestOrigin.trim();
  if (trimmedOrigin === "null") {
    return {
      ok: false,
      status: 403,
      code: "forbidden_origin",
      message: "Null Origin is not permitted on /api/browser-review.",
    };
  }

  let normalizedRequestOrigin = null;
  try {
    normalizedRequestOrigin = new URL(trimmedOrigin).origin;
  } catch {
    return {
      ok: false,
      status: 403,
      code: "invalid_origin",
      message: "Origin header is malformed.",
    };
  }

  if (
    normalizedRequestOrigin.toLowerCase() ===
      "https://extensions.shopifycdn.com" ||
    normalizedRequestOrigin !== expectedOrigin ||
    trimmedOrigin !== expectedOrigin
  ) {
    return {
      ok: false,
      status: 403,
      code: "forbidden_origin",
      message:
        "Origin is not authorized. Only the exact SHOPIFY_APP_URL origin is permitted.",
    };
  }

  return { ok: true, origin: expectedOrigin };
}

function classifyRequestContentType(request) {
  const rawHeader = request.headers.get("content-type");
  if (typeof rawHeader !== "string" || !rawHeader.trim()) {
    return { kind: "unsupported", rawHeader: "" };
  }
  const mediaType = rawHeader.split(";")[0].trim().toLowerCase();
  if (mediaType === "application/json") {
    return { kind: "json", rawHeader };
  }
  if (
    mediaType === "multipart/form-data" &&
    /\bboundary\s*=\s*[^\s;]+/i.test(rawHeader)
  ) {
    return { kind: "multipart", rawHeader };
  }
  return { kind: "unsupported", rawHeader };
}

async function readBoundedBodyBuffer(request, maxBytes, signal) {
  const contentLengthHeader = request.headers.get("content-length");
  if (
    typeof contentLengthHeader === "string" &&
    contentLengthHeader.trim() !== ""
  ) {
    const trimmedLen = contentLengthHeader.trim();
    if (!/^\d+$/.test(trimmedLen)) {
      return {
        ok: false,
        status: 400,
        code: "invalid_content_length",
        message: "Content-Length header is malformed.",
      };
    }
    const declaredLength = Number.parseInt(trimmedLen, 10);
    if (!Number.isSafeInteger(declaredLength)) {
      return {
        ok: false,
        status: 400,
        code: "invalid_content_length",
        message: "Content-Length header is out of safe integer range.",
      };
    }
    if (declaredLength === 0) {
      return {
        ok: false,
        status: 400,
        code: "empty_body",
        message: "Request body cannot be empty.",
      };
    }
    if (declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        code: "payload_too_large",
        message: `Request body exceeds the ${maxBytes}-byte limit.`,
      };
    }
  }

  if (signal?.aborted) {
    return {
      ok: false,
      status: 409,
      code: "aborted_before_dispatch",
      message: "Request was aborted before reading body stream.",
    };
  }

  if (!request.body || typeof request.body.getReader !== "function") {
    return {
      ok: false,
      status: 400,
      code: "empty_body",
      message: "Request body is required.",
    };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;
  let streamDone = false;

  try {
    while (!streamDone) {
      if (signal?.aborted) {
        try {
          await reader.cancel();
        } catch {
          // Ignore stream cancel error on abort
        }
        return {
          ok: false,
          status: 409,
          code: "aborted_before_dispatch",
          message: "Request was aborted while reading body stream.",
        };
      }

      const { done, value } = await reader.read();
      if (done) {
        streamDone = true;
        break;
      }
      if (!value) {
        continue;
      }

      const chunkBuffer = Buffer.isBuffer(value)
        ? value
        : Buffer.from(value.buffer, value.byteOffset, value.byteLength);

      totalBytes += chunkBuffer.byteLength;
      if (totalBytes > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // Ignore stream cancel error on oversize abort
        }
        return {
          ok: false,
          status: 413,
          code: "payload_too_large",
          message: `Request body stream exceeded the ${maxBytes}-byte limit.`,
        };
      }

      chunks.push(chunkBuffer);
    }
  } catch {
    if (signal?.aborted) {
      return {
        ok: false,
        status: 409,
        code: "aborted_before_dispatch",
        message: "Request was aborted while reading body stream.",
      };
    }
    return {
      ok: false,
      status: 400,
      code: "body_read_error",
      message: "Failed to read request body stream.",
    };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore reader lock release error
    }
  }

  if (totalBytes === 0) {
    return {
      ok: false,
      status: 400,
      code: "empty_body",
      message: "Request body cannot be empty.",
    };
  }

  return {
    ok: true,
    buffer: Buffer.concat(chunks, totalBytes),
    byteLength: totalBytes,
  };
}

function validateAllowedBodyKeys(obj, allowedKeysSet, opName) {
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (key === "shop") {
      return {
        ok: false,
        status: 400,
        code: "shop_override_forbidden",
        message:
          "shop field is forbidden in request body; shop identity is established exclusively on the server.",
      };
    }
    if (FORBIDDEN_AUTHORITY_CLAIM_KEYS.has(key)) {
      return {
        ok: false,
        status: 400,
        code: "client_baseline_override_forbidden",
        message: `Client baseline or source-context field "${key}" is forbidden.`,
      };
    }
    if (!allowedKeysSet.has(key)) {
      return {
        ok: false,
        status: 400,
        code: "unexpected_body_field",
        message: `Unsupported field "${key}" for operation "${opName}".`,
      };
    }
  }
  return { ok: true };
}

function parseStrictPositiveSafeInt(rawValue) {
  if (typeof rawValue === "number") {
    return Number.isSafeInteger(rawValue) && rawValue >= 1 ? rawValue : null;
  }
  if (typeof rawValue !== "string") {
    return null;
  }
  const trimmed = rawValue.trim();
  if (!/^[1-9]\d*$/.test(trimmed)) {
    return null;
  }
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return null;
  }
  return parsed;
}

function normalizeOptionalMultipartString(rawValue) {
  if (rawValue === null || rawValue === undefined) {
    return null;
  }
  if (typeof rawValue !== "string") {
    return null;
  }
  const trimmed = rawValue.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mapCoordinatorResultToHttpStatus(result) {
  if (!isPlainObject(result)) {
    return 500;
  }
  if (result.ok === true) {
    return 200;
  }

  if (
    result.code === "image_buffer_too_large" ||
    result.code === "prompt_too_large"
  ) {
    return 413;
  }

  if (result.code === "missing_gemini_api_key") {
    return 503;
  }

  switch (result.status) {
    case "unauthorized":
      return 401;
    case "forbidden":
      return 403;
    case "not_found":
      return 404;
    case "conflict":
    case "aborted":
    case "aborted_after_dispatch":
    case "revoked_or_aborted":
      return 409;
    case "rate_limited":
      return 429;
    case "unavailable":
      return 503;
    case "provider_failed":
      if (result.code === "provider_http_429") {
        return 429;
      }
      if (result.code === "provider_request_timeout") {
        return 504;
      }
      return 502;
    case "invalid_model_output":
      return 502;
    case "invalid_request":
    case "rejected_pre_dispatch":
      if (result.code === "aborted_before_dispatch") {
        return 409;
      }
      return 400;
    case "error":
    default:
      return 500;
  }
}

async function authenticateAdminSessionRequired(authProbeRequest) {
  let authContext;
  try {
    authContext = await authenticate.admin(authProbeRequest);
  } catch (err) {
    if (isResponseInstance(err)) {
      throw err;
    }
    return {
      ok: false,
      response: buildNoStoreJsonResponse(
        {
          ok: false,
          status: "unauthorized",
          code: "authentication_failed",
          message: "Failed to authenticate Shopify Admin session.",
        },
        401
      ),
    };
  }

  const authenticatedShop =
    typeof authContext?.session?.shop === "string"
      ? authContext.session.shop.trim().toLowerCase()
      : "";
  const admin = authContext?.admin || null;

  if (!authenticatedShop || !admin || typeof admin.graphql !== "function") {
    return {
      ok: false,
      response: buildNoStoreJsonResponse(
        {
          ok: false,
          status: "unauthorized",
          code: "missing_authenticated_shop",
          message:
            "Authenticated Admin session did not provide a valid shop and GraphQL client.",
        },
        401
      ),
    };
  }

  return {
    ok: true,
    shop: authenticatedShop,
    admin,
  };
}

async function handleJsonBrowserReviewOperation(request) {
  const authProbeRequest = new Request(request.url, {
    method: request.method,
    headers: request.headers,
  });

  const bodyResult = await readBoundedBodyBuffer(
    request,
    MAX_JSON_BODY_BYTES,
    request.signal
  );
  if (!bodyResult.ok) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: bodyResult.code,
        message: bodyResult.message,
      },
      bodyResult.status
    );
  }

  let parsedBody;
  try {
    parsedBody = JSON.parse(bodyResult.buffer.toString("utf8"));
  } catch {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_json",
        message: "Request body is not valid JSON.",
      },
      400
    );
  }

  if (!isPlainObject(parsedBody)) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_body_root",
        message: "Request JSON body must be a plain object.",
      },
      400
    );
  }

  if (Object.prototype.hasOwnProperty.call(parsedBody, "shop")) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "shop_override_forbidden",
        message:
          "shop field is forbidden in request body; shop identity is established exclusively on the server.",
      },
      400
    );
  }

  const rawOp = typeof parsedBody.op === "string" ? parsedBody.op.trim() : "";
  if (rawOp === "analyze_frame") {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "analyze_frame_requires_multipart",
        dispatchAttempted: false,
        message:
          'Operation "analyze_frame" requires multipart/form-data with a binary frame upload; JSON frame payloads are not accepted.',
      },
      415
    );
  }

  if (!ALLOWED_JSON_OPS.has(rawOp)) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "unsupported_op",
        message:
          'Unsupported operation. Allowed JSON operations: "mint_pairing", "exchange_pairing", "shop_status", "session_status", "revoke_by_shop", or "revoke_by_token".',
      },
      400
    );
  }

  const keyCheck = validateAllowedBodyKeys(
    parsedBody,
    ALLOWED_KEYS_BY_JSON_OP[rawOp],
    rawOp
  );
  if (!keyCheck.ok) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: keyCheck.code,
        message: keyCheck.message,
      },
      keyCheck.status
    );
  }

  if (rawOp === "mint_pairing") {
    const adminAuth = await authenticateAdminSessionRequired(authProbeRequest);
    if (!adminAuth.ok) {
      return adminAuth.response;
    }

    const mintResult = await mintBrowserReviewPairingCode({
      shop: adminAuth.shop,
      admin: adminAuth.admin,
      productId: parsedBody.productId,
      operatorContextNote:
        parsedBody.operatorContextNote === undefined
          ? null
          : parsedBody.operatorContextNote,
    });

    return buildNoStoreJsonResponse(
      mintResult,
      mapCoordinatorResultToHttpStatus(mintResult)
    );
  }

  if (rawOp === "shop_status") {
    const adminAuth = await authenticateAdminSessionRequired(authProbeRequest);
    if (!adminAuth.ok) {
      return adminAuth.response;
    }

    const statusResult = getBrowserReviewStatusByShop({
      shop: adminAuth.shop,
      productId:
        parsedBody.productId === undefined ? null : parsedBody.productId,
    });

    return buildNoStoreJsonResponse(
      statusResult,
      mapCoordinatorResultToHttpStatus(statusResult)
    );
  }

  if (rawOp === "revoke_by_shop") {
    const adminAuth = await authenticateAdminSessionRequired(authProbeRequest);
    if (!adminAuth.ok) {
      return adminAuth.response;
    }

    const revokeResult = revokeBrowserReviewByShop({
      shop: adminAuth.shop,
      observationSessionId:
        parsedBody.observationSessionId === undefined
          ? null
          : parsedBody.observationSessionId,
      productId:
        parsedBody.productId === undefined ? null : parsedBody.productId,
    });

    return buildNoStoreJsonResponse(
      revokeResult,
      mapCoordinatorResultToHttpStatus(revokeResult)
    );
  }

  if (rawOp === "exchange_pairing") {
    let verifiedAdminShop = null;
    const rawAuthHeader = request.headers.get("authorization");
    if (typeof rawAuthHeader === "string" && rawAuthHeader.trim() !== "") {
      try {
        const optAuth = await authenticate.admin(authProbeRequest);
        verifiedAdminShop =
          typeof optAuth?.session?.shop === "string" &&
          optAuth.session.shop.trim() !== ""
            ? optAuth.session.shop.trim().toLowerCase()
            : null;
        if (!verifiedAdminShop) {
          return buildNoStoreJsonResponse(
            {
              ok: false,
              status: "unauthorized",
              code: "authentication_failed",
              message:
                "Supplied Authorization header did not resolve a valid Shopify shop session.",
            },
            401
          );
        }
      } catch {
        return buildNoStoreJsonResponse(
          {
            ok: false,
            status: "unauthorized",
            code: "authentication_failed",
            message: "Supplied Authorization header failed verification.",
          },
          401
        );
      }
    }

    const exchangeResult = exchangeBrowserReviewPairingCode({
      pairingCode: parsedBody.pairingCode,
      authenticatedShop: verifiedAdminShop,
      clientClaims:
        parsedBody.clientClaims === undefined ? null : parsedBody.clientClaims,
    });

    return buildNoStoreJsonResponse(
      exchangeResult,
      mapCoordinatorResultToHttpStatus(exchangeResult),
      null,
      { allowIssuedReviewToken: exchangeResult?.ok === true }
    );
  }

  if (rawOp === "session_status") {
    const sessStatusResult = getBrowserReviewSessionStatusByToken({
      observationSessionId: parsedBody.observationSessionId,
      reviewToken: parsedBody.reviewToken,
    });

    return buildNoStoreJsonResponse(
      sessStatusResult,
      mapCoordinatorResultToHttpStatus(sessStatusResult)
    );
  }

  // rawOp === "revoke_by_token"
  const tokenRevokeResult = revokeBrowserReviewByToken({
    observationSessionId:
      parsedBody.observationSessionId === undefined
        ? null
        : parsedBody.observationSessionId,
    reviewToken: parsedBody.reviewToken,
  });

  return buildNoStoreJsonResponse(
    tokenRevokeResult,
    mapCoordinatorResultToHttpStatus(tokenRevokeResult)
  );
}

async function handleMultipartAnalyzeFrameOperation(request, rawContentType) {
  const bodyResult = await readBoundedBodyBuffer(
    request,
    MAX_MULTIPART_TOTAL_BYTES,
    request.signal
  );
  if (!bodyResult.ok) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: bodyResult.status === 409 ? "aborted" : "invalid_request",
        code: bodyResult.code,
        dispatchAttempted: false,
        message: bodyResult.message,
      },
      bodyResult.status
    );
  }

  let boundedBodyBuffer = bodyResult.buffer;
  let formData = null;

  try {
    const boundedMultipartRequest = new Request(
      "http://localhost/_bounded_browser_review_multipart",
      {
        method: "POST",
        headers: { "Content-Type": rawContentType },
        body: boundedBodyBuffer,
      }
    );
    formData = await boundedMultipartRequest.formData();
  } catch {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "malformed_multipart_body",
        dispatchAttempted: false,
        message: "Failed to parse multipart/form-data request body.",
      },
      400
    );
  } finally {
    boundedBodyBuffer = null;
  }

  const seenKeys = new Set(formData.keys());
  if (seenKeys.size === 0) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "empty_multipart_form",
        dispatchAttempted: false,
        message: "Multipart form body cannot be empty.",
      },
      400
    );
  }

  for (const key of seenKeys) {
    if (key === "shop") {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "shop_override_forbidden",
          dispatchAttempted: false,
          message:
            "shop field is forbidden in request body; shop identity is derived exclusively from the paired server session.",
        },
        400
      );
    }
    if (FORBIDDEN_AUTHORITY_CLAIM_KEYS.has(key)) {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "client_baseline_override_forbidden",
          dispatchAttempted: false,
          message: `Client baseline or source-context field "${key}" is forbidden.`,
        },
        400
      );
    }
    if (!ALLOWED_ANALYZE_MULTIPART_KEYS.has(key)) {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "unexpected_form_field",
          dispatchAttempted: false,
          message: `Unsupported multipart field "${key}" for analyze_frame.`,
        },
        400
      );
    }

    const allValuesForKey = formData.getAll(key);
    if (allValuesForKey.length > 1) {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "duplicate_form_field",
          dispatchAttempted: false,
          message: `Duplicate multipart field "${key}" is not permitted.`,
        },
        400
      );
    }

    if (key !== "frame" && typeof allValuesForKey[0] !== "string") {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "unexpected_binary_field",
          dispatchAttempted: false,
          message: `Multipart field "${key}" must be a plain text value.`,
        },
        400
      );
    }
  }

  const rawOp = (formData.get("op") || "").trim();
  if (rawOp !== "analyze_frame") {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "unsupported_multipart_op",
        dispatchAttempted: false,
        message:
          'multipart/form-data is permitted exclusively for op="analyze_frame".',
      },
      400
    );
  }

  const observationSessionId = (
    formData.get("observationSessionId") || ""
  ).trim();
  const reviewToken = (formData.get("reviewToken") || "").trim();
  const frameRevision = parseStrictPositiveSafeInt(
    formData.get("frameRevision")
  );
  if (frameRevision === null) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_frame_revision",
        dispatchAttempted: false,
        message: "frameRevision must be a canonical positive safe integer.",
      },
      400
    );
  }

  const analysisIntent = (formData.get("analysisIntent") || "").trim();
  if (!ALLOWED_ANALYSIS_INTENTS_SET.has(analysisIntent)) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_analysis_intent",
        dispatchAttempted: false,
        message: `analysisIntent must be one of: ${ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS.join(", ")}.`,
      },
      400
    );
  }

  let parsedClientClaims = null;
  const rawClientClaims = normalizeOptionalMultipartString(
    formData.get("clientClaims")
  );
  if (rawClientClaims !== null) {
    if (utf8ByteLength(rawClientClaims) > MAX_MULTIPART_JSON_FIELD_UTF8_BYTES) {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "client_claims_too_large",
          dispatchAttempted: false,
          message: "clientClaims JSON exceeded the 4 KiB field ceiling.",
        },
        400
      );
    }
    try {
      parsedClientClaims = JSON.parse(rawClientClaims);
    } catch {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "invalid_client_claims",
          dispatchAttempted: false,
          message: "clientClaims field is not valid JSON.",
        },
        400
      );
    }
    if (!isPlainObject(parsedClientClaims)) {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "invalid_client_claims",
          dispatchAttempted: false,
          message: "clientClaims field must be a plain JSON object.",
        },
        400
      );
    }
    if (
      Object.prototype.hasOwnProperty.call(parsedClientClaims, "shop") ||
      Object.prototype.hasOwnProperty.call(parsedClientClaims, "sourceContext")
    ) {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "shop_override_forbidden",
          dispatchAttempted: false,
          message: "shop and sourceContext claims are forbidden in clientClaims.",
        },
        400
      );
    }
  }

  let parsedActionEvidence = [];
  const rawActionEvidence = normalizeOptionalMultipartString(
    formData.get("actionEvidence")
  );
  if (rawActionEvidence !== null) {
    if (
      utf8ByteLength(rawActionEvidence) > MAX_MULTIPART_JSON_FIELD_UTF8_BYTES
    ) {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "action_evidence_too_large",
          dispatchAttempted: false,
          message: "actionEvidence JSON exceeded the 4 KiB field ceiling.",
        },
        400
      );
    }
    try {
      parsedActionEvidence = JSON.parse(rawActionEvidence);
    } catch {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "invalid_action_evidence",
          dispatchAttempted: false,
          message: "actionEvidence field is not valid JSON.",
        },
        400
      );
    }
    if (!Array.isArray(parsedActionEvidence)) {
      return buildNoStoreJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "invalid_action_evidence",
          dispatchAttempted: false,
          message: "actionEvidence field must be a JSON array.",
        },
        400
      );
    }
  }

  const framePart = formData.get("frame");
  if (!isBinaryFormBlob(framePart)) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "missing_binary_frame_part",
        dispatchAttempted: false,
        message: "A binary frame upload part is required for analyze_frame.",
      },
      400
    );
  }

  if (framePart.size <= 0) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "empty_image_buffer",
        dispatchAttempted: false,
        message: "Uploaded frame image cannot be empty.",
      },
      400
    );
  }

  if (framePart.size > MAX_FRAME_IMAGE_BYTES) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "image_buffer_too_large",
        dispatchAttempted: false,
        message: `Uploaded frame (${framePart.size} bytes) exceeds the ${MAX_FRAME_IMAGE_BYTES}-byte limit.`,
      },
      413
    );
  }

  const explicitMimeField = normalizeOptionalMultipartString(
    formData.get("declaredMimeType")
  );
  const normalizedExplicitMime = explicitMimeField
    ? explicitMimeField.toLowerCase()
    : "";
  const normalizedPartMime =
    typeof framePart.type === "string" && framePart.type.trim() !== ""
      ? framePart.type.split(";")[0].trim().toLowerCase()
      : "";

  if (
    normalizedExplicitMime &&
    normalizedPartMime &&
    normalizedPartMime !== "application/octet-stream" &&
    normalizedExplicitMime !== normalizedPartMime
  ) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "conflicting_declared_mime_type",
        dispatchAttempted: false,
        message:
          "declaredMimeType field conflicts with the uploaded frame part Content-Type.",
      },
      400
    );
  }

  const effectiveDeclaredMimeType =
    normalizedExplicitMime ||
    (normalizedPartMime !== "application/octet-stream"
      ? normalizedPartMime
      : "");

  if (!effectiveDeclaredMimeType) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "missing_declared_mime_type",
        dispatchAttempted: false,
        message:
          'declaredMimeType ("image/png", "image/jpeg", or "image/webp") is required.',
      },
      400
    );
  }

  let frameBuffer = Buffer.from(await framePart.arrayBuffer());
  try {
    const analyzeResult = await analyzeBrowserReviewFrame({
      observationSessionId,
      reviewToken,
      frameRevision,
      analysisIntent,
      imageBuffer: frameBuffer,
      declaredMimeType: effectiveDeclaredMimeType,
      comparedAgainstReportId: normalizeOptionalMultipartString(
        formData.get("comparedAgainstReportId")
      ),
      operatorReviewFocus: normalizeOptionalMultipartString(
        formData.get("operatorReviewFocus")
      ),
      operatorDeclaredAction: normalizeOptionalMultipartString(
        formData.get("operatorDeclaredAction")
      ),
      actionEvidence: parsedActionEvidence,
      clientClaims: parsedClientClaims,
      signal: request.signal,
    });

    return buildNoStoreJsonResponse(
      analyzeResult,
      mapCoordinatorResultToHttpStatus(analyzeResult)
    );
  } finally {
    frameBuffer = null;
  }
}

export async function loader() {
  return buildNoStoreJsonResponse(
    {
      ok: false,
      status: "invalid_request",
      code: "method_not_allowed",
      message:
        "Only POST is permitted on /api/browser-review; credentials and pairing codes are never accepted in URLs.",
    },
    405,
    { Allow: "POST" }
  );
}

export async function action({ request }) {
  const method = (request.method || "").toUpperCase();
  if (method !== "POST") {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "method_not_allowed",
        message: "Only POST is permitted on /api/browser-review.",
      },
      405,
      { Allow: "POST" }
    );
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_url",
        message: "Malformed request URL.",
      },
      400
    );
  }

  if (url.searchParams.has("shop")) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "shop_override_forbidden",
        message:
          "shop parameter is forbidden in URL query strings; shop identity is established exclusively on the server.",
      },
      400
    );
  }

  if (Array.from(url.searchParams.keys()).length > 0) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "query_parameters_forbidden",
        message:
          "Query parameters are not accepted on /api/browser-review; keep all parameters and secrets out of URLs.",
      },
      400
    );
  }

  const originCheck = verifyConfiguredAppOrigin(request);
  if (!originCheck.ok) {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "forbidden",
        code: originCheck.code,
        message: originCheck.message,
      },
      originCheck.status
    );
  }

  const contentTypeInfo = classifyRequestContentType(request);
  if (contentTypeInfo.kind === "unsupported") {
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "unsupported_media_type",
        message:
          'Content-Type must be "application/json" for session/pairing operations or "multipart/form-data" for analyze_frame.',
      },
      415
    );
  }

  try {
    if (contentTypeInfo.kind === "json") {
      return await handleJsonBrowserReviewOperation(request);
    }
    return await handleMultipartAnalyzeFrameOperation(
      request,
      contentTypeInfo.rawHeader
    );
  } catch (err) {
    if (isResponseInstance(err)) {
      throw err;
    }
    return buildNoStoreJsonResponse(
      {
        ok: false,
        status: "error",
        code: "internal_browser_review_route_error",
        message:
          "An unexpected internal error occurred while processing the browser-review request.",
      },
      500
    );
  }
}