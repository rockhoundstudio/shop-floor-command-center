const TELEMETRY_ENDPOINT =
  "https://shop-floor-command-center.onrender.com/api/meta-injector-telemetry";
const STATUS_ENDPOINT =
  "https://shop-floor-command-center.onrender.com/api/sidekick-research-status";
const DRAFT_HANDOFF_ENDPOINT =
  "https://shop-floor-command-center.onrender.com/api/bench-v2-draft-handoff";
const REQUEST_TIMEOUT_MS = 4500;
const POST_TIMEOUT_MS = 8000;
const LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES = 262144;
const LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES = 589824;
const BENCH_V2_JSON_DRAFT_PACKET_SCHEMA = "bench_v2_json_draft_packet_v1";
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;
const STRICT_ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
const MAX_RESPONSE_UTF8_BYTES = 3500;
const MAX_REQUEST_KEY_CHARS = 160;
const PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
const METAOBJECT_GID_REGEX = /^gid:\/\/shopify\/Metaobject\/\d+$/;

const ALLOWED_LIST_KEYS = new Set([
  "productId",
  "mode",
  "limit",
  "afterReportId",
]);

const ALLOWED_READ_KEYS = new Set([
  "reportId",
  "section",
  "view",
  "drawer",
  "fieldKey",
  "chunkIndex",
]);

const ALLOWED_STATUS_KEYS = new Set(["metaobjectId", "requestKey"]);

const ALLOWED_STAGE_HANDOFF_KEYS = new Set([
  "productId",
  "benchSessionId",
  "packetId",
  "rawJsonText",
  "contractVersion",
  "baselineLoadedAt",
  "baselineRevisionToken",
  "sourceLabel",
]);

const ALLOWED_HANDOFF_STATUS_KEYS = new Set([
  "op",
  "handoffId",
  "packetId",
  "productId",
  "benchSessionId",
]);

const ALLOWED_READ_SECTIONS = new Set(["report", "ui_audit"]);

const ALLOWED_READ_VIEWS = new Set([
  "chunk",
  "index",
  "header",
  "review",
  "drawer",
  "field",
]);

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function getUtf8ByteLength(str) {
  const text = String(str);
  if (typeof TextEncoder === "function") {
    return new TextEncoder().encode(text).byteLength;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code <= 0x7f) {
      bytes += 1;
    } else if (code <= 0x7ff) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else {
      bytes += 3;
    }
  }
  return bytes;
}

function finalizeSafeOutput(payload) {
  if (
    !isPlainObject(payload) ||
    typeof payload.ok !== "boolean" ||
    typeof payload.status !== "string" ||
    payload.status.trim().length === 0
  ) {
    return {
      ok: false,
      status: "error",
      code: "invalid_backend_contract",
      message: "Backend response did not include required boolean ok and string status fields.",
    };
  }

  let serialized = "";
  try {
    serialized = JSON.stringify(payload);
  } catch {
    return {
      ok: false,
      status: "error",
      code: "serialization_failure",
      message: "Failed to serialize tool output safely.",
    };
  }

  if (
    typeof serialized !== "string" ||
    getUtf8ByteLength(serialized) > MAX_RESPONSE_UTF8_BYTES
  ) {
    return {
      ok: false,
      status: "error",
      code: "response_too_large",
      message:
        "Response exceeded the 3500 UTF-8 byte ceiling; report text was not truncated.",
    };
  }

  return payload;
}

function buildErrorResult(status, code, message, extra = null) {
  const payload = {
    ok: false,
    status,
    code,
    message,
  };
  if (isPlainObject(extra)) {
    const keys = Object.keys(extra);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (
        key !== "ok" &&
        key !== "status" &&
        key !== "code" &&
        key !== "message"
      ) {
        payload[key] = extra[key];
      }
    }
  }
  return finalizeSafeOutput(payload);
}

