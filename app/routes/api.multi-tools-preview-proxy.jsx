// FILE: app/routes/api.multi-tools-preview-proxy.jsx
import { Buffer } from "node:buffer";
import { authenticate } from "../shopify.server";
import {
  exchangeThemePreviewPairingCode,
  storeThemePreviewObservation,
} from "../utils/meta-injector.sidekick-report-cache.server.js";

const MAX_PROXY_BODY_BYTES = 16384;
const MAX_PAIRING_CODE_CHARS = 32;
const MAX_SESSION_ID_CHARS = 64;
const MIN_OBS_TOKEN_CHARS = 32;
const MAX_OBS_TOKEN_CHARS = 128;
const MAX_OBSERVED_AT_CHARS = 64;
const MAX_TRIGGER_EVENT_CHARS = 80;

const ALLOWED_PAIR_KEYS = new Set(["op", "pairingCode", "clientClaims"]);
const ALLOWED_OBSERVE_KEYS = new Set([
  "op",
  "observationSessionId",
  "obsToken",
  "previewRevision",
  "observedAt",
  "triggerEvent",
  "clientClaims",
  "allowlistedDom",
]);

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

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function buildJsonResponse(payload, status = 200, extraHeaders = null) {
  let effectiveStatus = status;
  let serialized = "";
  try {
    serialized = JSON.stringify(payload);
    if (typeof serialized !== "string") {
      throw new Error("non_string_json");
    }
  } catch {
    effectiveStatus = 500;
    serialized = JSON.stringify({
      ok: false,
      status: "error",
      code: "serialization_failure",
      message: "Failed to serialize response payload.",
    });
  }

  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "private, no-store",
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

function hasJsonContentType(request) {
  const contentType = request.headers.get("content-type");
  if (typeof contentType !== "string" || !contentType.trim()) {
    return false;
  }
  const mediaType = contentType.split(";")[0].trim().toLowerCase();
  return mediaType === "application/json";
}

async function readBoundedUtf8Body(request, maxBytes = MAX_PROXY_BODY_BYTES) {
  const contentLengthHeader = request.headers.get("content-length");
  if (typeof contentLengthHeader === "string" && contentLengthHeader.trim() !== "") {
    const declaredLength = Number.parseInt(contentLengthHeader.trim(), 10);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        status: 413,
        code: "payload_too_large",
        message: `Request body exceeds the ${maxBytes}-byte limit.`,
      };
    }
  }

  if (!request.body) {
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

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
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
          // Ignore stream cancel errors on oversize abort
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
      // Ignore lock release errors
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

  const combined = Buffer.concat(chunks, totalBytes);
  return {
    ok: true,
    text: combined.toString("utf8"),
    byteLength: totalBytes,
  };
}

function validateAllowedKeys(obj, allowedSet, opName) {
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (key === "shop") {
      return {
        ok: false,
        status: 400,
        code: "shop_override_forbidden",
        message:
          "shop field is forbidden in request body; shop is derived exclusively from verified app proxy authentication.",
      };
    }
    if (!allowedSet.has(key)) {
      return {
        ok: false,
        status: 400,
        code: "unexpected_body_field",
        message: `Unsupported field "${key}" for op "${opName}".`,
      };
    }
  }
  return { ok: true };
}

function mapPreviewResultToHttpStatus(result) {
  if (!result || typeof result !== "object") {
    return 500;
  }
  if (result.ok === true) {
    return 200;
  }

  switch (result.code) {
    case "pairing_rate_limited":
    case "observation_rate_limited":
      return 429;
    case "stale_preview_revision":
      return 409;
    case "session_not_found":
    case "invalid_observation_token":
    case "invalid_observation_credentials":
    case "pairing_code_invalid_or_expired":
      return 401;
    case "out_of_scope_target":
      return 403;
    case "full_text_too_large":
    case "report_exceeds_cache_budget":
      return 413;
    default:
      break;
  }

  switch (result.status) {
    case "not_found":
      return 404;
    case "invalid_request":
      return 400;
    case "error":
    default:
      return 500;
  }
}

export async function loader({ request }) {
  try {
    await authenticate.public.appProxy(request);
  } catch (err) {
    if (isResponseInstance(err)) {
      throw err;
    }
    return buildJsonResponse(
      {
        ok: false,
        status: "error",
        code: "proxy_authentication_failed",
        message: "App proxy authentication failed.",
      },
      401
    );
  }

  return buildJsonResponse(
    {
      ok: false,
      status: "invalid_request",
      code: "method_not_allowed",
      message: "Only POST is permitted on this preview proxy endpoint.",
    },
    405,
    { Allow: "POST" }
  );
}

