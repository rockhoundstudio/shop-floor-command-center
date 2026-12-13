// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 VOLATILE DRAFT HANDOFF HTTP ROUTE
// File: app/routes/api.bench-v2-draft-handoff.jsx
//
// Authenticated Admin / Sidekick UI Extension handoff boundary:
// - `authenticate.admin(request)` + `cors(response)` on EVERY GET & POST
//   (preserving thrown Shopify SDK Response objects for OPTIONS preflight
//   and 401 session-token refresh).
// - `shop` derives strictly from `authContext.session.shop`; rejects any
//   URL query or JSON body `shop` override (`400 shop_override_forbidden`).
// - `GET ?op=peek` & `GET ?op=status`: non-consuming reads only, strictly
//   bounded to `LOCAL_COMPACT_RESPONSE_MAX_UTF8_BYTES` (3,500 UTF-8 bytes).
// - `POST`: zero query params allowed, strict `application/json`, chunked
//   stream read bounded to `LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES` (576 KiB),
//   strict per-intent allowed body keys, and strict per-intent `Origin`:
//   * `intent="stage_handoff"`: exact `SHOPIFY_APP_URL` origin OR
//     `https://extensions.shopifycdn.com`
//   * `intent="claim_for_import"` & `intent="record_receipt"`: ONLY exact
//     `SHOPIFY_APP_URL` origin
// - Never writes to Shopify products, never auto-approves, never saves.
// ==========================================================================

import { Buffer } from "node:buffer";
import { authenticate } from "../shopify.server";
import {
  LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES,
  LOCAL_COMPACT_RESPONSE_MAX_UTF8_BYTES,
  utf8ByteLength,
  stageDraftHandoff,
  peekPendingDraftHandoff,
  getDraftHandoffStatus,
  claimDraftHandoffForImport,
  recordDraftHandoffReceipt
} from "../utils/bench-v2.draft-handoff.server.js";

const SIDEKICK_EXTENSIONS_ORIGIN = "https://extensions.shopifycdn.com";

const ALLOWED_GET_PEEK_QUERY_KEYS = Object.freeze(
  new Set(["op", "productId", "benchSessionId"])
);

const ALLOWED_GET_STATUS_QUERY_KEYS = Object.freeze(
  new Set(["op", "handoffId", "packetId", "productId"])
);

const ALLOWED_STAGE_HANDOFF_BODY_KEYS = Object.freeze(
  new Set([
    "intent",
    "productId",
    "benchSessionId",
    "packetId",
    "rawJsonText",
    "contractVersion",
    "baselineLoadedAt",
    "baselineRevisionToken",
    "sourceLabel"
  ])
);

const ALLOWED_CLAIM_FOR_IMPORT_BODY_KEYS = Object.freeze(
  new Set([
    "intent",
    "productId",
    "benchSessionId",
    "handoffId",
    "packetId"
  ])
);

const ALLOWED_RECORD_RECEIPT_BODY_KEYS = Object.freeze(
  new Set([
    "intent",
    "handoffId",
    "packetId",
    "claimToken",
    "productId",
    "benchSessionId",
    "outcome",
    "stagedCount",
    "stagedDestinations",
    "rejectionReasons",
    "completedAt"
  ])
);