function validateAllowedKeys(inputObj, allowedSet, opLabel) {
  const keys = Object.keys(inputObj);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (!allowedSet.has(key)) {
      return buildErrorResult(
        "invalid_request",
        "unsupported_parameter",
        `Unsupported input property "${key}" for ${opLabel}.`
      );
    }
  }
  return null;
}

function buildListSearchParams(rawInput) {
  const input = rawInput === undefined || rawInput === null ? {} : rawInput;
  if (!isPlainObject(input)) {
    return {
      ok: false,
      error: buildErrorResult(
        "invalid_request",
        "invalid_input",
        "Tool input must be a plain object."
      ),
    };
  }

  const keyError = validateAllowedKeys(
    input,
    ALLOWED_LIST_KEYS,
    "list_meta_injector_reports"
  );
  if (keyError) {
    return { ok: false, error: keyError };
  }

  const params = new URLSearchParams();
  params.set("op", "list");

  if (input.productId !== undefined && input.productId !== null) {
    if (typeof input.productId !== "string") {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_product_id",
          "productId filter must match gid://shopify/Product/<digits>."
        ),
      };
    }
    const trimmedProductId = input.productId.trim();
    if (!PRODUCT_GID_REGEX.test(trimmedProductId)) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_product_id",
          "productId filter must match gid://shopify/Product/<digits>."
        ),
      };
    }
    params.set("productId", trimmedProductId);
  }

  if (input.mode !== undefined && input.mode !== null) {
    if (typeof input.mode !== "string") {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_mode",
          "mode filter must be a nonempty string up to 120 characters when provided."
        ),
      };
    }
    const trimmedMode = input.mode.trim();
    if (trimmedMode.length === 0 || trimmedMode.length > 120) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_mode",
          "mode filter must be a nonempty string up to 120 characters when provided."
        ),
      };
    }
    params.set("mode", trimmedMode);
  }

  if (input.limit !== undefined && input.limit !== null) {
    if (
      typeof input.limit !== "number" ||
      !Number.isInteger(input.limit) ||
      input.limit < 1 ||
      input.limit > 5
    ) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_limit",
          "limit must be an integer between 1 and 5."
        ),
      };
    }
    params.set("limit", String(input.limit));
  }

  if (input.afterReportId !== undefined && input.afterReportId !== null) {
    if (typeof input.afterReportId !== "string") {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_cursor",
          "afterReportId must be a nonempty reportId string when provided."
        ),
      };
    }
    const trimmedCursor = input.afterReportId.trim();
    if (trimmedCursor.length === 0) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_cursor",
          "afterReportId must be a nonempty reportId string when provided."
        ),
      };
    }
    params.set("afterReportId", trimmedCursor);
  }

  return { ok: true, params };
}