export async function action({ request }) {
  const method = (request.method || "").toUpperCase();
  if (method !== "POST") {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "method_not_allowed",
        message: "Only POST is permitted on this preview proxy endpoint.",
      },
      405,
      { Allow: "POST" }
    );
  }

  let authContext;
  try {
    authContext = await authenticate.public.appProxy(request);
  } catch (err) {
    if (isResponseInstance(err)) {
      throw err;
    }
    return buildJsonResponse(
      {
        ok: false,
        status: "error",
        code: "proxy_authentication_failed",
        message: "App proxy authentication failed.",
      },
      401
    );
  }

  const authenticatedShop =
    typeof authContext?.session?.shop === "string"
      ? authContext.session.shop.trim().toLowerCase()
      : "";

  if (!authenticatedShop) {
    return buildJsonResponse(
      {
        ok: false,
        status: "error",
        code: "missing_authenticated_shop",
        message:
          "Verified app proxy session did not provide an installed shop identity.",
      },
      401
    );
  }

  if (!hasJsonContentType(request)) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "unsupported_media_type",
        message: "Content-Type must be application/json.",
      },
      415
    );
  }

  const bodyResult = await readBoundedUtf8Body(request, MAX_PROXY_BODY_BYTES);
  if (!bodyResult.ok) {
    return buildJsonResponse(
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
    parsedBody = JSON.parse(bodyResult.text);
  } catch {
    return buildJsonResponse(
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
    return buildJsonResponse(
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
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "shop_override_forbidden",
        message:
          "shop field is forbidden in request body; shop is derived exclusively from verified app proxy authentication.",
      },
      400
    );
  }

  const rawOp = typeof parsedBody.op === "string" ? parsedBody.op.trim() : "";
  if (rawOp !== "pair" && rawOp !== "observe") {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "unsupported_op",
        message: 'op must be either "pair" or "observe".',
      },
      400
    );
  }

  if (rawOp === "pair") {
    const keyCheck = validateAllowedKeys(parsedBody, ALLOWED_PAIR_KEYS, "pair");
    if (!keyCheck.ok) {
      return buildJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: keyCheck.code,
          message: keyCheck.message,
        },
        keyCheck.status
      );
    }

    const rawPairingCode = parsedBody.pairingCode;
    if (
      typeof rawPairingCode !== "string" ||
      rawPairingCode.trim().length === 0 ||
      rawPairingCode.length > MAX_PAIRING_CODE_CHARS
    ) {
      return buildJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "invalid_pairing_code",
          message: "pairingCode must be a nonempty string.",
        },
        400
      );
    }

    let clientClaims = {};
    if (parsedBody.clientClaims !== undefined && parsedBody.clientClaims !== null) {
      if (!isPlainObject(parsedBody.clientClaims)) {
        return buildJsonResponse(
          {
            ok: false,
            status: "invalid_request",
            code: "invalid_client_claims",
            message: "clientClaims must be a plain JSON object when provided.",
          },
          400
        );
      }
      if (Object.prototype.hasOwnProperty.call(parsedBody.clientClaims, "shop")) {
        return buildJsonResponse(
          {
            ok: false,
            status: "invalid_request",
            code: "shop_override_forbidden",
            message: "shop field is forbidden inside clientClaims.",
          },
          400
        );
      }
      clientClaims = parsedBody.clientClaims;
    }

    try {
      const pairResult = exchangeThemePreviewPairingCode({
        shop: authenticatedShop,
        pairingCode: rawPairingCode,
        clientClaims,
      });

      const httpStatus = mapPreviewResultToHttpStatus(pairResult);
      if (!pairResult || pairResult.ok !== true) {
        return buildJsonResponse(
          {
            ok: false,
            status: pairResult?.status || "error",
            code: pairResult?.code || "pairing_failed",
            message: pairResult?.message || "Preview pairing failed.",
          },
          httpStatus
        );
      }

      return buildJsonResponse(
        {
          ok: true,
          status: pairResult.status,
          observationSessionId: pairResult.observationSessionId,
          obsToken: pairResult.obsToken,
          targetThemeId: pairResult.targetThemeId,
          targetScope: pairResult.targetScope,
          expiresAt: pairResult.expiresAt,
          hardExpiresAt: pairResult.hardExpiresAt,
        },
        200
      );
    } catch {
      return buildJsonResponse(
        {
          ok: false,
          status: "error",
          code: "internal_pair_error",
          message: "An unexpected internal error occurred during preview pairing.",
        },
        500
      );
    }
  }

  // rawOp === "observe"
  const keyCheck = validateAllowedKeys(parsedBody, ALLOWED_OBSERVE_KEYS, "observe");
  if (!keyCheck.ok) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: keyCheck.code,
        message: keyCheck.message,
      },
      keyCheck.status
    );
  }

  const rawSessionId = parsedBody.observationSessionId;
  if (
    typeof rawSessionId !== "string" ||
    rawSessionId.trim().length === 0 ||
    rawSessionId.length > MAX_SESSION_ID_CHARS
  ) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_observation_credentials",
        message: "Valid observationSessionId and obsToken are required.",
      },
      401
    );
  }

  const rawObsToken = parsedBody.obsToken;
  if (
    typeof rawObsToken !== "string" ||
    rawObsToken.trim().length < MIN_OBS_TOKEN_CHARS ||
    rawObsToken.trim().length > MAX_OBS_TOKEN_CHARS
  ) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_observation_credentials",
        message: "Valid observationSessionId and obsToken are required.",
      },
      401
    );
  }

  const previewRevision = parsedBody.previewRevision;
  if (
    typeof previewRevision !== "number" ||
    !Number.isSafeInteger(previewRevision) ||
    previewRevision < 1
  ) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_preview_revision",
        message: "previewRevision must be a positive safe integer (>= 1).",
      },
      400
    );
  }

  const rawObservedAt = parsedBody.observedAt;
  if (
    typeof rawObservedAt !== "string" ||
    rawObservedAt.trim().length === 0 ||
    rawObservedAt.length > MAX_OBSERVED_AT_CHARS
  ) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_observed_at",
        message: "observedAt must be a valid ISO-8601 timestamp string.",
      },
      400
    );
  }

  let triggerEvent = "unknown";
  if (parsedBody.triggerEvent !== undefined && parsedBody.triggerEvent !== null) {
    if (
      typeof parsedBody.triggerEvent !== "string" ||
      parsedBody.triggerEvent.length > MAX_TRIGGER_EVENT_CHARS
    ) {
      return buildJsonResponse(
        {
          ok: false,
          status: "invalid_request",
          code: "invalid_trigger_event",
          message: `triggerEvent must be a string up to ${MAX_TRIGGER_EVENT_CHARS} characters when provided.`,
        },
        400
      );
    }
    triggerEvent = parsedBody.triggerEvent;
  }

  if (!isPlainObject(parsedBody.clientClaims)) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_client_claims",
        message: "clientClaims must be a plain JSON object.",
      },
      400
    );
  }
  if (Object.prototype.hasOwnProperty.call(parsedBody.clientClaims, "shop")) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "shop_override_forbidden",
        message: "shop field is forbidden inside clientClaims.",
      },
      400
    );
  }

  if (!isPlainObject(parsedBody.allowlistedDom)) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "invalid_allowlisted_dom",
        message: "allowlistedDom must be a plain JSON object.",
      },
      400
    );
  }
  if (Object.prototype.hasOwnProperty.call(parsedBody.allowlistedDom, "shop")) {
    return buildJsonResponse(
      {
        ok: false,
        status: "invalid_request",
        code: "shop_override_forbidden",
        message: "shop field is forbidden inside allowlistedDom.",
      },
      400
    );
  }

  try {
    const storeResult = storeThemePreviewObservation({
      shop: authenticatedShop,
      observationSessionId: rawSessionId.trim(),
      obsToken: rawObsToken.trim(),
      previewRevision,
      observedAt: rawObservedAt.trim(),
      triggerEvent,
      clientClaims: parsedBody.clientClaims,
      allowlistedDom: parsedBody.allowlistedDom,
    });

    const httpStatus = mapPreviewResultToHttpStatus(storeResult);
    if (!storeResult || storeResult.ok !== true) {
      return buildJsonResponse(
        {
          ok: false,
          status: storeResult?.status || "error",
          code: storeResult?.code || "observation_store_failed",
          message:
            storeResult?.message || "Failed to store preview observation.",
          ...(storeResult?.code === "stale_preview_revision" &&
          typeof storeResult.highestRevision === "number"
            ? { highestRevision: storeResult.highestRevision }
            : {}),
        },
        httpStatus
      );
    }

    return buildJsonResponse(
      {
        ok: true,
        status: "stored",
        reportId: storeResult.report?.reportId ?? null,
        observationSessionId:
          storeResult.report?.observationSessionId ?? rawSessionId.trim(),
        previewRevision: storeResult.report?.previewRevision ?? previewRevision,
        serverReceivedAt: storeResult.report?.serverReceivedAt ?? null,
        expiresAt: storeResult.report?.expiresAt ?? null,
      },
      200
    );
  } catch {
    return buildJsonResponse(
      {
        ok: false,
        status: "error",
        code: "internal_observe_error",
        message:
          "An unexpected internal error occurred while storing preview observation.",
      },
      500
    );
  }
}