const STRICT_ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function resolveConfiguredAppOrigin() {
  const raw = process.env.SHOPIFY_APP_URL;
  if (typeof raw !== "string" || raw.trim() === "") {
    return null;
  }
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function readExactOriginHeader(request) {
  const raw = request.headers.get("origin");
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed !== raw || trimmed === "null") {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.origin !== trimmed) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function verifyJsonContentTypeHeader(request) {
  const rawHeader = request.headers.get("content-type");
  if (typeof rawHeader !== "string" || rawHeader.trim() === "") {
    return {
      ok: false,
      message: 'Content-Type header must be "application/json".'
    };
  }

  const segments = rawHeader.split(";").map((part) => part.trim());
  const mediaType = (segments[0] || "").toLowerCase();
  if (mediaType !== "application/json") {
    return {
      ok: false,
      message: `Unsupported Content-Type "${segments[0] || ""}"; expected "application/json".`
    };
  }

  for (let i = 1; i < segments.length; i += 1) {
    const param = segments[i];
    if (!param) continue;
    const eqIdx = param.indexOf("=");
    if (eqIdx === -1) continue;
    const pName = param.slice(0, eqIdx).trim().toLowerCase();
    const pVal = param
      .slice(eqIdx + 1)
      .trim()
      .replace(/^"|"$/g, "")
      .toLowerCase();
    if (pName === "charset" && pVal !== "utf-8" && pVal !== "utf8") {
      return {
        ok: false,
        message: `Unsupported Content-Type charset "${pVal}"; only UTF-8 is accepted.`
      };
    }
  }

  return { ok: true };
}

async function readBoundedUtf8BodyStream(request, maxUtf8Bytes) {
  const rawContentLength = request.headers.get("content-length");
  if (rawContentLength !== null && rawContentLength.trim() !== "") {
    const trimmedLen = rawContentLength.trim();
    if (!/^\d+$/.test(trimmedLen)) {
      return {
        ok: false,
        httpStatus: 400,
        code: "invalid_content_length",
        message: "Content-Length header must be a non-negative integer when provided."
      };
    }
    const declaredBytes = Number(trimmedLen);
    if (!Number.isSafeInteger(declaredBytes) || declaredBytes < 0) {
      return {
        ok: false,
        httpStatus: 400,
        code: "invalid_content_length",
        message: "Content-Length header is out of safe integer bounds."
      };
    }
    if (declaredBytes > maxUtf8Bytes) {
      return {
        ok: false,
        httpStatus: 413,
        code: "http_envelope_too_large",
        localLimitBytes: maxUtf8Bytes,
        declaredBytes,
        message: `HTTP request body (${declaredBytes} declared bytes) exceeds the local ${maxUtf8Bytes}-byte (576 KiB) envelope cap.`
      };
    }
  }

  if (!request.body || typeof request.body.getReader !== "function") {
    return {
      ok: false,
      httpStatus: 400,
      code: "empty_request_body",
      message: "POST request body is required."
    };
  }

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;

      const chunkBuf = Buffer.isBuffer(value)
        ? value
        : Buffer.from(value.buffer, value.byteOffset, value.byteLength);

      totalBytes += chunkBuf.length;
      if (totalBytes > maxUtf8Bytes) {
        try {
          await reader.cancel("http_envelope_too_large");
        } catch {
          // Ignore stream cancel error after cap breach
        }
        return {
          ok: false,
          httpStatus: 413,
          code: "http_envelope_too_large",
          localLimitBytes: maxUtf8Bytes,
          actualBytesRead: totalBytes,
          message: `HTTP request body exceeded the local ${maxUtf8Bytes}-byte (576 KiB) envelope cap while streaming.`
        };
      }

      chunks.push(chunkBuf);
    }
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
      httpStatus: 400,
      code: "empty_request_body",
      message: "POST request body cannot be empty."
    };
  }

  const combinedBuffer = Buffer.concat(chunks, totalBytes);
  let decodedText;
  try {
    decodedText = new TextDecoder("utf-8", { fatal: true }).decode(combinedBuffer);
  } catch {
    return {
      ok: false,
      httpStatus: 400,
      code: "invalid_utf8_encoding",
      message: "POST request body must be valid UTF-8 encoded JSON."
    };
  }

  return {
    ok: true,
    rawText: decodedText,
    byteLength: totalBytes
  };
}

function compactStatusPayloadIfNeeded(payload) {
  if (!payload || typeof payload !== "object") {
    return payload;
  }
  const initialJson = JSON.stringify(payload);
  if (utf8ByteLength(initialJson) <= LOCAL_COMPACT_RESPONSE_MAX_UTF8_BYTES) {
    return payload;
  }

  if (!payload.clientReceipt || typeof payload.clientReceipt !== "object") {
    return payload;
  }

  const receipt = payload.clientReceipt;
  const fullDests = Array.isArray(receipt.stagedDestinations)
    ? receipt.stagedDestinations
    : [];
  const fullReasons = Array.isArray(receipt.rejectionReasons)
    ? receipt.rejectionReasons
    : [];

  const compactReceipt = {
    outcome: receipt.outcome,
    stagedCount: receipt.stagedCount,
    stagedDestinations: fullDests.slice(0, 12),
    ...(fullDests.length > 12
      ? {
          stagedDestinationsTruncated: true,
          totalStagedDestinations: fullDests.length
        }
      : {}),
    rejectionReasons: fullReasons.slice(0, 4).map((r) => String(r).slice(0, 140)),
    ...(fullReasons.length > 4
      ? {
          rejectionReasonsTruncated: true,
          totalRejectionReasons: fullReasons.length
        }
      : {}),
    completedAt: receipt.completedAt || null,
    recordedAt: receipt.recordedAt || null,
    lateAfterLeaseExpiry: Boolean(receipt.lateAfterLeaseExpiry)
  };

  return {
    ...payload,
    clientReceipt: compactReceipt
  };
}