function buildReadSearchParams(rawInput) {
  if (!isPlainObject(rawInput)) {
    return {
      ok: false,
      error: buildErrorResult(
        "invalid_request",
        "invalid_input",
        "Tool input must be a plain object with a required reportId."
      ),
    };
  }

  const keyError = validateAllowedKeys(
    rawInput,
    ALLOWED_READ_KEYS,
    "read_meta_injector_report"
  );
  if (keyError) {
    return { ok: false, error: keyError };
  }

  if (typeof rawInput.reportId !== "string" || rawInput.reportId.trim().length === 0) {
    return {
      ok: false,
      error: buildErrorResult(
        "invalid_request",
        "invalid_report_id",
        "A nonempty reportId string is required."
      ),
    };
  }

  const params = new URLSearchParams();
  params.set("op", "read");
  params.set("reportId", rawInput.reportId.trim());

  let effectiveSection = "report";
  if (rawInput.section !== undefined && rawInput.section !== null) {
    if (typeof rawInput.section !== "string") {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_section",
          'section must be either "report" or "ui_audit".'
        ),
      };
    }
    const trimmedSection = rawInput.section.trim();
    if (!ALLOWED_READ_SECTIONS.has(trimmedSection)) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_section",
          'section must be either "report" or "ui_audit".'
        ),
      };
    }
    effectiveSection = trimmedSection;
    params.set("section", effectiveSection);
  }

  let effectiveView = "chunk";
  if (rawInput.view !== undefined && rawInput.view !== null) {
    if (typeof rawInput.view !== "string") {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_view",
          'view must be one of "chunk", "index", "header", "review", "drawer", or "field".'
        ),
      };
    }
    const trimmedView = rawInput.view.trim();
    if (!ALLOWED_READ_VIEWS.has(trimmedView)) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_view",
          'view must be one of "chunk", "index", "header", "review", "drawer", or "field".'
        ),
      };
    }
    effectiveView = trimmedView;
    params.set("view", effectiveView);
  }

  if (effectiveSection === "ui_audit" && effectiveView !== "chunk") {
    return {
      ok: false,
      error: buildErrorResult(
        "invalid_request",
        "incompatible_section_and_view",
        'When section is "ui_audit", view must be "chunk" (or omitted).'
      ),
    };
  }

  const hasDrawer = rawInput.drawer !== undefined && rawInput.drawer !== null;
  const hasFieldKey = rawInput.fieldKey !== undefined && rawInput.fieldKey !== null;

  if (hasDrawer && typeof rawInput.drawer !== "string") {
    return {
      ok: false,
      error: buildErrorResult(
        "invalid_request",
        "invalid_drawer",
        "drawer must be a string when provided."
      ),
    };
  }

  if (hasFieldKey && typeof rawInput.fieldKey !== "string") {
    return {
      ok: false,
      error: buildErrorResult(
        "invalid_request",
        "invalid_field_key",
        "fieldKey must be a string when provided."
      ),
    };
  }

  const trimmedDrawer = hasDrawer ? rawInput.drawer.trim() : null;
  const trimmedFieldKey = hasFieldKey ? rawInput.fieldKey.trim() : null;

  if (effectiveView === "drawer") {
    if (!trimmedDrawer || trimmedDrawer.length > 200) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "missing_drawer",
          'A nonempty "drawer" string (up to 200 characters) is required when view="drawer".'
        ),
      };
    }
    if (hasFieldKey) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "unexpected_field_key",
          'fieldKey is not accepted when view="drawer".'
        ),
      };
    }
    params.set("drawer", trimmedDrawer);
  } else if (effectiveView === "field") {
    if (!trimmedFieldKey || trimmedFieldKey.length > 200) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "missing_field_key",
          'A nonempty "fieldKey" string (up to 200 characters) is required when view="field".'
        ),
      };
    }
    if (hasDrawer) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "unexpected_drawer",
          'drawer is not accepted when view="field".'
        ),
      };
    }
    params.set("fieldKey", trimmedFieldKey);
  } else {
    if (hasDrawer) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "unexpected_drawer",
          `drawer parameter is only supported when view="drawer" (received view="${effectiveView}").`
        ),
      };
    }
    if (hasFieldKey) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "unexpected_field_key",
          `fieldKey parameter is only supported when view="field" (received view="${effectiveView}").`
        ),
      };
    }
  }

  if (rawInput.chunkIndex !== undefined && rawInput.chunkIndex !== null) {
    if (
      typeof rawInput.chunkIndex !== "number" ||
      !Number.isSafeInteger(rawInput.chunkIndex) ||
      rawInput.chunkIndex < 0
    ) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_chunk_index",
          "chunkIndex must be a non-negative integer."
        ),
      };
    }
    params.set("chunkIndex", String(rawInput.chunkIndex));
  }

  return { ok: true, params };
}

function buildStatusSearchParams(rawInput) {
  if (!isPlainObject(rawInput)) {
    return {
      ok: false,
      error: buildErrorResult(
        "invalid_request",
        "invalid_input",
        "Tool input must be a plain object with a required metaobjectId."
      ),
    };
  }

  const keyError = validateAllowedKeys(
    rawInput,
    ALLOWED_STATUS_KEYS,
    "get_sidekick_research_request_status"
  );
  if (keyError) {
    return { ok: false, error: keyError };
  }

  if (
    typeof rawInput.metaobjectId !== "string" ||
    !METAOBJECT_GID_REGEX.test(rawInput.metaobjectId.trim())
  ) {
    return {
      ok: false,
      error: buildErrorResult(
        "invalid_request",
        "invalid_metaobject_id",
        "metaobjectId is required and must match gid://shopify/Metaobject/<digits>."
      ),
    };
  }

  const params = new URLSearchParams();
  params.set("metaobjectId", rawInput.metaobjectId.trim());

  if (rawInput.requestKey !== undefined && rawInput.requestKey !== null) {
    if (typeof rawInput.requestKey !== "string") {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_request_key",
          "requestKey must be a nonempty string up to 160 characters when provided."
        ),
      };
    }
    const trimmedKey = rawInput.requestKey.trim();
    if (
      trimmedKey.length === 0 ||
      trimmedKey.length > MAX_REQUEST_KEY_CHARS ||
      /[\u0000-\u001F\u007F]/.test(trimmedKey)
    ) {
      return {
        ok: false,
        error: buildErrorResult(
          "invalid_request",
          "invalid_request_key",
          `requestKey must be between 1 and ${MAX_REQUEST_KEY_CHARS} characters without control characters.`
        ),
      };
    }
    params.set("requestKey", trimmedKey);
  }

  return { ok: true, params };
}

function isValidTrimmedId(value, maxLen) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.length > 0 && trimmed === value && trimmed.length <= maxLen && !CONTROL_CHAR_REGEX.test(trimmed);
}