function buildJsonResponse(
  authContext,
  payload,
  httpStatus = 200,
  { enforceCompactCap = false, extraHeaders = null } = {}
) {
  let finalStatus =
    typeof httpStatus === "number" && httpStatus >= 100 && httpStatus <= 599
      ? httpStatus
      : 200;
  let bodyText = JSON.stringify(payload);
  const bodyBytes = utf8ByteLength(bodyText);

  if (enforceCompactCap && bodyBytes > LOCAL_COMPACT_RESPONSE_MAX_UTF8_BYTES) {
    finalStatus = 500;
    bodyText = JSON.stringify({
      ok: false,
      httpStatus: 500,
      status: "unavailable",
      code: "compact_response_cap_exceeded",
      limitUtf8Bytes: LOCAL_COMPACT_RESPONSE_MAX_UTF8_BYTES,
      actualUtf8Bytes: bodyBytes,
      approved: false,
      saved: false,
      message:
        "Compact status response exceeded local byte cap; inspect live_bench_state directly."
    });
  }

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff"
  });

  if (extraHeaders && typeof extraHeaders === "object") {
    for (const [hKey, hVal] of Object.entries(extraHeaders)) {
      if (typeof hVal === "string") {
        headers.set(hKey, hVal);
      }
    }
  }

  const response = new Response(bodyText, {
    status: finalStatus,
    headers
  });

  return typeof authContext?.cors === "function"
    ? authContext.cors(response)
    : response;
}

function findDisallowedOwnProperty(obj, allowedKeysSet) {
  const ownNames = Object.getOwnPropertyNames(obj);
  for (let i = 0; i < ownNames.length; i += 1) {
    const key = ownNames[i];
    if (
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype" ||
      !allowedKeysSet.has(key)
    ) {
      return key;
    }
  }
  return null;
}

function validateQueryKeys(searchParams, allowedKeysSet) {
  const seen = new Set();
  for (const key of searchParams.keys()) {
    if (!allowedKeysSet.has(key)) {
      return {
        ok: false,
        code: "unknown_query_param",
        message: `Unexpected query parameter "${key}".`
      };
    }
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (searchParams.getAll(key).length > 1) {
      return {
        ok: false,
        code: "duplicate_query_param",
        message: `Duplicate query parameter "${key}" is not allowed.`
      };
    }
  }
  return { ok: true };
}