function buildStageHandoffBody(rawInput) {
  if (!isPlainObject(rawInput)) {
    return { ok: false, error: buildErrorResult("invalid_request", "invalid_input", "Tool input must be a plain object.") };
  }
  const keyError = validateAllowedKeys(rawInput, ALLOWED_STAGE_HANDOFF_KEYS, "stage_bench_v2_draft_handoff");
  if (keyError) return { ok: false, error: keyError };

  if (typeof rawInput.productId !== "string" || !PRODUCT_GID_REGEX.test(rawInput.productId)) {
    return { ok: false, error: buildErrorResult("invalid_request", "invalid_product_id", "productId must match gid://shopify/Product/<digits>.") };
  }
  if (!isValidTrimmedId(rawInput.benchSessionId, 96)) {
    return { ok: false, error: buildErrorResult("invalid_request", "invalid_bench_session_id", "benchSessionId must be a trimmed string up to 96 chars.") };
  }
  if (typeof rawInput.rawJsonText !== "string" || rawInput.rawJsonText.trim().length === 0) {
    return { ok: false, error: buildErrorResult("invalid_request", "empty_packet_text", "rawJsonText must be a non-empty JSON string.") };
  }
  const rawBytes = getUtf8ByteLength(rawInput.rawJsonText);
  if (rawBytes > LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES) {
    return { ok: false, error: buildErrorResult("invalid_request", "raw_packet_too_large", `rawJsonText (${rawBytes} bytes) exceeds 256 KiB cap.`) };
  }

  let parsed;
  try { parsed = JSON.parse(rawInput.rawJsonText); } catch {
    return { ok: false, error: buildErrorResult("invalid_request", "malformed_packet_json", "rawJsonText is not valid JSON.") };
  }
  if (!isPlainObject(parsed) || parsed.schema !== BENCH_V2_JSON_DRAFT_PACKET_SCHEMA) {
    return { ok: false, error: buildErrorResult("invalid_request", "invalid_packet_schema", `Packet schema must be "${BENCH_V2_JSON_DRAFT_PACKET_SCHEMA}".`) };
  }
  if (parsed.productId !== rawInput.productId || parsed.benchSessionId !== rawInput.benchSessionId) {
    return { ok: false, error: buildErrorResult("invalid_request", "packet_context_mismatch", "Packet productId and benchSessionId must match arguments.") };
  }
  if (!isValidTrimmedId(parsed.packetId, 160) || !isValidTrimmedId(parsed.contractVersion, 80)) {
    return { ok: false, error: buildErrorResult("invalid_request", "invalid_packet_identity", "Packet requires trimmed packetId and contractVersion.") };
  }
  if (!Array.isArray(parsed.entries) || parsed.entries.length === 0 || parsed.entries.length > 120) {
    return { ok: false, error: buildErrorResult("invalid_request", "invalid_packet_entries", "packet.entries must hold 1 to 120 entries.") };
  }

  const body = {
    intent: "stage_handoff",
    productId: rawInput.productId,
    benchSessionId: rawInput.benchSessionId,
    rawJsonText: rawInput.rawJsonText,
  };

  if (rawInput.packetId !== undefined && rawInput.packetId !== null) {
    if (!isValidTrimmedId(rawInput.packetId, 160) || rawInput.packetId !== parsed.packetId) {
      return { ok: false, error: buildErrorResult("invalid_request", "packet_id_mismatch", "Optional packetId must match packet.packetId.") };
    }
    body.packetId = rawInput.packetId;
  }
  if (rawInput.contractVersion !== undefined && rawInput.contractVersion !== null) {
    if (typeof rawInput.contractVersion !== "string" || rawInput.contractVersion !== parsed.contractVersion) {
      return { ok: false, error: buildErrorResult("invalid_request", "contract_version_mismatch", "Optional contractVersion must match packet.contractVersion.") };
    }
    body.contractVersion = rawInput.contractVersion;
  }
  if (rawInput.baselineLoadedAt !== undefined && rawInput.baselineLoadedAt !== null) {
    const ts = typeof rawInput.baselineLoadedAt === "string" ? rawInput.baselineLoadedAt.trim() : "";
    if (!ts || ts.length > 64 || !STRICT_ISO_TIMESTAMP_PATTERN.test(ts) || !Number.isFinite(Date.parse(ts))) {
      return { ok: false, error: buildErrorResult("invalid_request", "invalid_baseline_loaded_at", "baselineLoadedAt must be a valid ISO-8601 timestamp.") };
    }
    body.baselineLoadedAt = ts;
  }
  if (rawInput.baselineRevisionToken !== undefined && rawInput.baselineRevisionToken !== null) {
    if (!isValidTrimmedId(rawInput.baselineRevisionToken, 160)) {
      return { ok: false, error: buildErrorResult("invalid_request", "invalid_baseline_revision_token", "baselineRevisionToken must be a trimmed string up to 160 chars.") };
    }
    body.baselineRevisionToken = rawInput.baselineRevisionToken;
  }
  if (rawInput.sourceLabel !== undefined && rawInput.sourceLabel !== null) {
    if (typeof rawInput.sourceLabel !== "string" || !rawInput.sourceLabel.trim() || CONTROL_CHAR_REGEX.test(rawInput.sourceLabel)) {
      return { ok: false, error: buildErrorResult("invalid_request", "invalid_source_label", "sourceLabel must be a clean non-empty string.") };
    }
    body.sourceLabel = rawInput.sourceLabel.trim().slice(0, 80);
  }

  const serializedBody = JSON.stringify(body);
  if (getUtf8ByteLength(serializedBody) > LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES) {
    return { ok: false, error: buildErrorResult("invalid_request", "http_envelope_too_large", "Encoded POST body exceeds 576 KiB cap.") };
  }
  return { ok: true, serializedBody };
}

function buildHandoffStatusSearchParams(rawInput) {
  if (!isPlainObject(rawInput)) {
    return { ok: false, error: buildErrorResult("invalid_request", "invalid_input", "Tool input must be a plain object with required op.") };
  }
  const keyError = validateAllowedKeys(rawInput, ALLOWED_HANDOFF_STATUS_KEYS, "get_bench_v2_draft_handoff_status");
  if (keyError) return { ok: false, error: keyError };

  const op = typeof rawInput.op === "string" ? rawInput.op.trim() : "";
  const params = new URLSearchParams();

  if (op === "peek") {
    if (rawInput.handoffId !== undefined && rawInput.handoffId !== null) {
      return { ok: false, error: buildErrorResult("invalid_request", "unexpected_handoff_id", 'handoffId is not accepted for op="peek".') };
    }
    if (rawInput.packetId !== undefined && rawInput.packetId !== null) {
      return { ok: false, error: buildErrorResult("invalid_request", "unexpected_packet_id", 'packetId is not accepted for op="peek".') };
    }
    if (typeof rawInput.productId !== "string" || !PRODUCT_GID_REGEX.test(rawInput.productId)) {
      return { ok: false, error: buildErrorResult("invalid_request", "invalid_product_id", 'op="peek" requires exact productId.') };
    }
    if (!isValidTrimmedId(rawInput.benchSessionId, 96)) {
      return { ok: false, error: buildErrorResult("invalid_request", "invalid_bench_session_id", 'op="peek" requires trimmed benchSessionId.') };
    }
    params.set("op", "peek");
    params.set("productId", rawInput.productId);
    params.set("benchSessionId", rawInput.benchSessionId);
    return { ok: true, params };
  }

  if (op === "status") {
    if (rawInput.benchSessionId !== undefined && rawInput.benchSessionId !== null) {
      return { ok: false, error: buildErrorResult("invalid_request", "unexpected_bench_session_id", 'benchSessionId is not accepted for op="status".') };
    }
    if (!isValidTrimmedId(rawInput.handoffId, 120)) {
      return { ok: false, error: buildErrorResult("invalid_request", "invalid_handoff_id", 'op="status" requires trimmed handoffId.') };
    }
    params.set("op", "status");
    params.set("handoffId", rawInput.handoffId);
    if (rawInput.packetId !== undefined && rawInput.packetId !== null) {
      if (!isValidTrimmedId(rawInput.packetId, 160)) {
        return { ok: false, error: buildErrorResult("invalid_request", "invalid_packet_id", "Optional packetId must be a trimmed string.") };
      }
      params.set("packetId", rawInput.packetId);
    }
    if (rawInput.productId !== undefined && rawInput.productId !== null) {
      if (typeof rawInput.productId !== "string" || !PRODUCT_GID_REGEX.test(rawInput.productId)) {
        return { ok: false, error: buildErrorResult("invalid_request", "invalid_product_id", "Optional productId must match gid://shopify/Product/<digits>.") };
      }
      params.set("productId", rawInput.productId);
    }
    return { ok: true, params };
  }

  return { ok: false, error: buildErrorResult("invalid_request", "invalid_op", 'op must be "status" or "peek".') };
}

async function fetchJsonGetEndpoint(endpointUrl, searchParams, serviceLabel) {
  return await fetchJsonEndpoint(`${endpointUrl}?${searchParams.toString()}`, { method: "GET", headers: { Accept: "application/json" } }, serviceLabel, REQUEST_TIMEOUT_MS);
}