export async function loader({ request }) {
  let authContext;
  try {
    authContext = await authenticate.admin(request);
  } catch (err) {
    if (err instanceof Response) {
      throw err;
    }
    throw err;
  }

  if (request.method !== "GET") {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 405,
        status: "invalid_request",
        code: "method_not_allowed",
        approved: false,
        saved: false,
        message: "Only GET (?op=peek | ?op=status) and POST are supported."
      },
      405,
      {
        enforceCompactCap: true,
        extraHeaders: { Allow: "GET, POST, OPTIONS" }
      }
    );
  }

  const authenticatedShop =
    typeof authContext?.session?.shop === "string"
      ? authContext.session.shop.trim()
      : "";
  if (!authenticatedShop) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 401,
        status: "invalid_request",
        code: "missing_authenticated_shop",
        approved: false,
        saved: false,
        message: "Authenticated shop session identity is required."
      },
      401,
      { enforceCompactCap: true }
    );
  }

  const url = new URL(request.url);

  if (url.searchParams.has("shop")) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "shop_override_forbidden",
        approved: false,
        saved: false,
        message:
          "Query shop override is forbidden; shop identity derives strictly from the authenticated session."
      },
      400,
      { enforceCompactCap: true }
    );
  }

  const op = url.searchParams.get("op");

  if (op === "peek") {
    const queryCheck = validateQueryKeys(url.searchParams, ALLOWED_GET_PEEK_QUERY_KEYS);
    if (!queryCheck.ok) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 400,
          status: "invalid_request",
          code: queryCheck.code,
          approved: false,
          saved: false,
          message: queryCheck.message
        },
        400,
        { enforceCompactCap: true }
      );
    }

    const peekResult = peekPendingDraftHandoff({
      shop: authenticatedShop,
      productId: url.searchParams.get("productId") ?? "",
      benchSessionId: url.searchParams.get("benchSessionId") ?? ""
    });

    return buildJsonResponse(
      authContext,
      peekResult,
      peekResult.httpStatus || 200,
      { enforceCompactCap: true }
    );
  }

  if (op === "status") {
    const queryCheck = validateQueryKeys(
      url.searchParams,
      ALLOWED_GET_STATUS_QUERY_KEYS
    );
    if (!queryCheck.ok) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 400,
          status: "invalid_request",
          code: queryCheck.code,
          approved: false,
          saved: false,
          message: queryCheck.message
        },
        400,
        { enforceCompactCap: true }
      );
    }

    const rawStatusResult = getDraftHandoffStatus({
      shop: authenticatedShop,
      handoffId: url.searchParams.get("handoffId") ?? "",
      packetId: url.searchParams.has("packetId")
        ? url.searchParams.get("packetId")
        : null,
      productId: url.searchParams.has("productId")
        ? url.searchParams.get("productId")
        : null
    });

    const boundedStatusResult = compactStatusPayloadIfNeeded(rawStatusResult);

    return buildJsonResponse(
      authContext,
      boundedStatusResult,
      rawStatusResult.httpStatus || 200,
      { enforceCompactCap: true }
    );
  }

  return buildJsonResponse(
    authContext,
    {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_or_missing_op",
      approved: false,
      saved: false,
      message: 'GET query parameter "op" must be either "peek" or "status".'
    },
    400,
    { enforceCompactCap: true }
  );
}