async function fetchJsonPostEndpoint(endpointUrl, serializedBody, serviceLabel) {
  return await fetchJsonEndpoint(endpointUrl, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/json; charset=utf-8" }, body: serializedBody }, serviceLabel, POST_TIMEOUT_MS);
}

async function fetchJsonEndpoint(requestUrl, requestInit, serviceLabel, timeoutMs) {
  const controller = new AbortController();
  let timedOut = false;

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const response = await fetch(requestUrl, {
      ...requestInit,
      redirect: "manual",
      signal: controller.signal,
    });

    if (
      response.type === "opaqueredirect" ||
      response.redirected ||
      (response.status >= 300 && response.status < 400)
    ) {
      return buildErrorResult(
        "error",
        "authentication_redirect_blocked",
        `${serviceLabel} endpoint returned a redirect instead of authenticated JSON; redirects are not followed.`
      );
    }

    const rawText = await response.text();

    if (getUtf8ByteLength(rawText) > MAX_RESPONSE_UTF8_BYTES) {
      return buildErrorResult(
        "error",
        "response_too_large",
        "Response body exceeded the 3500 UTF-8 byte ceiling; report text was not truncated."
      );
    }

    const contentType = (response.headers.get("content-type") || "").toLowerCase();
    const isJsonContentType = contentType.includes("application/json");

    let parsed = null;
    if (rawText.trim().length > 0) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
    }

    if (
      isPlainObject(parsed) &&
      typeof parsed.ok === "boolean" &&
      typeof parsed.status === "string" &&
      parsed.status.trim().length > 0
    ) {
      return finalizeSafeOutput(parsed);
    }

    if (response.status === 401 || response.status === 403) {
      return buildErrorResult(
        "error",
        "authentication_failed",
        `${serviceLabel} endpoint rejected authentication or authorization (HTTP ${response.status}).`
      );
    }

    if (!isJsonContentType || parsed === null) {
      return buildErrorResult(
        "error",
        "non_json_response",
        `${serviceLabel} endpoint returned a non-JSON or malformed response (HTTP ${response.status}).`
      );
    }

    return buildErrorResult(
      "error",
      "invalid_backend_contract",
      `${serviceLabel} endpoint returned JSON without required ok/status fields (HTTP ${response.status}).`
    );
  } catch (err) {
    if (timedOut || (err && typeof err === "object" && err.name === "AbortError")) {
      return buildErrorResult(
        "error",
        "request_timeout",
        `${serviceLabel} request timed out after ${timeoutMs}ms.`
      );
    }
    return buildErrorResult(
      "error",
      "network_error",
      `Network or CORS failure while contacting the ${serviceLabel} endpoint.`
    );
  } finally {
    clearTimeout(timerId);
  }
}

async function fetchTelemetryGet(searchParams) {
  return await fetchJsonGetEndpoint(TELEMETRY_ENDPOINT, searchParams, "telemetry");
}

async function fetchStatusGet(searchParams) {
  return await fetchJsonGetEndpoint(STATUS_ENDPOINT, searchParams, "status");
}

async function fetchDraftHandoffGet(searchParams) {
  return await fetchJsonGetEndpoint(DRAFT_HANDOFF_ENDPOINT, searchParams, "draft_handoff");
}

async function fetchDraftHandoffPost(serializedBody) {
  return await fetchJsonPostEndpoint(DRAFT_HANDOFF_ENDPOINT, serializedBody, "draft_handoff");
}

export default async function extension() {
  shopify.tools.register("list_meta_injector_reports", async (input) => {
    const built = buildListSearchParams(input);
    if (!built.ok) return built.error;
    return await fetchTelemetryGet(built.params);
  });

  shopify.tools.register("read_meta_injector_report", async (input) => {
    const built = buildReadSearchParams(input);
    if (!built.ok) return built.error;
    return await fetchTelemetryGet(built.params);
  });

  shopify.tools.register("get_sidekick_research_request_status", async (input) => {
    const built = buildStatusSearchParams(input);
    if (!built.ok) return built.error;
    return await fetchStatusGet(built.params);
  });

  shopify.tools.register("stage_bench_v2_draft_handoff", async (input) => {
    const built = buildStageHandoffBody(input);
    if (!built.ok) return built.error;
    return await fetchDraftHandoffPost(built.serializedBody);
  });

  shopify.tools.register("get_bench_v2_draft_handoff_status", async (input) => {
    const built = buildHandoffStatusSearchParams(input);
    if (!built.ok) return built.error;
    return await fetchDraftHandoffGet(built.params);
  });
}