export async function action({ request }) {
  let authContext;
  try {
    authContext = await authenticate.admin(request);
  } catch (err) {
    if (err instanceof Response) {
      throw err;
    }
    throw err;
  }

  if (request.method !== "POST") {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 405,
        status: "invalid_request",
        code: "method_not_allowed",
        approved: false,
        saved: false,
        message: "Only POST is accepted by this action endpoint."
      },
      405,
      {
        enforceCompactCap: true,
        extraHeaders: { Allow: "GET, POST, OPTIONS" }
      }
    );
  }

  const authenticatedShop =
    typeof authContext?.session?.shop === "string"
      ? authContext.session.shop.trim()
      : "";
  if (!authenticatedShop) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 401,
        status: "invalid_request",
        code: "missing_authenticated_shop",
        approved: false,
        saved: false,
        message: "Authenticated shop session identity is required."
      },
      401,
      { enforceCompactCap: true }
    );
  }

  const url = new URL(request.url);

  if (url.searchParams.has("shop")) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "shop_override_forbidden",
        approved: false,
        saved: false,
        message:
          "Query shop override is forbidden; shop identity derives strictly from the authenticated session."
      },
      400,
      { enforceCompactCap: true }
    );
  }

  if (Array.from(url.searchParams.keys()).length > 0) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "unexpected_query_params",
        approved: false,
        saved: false,
        message: "POST requests to /api/bench-v2-draft-handoff must not include URL query parameters."
      },
      400,
      { enforceCompactCap: true }
    );
  }

  const expectedAppOrigin = resolveConfiguredAppOrigin();
  if (!expectedAppOrigin) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 500,
        status: "unavailable",
        code: "misconfigured_shopify_app_url",
        approved: false,
        saved: false,
        message:
          "Server SHOPIFY_APP_URL is missing or invalid; failing closed on POST Origin verification."
      },
      500,
      { enforceCompactCap: true }
    );
  }

  const requestOrigin = readExactOriginHeader(request);
  if (
    !requestOrigin ||
    (requestOrigin !== expectedAppOrigin &&
      requestOrigin !== SIDEKICK_EXTENSIONS_ORIGIN)
  ) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 403,
        status: "invalid_request",
        code: "forbidden_origin",
        approved: false,
        saved: false,
        message:
          "POST Origin header is missing or not authorized for Bench V2 draft handoff."
      },
      403,
      { enforceCompactCap: true }
    );
  }

  const contentTypeCheck = verifyJsonContentTypeHeader(request);
  if (!contentTypeCheck.ok) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 415,
        status: "invalid_request",
        code: "unsupported_media_type",
        approved: false,
        saved: false,
        message: contentTypeCheck.message
      },
      415,
      { enforceCompactCap: true }
    );
  }

  const bodyStreamResult = await readBoundedUtf8BodyStream(
    request,
    LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES
  );
  if (!bodyStreamResult.ok) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: bodyStreamResult.httpStatus,
        status: "invalid_request",
        code: bodyStreamResult.code,
        ...(bodyStreamResult.localLimitBytes
          ? { localLimitBytes: bodyStreamResult.localLimitBytes }
          : {}),
        approved: false,
        saved: false,
        message: bodyStreamResult.message
      },
      bodyStreamResult.httpStatus,
      { enforceCompactCap: true }
    );
  }

  let body;
  try {
    body = JSON.parse(bodyStreamResult.rawText);
  } catch {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "malformed_json_body",
        approved: false,
        saved: false,
        message: "POST body is not valid JSON."
      },
      400,
      { enforceCompactCap: true }
    );
  }

  if (!isPlainObject(body)) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "invalid_json_body_root",
        approved: false,
        saved: false,
        message: "POST body root must be a plain JSON object."
      },
      400,
      { enforceCompactCap: true }
    );
  }

  if (Object.prototype.hasOwnProperty.call(body, "shop")) {
    return buildJsonResponse(
      authContext,
      {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "shop_override_forbidden",
        approved: false,
        saved: false,
        message:
          "Body shop override is forbidden; shop identity derives strictly from the authenticated session."
      },
      400,
      { enforceCompactCap: true }
    );
  }

  const intent = typeof body.intent === "string" ? body.intent : "";

  if (intent === "stage_handoff") {
    if (
      requestOrigin !== expectedAppOrigin &&
      requestOrigin !== SIDEKICK_EXTENSIONS_ORIGIN
    ) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 403,
          status: "invalid_request",
          code: "forbidden_origin",
          approved: false,
          saved: false,
          message:
            'intent "stage_handoff" requires Origin matching SHOPIFY_APP_URL or https://extensions.shopifycdn.com.'
        },
        403,
        { enforceCompactCap: true }
      );
    }

    const disallowedKey = findDisallowedOwnProperty(
      body,
      ALLOWED_STAGE_HANDOFF_BODY_KEYS
    );
    if (disallowedKey !== null) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 400,
          status: "invalid_request",
          code: "unknown_body_key",
          approved: false,
          saved: false,
          message: `Unknown or forbidden property "${disallowedKey}" for intent "stage_handoff".`
        },
        400,
        { enforceCompactCap: true }
      );
    }

    if (
      body.contractVersion !== undefined &&
      body.contractVersion !== null &&
      typeof body.contractVersion !== "string"
    ) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 400,
          status: "invalid_request",
          code: "invalid_packet_contract_version",
          approved: false,
          saved: false,
          message: "Optional contractVersion must be a string or null."
        },
        400,
        { enforceCompactCap: true }
      );
    }

    if (
      body.sourceLabel !== undefined &&
      body.sourceLabel !== null &&
      typeof body.sourceLabel !== "string"
    ) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 400,
          status: "invalid_request",
          code: "invalid_source_label",
          approved: false,
          saved: false,
          message: "Optional sourceLabel must be a string when provided."
        },
        400,
        { enforceCompactCap: true }
      );
    }

    const stageResult = stageDraftHandoff({
      shop: authenticatedShop,
      productId: body.productId,
      benchSessionId: body.benchSessionId,
      packetId: body.packetId,
      rawJsonText: body.rawJsonText,
      contractVersion: body.contractVersion,
      baselineLoadedAt:
        body.baselineLoadedAt === undefined ? null : body.baselineLoadedAt,
      baselineRevisionToken:
        body.baselineRevisionToken === undefined
          ? null
          : body.baselineRevisionToken,
      ...(body.sourceLabel !== undefined && body.sourceLabel !== null
        ? { sourceLabel: body.sourceLabel }
        : {})
    });

    return buildJsonResponse(
      authContext,
      stageResult,
      stageResult.httpStatus || 200,
      { enforceCompactCap: true }
    );
  }

  if (intent === "claim_for_import") {
    if (requestOrigin !== expectedAppOrigin) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 403,
          status: "invalid_request",
          code: "forbidden_origin",
          approved: false,
          saved: false,
          message:
            'intent "claim_for_import" is restricted strictly to the exact SHOPIFY_APP_URL origin.'
        },
        403,
        { enforceCompactCap: true }
      );
    }

    const disallowedKey = findDisallowedOwnProperty(
      body,
      ALLOWED_CLAIM_FOR_IMPORT_BODY_KEYS
    );
    if (disallowedKey !== null) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 400,
          status: "invalid_request",
          code: "unknown_body_key",
          approved: false,
          saved: false,
          message: `Unknown or forbidden property "${disallowedKey}" for intent "claim_for_import".`
        },
        400,
        { enforceCompactCap: true }
      );
    }

    const claimResult = claimDraftHandoffForImport({
      shop: authenticatedShop,
      productId: body.productId,
      benchSessionId: body.benchSessionId,
      handoffId: body.handoffId ?? null,
      packetId: body.packetId ?? null
    });

    return buildJsonResponse(
      authContext,
      claimResult,
      claimResult.httpStatus || 200,
      { enforceCompactCap: !claimResult.ok }
    );
  }

  if (intent === "record_receipt") {
    if (requestOrigin !== expectedAppOrigin) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 403,
          status: "invalid_request",
          code: "forbidden_origin",
          approved: false,
          saved: false,
          message:
            'intent "record_receipt" is restricted strictly to the exact SHOPIFY_APP_URL origin.'
        },
        403,
        { enforceCompactCap: true }
      );
    }

    const disallowedKey = findDisallowedOwnProperty(
      body,
      ALLOWED_RECORD_RECEIPT_BODY_KEYS
    );
    if (disallowedKey !== null) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 400,
          status: "invalid_request",
          code: "unknown_body_key",
          approved: false,
          saved: false,
          message: `Unknown or forbidden property "${disallowedKey}" for intent "record_receipt".`
        },
        400,
        { enforceCompactCap: true }
      );
    }

    if (
      body.completedAt !== undefined &&
      body.completedAt !== null &&
      (typeof body.completedAt !== "string" ||
        body.completedAt.trim() === "" ||
        body.completedAt.trim().length > 64 ||
        !STRICT_ISO_TIMESTAMP_PATTERN.test(body.completedAt.trim()) ||
        !Number.isFinite(Date.parse(body.completedAt.trim())))
    ) {
      return buildJsonResponse(
        authContext,
        {
          ok: false,
          httpStatus: 400,
          status: "invalid_request",
          code: "invalid_completed_at",
          approved: false,
          saved: false,
          message: "Optional completedAt must be a valid ISO-8601 timestamp string or null."
        },
        400,
        { enforceCompactCap: true }
      );
    }

    if (body.rejectionReasons !== undefined) {
      if (
        !Array.isArray(body.rejectionReasons) ||
        body.rejectionReasons.length > 200 ||
        !body.rejectionReasons.every((item) => typeof item === "string")
      ) {
        return buildJsonResponse(
          authContext,
          {
            ok: false,
            httpStatus: 400,
            status: "invalid_request",
            code: "invalid_rejection_reasons",
            approved: false,
            saved: false,
            message:
              "Optional rejectionReasons must be an array of up to 200 strings."
          },
          400,
          { enforceCompactCap: true }
        );
      }
    }

    const receiptResult = recordDraftHandoffReceipt({
      shop: authenticatedShop,
      handoffId: body.handoffId,
      packetId: body.packetId,
      claimToken: body.claimToken,
      productId: body.productId,
      benchSessionId: body.benchSessionId,
      outcome: body.outcome,
      stagedCount: body.stagedCount,
      stagedDestinations: body.stagedDestinations,
      rejectionReasons:
        body.rejectionReasons === undefined ? [] : body.rejectionReasons,
      completedAt: body.completedAt ?? null
    });

    return buildJsonResponse(
      authContext,
      receiptResult,
      receiptResult.httpStatus || 200,
      { enforceCompactCap: true }
    );
  }

  return buildJsonResponse(
    authContext,
    {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_or_missing_intent",
      approved: false,
      saved: false,
      message:
        'POST body "intent" must be one of: "stage_handoff", "claim_for_import", "record_receipt".'
    },
    400,
    { enforceCompactCap: true }
  );
}