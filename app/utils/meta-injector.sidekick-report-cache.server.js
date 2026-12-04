// FILE: app/utils/meta-injector.sidekick-report-cache.server.js
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import {
  MAX_CHUNK_UTF8_BYTES,
  MAX_RESPONSE_UTF8_BYTES,
  LIVE_BENCH_MODE,
  ALLOWED_READ_SECTIONS,
  ALLOWED_READ_VIEWS,
  ALLOWED_READ_SECTIONS_SET,
  ALLOWED_READ_VIEWS_SET,
  utf8ByteLength,
  isPlainObject,
  finalizeResponse,
  canonicalizeJsonValue,
  buildEnvelopeBoundedTextChunks,
  getMutableLivePinEnvelopeBounds,
  parseVerifiedLiveBenchSnapshot,
  buildIndexViewData,
  buildHeaderViewData,
  buildReviewViewData,
  resolveDrawerTarget,
  resolveFieldTarget,
  buildBoundedOrganizedViewEnvelope,
} from "./meta-injector.sidekick-report-views.server.js";

export { ALLOWED_READ_SECTIONS, ALLOWED_READ_VIEWS };

export const THEME_PREVIEW_OBSERVATION_MODE = "theme_preview_observation";
export const PREVIEW_OBSERVATION_PROVENANCE =
  "UNTRUSTED_CLIENT_DESIGN_MODE_DOM_OBSERVATION";

const CACHE_GLOBAL_KEY = "__ROCKHOUND_META_INJECTOR_SIDEKICK_REPORT_CACHE_V1__";
// Incremented to 5 so in-process module reloads (HMR) initialize isolated
// theme_preview_observation pairing/session registries cleanly alongside
// existing manual and live_bench_state stores.
const CACHE_SCHEMA_VERSION = 5;
const GEMINI_GROUNDED_RESEARCH_MODE = "gemini_grounded_research";

const TTL_MS = 30 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 2 * 60 * 1000;

const READ_PIN_IDLE_EXTENSION_MS = 3 * 60 * 1000;
const READ_PIN_MAX_LIFETIME_MS = 10 * 60 * 1000;
const MAX_PINNED_DETACHED_PER_SESSION = 2;
const MAX_PINNED_DETACHED_PER_SHOP = 4;

const MAX_REPORTS_PER_SHOP = 20;
const MAX_REPORTS_GLOBAL = 200;
const MAX_LIVE_SESSIONS_PER_SHOP = 8;
const MAX_LIVE_SESSIONS_GLOBAL = 64;
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

// Isolated Multi Tools preview observation bounds
const PREVIEW_PAIRING_TTL_MS = 3 * 60 * 1000;
const PREVIEW_PAIRING_MAX_ATTEMPTS = 5;
const PREVIEW_PAIRING_MAX_ACTIVE_PER_SHOP = 3;
const PREVIEW_PAIRING_MAX_ACTIVE_GLOBAL = 64;
const PREVIEW_PAIRING_EXCHANGE_WINDOW_MS = 60 * 1000;
const PREVIEW_PAIRING_EXCHANGE_MAX_PER_WINDOW = 15;
const PREVIEW_PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const PREVIEW_SESSION_IDLE_TTL_MS = 15 * 60 * 1000;
const PREVIEW_SESSION_HARD_TTL_MS = 30 * 60 * 1000;
const PREVIEW_OBSERVATION_STALE_SECONDS = 90;
const PREVIEW_OBSERVE_MIN_INTERVAL_MS = 400;
const MAX_PREVIEW_SESSIONS_PER_SHOP = 2;
const MAX_PREVIEW_SESSIONS_GLOBAL = 32;
const MAX_PREVIEW_OBSERVATION_UTF8_BYTES = 16 * 1024;

const MAX_FULL_TEXT_CODE_UNITS = 1024 * 1024;
const MAX_FULL_TEXT_UTF8_BYTES = 1024 * 1024;
const MAX_UI_AUDIT_UTF8_BYTES = 32 * 1024;

const MIN_LIST_LIMIT = 1;
const DEFAULT_LIST_LIMIT = 3;
const MAX_LIST_LIMIT = 5;

const PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
const BENCH_SESSION_ID_REGEX = /^[A-Za-z0-9._:-]{6,120}$/;
const PREVIEW_SESSION_ID_REGEX = /^obs_[a-f0-9]{24}$/;
const THEME_ID_REGEX = /^\d{1,32}$/;

const CREDENTIAL_PATTERNS = [
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/i,
  /\bshpat_[a-fA-F0-9]{32,}\b/,
  /\bshpca_[a-fA-F0-9]{32,}\b/,
  /\bshpss_[a-fA-F0-9]{32,}\b/,
  /\bshpua_[a-fA-F0-9]{32,}\b/,
  /\bshprt_[a-fA-F0-9]{32,}\b/,
  /\bgh[pousr]_[A-Za-z0-9_]{36,}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/i,
  /\b(?:access_token|refresh_token|client_secret|private_key|api_key|authorization)\b\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{16,}/i,
];

const FORBIDDEN_AUDIT_KEY_REGEX =
  /^(?:authorization|cookie|set-cookie|session|session_id|sessionid|access_token|accesstoken|refresh_token|refreshtoken|client_secret|clientsecret|private_key|privatekey|api_key|apikey|secret|password|token)$/i;

// Defensible upper bound for storedAt / expiresAt ISO strings produced via
// `new Date(ms).toISOString()` on deduplicated grounded research TTL refreshes
// (standard 24-char "YYYY-MM-DDTHH:mm:ss.sssZ" or 27-char extended-year ISO).
const MAX_DATE_TO_ISO_STRING_BOUND = "+999999-12-31T23:59:59.999Z";
const MAX_OBSERVATION_AGE_SECONDS_BOUND = 9999999;

function getCacheState() {
  const existing = globalThis[CACHE_GLOBAL_KEY];
  if (
    existing &&
    typeof existing === "object" &&
    existing.version === CACHE_SCHEMA_VERSION &&
    existing.recordsById instanceof Map &&
    existing.recordMetaById instanceof Map &&
    existing.shopIndex instanceof Map &&
    existing.liveSessionsByKey instanceof Map &&
    existing.shopLiveSessions instanceof Map &&
    existing.previewPairingsByKey instanceof Map &&
    existing.shopPreviewPairings instanceof Map &&
    existing.previewExchangeWindowsByShop instanceof Map &&
    existing.previewSessionsByKey instanceof Map &&
    existing.shopPreviewSessions instanceof Map &&
    existing.shopStats instanceof Map &&
    typeof existing.totalBytes === "number"
  ) {
    return existing;
  }

  const initialized = {
    version: CACHE_SCHEMA_VERSION,
    createdAtMs: Date.now(),
    totalBytes: 0,
    totalStoredCount: 0,
    totalEvictedCount: 0,
    recordsById: new Map(),
    recordMetaById: new Map(),
    shopIndex: new Map(),
    liveSessionsByKey: new Map(),
    shopLiveSessions: new Map(),
    previewPairingsByKey: new Map(),
    shopPreviewPairings: new Map(),
    previewExchangeWindowsByShop: new Map(),
    previewSessionsByKey: new Map(),
    shopPreviewSessions: new Map(),
    shopStats: new Map(),
  };

  Object.defineProperty(globalThis, CACHE_GLOBAL_KEY, {
    value: initialized,
    writable: false,
    enumerable: false,
    configurable: true,
  });

  return initialized;
}

function getShopStats(state, shop) {
  let stats = state.shopStats.get(shop);
  if (!stats) {
    stats = {
      storedCount: 0,
      expiredCount: 0,
      evictedCount: 0,
      lastCapturedAtMs: null,
      liveSyncCount: 0,
      liveClearedCount: 0,
      liveExpiredCount: 0,
      previewSyncCount: 0,
      previewRevokedCount: 0,
      previewExpiredCount: 0,
    };
    state.shopStats.set(shop, stats);
  }
  return stats;
}

function createInitialRecordMeta() {
  return {
    isSuperseded: false,
    supersededAt: null,
    supersededReason: null,
    supersededByRevision: null,
    pinnedAtMs: null,
    pinHardExpiresAtMs: null,
    pinIdleExpiresAtMs: null,
  };
}

function getOrCreateRecordMeta(state, reportId) {
  let meta = state.recordMetaById.get(reportId);
  if (!meta) {
    meta = createInitialRecordMeta();
    state.recordMetaById.set(reportId, meta);
  }
  return meta;
}

function getEffectivePinExpiresAtMs(meta) {
  if (
    !meta ||
    typeof meta.pinnedAtMs !== "number" ||
    typeof meta.pinIdleExpiresAtMs !== "number" ||
    typeof meta.pinHardExpiresAtMs !== "number"
  ) {
    return null;
  }
  return Math.min(meta.pinIdleExpiresAtMs, meta.pinHardExpiresAtMs);
}

function hasActiveReadPin(meta, nowMs) {
  const effectivePinExp = getEffectivePinExpiresAtMs(meta);
  if (effectivePinExp === null) {
    return false;
  }
  return nowMs < effectivePinExp;
}

function isRecordSuperseded(state, record) {
  if (!record) {
    return false;
  }
  const meta = state.recordMetaById.get(record.reportId);
  return Boolean(meta && meta.isSuperseded === true);
}

function activateOrRenewLiveReadPin(state, record, section, chunkIndex, nowMs) {
  if (!record || !record.isLiveBenchState) {
    return null;
  }
  const meta = getOrCreateRecordMeta(state, record.reportId);

  if (hasActiveReadPin(meta, nowMs)) {
    meta.pinIdleExpiresAtMs = Math.min(
      nowMs + READ_PIN_IDLE_EXTENSION_MS,
      meta.pinHardExpiresAtMs
    );
    return meta;
  }

  // Expired pins are never revived; a new pin can only start on an active (non-superseded)
  // report within its base 30-minute TTL when reading section="report" at chunkIndex=0
  // (including valid organized views at chunkIndex=0).
  if (
    meta.pinnedAtMs === null &&
    !meta.isSuperseded &&
    nowMs < record.expiresAtMs &&
    section === "report" &&
    chunkIndex === 0
  ) {
    meta.pinnedAtMs = nowMs;
    meta.pinHardExpiresAtMs = nowMs + READ_PIN_MAX_LIFETIME_MS;
    meta.pinIdleExpiresAtMs = Math.min(
      nowMs + READ_PIN_IDLE_EXTENSION_MS,
      meta.pinHardExpiresAtMs
    );
  }

  return meta;
}

function compareDetachedPinnedOldestFirst(state, a, b) {
  const metaA = state.recordMetaById.get(a.reportId);
  const metaB = state.recordMetaById.get(b.reportId);
  const pinA = typeof metaA?.pinnedAtMs === "number" ? metaA.pinnedAtMs : a.storedAtMs;
  const pinB = typeof metaB?.pinnedAtMs === "number" ? metaB.pinnedAtMs : b.storedAtMs;
  if (pinA !== pinB) {
    return pinA - pinB;
  }
  return compareOldestFirst(a, b);
}

function enforceDetachedPinCaps(state, shop, benchSessionId, nowMs) {
  const shopSet = state.shopIndex.get(shop);
  if (!shopSet || shopSet.size === 0) {
    return;
  }

  const sessionDetached = [];
  for (const id of shopSet) {
    const rec = state.recordsById.get(id);
    if (!rec || !rec.isLiveBenchState) {
      continue;
    }
    const meta = state.recordMetaById.get(id);
    if (!meta || !meta.isSuperseded) {
      continue;
    }
    if (!hasActiveReadPin(meta, nowMs)) {
      removeRecordFromState(state, rec, "expired");
      continue;
    }
    if (benchSessionId && rec.benchSessionId === benchSessionId) {
      sessionDetached.push(rec);
    }
  }

  if (sessionDetached.length > MAX_PINNED_DETACHED_PER_SESSION) {
    sessionDetached.sort((a, b) => compareDetachedPinnedOldestFirst(state, a, b));
    const removeCount = sessionDetached.length - MAX_PINNED_DETACHED_PER_SESSION;
    for (let i = 0; i < removeCount && i < sessionDetached.length; i += 1) {
      removeRecordFromState(state, sessionDetached[i], "evicted");
    }
  }

  const remainingShopSet = state.shopIndex.get(shop);
  if (!remainingShopSet || remainingShopSet.size === 0) {
    return;
  }

  const shopDetached = [];
  for (const id of remainingShopSet) {
    const rec = state.recordsById.get(id);
    if (!rec || !rec.isLiveBenchState) {
      continue;
    }
    const meta = state.recordMetaById.get(id);
    if (meta && meta.isSuperseded && hasActiveReadPin(meta, nowMs)) {
      shopDetached.push(rec);
    }
  }

  if (shopDetached.length > MAX_PINNED_DETACHED_PER_SHOP) {
    shopDetached.sort((a, b) => compareDetachedPinnedOldestFirst(state, a, b));
    const removeCount = shopDetached.length - MAX_PINNED_DETACHED_PER_SHOP;
    for (let i = 0; i < removeCount && i < shopDetached.length; i += 1) {
      removeRecordFromState(state, shopDetached[i], "evicted");
    }
  }
}

function detachOrRemoveLiveRecord(
  state,
  record,
  reason,
  nowMs,
  supersededByRevision = null
) {
  if (!record || !state.recordsById.has(record.reportId)) {
    return;
  }
  const meta = state.recordMetaById.get(record.reportId);
  if (record.isLiveBenchState && hasActiveReadPin(meta, nowMs)) {
    meta.isSuperseded = true;
    meta.supersededAt = new Date(nowMs).toISOString();
    meta.supersededReason = reason;
    meta.supersededByRevision =
      typeof supersededByRevision === "number" &&
      Number.isSafeInteger(supersededByRevision)
        ? supersededByRevision
        : null;
    enforceDetachedPinCaps(state, record.shop, record.benchSessionId, nowMs);
    return;
  }
  removeRecordFromState(state, record, reason);
}

function validateShop(shop) {
  if (typeof shop !== "string") {
    return { ok: false, message: "A nonempty shop string is required." };
  }
  const normalized = shop.trim().toLowerCase();
  if (!normalized || normalized.length > 255 || /\s/.test(normalized)) {
    return { ok: false, message: "A valid nonempty shop identifier is required." };
  }
  if (containsRecognizableCredentials(normalized)) {
    return { ok: false, message: "Invalid shop identifier." };
  }
  return { ok: true, shop: normalized };
}

function containsRecognizableCredentials(text) {
  if (typeof text !== "string" || text.length === 0) {
    return false;
  }
  for (let i = 0; i < CREDENTIAL_PATTERNS.length; i += 1) {
    if (CREDENTIAL_PATTERNS[i].test(text)) {
      return true;
    }
  }
  return false;
}

function inspectAuditValue(value, depth = 0) {
  if (depth > 24) {
    return { ok: false, reason: "uiAudit exceeds maximum nesting depth." };
  }
  if (value === null) {
    return { ok: true };
  }
  const valueType = typeof value;
  if (valueType === "boolean") {
    return { ok: true };
  }
  if (valueType === "number") {
    if (!Number.isFinite(value)) {
      return { ok: false, reason: "uiAudit contains non-finite numbers." };
    }
    return { ok: true };
  }
  if (valueType === "string") {
    if (containsRecognizableCredentials(value)) {
      return {
        ok: false,
        reason: "uiAudit contains recognizable credential or private-key material.",
      };
    }
    return { ok: true };
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const check = inspectAuditValue(value[i], depth + 1);
      if (!check.ok) {
        return check;
      }
    }
    return { ok: true };
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i];
      if (FORBIDDEN_AUDIT_KEY_REGEX.test(key) || containsRecognizableCredentials(key)) {
        return {
          ok: false,
          reason: "uiAudit contains forbidden credential, session, or token properties.",
        };
      }
      const check = inspectAuditValue(value[key], depth + 1);
      if (!check.ok) {
        return check;
      }
    }
    return { ok: true };
  }
  return { ok: false, reason: "uiAudit must contain only strict JSON types." };
}

/**
- Validates and canonicalizes `uiAudit` without splitting chunks prematurely
- before the record's actual read-envelope metadata is known.
 */
function normalizeUiAudit(uiAudit) {
  if (uiAudit === null || uiAudit === undefined) {
    return {
      ok: true,
      state: "not_measured",
      canonicalJson: null,
      utf8Bytes: 0,
    };
  }

  let parsed = null;
  if (typeof uiAudit === "string") {
    const trimmed = uiAudit.trim();
    if (!trimmed) {
      return {
        ok: false,
        code: "invalid_ui_audit",
        message: "uiAudit string cannot be empty when provided; pass null if not_measured.",
      };
    }
    if (utf8ByteLength(uiAudit) > MAX_UI_AUDIT_UTF8_BYTES) {
      return {
        ok: false,
        code: "ui_audit_too_large",
        message: "uiAudit exceeds maximum 32 KiB UTF-8 size.",
      };
    }
    try {
      parsed = JSON.parse(uiAudit);
    } catch {
      return {
        ok: false,
        code: "invalid_ui_audit",
        message: "uiAudit string is not valid JSON.",
      };
    }
  } else if (isPlainObject(uiAudit) || Array.isArray(uiAudit)) {
    try {
      const rawSerialized = JSON.stringify(uiAudit);
      if (typeof rawSerialized !== "string") {
        return {
          ok: false,
          code: "invalid_ui_audit",
          message: "uiAudit could not be serialized to JSON.",
        };
      }
      if (utf8ByteLength(rawSerialized) > MAX_UI_AUDIT_UTF8_BYTES) {
        return {
          ok: false,
          code: "ui_audit_too_large",
          message: "uiAudit exceeds maximum 32 KiB UTF-8 size.",
        };
      }
      parsed = JSON.parse(rawSerialized);
    } catch {
      return {
        ok: false,
        code: "invalid_ui_audit",
        message: "uiAudit is not valid JSON-serializable content.",
      };
    }
  } else {
    return {
      ok: false,
      code: "invalid_ui_audit",
      message: "uiAudit must be a JSON object, JSON array, valid JSON string, or null.",
    };
  }

  if (parsed === null || typeof parsed !== "object") {
    return {
      ok: false,
      code: "invalid_ui_audit",
      message: "uiAudit root must be a JSON object or array representing measured UI state.",
    };
  }

  const inspection = inspectAuditValue(parsed, 0);
  if (!inspection.ok) {
    return {
      ok: false,
      code: "invalid_ui_audit",
      message: inspection.reason,
    };
  }

  const canonicalObj = canonicalizeJsonValue(parsed);
  const canonicalJson = JSON.stringify(canonicalObj);
  const utf8Bytes = utf8ByteLength(canonicalJson);

  if (utf8Bytes > MAX_UI_AUDIT_UTF8_BYTES) {
    return {
      ok: false,
      code: "ui_audit_too_large",
      message: "uiAudit exceeds maximum 32 KiB UTF-8 size.",
    };
  }

  return {
    ok: true,
    state: "measured",
    canonicalJson,
    utf8Bytes,
  };
}

function computePreviewObservationAgeSeconds(record, nowMs) {
  const refMs =
    typeof record?.capturedAtMs === "number" && Number.isFinite(record.capturedAtMs)
      ? record.capturedAtMs
      : record?.storedAtMs || nowMs;
  return Math.max(0, Math.floor((nowMs - refMs) / 1000));
}

/**
- Computes precomputed `reportChunks` and `uiAuditChunks` (plus `not_measured`
- `ui_audit` envelope fit and `op=list` single-record metadata fit) against the
- COMPLETE actual JSON read/list response envelopes for this exact record,
- incorporating defensible upper bounds on mutable read-pin/supersession fields
- (for `live_bench_state`), TTL refresh timestamps (for `gemini_grounded_research`),
- and dynamic observation age/staleness fields (for `theme_preview_observation`).
 */
function planVerifiedRecordChunksAndEnvelopes({
  reportId,
  productId,
  productTitle,
  mode,
  sectionKey,
  sectionLabel,
  runIdentity,
  runTimestamp,
  capturedAt,
  storedAt,
  expiresAt,
  limitUsed,
  clipboardPartCount,
  activePartIndex,
  fullText,
  reportUtf8Bytes,
  uiAuditState,
  uiAuditCanonicalJson,
  uiAuditUtf8Bytes,
  isLiveBenchState,
  isPreviewObservation = false,
  benchSessionId = null,
  benchRevision = null,
  selectionState = null,
  clientStateChangedAt = null,
  baselineLoadedAt = null,
  baselineSource = null,
  workingState = null,
  observationSessionId = null,
  previewRevision = null,
  boundThemeId = null,
  provenance = null,
}) {
  const isGroundedResearch = mode === GEMINI_GROUNDED_RESEARCH_MODE;
  const mutablePinBounds = isLiveBenchState
    ? getMutableLivePinEnvelopeBounds()
    : null;

  const storedAtBound = isGroundedResearch
    ? storedAt && storedAt.length > MAX_DATE_TO_ISO_STRING_BOUND.length
      ? storedAt
      : MAX_DATE_TO_ISO_STRING_BOUND
    : storedAt;
  const expiresAtBound = isGroundedResearch
    ? expiresAt && expiresAt.length > MAX_DATE_TO_ISO_STRING_BOUND.length
      ? expiresAt
      : MAX_DATE_TO_ISO_STRING_BOUND
    : expiresAt;

  const liveReadBoundsSpread = isLiveBenchState
    ? {
        benchSessionId,
        benchRevision,
        selectionState,
        clientStateChangedAt: clientStateChangedAt ?? capturedAt,
        baselineLoadedAt,
        serverReceivedAt: storedAt,
        baselineSource,
        workingState,
        isHistoricalSuperseded: mutablePinBounds.isHistoricalSuperseded,
        supersededByRevision: mutablePinBounds.supersededByRevision,
        pinExpiresAt: mutablePinBounds.pinExpiresAt,
      }
    : {};

  const previewReadBoundsSpread = isPreviewObservation
    ? {
        observationSessionId,
        previewRevision,
        boundThemeId,
        provenance: provenance || PREVIEW_OBSERVATION_PROVENANCE,
        isSavedThemeState: false,
        observedAt: capturedAt,
        serverReceivedAt: storedAt,
        observationAgeSeconds: MAX_OBSERVATION_AGE_SECONDS_BOUND,
        isStale: false,
      }
    : {};

  // 1. Plan `section="report", view="chunk"` chunks against complete read envelope
  const reportChunkPlan = buildEnvelopeBoundedTextChunks({
    text: fullText,
    maxResponseUtf8Bytes: MAX_RESPONSE_UTF8_BYTES,
    maxRawChunkUtf8Bytes: MAX_CHUNK_UTF8_BYTES,
    preserveEmptyStringChunk: false,
    buildProbeEnvelope: (counters) => ({
      ok: true,
      status: "ok",
      reportId,
      productId,
      productTitle,
      mode,
      sectionKey,
      sectionLabel,
      section: "report",
      uiAuditState,
      capturedAt,
      storedAt: storedAtBound,
      expiresAt: expiresAtBound,
      runIdentity,
      runTimestamp,
      ...liveReadBoundsSpread,
      ...previewReadBoundsSpread,
      limitUsed,
      clipboardPartCount,
      activePartIndex,
      chunkIndex: counters.chunkIndex,
      chunkCount: counters.chunkCount,
      chunkUtf8Bytes: counters.chunkUtf8Bytes,
      totalUtf8Bytes: counters.totalUtf8Bytes,
      hasMoreChunks: counters.hasMoreChunks,
      nextChunkIndex: counters.nextChunkIndex,
      text: "",
    }),
  });

  if (!reportChunkPlan.ok) {
    return {
      ok: false,
      status:
        reportChunkPlan.code === "chunk_integrity_failure" ||
        reportChunkPlan.code === "serialization_failure"
          ? "error"
          : "invalid_request",
      code: reportChunkPlan.code || "metadata_exceeds_response_ceiling",
      message:
        reportChunkPlan.message ||
        "Report metadata leaves insufficient room within the 3500 UTF-8 byte response ceiling.",
    };
  }

  const reportChunks = reportChunkPlan.chunks;
  if (reportChunks.join("") !== fullText) {
    return {
      ok: false,
      status: "error",
      code: "chunk_integrity_failure",
      message: "Failed lossless UTF-8 code-point chunk verification.",
    };
  }

  // 2. Plan `section="ui_audit"` chunks (or verify `not_measured` response envelope <= 3500 bytes)
  let uiAuditChunks = Object.freeze([]);
  if (uiAuditState === "measured" && typeof uiAuditCanonicalJson === "string") {
    const auditChunkPlan = buildEnvelopeBoundedTextChunks({
      text: uiAuditCanonicalJson,
      maxResponseUtf8Bytes: MAX_RESPONSE_UTF8_BYTES,
      maxRawChunkUtf8Bytes: MAX_CHUNK_UTF8_BYTES,
      preserveEmptyStringChunk: false,
      buildProbeEnvelope: (counters) => ({
        ok: true,
        status: "ok",
        reportId,
        productId,
        productTitle,
        mode,
        section: "ui_audit",
        uiAuditState: "measured",
        capturedAt,
        storedAt: storedAtBound,
        expiresAt: expiresAtBound,
        runIdentity,
        runTimestamp,
        ...liveReadBoundsSpread,
        ...previewReadBoundsSpread,
        chunkIndex: counters.chunkIndex,
        chunkCount: counters.chunkCount,
        chunkUtf8Bytes: counters.chunkUtf8Bytes,
        totalUtf8Bytes: counters.totalUtf8Bytes,
        hasMoreChunks: counters.hasMoreChunks,
        nextChunkIndex: counters.nextChunkIndex,
        text: "",
      }),
    });

    if (!auditChunkPlan.ok) {
      return {
        ok: false,
        status:
          auditChunkPlan.code === "chunk_integrity_failure" ||
          auditChunkPlan.code === "serialization_failure"
            ? "error"
            : "invalid_request",
        code:
          auditChunkPlan.code === "chunk_integrity_failure"
            ? "audit_chunk_integrity_failure"
            : auditChunkPlan.code || "metadata_exceeds_response_ceiling",
        message:
          auditChunkPlan.message ||
          "UI audit metadata leaves insufficient room within the 3500 UTF-8 byte response ceiling.",
      };
    }

    uiAuditChunks = auditChunkPlan.chunks;
    if (uiAuditChunks.join("") !== uiAuditCanonicalJson) {
      return {
        ok: false,
        status: "error",
        code: "audit_chunk_integrity_failure",
        message: "Failed lossless UTF-8 code-point chunk verification for uiAudit.",
      };
    }
  } else {
    const notMeasuredEnvelope = {
      ok: true,
      status: "not_measured",
      reportId,
      productId,
      mode,
      section: "ui_audit",
      uiAuditState: "not_measured",
      capturedAt,
      storedAt: storedAtBound,
      expiresAt: expiresAtBound,
      runIdentity,
      runTimestamp,
      ...liveReadBoundsSpread,
      ...previewReadBoundsSpread,
      chunkIndex: 0,
      chunkCount: 0,
      hasMoreChunks: false,
      nextChunkIndex: null,
      text: null,
      message: "UI state was not_measured for this captured report.",
    };
    if (utf8ByteLength(JSON.stringify(notMeasuredEnvelope)) > MAX_RESPONSE_UTF8_BYTES) {
      return {
        ok: false,
        status: "invalid_request",
        code: "metadata_exceeds_response_ceiling",
        message:
          "Packet metadata exceeds the 3500 UTF-8 byte response ceiling on ui_audit reads.",
      };
    }
  }

  // 3. Verify that both the POST `stored` acknowledgment response and a single-item
  // `op=list` page fit within 3500 UTF-8 bytes BEFORE mutating cache state.
  const candidateRecordForMeta = {
    reportId,
    productId,
    productTitle,
    mode,
    sectionKey,
    sectionLabel,
    runIdentity,
    runTimestamp,
    capturedAt,
    capturedAtMs: Date.parse(capturedAt) || Date.now(),
    clientStateChangedAt,
    storedAt: storedAtBound,
    storedAtMs: Date.now(),
    expiresAt: expiresAtBound,
    limitUsed,
    clipboardPartCount,
    activePartIndex,
    reportUtf8Bytes,
    reportChunks,
    uiAuditState,
    uiAuditUtf8Bytes,
    uiAuditChunks,
    isLiveBenchState,
    isPreviewObservation,
    benchSessionId,
    benchRevision,
    selectionState,
    baselineLoadedAt,
    baselineSource,
    workingState,
    observationSessionId,
    previewRevision,
    boundThemeId,
    provenance: provenance || PREVIEW_OBSERVATION_PROVENANCE,
  };

  const formattedMeta = formatRecordMetadata(
    candidateRecordForMeta,
    isPreviewObservation ? Date.now() + MAX_OBSERVATION_AGE_SECONDS_BOUND * 1000 : Date.now()
  );
  const storeAckProbe = {
    ok: true,
    status: "stored",
    deduplicated: false,
    report: formattedMeta,
  };
  const singleItemListProbe = {
    ok: true,
    status: "ok",
    reports: [formattedMeta],
    pagination: {
      requestedLimit: MAX_LIST_LIMIT,
      returnedCount: 1,
      totalMatching:
        MAX_REPORTS_GLOBAL + MAX_LIVE_SESSIONS_GLOBAL + MAX_PREVIEW_SESSIONS_GLOBAL,
      hasNextPage: false,
      nextAfterReportId: reportId,
    },
  };

  if (
    utf8ByteLength(JSON.stringify(storeAckProbe)) > MAX_RESPONSE_UTF8_BYTES ||
    utf8ByteLength(JSON.stringify(singleItemListProbe)) > MAX_RESPONSE_UTF8_BYTES
  ) {
    return {
      ok: false,
      status: "invalid_request",
      code: "metadata_exceeds_response_ceiling",
      message:
        "Single report metadata entry exceeds the 3500 UTF-8 byte response limit.",
    };
  }

  return {
    ok: true,
    reportChunks,
    uiAuditChunks,
  };
}

function parseStrictIsoTimestamp(value) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const isoPattern =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!isoPattern.test(trimmed)) {
    return null;
  }
  const parsedMs = Date.parse(trimmed);
  if (!Number.isFinite(parsedMs)) {
    return null;
  }
  return { raw: trimmed, ms: parsedMs };
}

function sanitizeOptionalShortString(value, maxCodeUnits = 300) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value !== "string") {
    return null;
  }
  if (value.length > maxCodeUnits) {
    return null;
  }
  if (containsRecognizableCredentials(value)) {
    return { rejected: true };
  }
  return value;
}

function sanitizeOptionalNumber(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return null;
}

function sanitizePartsMetadata(parts, activePartIndex) {
  if (!Array.isArray(parts)) {
    return {
      ok: true,
      partCount: 0,
      activePartIndex: sanitizeOptionalNumber(activePartIndex),
      partsMeta: Object.freeze([]),
    };
  }

  if (parts.length > 256) {
    return {
      ok: false,
      code: "invalid_packet",
      message: "packet.parts exceeds maximum allowed part count.",
    };
  }

  const partsMeta = [];
  for (let i = 0; i < parts.length; i += 1) {
    const item = parts[i];
    if (!item || typeof item !== "object") {
      continue;
    }
    const labelCheck = sanitizeOptionalShortString(item.label, 200);
    if (labelCheck && typeof labelCheck === "object" && labelCheck.rejected) {
      return {
        ok: false,
        code: "credential_material_rejected",
        message: "Packet part metadata contains recognizable credential material.",
      };
    }
    if (typeof item.text === "string" && containsRecognizableCredentials(item.text)) {
      return {
        ok: false,
        code: "credential_material_rejected",
        message: "Packet part text contains recognizable credential material.",
      };
    }
    partsMeta.push(
      Object.freeze({
        index: sanitizeOptionalNumber(item.index),
        partNumber: sanitizeOptionalNumber(item.partNumber),
        totalParts: sanitizeOptionalNumber(item.totalParts),
        label: typeof labelCheck === "string" ? labelCheck : null,
        charCount:
          sanitizeOptionalNumber(item.charCount) ??
          (typeof item.text === "string" ? item.text.length : null),
      })
    );
  }

  return {
    ok: true,
    partCount: partsMeta.length,
    activePartIndex: sanitizeOptionalNumber(activePartIndex),
    partsMeta: Object.freeze(partsMeta),
  };
}

function computeReportId({
  shop,
  productId,
  mode,
  sectionKey,
  sectionLabel,
  productTitle,
  runIdentity,
  runTimestamp,
  capturedAt,
  limitUsed,
  fullText,
  uiAuditState,
  uiAuditCanonicalJson,
  benchSessionId = null,
  benchRevision = null,
  selectionState = null,
  baselineLoadedAt = null,
  observationSessionId = null,
  previewRevision = null,
}) {
  const hash = createHash("sha256");
  const updateField = (tag, val) => {
    const str = val === null || val === undefined ? "" : String(val);
    hash.update(`${tag}:${utf8ByteLength(str)}:${str}\n`, "utf8");
  };

  updateField("shop", shop);
  updateField("productId", productId);
  updateField("mode", mode);
  updateField("sectionKey", sectionKey);
  updateField("sectionLabel", sectionLabel);
  updateField("productTitle", productTitle);
  updateField("runIdentity", runIdentity);
  updateField("runTimestamp", runTimestamp);
  updateField("capturedAt", capturedAt);
  updateField("limitUsed", limitUsed);
  updateField("fullText", fullText);
  updateField("uiAuditState", uiAuditState);
  updateField("uiAuditJson", uiAuditCanonicalJson);

  if (mode === LIVE_BENCH_MODE) {
    updateField("benchSessionId", benchSessionId);
    updateField("benchRevision", benchRevision);
    updateField("selectionState", selectionState);
    updateField("baselineLoadedAt", baselineLoadedAt);
  } else if (mode === THEME_PREVIEW_OBSERVATION_MODE) {
    updateField("observationSessionId", observationSessionId);
    updateField("previewRevision", previewRevision);
  }

  return `srep_${hash.digest("hex")}`;
}

function buildLiveSessionCompositeKey(shop, benchSessionId) {
  return `${shop}::${benchSessionId}`;
}

function buildPreviewSessionCompositeKey(shop, observationSessionId) {
  return `${shop}::${observationSessionId}`;
}

function buildPreviewPairingCompositeKey(shop, codeHashHex) {
  return `${shop}::${codeHashHex}`;
}

function sha256Hex(value) {
  return createHash("sha256").update(String(value), "utf8").digest("hex");
}

function timingSafeHexEqual(hexA, hexB) {
  if (typeof hexA !== "string" || typeof hexB !== "string") {
    return false;
  }
  const bufA = Buffer.from(hexA, "utf8");
  const bufB = Buffer.from(hexB, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

function removeRecordFromState(state, record, reason = "evicted") {
  if (!record || !state.recordsById.has(record.reportId)) {
    state.recordMetaById.delete(record?.reportId);
    return;
  }

  state.recordsById.delete(record.reportId);
  state.recordMetaById.delete(record.reportId);
  state.totalBytes = Math.max(0, state.totalBytes - record.estimatedBytes);

  const shopSet = state.shopIndex.get(record.shop);
  if (shopSet) {
    shopSet.delete(record.reportId);
    if (shopSet.size === 0) {
      state.shopIndex.delete(record.shop);
    }
  }

  const stats = getShopStats(state, record.shop);
  if (reason === "expired") {
    stats.expiredCount += 1;
  } else if (
    reason === "replaced_live" ||
    reason === "cleared_live" ||
    reason === "replaced_preview" ||
    reason === "revoked_preview"
  ) {
    // In-place session update or explicit revoke/deselection; not an eviction
  } else {
    stats.evictedCount += 1;
    state.totalEvictedCount += 1;
  }
}

function removeLiveSessionSlot(state, sessionEntry, reason = "expired", nowMs = Date.now()) {
  if (!sessionEntry) {
    return;
  }
  const compositeKey = buildLiveSessionCompositeKey(
    sessionEntry.shop,
    sessionEntry.benchSessionId
  );

  if (sessionEntry.activeReportId) {
    const activeRecord = state.recordsById.get(sessionEntry.activeReportId);
    if (activeRecord) {
      if (reason === "expired") {
        detachOrRemoveLiveRecord(state, activeRecord, "expired", nowMs, null);
      } else {
        removeRecordFromState(state, activeRecord, "evicted");
      }
    }
  }

  if (state.liveSessionsByKey.has(compositeKey)) {
    state.liveSessionsByKey.delete(compositeKey);
    state.totalBytes = Math.max(0, state.totalBytes - (sessionEntry.slotOverheadBytes || 0));
  }

  const shopSessionSet = state.shopLiveSessions.get(sessionEntry.shop);
  if (shopSessionSet) {
    shopSessionSet.delete(sessionEntry.benchSessionId);
    if (shopSessionSet.size === 0) {
      state.shopLiveSessions.delete(sessionEntry.shop);
    }
  }

  const stats = getShopStats(state, sessionEntry.shop);
  if (reason === "expired") {
    stats.liveExpiredCount += 1;
  }
}

function removePreviewPairingEntry(state, pairingEntry) {
  if (!pairingEntry) {
    return;
  }
  const compositeKey = buildPreviewPairingCompositeKey(
    pairingEntry.shop,
    pairingEntry.codeHashHex
  );
  state.previewPairingsByKey.delete(compositeKey);

  const shopSet = state.shopPreviewPairings.get(pairingEntry.shop);
  if (shopSet) {
    shopSet.delete(compositeKey);
    if (shopSet.size === 0) {
      state.shopPreviewPairings.delete(pairingEntry.shop);
    }
  }
}

function removePreviewSessionSlot(state, sessionEntry, reason = "expired") {
  if (!sessionEntry) {
    return;
  }
  const compositeKey = buildPreviewSessionCompositeKey(
    sessionEntry.shop,
    sessionEntry.observationSessionId
  );

  if (sessionEntry.activeReportId) {
    const activeRecord = state.recordsById.get(sessionEntry.activeReportId);
    if (activeRecord) {
      removeRecordFromState(
        state,
        activeRecord,
        reason === "revoked" ? "revoked_preview" : reason
      );
    }
  }

  if (state.previewSessionsByKey.has(compositeKey)) {
    state.previewSessionsByKey.delete(compositeKey);
    state.totalBytes = Math.max(0, state.totalBytes - (sessionEntry.slotOverheadBytes || 0));
  }

  const shopSet = state.shopPreviewSessions.get(sessionEntry.shop);
  if (shopSet) {
    shopSet.delete(sessionEntry.observationSessionId);
    if (shopSet.size === 0) {
      state.shopPreviewSessions.delete(sessionEntry.shop);
    }
  }

  const stats = getShopStats(state, sessionEntry.shop);
  if (reason === "expired") {
    stats.previewExpiredCount += 1;
  } else if (reason === "revoked") {
    stats.previewRevokedCount += 1;
  }
}

function purgeExpiredPreviewRegistries(state, nowMs) {
  for (const pairing of state.previewPairingsByKey.values()) {
    if (
      pairing.used ||
      pairing.expiresAtMs <= nowMs ||
      pairing.failedAttempts >= PREVIEW_PAIRING_MAX_ATTEMPTS
    ) {
      removePreviewPairingEntry(state, pairing);
    }
  }

  for (const [shopKey, windowEntry] of state.previewExchangeWindowsByShop.entries()) {
    if (!windowEntry || windowEntry.windowResetAtMs <= nowMs) {
      state.previewExchangeWindowsByShop.delete(shopKey);
    }
  }

  for (const sessionEntry of state.previewSessionsByKey.values()) {
    const effectiveExpMs = Math.min(
      sessionEntry.idleExpiresAtMs,
      sessionEntry.hardExpiresAtMs
    );
    if (effectiveExpMs <= nowMs) {
      removePreviewSessionSlot(state, sessionEntry, "expired");
    }
  }
}

function purgeExpiredRecords(state, nowMs) {
  purgeExpiredPreviewRegistries(state, nowMs);

  for (const sessionEntry of state.liveSessionsByKey.values()) {
    if (sessionEntry.expiresAtMs <= nowMs) {
      removeLiveSessionSlot(state, sessionEntry, "expired", nowMs);
    }
  }

  for (const record of state.recordsById.values()) {
    const meta = state.recordMetaById.get(record.reportId);
    const pinActive = record.isLiveBenchState && hasActiveReadPin(meta, nowMs);

    if (meta && meta.isSuperseded) {
      if (!pinActive) {
        removeRecordFromState(state, record, "expired");
      }
      continue;
    }

    if (record.expiresAtMs <= nowMs) {
      if (record.isLiveBenchState && record.benchSessionId) {
        const compositeKey = buildLiveSessionCompositeKey(record.shop, record.benchSessionId);
        const sessionEntry = state.liveSessionsByKey.get(compositeKey);
        if (sessionEntry && sessionEntry.activeReportId === record.reportId) {
          removeLiveSessionSlot(state, sessionEntry, "expired", nowMs);
          continue;
        }
      }
      if (record.isPreviewObservation && record.observationSessionId) {
        const compositeKey = buildPreviewSessionCompositeKey(
          record.shop,
          record.observationSessionId
        );
        const sessionEntry = state.previewSessionsByKey.get(compositeKey);
        if (sessionEntry && sessionEntry.activeReportId === record.reportId) {
          removePreviewSessionSlot(state, sessionEntry, "expired");
          continue;
        }
      }
      if (pinActive) {
        meta.isSuperseded = true;
        meta.supersededAt = new Date(nowMs).toISOString();
        meta.supersededReason = "expired";
        meta.supersededByRevision = null;
        enforceDetachedPinCaps(state, record.shop, record.benchSessionId, nowMs);
        continue;
      }
      removeRecordFromState(state, record, "expired");
    }
  }
}

function compareOldestFirst(a, b) {
  if (a.capturedAtMs !== b.capturedAtMs) {
    return a.capturedAtMs - b.capturedAtMs;
  }
  if (a.storedAtMs !== b.storedAtMs) {
    return a.storedAtMs - b.storedAtMs;
  }
  return a.reportId.localeCompare(b.reportId);
}

function compareNewestFirst(a, b) {
  if (a.capturedAtMs !== b.capturedAtMs) {
    return b.capturedAtMs - a.capturedAtMs;
  }
  if (a.storedAtMs !== b.storedAtMs) {
    return b.storedAtMs - a.storedAtMs;
  }
  return a.reportId.localeCompare(b.reportId);
}

function compareLiveSessionsOldestFirst(a, b) {
  if (a.updatedAtMs !== b.updatedAtMs) {
    return a.updatedAtMs - b.updatedAtMs;
  }
  return a.benchSessionId.localeCompare(b.benchSessionId);
}

function compareLiveSessionsNewestFirst(a, b) {
  if (a.updatedAtMs !== b.updatedAtMs) {
    return b.updatedAtMs - a.updatedAtMs;
  }
  return a.benchSessionId.localeCompare(b.benchSessionId);
}

function comparePreviewSessionsOldestFirst(a, b) {
  if (a.updatedAtMs !== b.updatedAtMs) {
    return a.updatedAtMs - b.updatedAtMs;
  }
  return a.observationSessionId.localeCompare(b.observationSessionId);
}

function enforceManualCapacityLimits(state, targetShop, incomingBytes, nowMs = Date.now()) {
  const shopSet = state.shopIndex.get(targetShop);
  if (shopSet) {
    const manualShopRecords = [];
    for (const id of shopSet) {
      const rec = state.recordsById.get(id);
      if (rec && !rec.isLiveBenchState && !rec.isPreviewObservation) {
        manualShopRecords.push(rec);
      }
    }
    if (manualShopRecords.length >= MAX_REPORTS_PER_SHOP) {
      manualShopRecords.sort(compareOldestFirst);
      const removeCount = manualShopRecords.length - MAX_REPORTS_PER_SHOP + 1;
      for (let i = 0; i < removeCount && i < manualShopRecords.length; i += 1) {
        removeRecordFromState(state, manualShopRecords[i], "evicted");
      }
    }
  }

  const allManualRecords = Array.from(state.recordsById.values()).filter(
    (rec) => !rec.isLiveBenchState && !rec.isPreviewObservation
  );
  if (allManualRecords.length >= MAX_REPORTS_GLOBAL) {
    allManualRecords.sort(compareOldestFirst);
    const removeCount = allManualRecords.length - MAX_REPORTS_GLOBAL + 1;
    for (let i = 0; i < removeCount && i < allManualRecords.length; i += 1) {
      removeRecordFromState(state, allManualRecords[i], "evicted");
    }
  }

  if (state.totalBytes + incomingBytes > MAX_TOTAL_BYTES) {
    const evictableManual = Array.from(state.recordsById.values())
      .filter((rec) => !rec.isLiveBenchState && !rec.isPreviewObservation)
      .sort(compareOldestFirst);
    for (let i = 0; i < evictableManual.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_TOTAL_BYTES) {
        break;
      }
      removeRecordFromState(state, evictableManual[i], "evicted");
    }
  }

  if (state.totalBytes + incomingBytes > MAX_TOTAL_BYTES) {
    const detachedPinned = Array.from(state.recordsById.values())
      .filter((rec) => rec.isLiveBenchState && isRecordSuperseded(state, rec))
      .sort((a, b) => compareDetachedPinnedOldestFirst(state, a, b));
    for (let i = 0; i < detachedPinned.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_TOTAL_BYTES) {
        break;
      }
      removeRecordFromState(state, detachedPinned[i], "evicted");
    }
  }

  if (state.totalBytes + incomingBytes > MAX_TOTAL_BYTES) {
    const evictablePreview = Array.from(state.previewSessionsByKey.values()).sort(
      comparePreviewSessionsOldestFirst
    );
    for (let i = 0; i < evictablePreview.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_TOTAL_BYTES) {
        break;
      }
      removePreviewSessionSlot(state, evictablePreview[i], "evicted");
    }
  }

  if (state.totalBytes + incomingBytes > MAX_TOTAL_BYTES) {
    const evictableSessions = Array.from(state.liveSessionsByKey.values()).sort(
      compareLiveSessionsOldestFirst
    );
    for (let i = 0; i < evictableSessions.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_TOTAL_BYTES) {
        break;
      }
      removeLiveSessionSlot(state, evictableSessions[i], "evicted", nowMs);
    }
  }
}

function enforceLiveSessionCapacityLimits(
  state,
  targetShop,
  targetSessionId,
  incomingBytes,
  nowMs = Date.now()
) {
  const shopSessionsSet = state.shopLiveSessions.get(targetShop);
  if (
    shopSessionsSet &&
    !shopSessionsSet.has(targetSessionId) &&
    shopSessionsSet.size >= MAX_LIVE_SESSIONS_PER_SHOP
  ) {
    const entries = [];
    for (const sid of shopSessionsSet) {
      const entry = state.liveSessionsByKey.get(buildLiveSessionCompositeKey(targetShop, sid));
      if (entry) {
        entries.push(entry);
      }
    }
    entries.sort(compareLiveSessionsOldestFirst);
    const removeCount = entries.length - MAX_LIVE_SESSIONS_PER_SHOP + 1;
    for (let i = 0; i < removeCount && i < entries.length; i += 1) {
      removeLiveSessionSlot(state, entries[i], "evicted", nowMs);
    }
  }

  const targetCompositeKey = buildLiveSessionCompositeKey(targetShop, targetSessionId);
  if (
    !state.liveSessionsByKey.has(targetCompositeKey) &&
    state.liveSessionsByKey.size >= MAX_LIVE_SESSIONS_GLOBAL
  ) {
    const allSessions = Array.from(state.liveSessionsByKey.values()).sort(
      compareLiveSessionsOldestFirst
    );
    const removeCount = allSessions.length - MAX_LIVE_SESSIONS_GLOBAL + 1;
    for (let i = 0; i < removeCount && i < allSessions.length; i += 1) {
      removeLiveSessionSlot(state, allSessions[i], "evicted", nowMs);
    }
  }

  if (state.totalBytes + incomingBytes > MAX_TOTAL_BYTES) {
    const detachedPinned = Array.from(state.recordsById.values())
      .filter((rec) => rec.isLiveBenchState && isRecordSuperseded(state, rec))
      .sort((a, b) => compareDetachedPinnedOldestFirst(state, a, b));
    for (let i = 0; i < detachedPinned.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_TOTAL_BYTES) {
        break;
      }
      removeRecordFromState(state, detachedPinned[i], "evicted");
    }
  }

  if (state.totalBytes + incomingBytes > MAX_TOTAL_BYTES) {
    const otherSessions = Array.from(state.liveSessionsByKey.values())
      .filter((s) => !(s.shop === targetShop && s.benchSessionId === targetSessionId))
      .sort(compareLiveSessionsOldestFirst);
    for (let i = 0; i < otherSessions.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_TOTAL_BYTES) {
        break;
      }
      removeLiveSessionSlot(state, otherSessions[i], "evicted", nowMs);
    }
  }

  if (state.totalBytes + incomingBytes > MAX_TOTAL_BYTES) {
    const manualRecords = Array.from(state.recordsById.values())
      .filter((rec) => !rec.isLiveBenchState && !rec.isPreviewObservation)
      .sort(compareOldestFirst);
    for (let i = 0; i < manualRecords.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_TOTAL_BYTES) {
        break;
      }
      removeRecordFromState(state, manualRecords[i], "evicted");
    }
  }
}

function enforcePreviewSessionCapacityLimits(
  state,
  targetShop,
  targetSessionId,
  incomingBytes
) {
  const shopSet = state.shopPreviewSessions.get(targetShop);
  if (
    shopSet &&
    !shopSet.has(targetSessionId) &&
    shopSet.size >= MAX_PREVIEW_SESSIONS_PER_SHOP
  ) {
    const entries = [];
    for (const sid of shopSet) {
      const entry = state.previewSessionsByKey.get(
        buildPreviewSessionCompositeKey(targetShop, sid)
      );
      if (entry) {
        entries.push(entry);
      }
    }
    entries.sort(comparePreviewSessionsOldestFirst);
    const removeCount = entries.length - MAX_PREVIEW_SESSIONS_PER_SHOP + 1;
    for (let i = 0; i < removeCount && i < entries.length; i += 1) {
      removePreviewSessionSlot(state, entries[i], "evicted");
    }
  }

  const targetCompositeKey = buildPreviewSessionCompositeKey(
    targetShop,
    targetSessionId
  );
  if (
    !state.previewSessionsByKey.has(targetCompositeKey) &&
    state.previewSessionsByKey.size >= MAX_PREVIEW_SESSIONS_GLOBAL
  ) {
    const allSessions = Array.from(state.previewSessionsByKey.values()).sort(
      comparePreviewSessionsOldestFirst
    );
    const removeCount = allSessions.length - MAX_PREVIEW_SESSIONS_GLOBAL + 1;
    for (let i = 0; i < removeCount && i < allSessions.length; i += 1) {
      removePreviewSessionSlot(state, allSessions[i], "evicted");
    }
  }

  // Only evict other preview sessions for memory budget; never evict manual reports
  // or live bench sessions due to preview observation traffic.
  if (state.totalBytes + incomingBytes > MAX_TOTAL_BYTES) {
    const otherPreview = Array.from(state.previewSessionsByKey.values())
      .filter(
        (s) => !(s.shop === targetShop && s.observationSessionId === targetSessionId)
      )
      .sort(comparePreviewSessionsOldestFirst);
    for (let i = 0; i < otherPreview.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_TOTAL_BYTES) {
        break;
      }
      removePreviewSessionSlot(state, otherPreview[i], "evicted");
    }
  }
}

function formatRecordMetadata(record, nowMs = Date.now()) {
  const base = {
    reportId: record.reportId,
    productId: record.productId,
    productTitle: record.productTitle,
    mode: record.mode,
    sectionKey: record.sectionKey,
    sectionLabel: record.sectionLabel,
    runIdentity: record.runIdentity,
    runTimestamp: record.runTimestamp,
    capturedAt: record.capturedAt,
    storedAt: record.storedAt,
    expiresAt: record.expiresAt,
    limitUsed: record.limitUsed,
    clipboardPartCount: record.clipboardPartCount,
    activePartIndex: record.activePartIndex,
    reportUtf8Bytes: record.reportUtf8Bytes,
    reportChunkCount: record.reportChunks.length,
    uiAuditState: record.uiAuditState,
    uiAuditUtf8Bytes: record.uiAuditUtf8Bytes,
    uiAuditChunkCount: record.uiAuditChunks.length,
  };

  if (record.isLiveBenchState) {
    base.benchSessionId = record.benchSessionId;
    base.benchRevision = record.benchRevision;
    base.selectionState = record.selectionState;
    base.clientStateChangedAt = record.clientStateChangedAt ?? record.capturedAt;
    base.baselineLoadedAt = record.baselineLoadedAt;
    base.serverReceivedAt = record.storedAt;
    base.baselineSource = record.baselineSource;
    base.workingState = record.workingState;
    base.freshnessNote =
      record.selectionState === "unselected_preview"
        ? "Snapshot reflects read-only unselected blank template preview at clientStateChangedAt (no product selected or loaded; productId is null). Server receipt time (serverReceivedAt) does not prove a Shopify GraphQL read or saved baseline."
        : "Snapshot reflects browser working state at clientStateChangedAt over last-loaded baseline (baselineLoadedAt). Server receipt time (serverReceivedAt) does not prove a fresh Shopify GraphQL read or currently active screen.";
  } else if (record.isPreviewObservation) {
    const ageSeconds = computePreviewObservationAgeSeconds(record, nowMs);
    base.observationSessionId = record.observationSessionId;
    base.previewRevision = record.previewRevision;
    base.boundThemeId = record.boundThemeId;
    base.provenance = record.provenance || PREVIEW_OBSERVATION_PROVENANCE;
    base.isSavedThemeState = false;
    base.observedAt = record.capturedAt;
    base.serverReceivedAt = record.storedAt;
    base.observationAgeSeconds = ageSeconds;
    base.isStale = ageSeconds > PREVIEW_OBSERVATION_STALE_SECONDS;
  }

  return base;
}

function formatLiveSessionSlotSummary(sessionEntry) {
  return {
    benchSessionId: sessionEntry.benchSessionId,
    benchRevision: sessionEntry.highestRevision,
    selectionState: sessionEntry.selectionState,
    activeReportId: sessionEntry.activeReportId,
    activeProductId: sessionEntry.activeProductId,
    previousProductId: sessionEntry.previousProductId,
    clientStateChangedAt: sessionEntry.clientStateChangedAt,
    baselineLoadedAt: sessionEntry.baselineLoadedAt,
    serverReceivedAt: sessionEntry.updatedAt,
    expiresAt: sessionEntry.expiresAt,
    baselineSource: sessionEntry.baselineSource,
    workingState: sessionEntry.workingState,
  };
}

function validateAndExtractLiveBenchMetadata(packet, rawLiveState) {
  const candidateMeta = isPlainObject(rawLiveState)
    ? rawLiveState
    : isPlainObject(packet) && isPlainObject(packet.liveState)
      ? packet.liveState
      : null;

  let parsedFullTextObj = null;
  if (packet && typeof packet.fullText === "string" && packet.fullText.trim().startsWith("{")) {
    try {
      const parsed = JSON.parse(packet.fullText);
      if (isPlainObject(parsed)) {
        parsedFullTextObj = parsed;
      }
    } catch {
      parsedFullTextObj = null;
    }
  }

  const pickField = (key) => {
    if (candidateMeta && candidateMeta[key] !== undefined) {
      return candidateMeta[key];
    }
    if (isPlainObject(packet) && packet[key] !== undefined) {
      return packet[key];
    }
    if (parsedFullTextObj && parsedFullTextObj[key] !== undefined) {
      return parsedFullTextObj[key];
    }
    return undefined;
  };

  const rawSessionId = pickField("benchSessionId");
  if (typeof rawSessionId !== "string" || !BENCH_SESSION_ID_REGEX.test(rawSessionId.trim())) {
    return {
      ok: false,
      code: "invalid_bench_session_id",
      message:
        "live_bench_state requires a valid benchSessionId string (6-120 alphanumeric/._:- characters).",
    };
  }
  const benchSessionId = rawSessionId.trim();
  if (containsRecognizableCredentials(benchSessionId)) {
    return {
      ok: false,
      code: "credential_material_rejected",
      message: "benchSessionId contains recognizable credential material.",
    };
  }

  const rawRevision = pickField("benchRevision");
  if (
    typeof rawRevision !== "number" ||
    !Number.isSafeInteger(rawRevision) ||
    rawRevision < 1
  ) {
    return {
      ok: false,
      code: "invalid_bench_revision",
      message: "live_bench_state requires benchRevision as a positive safe integer (>= 1).",
    };
  }
  const benchRevision = rawRevision;

  const rawSelectionState = pickField("selectionState") ?? "selected";
  if (
    rawSelectionState !== "selected" &&
    rawSelectionState !== "none" &&
    rawSelectionState !== "unselected_preview"
  ) {
    return {
      ok: false,
      code: "invalid_selection_state",
      message:
        'selectionState must be "selected", "unselected_preview", or "none".',
    };
  }
  const selectionState = rawSelectionState;

  if (
    parsedFullTextObj &&
    parsedFullTextObj.benchSessionId !== undefined &&
    String(parsedFullTextObj.benchSessionId).trim() !== benchSessionId
  ) {
    return {
      ok: false,
      code: "inconsistent_bench_session_id",
      message: "benchSessionId in packet/liveState does not match serialized fullText JSON.",
    };
  }

  if (
    parsedFullTextObj &&
    parsedFullTextObj.benchRevision !== undefined &&
    parsedFullTextObj.benchRevision !== benchRevision
  ) {
    return {
      ok: false,
      code: "inconsistent_bench_revision",
      message: "benchRevision in packet/liveState does not match serialized fullText JSON.",
    };
  }

  if (
    parsedFullTextObj &&
    parsedFullTextObj.selectionState !== undefined &&
    parsedFullTextObj.selectionState !== selectionState
  ) {
    return {
      ok: false,
      code: "inconsistent_selection_state",
      message: "selectionState in packet/liveState does not match serialized fullText JSON.",
    };
  }

  const rawBaselineLoadedAt = pickField("baselineLoadedAt");
  let baselineLoadedAt = null;
  if (rawBaselineLoadedAt !== null && rawBaselineLoadedAt !== undefined && rawBaselineLoadedAt !== "") {
    if (selectionState === "unselected_preview") {
      return {
        ok: false,
        code: "inconsistent_preview_baseline_loaded_at",
        message: 'When selectionState is "unselected_preview", baselineLoadedAt must be null.',
      };
    }
    const parsedBaseline = parseStrictIsoTimestamp(rawBaselineLoadedAt);
    if (!parsedBaseline) {
      return {
        ok: false,
        code: "invalid_baseline_loaded_at",
        message: "baselineLoadedAt must be a valid ISO-8601 timestamp string or null.",
      };
    }
    baselineLoadedAt = parsedBaseline.raw;
  }

  const hasExplicitCandidateChangedAt =
    candidateMeta !== null &&
    candidateMeta.clientStateChangedAt !== undefined &&
    candidateMeta.clientStateChangedAt !== null;
  const hasExplicitPacketChangedAt =
    isPlainObject(packet) &&
    packet.clientStateChangedAt !== undefined &&
    packet.clientStateChangedAt !== null;
  const hasExplicitFullTextChangedAt =
    parsedFullTextObj !== null &&
    parsedFullTextObj.clientStateChangedAt !== undefined &&
    parsedFullTextObj.clientStateChangedAt !== null;
  const hasExplicitPacketCapturedAt =
    isPlainObject(packet) &&
    packet.capturedAt !== undefined &&
    packet.capturedAt !== null;

  let parsedClientTime = null;
  if (hasExplicitCandidateChangedAt) {
    parsedClientTime = parseStrictIsoTimestamp(candidateMeta.clientStateChangedAt);
    if (!parsedClientTime) {
      return {
        ok: false,
        code: "invalid_client_state_changed_at",
        message:
          "liveState.clientStateChangedAt must be a valid ISO-8601 timestamp string.",
      };
    }
  }

  if (hasExplicitPacketChangedAt) {
    const parsedPktChanged = parseStrictIsoTimestamp(packet.clientStateChangedAt);
    if (!parsedPktChanged) {
      return {
        ok: false,
        code: "invalid_client_state_changed_at",
        message:
          "packet.clientStateChangedAt must be a valid ISO-8601 timestamp string when provided.",
      };
    }
    if (parsedClientTime && parsedPktChanged.raw !== parsedClientTime.raw) {
      return {
        ok: false,
        code: "inconsistent_client_state_changed_at",
        message:
          "packet.clientStateChangedAt and liveState.clientStateChangedAt must match.",
      };
    }
    parsedClientTime = parsedPktChanged;
  }

  if (hasExplicitFullTextChangedAt) {
    const parsedFullChanged = parseStrictIsoTimestamp(
      parsedFullTextObj.clientStateChangedAt
    );
    if (!parsedFullChanged) {
      return {
        ok: false,
        code: "invalid_client_state_changed_at",
        message:
          "clientStateChangedAt inside serialized fullText JSON must be a valid ISO-8601 timestamp string.",
      };
    }
    if (parsedClientTime && parsedFullChanged.raw !== parsedClientTime.raw) {
      return {
        ok: false,
        code: "inconsistent_client_state_changed_at",
        message:
          "clientStateChangedAt in packet/liveState does not match serialized fullText JSON.",
      };
    }
    parsedClientTime = parsedFullChanged;
  }

  let parsedCapturedTime = null;
  if (hasExplicitPacketCapturedAt) {
    parsedCapturedTime = parseStrictIsoTimestamp(packet.capturedAt);
    if (!parsedCapturedTime) {
      return {
        ok: false,
        code: "invalid_captured_at",
        message: "packet.capturedAt must be a valid ISO-8601 timestamp string.",
      };
    }
  } else if (selectionState !== "none") {
    if (
      isPlainObject(packet) &&
      Object.prototype.hasOwnProperty.call(packet, "capturedAt") &&
      packet.capturedAt !== undefined &&
      packet.capturedAt !== null
    ) {
      return {
        ok: false,
        code: "invalid_captured_at",
        message: "packet.capturedAt must be a valid ISO-8601 timestamp string.",
      };
    }
  }

  if (!parsedClientTime && parsedCapturedTime) {
    parsedClientTime = parsedCapturedTime;
  }
  if (!parsedCapturedTime && parsedClientTime) {
    parsedCapturedTime = parsedClientTime;
  }

  if (!parsedClientTime || !parsedCapturedTime) {
    return {
      ok: false,
      code: "invalid_captured_at",
      message:
        "live_bench_state requires a valid ISO-8601 clientStateChangedAt or packet.capturedAt timestamp.",
    };
  }

  if (parsedClientTime.ms > parsedCapturedTime.ms) {
    return {
      ok: false,
      code: "client_state_after_capture",
      message:
        "clientStateChangedAt cannot be later than packet.capturedAt.",
    };
  }

  return {
    ok: true,
    benchSessionId,
    benchRevision,
    selectionState,
    baselineLoadedAt,
    clientTime: parsedClientTime,
    capturedTime: parsedCapturedTime,
    parsedFullTextObj,
  };
}

function storeLiveBenchStateInternal({
  state,
  shop,
  packet,
  uiAudit,
  liveState,
  nowMs,
}) {
  const liveMeta = validateAndExtractLiveBenchMetadata(packet, liveState);
  if (!liveMeta.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: liveMeta.code,
      message: liveMeta.message,
    });
  }

  const {
    benchSessionId,
    benchRevision,
    selectionState,
    baselineLoadedAt,
    clientTime,
    capturedTime,
    parsedFullTextObj,
  } = liveMeta;

  const captureAgeMs = nowMs - capturedTime.ms;
  if (captureAgeMs > TTL_MS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "capture_expired",
      message: "packet.capturedAt is older than the 30-minute TTL.",
    });
  }

  if (capturedTime.ms - nowMs > MAX_FUTURE_SKEW_MS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "capture_in_future",
      message: "packet.capturedAt cannot be more than 2 minutes in the future.",
    });
  }

  if (clientTime.ms - nowMs > MAX_FUTURE_SKEW_MS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "client_state_in_future",
      message: "clientStateChangedAt cannot be more than 2 minutes in the future.",
    });
  }

  const compositeKey = buildLiveSessionCompositeKey(shop, benchSessionId);
  const existingSession = state.liveSessionsByKey.get(compositeKey);

  if (existingSession && benchRevision <= existingSession.highestRevision) {
    if (
      benchRevision === existingSession.highestRevision &&
      existingSession.selectionState === selectionState
    ) {
      if (selectionState === "none") {
        return finalizeResponse({
          ok: true,
          status: "stored",
          deduplicated: true,
          selectionState: "none",
          liveSession: formatLiveSessionSlotSummary(existingSession),
        });
      }
      const existingRec = existingSession.activeReportId
        ? state.recordsById.get(existingSession.activeReportId)
        : null;
      const incomingProdId =
        selectionState === "unselected_preview"
          ? null
          : typeof packet?.productId === "string"
            ? packet.productId.trim()
            : null;
      if (
        existingRec &&
        !isRecordSuperseded(state, existingRec) &&
        existingRec.productId === incomingProdId &&
        existingRec.selectionState === selectionState &&
        (existingRec.clientStateChangedAt ?? existingRec.capturedAt) === clientTime.raw
      ) {
        return finalizeResponse({
          ok: true,
          status: "stored",
          deduplicated: true,
          report: formatRecordMetadata(existingRec, nowMs),
          liveSession: formatLiveSessionSlotSummary(existingSession),
        });
      }
    }

    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "stale_bench_revision",
      benchSessionId,
      benchRevision,
      highestRevision: existingSession.highestRevision,
      activeProductId: existingSession.activeProductId,
      selectionState: existingSession.selectionState,
      message: `Rejected stale or out-of-order live_bench_state revision ${benchRevision} for session ${benchSessionId} (current high-water revision is ${existingSession.highestRevision}).`,
    });
  }

  if (selectionState === "none") {
    const packetProdId =
      isPlainObject(packet) && packet.productId !== undefined && packet.productId !== null
        ? String(packet.productId).trim()
        : "";
    if (packetProdId !== "") {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_deselection_product_id",
        message: 'When selectionState is "none", productId must be null or omitted.',
      });
    }

    const slotOverheadBytes = 384 + utf8ByteLength(shop) + utf8ByteLength(benchSessionId);
    const existingSlotOverhead = existingSession ? existingSession.slotOverheadBytes || 0 : 0;
    const netSlotDeltaBytes = Math.max(0, slotOverheadBytes - existingSlotOverhead);

    if (slotOverheadBytes > MAX_TOTAL_BYTES) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "report_exceeds_cache_budget",
        message: "Live bench session state exceeds total cache memory budget.",
      });
    }

    const storedAtIso = new Date(nowMs).toISOString();
    const expiresAtMs = capturedTime.ms + TTL_MS;
    const expiresAtIso = new Date(expiresAtMs).toISOString();
    const previousActiveProductId = existingSession?.activeProductId || null;

    const candidateClearSession = Object.freeze({
      shop,
      benchSessionId,
      highestRevision: benchRevision,
      selectionState: "none",
      activeReportId: null,
      activeProductId: null,
      previousProductId: previousActiveProductId,
      clientStateChangedAt: clientTime.raw,
      clientStateChangedAtMs: clientTime.ms,
      baselineLoadedAt: null,
      updatedAt: storedAtIso,
      updatedAtMs: nowMs,
      expiresAt: expiresAtIso,
      expiresAtMs,
      baselineSource: "none_selected",
      workingState: "bench_deselected",
      slotOverheadBytes,
    });

    const clearAckProbe = {
      ok: true,
      status: "stored",
      deduplicated: false,
      selectionState: "none",
      liveSession: formatLiveSessionSlotSummary(candidateClearSession),
    };
    if (utf8ByteLength(JSON.stringify(clearAckProbe)) > MAX_RESPONSE_UTF8_BYTES) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "metadata_exceeds_response_ceiling",
        message: "Session metadata exceeds the 3500 UTF-8 byte response limit.",
      });
    }

    enforceLiveSessionCapacityLimits(state, shop, benchSessionId, netSlotDeltaBytes, nowMs);

    if (state.totalBytes - existingSlotOverhead + slotOverheadBytes > MAX_TOTAL_BYTES) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "report_exceeds_cache_budget",
        message: "Live bench session state exceeds total cache memory budget.",
      });
    }

    if (existingSession && existingSession.activeReportId) {
      const oldRec = state.recordsById.get(existingSession.activeReportId);
      if (oldRec) {
        detachOrRemoveLiveRecord(state, oldRec, "cleared_live", nowMs, null);
      }
    }

    if (existingSession) {
      state.totalBytes = Math.max(0, state.totalBytes - existingSlotOverhead);
    }

    state.liveSessionsByKey.set(compositeKey, candidateClearSession);
    state.totalBytes += slotOverheadBytes;

    let shopSessionSet = state.shopLiveSessions.get(shop);
    if (!shopSessionSet) {
      shopSessionSet = new Set();
      state.shopLiveSessions.set(shop, shopSessionSet);
    }
    shopSessionSet.add(benchSessionId);

    const shopStats = getShopStats(state, shop);
    shopStats.liveClearedCount += 1;

    return finalizeResponse(clearAckProbe);
  }

  const isUnselectedPreview = selectionState === "unselected_preview";

  if (!isPlainObject(packet)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_packet",
      message: `A valid packet object is required when selectionState is "${selectionState}".`,
    });
  }

  let productId = null;
  if (isUnselectedPreview) {
    if (packet.productId !== null && packet.productId !== undefined) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_preview_product_id",
        message: 'When selectionState is "unselected_preview", packet.productId must be null.',
      });
    }
    if (
      isPlainObject(liveState) &&
      liveState.productId !== null &&
      liveState.productId !== undefined
    ) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_preview_product_id",
        message: 'When selectionState is "unselected_preview", liveState.productId must be null.',
      });
    }
    if (
      parsedFullTextObj &&
      parsedFullTextObj.productId !== null &&
      parsedFullTextObj.productId !== undefined
    ) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_preview_product_id",
        message:
          'When selectionState is "unselected_preview", productId inside serialized fullText JSON must be null.',
      });
    }
    if (
      isPlainObject(uiAudit) &&
      uiAudit.productId !== null &&
      uiAudit.productId !== undefined
    ) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_ui_audit_product_id",
        message: 'When selectionState is "unselected_preview", uiAudit.productId must be null.',
      });
    }
    if (parsedFullTextObj && parsedFullTextObj.manifestLoaded === true) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_preview_manifest_loaded",
        message:
          'When selectionState is "unselected_preview", manifestLoaded inside serialized fullText JSON must be false.',
      });
    }
  } else {
    const rawProductId = typeof packet.productId === "string" ? packet.productId.trim() : "";
    if (!PRODUCT_GID_REGEX.test(rawProductId)) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "invalid_product_id",
        message: "packet.productId must match gid://shopify/Product/<digits>.",
      });
    }
    productId = rawProductId;

    if (
      isPlainObject(liveState) &&
      liveState.productId !== undefined &&
      (typeof liveState.productId !== "string" || liveState.productId.trim() !== productId)
    ) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_product_id",
        message: "packet.productId and liveState.productId must match.",
      });
    }

    if (
      parsedFullTextObj &&
      parsedFullTextObj.productId !== undefined &&
      String(parsedFullTextObj.productId ?? "").trim() !== productId
    ) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_product_id",
        message: "packet.productId does not match productId inside serialized fullText JSON.",
      });
    }

    if (
      isPlainObject(uiAudit) &&
      uiAudit.productId !== undefined &&
      String(uiAudit.productId ?? "").trim() !== productId
    ) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_ui_audit_product_id",
        message: "uiAudit.productId does not match packet.productId.",
      });
    }
  }

  if (typeof packet.fullText !== "string" || packet.fullText.trim().length === 0) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "empty_full_text",
      message: "packet.fullText must be a nonempty string.",
    });
  }

  const fullText = packet.fullText;
  if (fullText.length > MAX_FULL_TEXT_CODE_UNITS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "full_text_too_large",
      message: `packet.fullText (${fullText.length} UTF-16 code units) exceeds maximum ${MAX_FULL_TEXT_CODE_UNITS} UTF-16 code units.`,
    });
  }

  const reportUtf8Bytes = utf8ByteLength(fullText);
  if (reportUtf8Bytes > MAX_FULL_TEXT_UTF8_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "full_text_too_large",
      message: `packet.fullText (${reportUtf8Bytes} UTF-8 bytes) exceeds maximum ${MAX_FULL_TEXT_UTF8_BYTES} UTF-8 bytes.`,
    });
  }

  if (containsRecognizableCredentials(fullText)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "credential_material_rejected",
      message: "packet.fullText contains recognizable credential or private-key material.",
    });
  }

  const sectionKeyCheck = sanitizeOptionalShortString(
    packet.sectionKey ?? LIVE_BENCH_MODE,
    120
  );
  const sectionLabelCheck = sanitizeOptionalShortString(
    packet.sectionLabel ??
      (isUnselectedPreview
        ? "LIVE BENCH BLANK TEMPLATE PREVIEW (NO PRODUCT SELECTED)"
        : "LIVE BENCH FIELD STATE"),
    200
  );
  const productTitleCheck = sanitizeOptionalShortString(packet.productTitle, 300);
  const runIdentityCheck = sanitizeOptionalShortString(packet.runIdentity, 240);
  const runTimestampCheck = sanitizeOptionalShortString(packet.runTimestamp, 120);

  const fieldChecks = [
    sectionKeyCheck,
    sectionLabelCheck,
    productTitleCheck,
    runIdentityCheck,
    runTimestampCheck,
  ];
  for (let i = 0; i < fieldChecks.length; i += 1) {
    const check = fieldChecks[i];
    if (check && typeof check === "object" && check.rejected) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "credential_material_rejected",
        message: "Packet metadata contains recognizable credential or private-key material.",
      });
    }
  }

  const partsCheck = sanitizePartsMetadata(packet.parts, packet.activePartIndex);
  if (!partsCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: partsCheck.code,
      message: partsCheck.message,
    });
  }

  const auditResult = normalizeUiAudit(uiAudit);
  if (!auditResult.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: auditResult.code,
      message: auditResult.message,
    });
  }

  const sectionKey =
    typeof sectionKeyCheck === "string" && sectionKeyCheck.trim()
      ? sectionKeyCheck.trim()
      : LIVE_BENCH_MODE;
  const sectionLabel =
    typeof sectionLabelCheck === "string" && sectionLabelCheck.trim()
      ? sectionLabelCheck.trim()
      : isUnselectedPreview
        ? "LIVE BENCH BLANK TEMPLATE PREVIEW (NO PRODUCT SELECTED)"
        : "LIVE BENCH FIELD STATE";
  const productTitle =
    typeof productTitleCheck === "string" && productTitleCheck.trim()
      ? productTitleCheck.trim()
      : null;
  const runIdentity =
    typeof runIdentityCheck === "string" && runIdentityCheck.trim()
      ? runIdentityCheck.trim()
      : null;
  const runTimestamp =
    typeof runTimestampCheck === "string" && runTimestampCheck.trim()
      ? runTimestampCheck.trim()
      : null;
  const limitUsed = sanitizeOptionalNumber(packet.limitUsed);

  const reportId = computeReportId({
    shop,
    productId,
    mode: LIVE_BENCH_MODE,
    sectionKey,
    sectionLabel,
    productTitle,
    runIdentity,
    runTimestamp,
    capturedAt: capturedTime.raw,
    limitUsed,
    fullText,
    uiAuditState: auditResult.state,
    uiAuditCanonicalJson: auditResult.canonicalJson,
    benchSessionId,
    benchRevision,
    selectionState,
    baselineLoadedAt,
  });

  const storedAtIso = new Date(nowMs).toISOString();
  const expiresAtMs = capturedTime.ms + TTL_MS;
  const expiresAtIso = new Date(expiresAtMs).toISOString();

  const effectiveBaselineSource = isUnselectedPreview
    ? "unselected_blank_preview"
    : parsedFullTextObj && parsedFullTextObj.manifestLoaded === false
      ? "manifest_not_loaded"
      : "last_loaded_manifest";
  const effectiveWorkingState = isUnselectedPreview
    ? "read_only_template_preview"
    : parsedFullTextObj && parsedFullTextObj.manifestLoaded === false
      ? "unavailable_not_loaded"
      : "unsaved_browser_bench";

  const chunkPlan = planVerifiedRecordChunksAndEnvelopes({
    reportId,
    productId,
    productTitle,
    mode: LIVE_BENCH_MODE,
    sectionKey,
    sectionLabel,
    runIdentity,
    runTimestamp,
    capturedAt: capturedTime.raw,
    storedAt: storedAtIso,
    expiresAt: expiresAtIso,
    limitUsed,
    clipboardPartCount: partsCheck.partCount,
    activePartIndex: partsCheck.activePartIndex,
    fullText,
    reportUtf8Bytes,
    uiAuditState: auditResult.state,
    uiAuditCanonicalJson: auditResult.canonicalJson,
    uiAuditUtf8Bytes: auditResult.utf8Bytes,
    isLiveBenchState: true,
    benchSessionId,
    benchRevision,
    selectionState,
    clientStateChangedAt: clientTime.raw,
    baselineLoadedAt,
    baselineSource: effectiveBaselineSource,
    workingState: effectiveWorkingState,
  });

  if (!chunkPlan.ok) {
    return finalizeResponse({
      ok: false,
      status: chunkPlan.status,
      code: chunkPlan.code,
      message: chunkPlan.message,
    });
  }

  const metadataOverheadBytes =
    640 +
    utf8ByteLength(shop) +
    utf8ByteLength(productId || "") +
    utf8ByteLength(benchSessionId) +
    utf8ByteLength(sectionKey) +
    utf8ByteLength(sectionLabel) +
    utf8ByteLength(productTitle || "") +
    utf8ByteLength(runIdentity || "") +
    utf8ByteLength(runTimestamp || "") +
    utf8ByteLength(clientTime.raw) +
    utf8ByteLength(baselineLoadedAt || "");

  const estimatedBytes =
    reportUtf8Bytes * 2 + auditResult.utf8Bytes * 2 + metadataOverheadBytes;
  const slotOverheadBytes = 384 + utf8ByteLength(shop) + utf8ByteLength(benchSessionId);

  if (estimatedBytes + slotOverheadBytes > MAX_TOTAL_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "report_exceeds_cache_budget",
      message: "Live bench state size exceeds total cache memory budget.",
    });
  }

  const previousActiveProductId = existingSession?.activeProductId || null;
  if (existingSession && existingSession.activeReportId) {
    const oldRec = state.recordsById.get(existingSession.activeReportId);
    if (oldRec && oldRec.reportId !== reportId) {
      detachOrRemoveLiveRecord(state, oldRec, "replaced_live", nowMs, benchRevision);
    } else if (oldRec && oldRec.reportId === reportId) {
      removeRecordFromState(state, oldRec, "replaced_live");
    }
  }
  if (existingSession) {
    state.totalBytes = Math.max(
      0,
      state.totalBytes - (existingSession.slotOverheadBytes || 0)
    );
  }

  enforceLiveSessionCapacityLimits(
    state,
    shop,
    benchSessionId,
    estimatedBytes + slotOverheadBytes,
    nowMs
  );

  if (state.totalBytes + estimatedBytes + slotOverheadBytes > MAX_TOTAL_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "report_exceeds_cache_budget",
      message: "Live bench state size exceeds total cache memory budget.",
    });
  }

  const newRecord = Object.freeze({
    reportId,
    shop,
    productId,
    productTitle,
    mode: LIVE_BENCH_MODE,
    sectionKey,
    sectionLabel,
    runIdentity,
    runTimestamp,
    capturedAt: capturedTime.raw,
    capturedAtMs: capturedTime.ms,
    clientStateChangedAt: clientTime.raw,
    clientStateChangedAtMs: clientTime.ms,
    storedAt: storedAtIso,
    storedAtMs: nowMs,
    expiresAt: expiresAtIso,
    expiresAtMs,
    limitUsed,
    clipboardPartCount: partsCheck.partCount,
    activePartIndex: partsCheck.activePartIndex,
    partsMeta: partsCheck.partsMeta,
    fullText,
    reportUtf8Bytes,
    reportChunks: chunkPlan.reportChunks,
    uiAuditState: auditResult.state,
    uiAuditCanonicalJson: auditResult.canonicalJson,
    uiAuditUtf8Bytes: auditResult.utf8Bytes,
    uiAuditChunks: chunkPlan.uiAuditChunks,
    estimatedBytes,
    isLiveBenchState: true,
    isPreviewObservation: false,
    benchSessionId,
    benchRevision,
    selectionState,
    baselineLoadedAt,
    baselineSource: effectiveBaselineSource,
    workingState: effectiveWorkingState,
    observationSessionId: null,
    previewRevision: null,
    boundThemeId: null,
    provenance: null,
  });

  const updatedSession = Object.freeze({
    shop,
    benchSessionId,
    highestRevision: benchRevision,
    selectionState,
    activeReportId: reportId,
    activeProductId: productId,
    previousProductId:
      previousActiveProductId && previousActiveProductId !== productId
        ? previousActiveProductId
        : existingSession?.previousProductId || null,
    clientStateChangedAt: clientTime.raw,
    clientStateChangedAtMs: clientTime.ms,
    baselineLoadedAt,
    updatedAt: storedAtIso,
    updatedAtMs: nowMs,
    expiresAt: expiresAtIso,
    expiresAtMs,
    baselineSource: effectiveBaselineSource,
    workingState: effectiveWorkingState,
    slotOverheadBytes,
  });

  state.recordsById.set(reportId, newRecord);
  state.recordMetaById.set(reportId, createInitialRecordMeta());
  state.liveSessionsByKey.set(compositeKey, updatedSession);
  state.totalBytes += estimatedBytes + slotOverheadBytes;
  state.totalStoredCount += 1;

  let shopSet = state.shopIndex.get(shop);
  if (!shopSet) {
    shopSet = new Set();
    state.shopIndex.set(shop, shopSet);
  }
  shopSet.add(reportId);

  let shopSessionSet = state.shopLiveSessions.get(shop);
  if (!shopSessionSet) {
    shopSessionSet = new Set();
    state.shopLiveSessions.set(shop, shopSessionSet);
  }
  shopSessionSet.add(benchSessionId);

  const shopStats = getShopStats(state, shop);
  shopStats.storedCount += 1;
  shopStats.liveSyncCount += 1;
  shopStats.lastCapturedAtMs = capturedTime.ms;

  return finalizeResponse({
    ok: true,
    status: "stored",
    deduplicated: false,
    report: formatRecordMetadata(newRecord, nowMs),
  });
}

// ==========================================================================
// MULTI TOOLS — ISOLATED THEME PREVIEW PAIRING & OBSERVATION SESSION STORE
// ==========================================================================

function generateSecurePairingCode() {
  const chars = [];
  for (let i = 0; i < 6; i += 1) {
    chars.push(PREVIEW_PAIRING_ALPHABET[randomInt(0, PREVIEW_PAIRING_ALPHABET.length)]);
  }
  return `${chars.slice(0, 3).join("")}-${chars.slice(3, 6).join("")}`;
}

function normalizePairingCode(rawCode) {
  if (typeof rawCode !== "string") {
    return null;
  }
  const stripped = rawCode.trim().toUpperCase().replace(/[\s-]+/g, "");
  if (!/^[A-Z0-9]{6}$/.test(stripped)) {
    return null;
  }
  return stripped;
}

function normalizeOptionalThemeId(rawThemeId) {
  if (rawThemeId === null || rawThemeId === undefined || rawThemeId === "") {
    return null;
  }
  const str = String(rawThemeId).trim();
  const numeric = str.startsWith("gid://shopify/OnlineStoreTheme/")
    ? str.split("/").pop()
    : str;
  if (!THEME_ID_REGEX.test(numeric)) {
    return { invalid: true };
  }
  return numeric;
}

function sanitizeOptionalTargetScope(rawScope) {
  if (rawScope === null || rawScope === undefined) {
    return { ok: true, scope: Object.freeze({ templateSuffix: null, sectionId: null, blockId: null }) };
  }
  if (!isPlainObject(rawScope)) {
    return { ok: false, message: "targetScope must be a plain object when provided." };
  }
  const templateCheck = sanitizeOptionalShortString(rawScope.templateSuffix, 120);
  const sectionCheck = sanitizeOptionalShortString(rawScope.sectionId, 160);
  const blockCheck = sanitizeOptionalShortString(rawScope.blockId, 200);
  if (
    (templateCheck && typeof templateCheck === "object" && templateCheck.rejected) ||
    (sectionCheck && typeof sectionCheck === "object" && sectionCheck.rejected) ||
    (blockCheck && typeof blockCheck === "object" && blockCheck.rejected)
  ) {
    return { ok: false, message: "targetScope contains recognizable credential material." };
  }
  return {
    ok: true,
    scope: Object.freeze({
      templateSuffix: typeof templateCheck === "string" && templateCheck.trim() ? templateCheck.trim() : null,
      sectionId: typeof sectionCheck === "string" && sectionCheck.trim() ? sectionCheck.trim() : null,
      blockId: typeof blockCheck === "string" && blockCheck.trim() ? blockCheck.trim() : null,
    }),
  };
}

function validateClaimedTemplateSuffixAgainstScope(claimedTemplateSuffix, boundTemplateSuffix) {
  if (!boundTemplateSuffix) {
    return { ok: true };
  }
  if (typeof claimedTemplateSuffix !== "string") {
    return {
      ok: false,
      code: "out_of_scope_target",
      message:
        "clientClaims.templateSuffix is required and must match the authorized targetScope.templateSuffix.",
    };
  }
  const trimmed = claimedTemplateSuffix.trim();
  if (!trimmed || trimmed.length > 120 || containsRecognizableCredentials(trimmed)) {
    return {
      ok: false,
      code: "out_of_scope_target",
      message:
        "clientClaims.templateSuffix is missing or invalid for the authorized targetScope.templateSuffix.",
    };
  }
  if (trimmed !== boundTemplateSuffix) {
    return {
      ok: false,
      code: "out_of_scope_target",
      message:
        "clientClaims.templateSuffix does not match the authorized targetScope.templateSuffix.",
    };
  }
  return { ok: true };
}

export function mintThemePreviewPairingCode(options = {}) {
  if (!isPlainObject(options)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "mintThemePreviewPairingCode requires an options object.",
    });
  }

  const shopCheck = validateShop(options.shop);
  if (!shopCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message,
    });
  }
  const shop = shopCheck.shop;

  const themeIdRes = normalizeOptionalThemeId(options.targetThemeId);
  if (themeIdRes && typeof themeIdRes === "object" && themeIdRes.invalid) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_theme_id",
      message: "targetThemeId must be a numeric Shopify theme ID or OnlineStoreTheme GID.",
    });
  }
  if (!themeIdRes) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "missing_theme_id",
      message: "targetThemeId is required to bind a preview pairing code.",
    });
  }

  const scopeCheck = sanitizeOptionalTargetScope(options.targetScope);
  if (!scopeCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_target_scope",
      message: scopeCheck.message,
    });
  }

  const nowMs = Date.now();
  const state = getCacheState();
  purgeExpiredRecords(state, nowMs);

  // Enforce per-shop active pairing cap (evict oldest for this shop)
  const existingShopPairings = state.shopPreviewPairings.get(shop);
  if (existingShopPairings && existingShopPairings.size >= PREVIEW_PAIRING_MAX_ACTIVE_PER_SHOP) {
    const list = [];
    for (const key of existingShopPairings) {
      const entry = state.previewPairingsByKey.get(key);
      if (entry) list.push(entry);
    }
    list.sort((a, b) => a.createdAtMs - b.createdAtMs);
    const removeCount = list.length - PREVIEW_PAIRING_MAX_ACTIVE_PER_SHOP + 1;
    for (let i = 0; i < removeCount && i < list.length; i += 1) {
      removePreviewPairingEntry(state, list[i]);
    }
  }

  // Enforce global active pairing cap
  if (state.previewPairingsByKey.size >= PREVIEW_PAIRING_MAX_ACTIVE_GLOBAL) {
    const all = Array.from(state.previewPairingsByKey.values()).sort(
      (a, b) => a.createdAtMs - b.createdAtMs
    );
    const removeCount = all.length - PREVIEW_PAIRING_MAX_ACTIVE_GLOBAL + 1;
    for (let i = 0; i < removeCount && i < all.length; i += 1) {
      removePreviewPairingEntry(state, all[i]);
    }
  }

  const displayCode = generateSecurePairingCode();
  const normalizedCode = normalizePairingCode(displayCode);
  const codeHashHex = sha256Hex(`${shop}::${normalizedCode}`);
  const compositeKey = buildPreviewPairingCompositeKey(shop, codeHashHex);
  const expiresAtMs = nowMs + PREVIEW_PAIRING_TTL_MS;

  const entry = {
    shop,
    codeHashHex,
    targetThemeId: themeIdRes,
    targetScope: scopeCheck.scope,
    createdAtMs: nowMs,
    expiresAtMs,
    failedAttempts: 0,
    used: false,
  };

  state.previewPairingsByKey.set(compositeKey, entry);
  let shopSet = state.shopPreviewPairings.get(shop);
  if (!shopSet) {
    shopSet = new Set();
    state.shopPreviewPairings.set(shop, shopSet);
  }
  shopSet.add(compositeKey);

  return finalizeResponse({
    ok: true,
    status: "minted",
    pairingCode: displayCode,
    targetThemeId: themeIdRes,
    targetScope: scopeCheck.scope,
    expiresAt: new Date(expiresAtMs).toISOString(),
    ttlSeconds: Math.floor(PREVIEW_PAIRING_TTL_MS / 1000),
  });
}

export function exchangeThemePreviewPairingCode(options = {}) {
  if (!isPlainObject(options)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "exchangeThemePreviewPairingCode requires an options object.",
    });
  }

  const shopCheck = validateShop(options.shop);
  if (!shopCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message,
    });
  }
  const shop = shopCheck.shop;

  const nowMs = Date.now();
  const state = getCacheState();
  purgeExpiredRecords(state, nowMs);

  // Shop-level exchange rate limit
  let rateWindow = state.previewExchangeWindowsByShop.get(shop);
  if (!rateWindow || rateWindow.windowResetAtMs <= nowMs) {
    rateWindow = {
      count: 0,
      windowResetAtMs: nowMs + PREVIEW_PAIRING_EXCHANGE_WINDOW_MS,
    };
    state.previewExchangeWindowsByShop.set(shop, rateWindow);
  }
  rateWindow.count += 1;
  if (rateWindow.count > PREVIEW_PAIRING_EXCHANGE_MAX_PER_WINDOW) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "pairing_rate_limited",
      message: "Too many pairing attempts for this shop; wait before retrying.",
    });
  }

  const normalizedCode = normalizePairingCode(options.pairingCode);
  if (!normalizedCode) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_pairing_code",
      message: "Pairing code must be a 6-character alphanumeric code.",
    });
  }

  const candidateHashHex = sha256Hex(`${shop}::${normalizedCode}`);
  const shopSet = state.shopPreviewPairings.get(shop);
  let matchedEntry = null;

  if (shopSet && shopSet.size > 0) {
    for (const key of shopSet) {
      const entry = state.previewPairingsByKey.get(key);
      if (!entry || entry.used || entry.expiresAtMs <= nowMs) {
        continue;
      }
      if (timingSafeHexEqual(entry.codeHashHex, candidateHashHex)) {
        matchedEntry = entry;
      } else {
        entry.failedAttempts += 1;
        if (entry.failedAttempts >= PREVIEW_PAIRING_MAX_ATTEMPTS) {
          removePreviewPairingEntry(state, entry);
        }
      }
    }
  }

  if (!matchedEntry) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "pairing_code_invalid_or_expired",
      message: "Pairing code is invalid, expired, already used, or locked out.",
    });
  }

  // Validate optional client themeId and bound templateSuffix claims against server-authorized scope
  const clientClaims = isPlainObject(options.clientClaims) ? options.clientClaims : {};
  const claimedThemeRes = normalizeOptionalThemeId(clientClaims.themeId);
  if (claimedThemeRes && typeof claimedThemeRes === "object" && claimedThemeRes.invalid) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_theme_id",
      message: "clientClaims.themeId must be numeric when provided.",
    });
  }
  if (claimedThemeRes && claimedThemeRes !== matchedEntry.targetThemeId) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "out_of_scope_target",
      message: "Preview themeId does not match the merchant-authorized target theme.",
    });
  }

  const templateSuffixScopeCheck = validateClaimedTemplateSuffixAgainstScope(
    clientClaims.templateSuffix,
    matchedEntry.targetScope.templateSuffix
  );
  if (!templateSuffixScopeCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: templateSuffixScopeCheck.code,
      message: templateSuffixScopeCheck.message,
    });
  }

  // Atomic one-time consumption BEFORE minting observation session
  matchedEntry.used = true;
  removePreviewPairingEntry(state, matchedEntry);

  const observationSessionId = `obs_${randomBytes(12).toString("hex")}`;
  const obsToken = randomBytes(32).toString("base64url");
  const obsTokenHashHex = sha256Hex(`${shop}::${observationSessionId}::${obsToken}`);
  const idleExpiresAtMs = nowMs + PREVIEW_SESSION_IDLE_TTL_MS;
  const hardExpiresAtMs = nowMs + PREVIEW_SESSION_HARD_TTL_MS;
  const effectiveExpiresAtMs = Math.min(idleExpiresAtMs, hardExpiresAtMs);
  const slotOverheadBytes = 512 + utf8ByteLength(shop) + utf8ByteLength(observationSessionId);

  enforcePreviewSessionCapacityLimits(state, shop, observationSessionId, slotOverheadBytes);

  const sessionEntry = {
    shop,
    observationSessionId,
    obsTokenHashHex,
    targetThemeId: matchedEntry.targetThemeId,
    targetScope: matchedEntry.targetScope,
    highestRevision: 0,
    activeReportId: null,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    lastObserveAtMs: 0,
    idleExpiresAtMs,
    hardExpiresAtMs,
    slotOverheadBytes,
  };

  const compositeKey = buildPreviewSessionCompositeKey(shop, observationSessionId);
  state.previewSessionsByKey.set(compositeKey, sessionEntry);
  state.totalBytes += slotOverheadBytes;

  let shopSessions = state.shopPreviewSessions.get(shop);
  if (!shopSessions) {
    shopSessions = new Set();
    state.shopPreviewSessions.set(shop, shopSessions);
  }
  shopSessions.add(observationSessionId);

  return finalizeResponse({
    ok: true,
    status: "paired",
    observationSessionId,
    obsToken,
    targetThemeId: sessionEntry.targetThemeId,
    targetScope: sessionEntry.targetScope,
    expiresAt: new Date(effectiveExpiresAtMs).toISOString(),
    hardExpiresAt: new Date(hardExpiresAtMs).toISOString(),
  });
}

export function storeThemePreviewObservation(options = {}) {
  if (!isPlainObject(options)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "storeThemePreviewObservation requires an options object.",
    });
  }

  const shopCheck = validateShop(options.shop);
  if (!shopCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message,
    });
  }
  const shop = shopCheck.shop;

  const nowMs = Date.now();
  const state = getCacheState();
  purgeExpiredRecords(state, nowMs);

  // 1. Validate authentication token fields BEFORE scanning observation payload
  const rawSessionId =
    typeof options.observationSessionId === "string"
      ? options.observationSessionId.trim()
      : "";
  const rawObsToken =
    typeof options.obsToken === "string" ? options.obsToken.trim() : "";

  if (!PREVIEW_SESSION_ID_REGEX.test(rawSessionId) || rawObsToken.length < 32 || rawObsToken.length > 128) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_observation_credentials",
      message: "Valid observationSessionId and obsToken are required.",
    });
  }

  const compositeKey = buildPreviewSessionCompositeKey(shop, rawSessionId);
  const sessionEntry = state.previewSessionsByKey.get(compositeKey);
  if (!sessionEntry || sessionEntry.shop !== shop) {
    return finalizeResponse({
      ok: false,
      status: "not_found",
      code: "session_not_found",
      message:
        "Observation session was not found in this worker process (expired, revoked, or lost on worker restart); fresh pairing is required.",
    });
  }

  const candidateTokenHashHex = sha256Hex(`${shop}::${rawSessionId}::${rawObsToken}`);
  if (!timingSafeHexEqual(sessionEntry.obsTokenHashHex, candidateTokenHashHex)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_observation_token",
      message: "Observation token verification failed.",
    });
  }

  // 2. Per-session rate limit
  if (
    sessionEntry.lastObserveAtMs > 0 &&
    nowMs - sessionEntry.lastObserveAtMs < PREVIEW_OBSERVE_MIN_INTERVAL_MS
  ) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "observation_rate_limited",
      message: "Observation updates are arriving faster than the allowed 400ms interval.",
    });
  }

  // 3. Monotonic revision validation
  const previewRevision = options.previewRevision;
  if (
    typeof previewRevision !== "number" ||
    !Number.isSafeInteger(previewRevision) ||
    previewRevision < 1
  ) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_preview_revision",
      message: "previewRevision must be a positive safe integer (>= 1).",
    });
  }
  if (previewRevision <= sessionEntry.highestRevision) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "stale_preview_revision",
      observationSessionId: rawSessionId,
      previewRevision,
      highestRevision: sessionEntry.highestRevision,
      message: `Rejected stale or duplicate previewRevision ${previewRevision} (current high-water revision is ${sessionEntry.highestRevision}). Fresh pairing is required if credentials were duplicated across tabs.`,
    });
  }

  // 4. Timestamp validation
  const parsedObservedAt = parseStrictIsoTimestamp(options.observedAt);
  if (!parsedObservedAt) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_observed_at",
      message: "observedAt must be a valid ISO-8601 timestamp string.",
    });
  }
  if (nowMs - parsedObservedAt.ms > PREVIEW_SESSION_HARD_TTL_MS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "observation_expired",
      message: "observedAt is older than the maximum 30-minute observation window.",
    });
  }
  if (parsedObservedAt.ms - nowMs > MAX_FUTURE_SKEW_MS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "observation_in_future",
      message: "observedAt cannot be more than 2 minutes in the future.",
    });
  }

  // 5. Validate clientClaims & allowlistedDom (strictly separated from obsToken)
  if (!isPlainObject(options.clientClaims)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_client_claims",
      message: "clientClaims must be a plain JSON object.",
    });
  }
  if (!isPlainObject(options.allowlistedDom)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_allowlisted_dom",
      message: "allowlistedDom must be a plain JSON object.",
    });
  }

  const triggerEventCheck = sanitizeOptionalShortString(
    options.triggerEvent ?? "unknown",
    80
  );
  if (triggerEventCheck && typeof triggerEventCheck === "object" && triggerEventCheck.rejected) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "credential_material_rejected",
      message: "triggerEvent contains recognizable credential material.",
    });
  }
  const triggerEvent =
    typeof triggerEventCheck === "string" && triggerEventCheck.trim()
      ? triggerEventCheck.trim()
      : "unknown";

  const claimsCheck = inspectAuditValue(options.clientClaims, 0);
  if (!claimsCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "credential_material_rejected",
      message: `clientClaims rejected: ${claimsCheck.reason}`,
    });
  }
  const domCheck = inspectAuditValue(options.allowlistedDom, 0);
  if (!domCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "credential_material_rejected",
      message: `allowlistedDom rejected: ${domCheck.reason}`,
    });
  }

  // Enforce server-authorized target scope against client claims
  const claimedThemeRes = normalizeOptionalThemeId(options.clientClaims.themeId);
  if (claimedThemeRes && typeof claimedThemeRes === "object" && claimedThemeRes.invalid) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_theme_id",
      message: "clientClaims.themeId must be numeric when provided.",
    });
  }
  if (claimedThemeRes && claimedThemeRes !== sessionEntry.targetThemeId) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "out_of_scope_target",
      message: "clientClaims.themeId does not match the authorized targetThemeId.",
    });
  }

  const templateSuffixScopeCheck = validateClaimedTemplateSuffixAgainstScope(
    options.clientClaims.templateSuffix,
    sessionEntry.targetScope.templateSuffix
  );
  if (!templateSuffixScopeCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: templateSuffixScopeCheck.code,
      message: templateSuffixScopeCheck.message,
    });
  }

  if (
    sessionEntry.targetScope.sectionId &&
    typeof options.clientClaims.sectionId === "string" &&
    options.clientClaims.sectionId.trim() &&
    options.clientClaims.sectionId.trim() !== sessionEntry.targetScope.sectionId
  ) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "out_of_scope_target",
      message: "clientClaims.sectionId does not match the authorized targetScope.sectionId.",
    });
  }
  if (
    sessionEntry.targetScope.blockId &&
    typeof options.clientClaims.blockId === "string" &&
    options.clientClaims.blockId.trim() &&
    options.clientClaims.blockId.trim() !== sessionEntry.targetScope.blockId
  ) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "out_of_scope_target",
      message: "clientClaims.blockId does not match the authorized targetScope.blockId.",
    });
  }

  // Explicit productId-null support for non-product templates
  let productId = null;
  if (
    options.clientClaims.productId !== null &&
    options.clientClaims.productId !== undefined &&
    options.clientClaims.productId !== ""
  ) {
    const rawPid = String(options.clientClaims.productId).trim();
    if (!PRODUCT_GID_REGEX.test(rawPid)) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "invalid_product_id",
        message: "clientClaims.productId must be null or match gid://shopify/Product/<digits>.",
      });
    }
    productId = rawPid;
  }

  const storedAtIso = new Date(nowMs).toISOString();
  const nextIdleExpiresAtMs = Math.min(
    nowMs + PREVIEW_SESSION_IDLE_TTL_MS,
    sessionEntry.hardExpiresAtMs
  );
  const expiresAtIso = new Date(nextIdleExpiresAtMs).toISOString();

  const reportPayloadObj = {
    schemaVersion: 1,
    reportKind: THEME_PREVIEW_OBSERVATION_MODE,
    provenance: PREVIEW_OBSERVATION_PROVENANCE,
    isSavedThemeState: false,
    authorizesWritesOrProviders: false,
    observedAt: parsedObservedAt.raw,
    serverReceivedAt: storedAtIso,
    staleThresholdSeconds: PREVIEW_OBSERVATION_STALE_SECONDS,
    stalenessNote:
      "Observation age > 90s indicates time since last received preview snapshot, not proof the editor is broken.",
    multiTabNote:
      "Revision collisions reject stale posts but do not prove separate browser-tab identity.",
    serverVerified: {
      shop,
      observationSessionId: rawSessionId,
      boundThemeId: sessionEntry.targetThemeId,
      targetScope: sessionEntry.targetScope,
      previewRevision,
      serverReceivedAt: storedAtIso,
    },
    triggerEvent,
    clientClaims: canonicalizeJsonValue(options.clientClaims),
    allowlistedDom: canonicalizeJsonValue(options.allowlistedDom),
  };

  const fullText = JSON.stringify(reportPayloadObj);
  const reportUtf8Bytes = utf8ByteLength(fullText);
  if (reportUtf8Bytes > MAX_PREVIEW_OBSERVATION_UTF8_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "full_text_too_large",
      message: `Preview observation payload (${reportUtf8Bytes} UTF-8 bytes) exceeds maximum ${MAX_PREVIEW_OBSERVATION_UTF8_BYTES} UTF-8 bytes.`,
    });
  }

  if (containsRecognizableCredentials(fullText)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "credential_material_rejected",
      message: "Observation payload contains recognizable credential material.",
    });
  }

  const sectionKey =
    typeof options.clientClaims.sectionId === "string" && options.clientClaims.sectionId.trim()
      ? options.clientClaims.sectionId.trim().slice(0, 120)
      : THEME_PREVIEW_OBSERVATION_MODE;
  const sectionLabel = `PREVIEW OBS THEME ${sessionEntry.targetThemeId} | rev ${previewRevision}`;
  const runIdentity = `obs:${rawSessionId}|theme:${sessionEntry.targetThemeId}|rev:${previewRevision}`;

  const reportId = computeReportId({
    shop,
    productId,
    mode: THEME_PREVIEW_OBSERVATION_MODE,
    sectionKey,
    sectionLabel,
    productTitle: null,
    runIdentity,
    runTimestamp: parsedObservedAt.raw,
    capturedAt: parsedObservedAt.raw,
    limitUsed: null,
    fullText,
    uiAuditState: "not_measured",
    uiAuditCanonicalJson: null,
    observationSessionId: rawSessionId,
    previewRevision,
  });

  const chunkPlan = planVerifiedRecordChunksAndEnvelopes({
    reportId,
    productId,
    productTitle: null,
    mode: THEME_PREVIEW_OBSERVATION_MODE,
    sectionKey,
    sectionLabel,
    runIdentity,
    runTimestamp: parsedObservedAt.raw,
    capturedAt: parsedObservedAt.raw,
    storedAt: storedAtIso,
    expiresAt: expiresAtIso,
    limitUsed: null,
    clipboardPartCount: 0,
    activePartIndex: null,
    fullText,
    reportUtf8Bytes,
    uiAuditState: "not_measured",
    uiAuditCanonicalJson: null,
    uiAuditUtf8Bytes: 0,
    isLiveBenchState: false,
    isPreviewObservation: true,
    observationSessionId: rawSessionId,
    previewRevision,
    boundThemeId: sessionEntry.targetThemeId,
    provenance: PREVIEW_OBSERVATION_PROVENANCE,
  });

  if (!chunkPlan.ok) {
    return finalizeResponse({
      ok: false,
      status: chunkPlan.status,
      code: chunkPlan.code,
      message: chunkPlan.message,
    });
  }

  const estimatedBytes = reportUtf8Bytes * 2 + 640 + utf8ByteLength(shop);
  if (estimatedBytes > MAX_TOTAL_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "report_exceeds_cache_budget",
      message: "Preview observation exceeds total cache memory budget.",
    });
  }

  // Atomic commit: replace previous active report for this session in-place
  if (sessionEntry.activeReportId) {
    const oldRec = state.recordsById.get(sessionEntry.activeReportId);
    if (oldRec) {
      removeRecordFromState(state, oldRec, "replaced_preview");
    }
  }

  enforcePreviewSessionCapacityLimits(state, shop, rawSessionId, estimatedBytes);
  if (state.totalBytes + estimatedBytes > MAX_TOTAL_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "report_exceeds_cache_budget",
      message: "Preview observation exceeds total cache memory budget.",
    });
  }

  const newRecord = Object.freeze({
    reportId,
    shop,
    productId,
    productTitle: null,
    mode: THEME_PREVIEW_OBSERVATION_MODE,
    sectionKey,
    sectionLabel,
    runIdentity,
    runTimestamp: parsedObservedAt.raw,
    capturedAt: parsedObservedAt.raw,
    capturedAtMs: parsedObservedAt.ms,
    clientStateChangedAt: null,
    clientStateChangedAtMs: null,
    storedAt: storedAtIso,
    storedAtMs: nowMs,
    expiresAt: expiresAtIso,
    expiresAtMs: nextIdleExpiresAtMs,
    limitUsed: null,
    clipboardPartCount: 0,
    activePartIndex: null,
    partsMeta: Object.freeze([]),
    fullText,
    reportUtf8Bytes,
    reportChunks: chunkPlan.reportChunks,
    uiAuditState: "not_measured",
    uiAuditCanonicalJson: null,
    uiAuditUtf8Bytes: 0,
    uiAuditChunks: chunkPlan.uiAuditChunks,
    estimatedBytes,
    isLiveBenchState: false,
    isPreviewObservation: true,
    benchSessionId: null,
    benchRevision: null,
    selectionState: null,
    baselineLoadedAt: null,
    baselineSource: null,
    workingState: null,
    observationSessionId: rawSessionId,
    previewRevision,
    boundThemeId: sessionEntry.targetThemeId,
    provenance: PREVIEW_OBSERVATION_PROVENANCE,
  });

  sessionEntry.highestRevision = previewRevision;
  sessionEntry.activeReportId = reportId;
  sessionEntry.updatedAtMs = nowMs;
  sessionEntry.lastObserveAtMs = nowMs;
  sessionEntry.idleExpiresAtMs = nextIdleExpiresAtMs;

  state.recordsById.set(reportId, newRecord);
  state.recordMetaById.set(reportId, createInitialRecordMeta());
  state.totalBytes += estimatedBytes;
  state.totalStoredCount += 1;

  let shopSet = state.shopIndex.get(shop);
  if (!shopSet) {
    shopSet = new Set();
    state.shopIndex.set(shop, shopSet);
  }
  shopSet.add(reportId);

  const shopStats = getShopStats(state, shop);
  shopStats.storedCount += 1;
  shopStats.previewSyncCount += 1;
  shopStats.lastCapturedAtMs = parsedObservedAt.ms;

  return finalizeResponse({
    ok: true,
    status: "stored",
    deduplicated: false,
    report: formatRecordMetadata(newRecord, nowMs),
  });
}

export function revokeThemePreviewObservationSession(options = {}) {
  if (!isPlainObject(options)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "revokeThemePreviewObservationSession requires an options object.",
    });
  }

  const shopCheck = validateShop(options.shop);
  if (!shopCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message,
    });
  }
  const shop = shopCheck.shop;

  const nowMs = Date.now();
  const state = getCacheState();
  purgeExpiredRecords(state, nowMs);

  let revokedSessionCount = 0;
  let revokedPairingCount = 0;

  if (typeof options.observationSessionId === "string" && options.observationSessionId.trim()) {
    const sid = options.observationSessionId.trim();
    const entry = state.previewSessionsByKey.get(buildPreviewSessionCompositeKey(shop, sid));
    if (entry && entry.shop === shop) {
      removePreviewSessionSlot(state, entry, "revoked");
      revokedSessionCount += 1;
    }
  } else {
    const shopSessions = state.shopPreviewSessions.get(shop);
    if (shopSessions) {
      for (const sid of Array.from(shopSessions)) {
        const entry = state.previewSessionsByKey.get(buildPreviewSessionCompositeKey(shop, sid));
        if (entry && entry.shop === shop) {
          removePreviewSessionSlot(state, entry, "revoked");
          revokedSessionCount += 1;
        }
      }
    }
    const shopPairings = state.shopPreviewPairings.get(shop);
    if (shopPairings) {
      for (const key of Array.from(shopPairings)) {
        const pEntry = state.previewPairingsByKey.get(key);
        if (pEntry && pEntry.shop === shop) {
          removePreviewPairingEntry(state, pEntry);
          revokedPairingCount += 1;
        }
      }
    }
  }

  return finalizeResponse({
    ok: true,
    status: "revoked",
    revokedSessionCount,
    revokedPairingCount,
  });
}

export function getThemePreviewObservationStatus(options = {}) {
  if (!isPlainObject(options)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "getThemePreviewObservationStatus requires an options object.",
    });
  }

  const shopCheck = validateShop(options.shop);
  if (!shopCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message,
    });
  }
  const shop = shopCheck.shop;

  const nowMs = Date.now();
  const state = getCacheState();
  purgeExpiredRecords(state, nowMs);

  const activePairings = [];
  const shopPairings = state.shopPreviewPairings.get(shop);
  if (shopPairings) {
    for (const key of shopPairings) {
      const p = state.previewPairingsByKey.get(key);
      if (p && !p.used && p.expiresAtMs > nowMs) {
        activePairings.push({
          targetThemeId: p.targetThemeId,
          targetScope: p.targetScope,
          expiresAt: new Date(p.expiresAtMs).toISOString(),
          failedAttempts: p.failedAttempts,
        });
      }
    }
  }

  const activeSessions = [];
  const shopSessions = state.shopPreviewSessions.get(shop);
  if (shopSessions) {
    for (const sid of shopSessions) {
      const s = state.previewSessionsByKey.get(buildPreviewSessionCompositeKey(shop, sid));
      if (s) {
        const rec = s.activeReportId ? state.recordsById.get(s.activeReportId) : null;
        const ageSeconds = rec ? computePreviewObservationAgeSeconds(rec, nowMs) : null;
        activeSessions.push({
          observationSessionId: s.observationSessionId,
          targetThemeId: s.targetThemeId,
          targetScope: s.targetScope,
          highestRevision: s.highestRevision,
          activeReportId: s.activeReportId,
          observationAgeSeconds: ageSeconds,
          isStale:
            ageSeconds !== null ? ageSeconds > PREVIEW_OBSERVATION_STALE_SECONDS : null,
          expiresAt: new Date(Math.min(s.idleExpiresAtMs, s.hardExpiresAtMs)).toISOString(),
          hardExpiresAt: new Date(s.hardExpiresAtMs).toISOString(),
        });
      }
    }
  }

  return finalizeResponse({
    ok: true,
    status: "ok",
    activePairingCount: activePairings.length,
    activePairings,
    activeSessionCount: activeSessions.length,
    activeSessions,
  });
}

// ==========================================================================
// EXISTING TELEMETRY STORE / LIST / READ EXPORTS (PRESERVED & INTEGRATED)
// ==========================================================================

export function storeTelemetryReport(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "storeTelemetryReport requires a single options object.",
    });
  }

  const { shop: rawShop, packet, uiAudit = null, liveState = null } = options;
  const shopCheck = validateShop(rawShop);
  if (!shopCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message,
    });
  }
  const shop = shopCheck.shop;

  const nowMs = Date.now();
  const state = getCacheState();
  purgeExpiredRecords(state, nowMs);

  const packetMode =
    isPlainObject(packet) && typeof packet.mode === "string"
      ? packet.mode.trim()
      : "";

  if (packetMode === THEME_PREVIEW_OBSERVATION_MODE) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "use_preview_observation_store",
      message:
        "theme_preview_observation records must be stored via storeThemePreviewObservation with verified session credentials.",
    });
  }

  const isLiveBenchCall =
    packetMode === LIVE_BENCH_MODE ||
    (isPlainObject(liveState) &&
      (liveState.mode === LIVE_BENCH_MODE ||
        liveState.selectionState !== undefined ||
        liveState.benchSessionId !== undefined));

  if (isLiveBenchCall) {
    return storeLiveBenchStateInternal({
      state,
      shop,
      packet,
      uiAudit,
      liveState,
      nowMs,
    });
  }

  if (!packet || typeof packet !== "object" || Array.isArray(packet)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_packet",
      message: "A valid packet object is required.",
    });
  }

  let productId = null;
  if (packetMode === GEMINI_GROUNDED_RESEARCH_MODE && packet.productId === null) {
    productId = null;
  } else {
    const rawProductId =
      typeof packet.productId === "string" ? packet.productId.trim() : "";
    if (!PRODUCT_GID_REGEX.test(rawProductId)) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "invalid_product_id",
        message:
          packetMode === GEMINI_GROUNDED_RESEARCH_MODE
            ? "packet.productId must be null or match gid://shopify/Product/<digits>."
            : "packet.productId must match gid://shopify/Product/<digits>.",
      });
    }
    productId = rawProductId;
  }

  if (typeof packet.fullText !== "string" || packet.fullText.trim().length === 0) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "empty_full_text",
      message: "packet.fullText must be a nonempty string.",
    });
  }

  const fullText = packet.fullText;
  if (fullText.length > MAX_FULL_TEXT_CODE_UNITS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "full_text_too_large",
      message: `packet.fullText (${fullText.length} UTF-16 code units) exceeds maximum ${MAX_FULL_TEXT_CODE_UNITS} UTF-16 code units.`,
    });
  }

  const reportUtf8Bytes = utf8ByteLength(fullText);
  if (reportUtf8Bytes > MAX_FULL_TEXT_UTF8_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "full_text_too_large",
      message: `packet.fullText (${reportUtf8Bytes} UTF-8 bytes) exceeds maximum ${MAX_FULL_TEXT_UTF8_BYTES} UTF-8 bytes.`,
    });
  }

  if (containsRecognizableCredentials(fullText)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "credential_material_rejected",
      message: "packet.fullText contains recognizable credential or private-key material.",
    });
  }

  const parsedCapturedAt = parseStrictIsoTimestamp(packet.capturedAt);
  if (!parsedCapturedAt) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_captured_at",
      message: "packet.capturedAt must be a valid ISO-8601 timestamp string.",
    });
  }

  const modeCheck = sanitizeOptionalShortString(packet.mode, 120);
  const sectionKeyCheck = sanitizeOptionalShortString(packet.sectionKey, 120);
  const sectionLabelCheck = sanitizeOptionalShortString(packet.sectionLabel, 200);
  const productTitleCheck = sanitizeOptionalShortString(packet.productTitle, 300);
  const runIdentityCheck = sanitizeOptionalShortString(packet.runIdentity, 240);
  const runTimestampCheck = sanitizeOptionalShortString(packet.runTimestamp, 120);

  const fieldChecks = [
    modeCheck,
    sectionKeyCheck,
    sectionLabelCheck,
    productTitleCheck,
    runIdentityCheck,
    runTimestampCheck,
  ];
  for (let i = 0; i < fieldChecks.length; i += 1) {
    const check = fieldChecks[i];
    if (check && typeof check === "object" && check.rejected) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "credential_material_rejected",
        message: "Packet metadata contains recognizable credential or private-key material.",
      });
    }
  }

  const mode = typeof modeCheck === "string" && modeCheck.trim() ? modeCheck.trim() : null;
  if (productId === null && mode !== GEMINI_GROUNDED_RESEARCH_MODE) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_product_id",
      message: "packet.productId must match gid://shopify/Product/<digits>.",
    });
  }

  const isGroundedResearchMode = mode === GEMINI_GROUNDED_RESEARCH_MODE;

  const ageMs = nowMs - parsedCapturedAt.ms;
  if (!isGroundedResearchMode && ageMs > TTL_MS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "capture_expired",
      message: "packet.capturedAt is older than the 30-minute TTL.",
    });
  }

  if (parsedCapturedAt.ms - nowMs > MAX_FUTURE_SKEW_MS) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "capture_in_future",
      message: "packet.capturedAt cannot be more than 2 minutes in the future.",
    });
  }

  const partsCheck = sanitizePartsMetadata(packet.parts, packet.activePartIndex);
  if (!partsCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: partsCheck.code,
      message: partsCheck.message,
    });
  }

  const auditResult = normalizeUiAudit(uiAudit);
  if (!auditResult.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: auditResult.code,
      message: auditResult.message,
    });
  }

  const sectionKey =
    typeof sectionKeyCheck === "string" && sectionKeyCheck.trim()
      ? sectionKeyCheck.trim()
      : null;
  const sectionLabel =
    typeof sectionLabelCheck === "string" && sectionLabelCheck.trim()
      ? sectionLabelCheck.trim()
      : null;
  const productTitle =
    typeof productTitleCheck === "string" && productTitleCheck.trim()
      ? productTitleCheck.trim()
      : null;
  const runIdentity =
    typeof runIdentityCheck === "string" && runIdentityCheck.trim()
      ? runIdentityCheck.trim()
      : null;
  const runTimestamp =
    typeof runTimestampCheck === "string" && runTimestampCheck.trim()
      ? runTimestampCheck.trim()
      : null;
  const limitUsed = sanitizeOptionalNumber(packet.limitUsed);

  const reportId = computeReportId({
    shop,
    productId,
    mode,
    sectionKey,
    sectionLabel,
    productTitle,
    runIdentity,
    runTimestamp,
    capturedAt: parsedCapturedAt.raw,
    limitUsed,
    fullText,
    uiAuditState: auditResult.state,
    uiAuditCanonicalJson: auditResult.canonicalJson,
  });

  const existingRecord = state.recordsById.get(reportId);
  if (
    existingRecord &&
    existingRecord.shop === shop &&
    !isRecordSuperseded(state, existingRecord)
  ) {
    if (isGroundedResearchMode) {
      const refreshedStoredAtIso = new Date(nowMs).toISOString();
      const refreshedExpiresAtMs = nowMs + TTL_MS;
      const refreshedExpiresAtIso = new Date(refreshedExpiresAtMs).toISOString();
      const refreshedRecord = Object.freeze({
        ...existingRecord,
        storedAt: refreshedStoredAtIso,
        storedAtMs: nowMs,
        expiresAt: refreshedExpiresAtIso,
        expiresAtMs: refreshedExpiresAtMs,
      });
      state.recordsById.set(reportId, refreshedRecord);
      return finalizeResponse({
        ok: true,
        status: "stored",
        deduplicated: true,
        report: formatRecordMetadata(refreshedRecord, nowMs),
      });
    }

    return finalizeResponse({
      ok: true,
      status: "stored",
      deduplicated: true,
      report: formatRecordMetadata(existingRecord, nowMs),
    });
  }

  const storedAtIso = new Date(nowMs).toISOString();
  const expiresAtMs = isGroundedResearchMode
    ? nowMs + TTL_MS
    : parsedCapturedAt.ms + TTL_MS;
  const expiresAt = new Date(expiresAtMs).toISOString();

  const chunkPlan = planVerifiedRecordChunksAndEnvelopes({
    reportId,
    productId,
    productTitle,
    mode,
    sectionKey,
    sectionLabel,
    runIdentity,
    runTimestamp,
    capturedAt: parsedCapturedAt.raw,
    storedAt: storedAtIso,
    expiresAt,
    limitUsed,
    clipboardPartCount: partsCheck.partCount,
    activePartIndex: partsCheck.activePartIndex,
    fullText,
    reportUtf8Bytes,
    uiAuditState: auditResult.state,
    uiAuditCanonicalJson: auditResult.canonicalJson,
    uiAuditUtf8Bytes: auditResult.utf8Bytes,
    isLiveBenchState: false,
  });

  if (!chunkPlan.ok) {
    return finalizeResponse({
      ok: false,
      status: chunkPlan.status,
      code: chunkPlan.code,
      message: chunkPlan.message,
    });
  }

  const metadataOverheadBytes =
    512 +
    utf8ByteLength(shop) +
    (productId === null ? 0 : utf8ByteLength(productId)) +
    utf8ByteLength(mode || "") +
    utf8ByteLength(sectionKey || "") +
    utf8ByteLength(sectionLabel || "") +
    utf8ByteLength(productTitle || "") +
    utf8ByteLength(runIdentity || "") +
    utf8ByteLength(runTimestamp || "");

  const estimatedBytes =
    reportUtf8Bytes * 2 + auditResult.utf8Bytes * 2 + metadataOverheadBytes;

  if (estimatedBytes > MAX_TOTAL_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "report_exceeds_cache_budget",
      message: "Report size exceeds total cache memory budget.",
    });
  }

  enforceManualCapacityLimits(state, shop, estimatedBytes, nowMs);

  if (state.totalBytes + estimatedBytes > MAX_TOTAL_BYTES) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "report_exceeds_cache_budget",
      message: "Report size exceeds total cache memory budget.",
    });
  }

  const newRecord = Object.freeze({
    reportId,
    shop,
    productId,
    productTitle,
    mode,
    sectionKey,
    sectionLabel,
    runIdentity,
    runTimestamp,
    capturedAt: parsedCapturedAt.raw,
    capturedAtMs: parsedCapturedAt.ms,
    clientStateChangedAt: null,
    clientStateChangedAtMs: null,
    storedAt: storedAtIso,
    storedAtMs: nowMs,
    expiresAt,
    expiresAtMs,
    limitUsed,
    clipboardPartCount: partsCheck.partCount,
    activePartIndex: partsCheck.activePartIndex,
    partsMeta: partsCheck.partsMeta,
    fullText,
    reportUtf8Bytes,
    reportChunks: chunkPlan.reportChunks,
    uiAuditState: auditResult.state,
    uiAuditCanonicalJson: auditResult.canonicalJson,
    uiAuditUtf8Bytes: auditResult.utf8Bytes,
    uiAuditChunks: chunkPlan.uiAuditChunks,
    estimatedBytes,
    isLiveBenchState: false,
    isPreviewObservation: false,
    benchSessionId: null,
    benchRevision: null,
    selectionState: null,
    baselineLoadedAt: null,
    baselineSource: null,
    workingState: null,
    observationSessionId: null,
    previewRevision: null,
    boundThemeId: null,
    provenance: null,
  });

  state.recordsById.set(reportId, newRecord);
  state.recordMetaById.set(reportId, createInitialRecordMeta());
  state.totalBytes += estimatedBytes;
  state.totalStoredCount += 1;

  let shopSet = state.shopIndex.get(shop);
  if (!shopSet) {
    shopSet = new Set();
    state.shopIndex.set(shop, shopSet);
  }
  shopSet.add(reportId);

  const shopStats = getShopStats(state, shop);
  shopStats.storedCount += 1;
  shopStats.lastCapturedAtMs = parsedCapturedAt.ms;

  return finalizeResponse({
    ok: true,
    status: "stored",
    deduplicated: false,
    report: formatRecordMetadata(newRecord, nowMs),
  });
}

function getShopLiveSessionSummaries(state, shop, maxItems = 3) {
  const shopSessionSet = state.shopLiveSessions.get(shop);
  if (!shopSessionSet || shopSessionSet.size === 0) {
    return [];
  }
  const entries = [];
  for (const sid of shopSessionSet) {
    const entry = state.liveSessionsByKey.get(buildLiveSessionCompositeKey(shop, sid));
    if (entry && entry.shop === shop) {
      entries.push(entry);
    }
  }
  entries.sort(compareLiveSessionsNewestFirst);
  return entries.slice(0, maxItems).map(formatLiveSessionSlotSummary);
}

export function listTelemetryReports(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "listTelemetryReports requires a single options object.",
    });
  }

  const {
    shop: rawShop,
    productId = null,
    mode = null,
    limit = DEFAULT_LIST_LIMIT,
    afterReportId = null,
  } = options;

  const shopCheck = validateShop(rawShop);
  if (!shopCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message,
    });
  }
  const shop = shopCheck.shop;

  let normalizedProductId = null;
  if (productId !== null && productId !== undefined) {
    if (typeof productId !== "string" || !PRODUCT_GID_REGEX.test(productId.trim())) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "invalid_product_id",
        message: "productId filter must match gid://shopify/Product/<digits>.",
      });
    }
    normalizedProductId = productId.trim();
  }

  let normalizedMode = null;
  if (mode !== null && mode !== undefined) {
    if (typeof mode !== "string" || !mode.trim() || mode.length > 120) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "invalid_mode",
        message: "mode filter must be a nonempty string when provided.",
      });
    }
    normalizedMode = mode.trim();
  }

  if (typeof limit !== "number" || !Number.isInteger(limit) || limit < 1) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_limit",
      message: "limit must be a positive integer.",
    });
  }
  const boundedLimit = Math.min(Math.max(limit, MIN_LIST_LIMIT), MAX_LIST_LIMIT);

  let normalizedCursor = null;
  if (afterReportId !== null && afterReportId !== undefined) {
    if (typeof afterReportId !== "string" || !afterReportId.trim()) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "invalid_cursor",
        message: "afterReportId must be a nonempty reportId string when provided.",
      });
    }
    normalizedCursor = afterReportId.trim();
  }

  const nowMs = Date.now();
  const state = getCacheState();
  purgeExpiredRecords(state, nowMs);

  const shopSet = state.shopIndex.get(shop);
  const shopStats = getShopStats(state, shop);
  const liveSessions = getShopLiveSessionSummaries(state, shop, 3);

  const matchingRecords = [];
  if (shopSet) {
    for (const id of shopSet) {
      const rec = state.recordsById.get(id);
      if (!rec || rec.shop !== shop) {
        continue;
      }
      if (isRecordSuperseded(state, rec)) {
        continue;
      }
      if (normalizedProductId && rec.productId !== normalizedProductId) {
        continue;
      }
      if (normalizedMode && rec.mode !== normalizedMode) {
        continue;
      }
      matchingRecords.push(rec);
    }
  }

  matchingRecords.sort(compareNewestFirst);

  let startIndex = 0;
  if (normalizedCursor !== null) {
    const cursorIndex = matchingRecords.findIndex(
      (rec) => rec.reportId === normalizedCursor
    );
    if (cursorIndex === -1) {
      return finalizeResponse({
        ok: false,
        status: "invalid_cursor",
        code: "after_report_id_not_found",
        message:
          "afterReportId cursor was not found in the active report set for this shop and filter scope; pagination was not restarted.",
        afterReportId: normalizedCursor,
      });
    }
    startIndex = cursorIndex + 1;
  }

  if (matchingRecords.length === 0) {
    const hadPriorShopActivity =
      shopStats.storedCount > 0 ||
      shopStats.expiredCount > 0 ||
      shopStats.evictedCount > 0 ||
      shopStats.liveSyncCount > 0 ||
      shopStats.liveClearedCount > 0 ||
      shopStats.liveExpiredCount > 0 ||
      shopStats.previewSyncCount > 0 ||
      shopStats.previewRevokedCount > 0 ||
      shopStats.previewExpiredCount > 0;

    const allSessionsDeselected =
      liveSessions.length > 0 &&
      liveSessions.every((s) => s.selectionState === "none");
    const hasUnselectedPreviewSession =
      liveSessions.length > 0 &&
      liveSessions.some((s) => s.selectionState === "unselected_preview");

    let unavailableReason = hadPriorShopActivity
      ? "no_matching_active_reports_in_memory"
      : "cache_empty_or_process_restarted";
    let unavailableMessage =
      "No matching captured Meta Injector reports, preview observations, or live bench states are currently held in this process memory cache. Cache is volatile and does not persist across restarts or separate workers.";

    if (allSessionsDeselected && (!normalizedMode || normalizedMode === LIVE_BENCH_MODE)) {
      unavailableReason = "bench_selection_cleared";
      unavailableMessage =
        'Active browser session has selectionState="none" (no product currently selected on the bench). Do not substitute a previous product.';
    } else if (
      normalizedProductId &&
      hasUnselectedPreviewSession &&
      !liveSessions.some((s) => s.selectionState === "selected")
    ) {
      unavailableReason = "unselected_preview_active_no_product_selected";
      unavailableMessage =
        'No matching report for the requested productId. Active browser session is in read-only unselected blank template preview mode (selectionState="unselected_preview", productId=null); never substitute the blank preview for a specific product.';
    } else if (
      normalizedProductId &&
      liveSessions.some(
        (s) => s.selectionState === "selected" && s.activeProductId !== normalizedProductId
      )
    ) {
      unavailableReason = "requested_product_not_active_on_bench";
      unavailableMessage =
        "No matching report for the requested productId. Another product is currently selected in the active browser session; never substitute another product.";
    }

    const baseUnavailable = {
      ok: true,
      status: "unavailable",
      reason: unavailableReason,
      message: unavailableMessage,
      reports: [],
      pagination: {
        requestedLimit: boundedLimit,
        returnedCount: 0,
        totalMatching: 0,
        hasNextPage: false,
        nextAfterReportId: null,
      },
    };

    if (liveSessions.length > 0) {
      const withSessions = { ...baseUnavailable, liveSessions };
      if (utf8ByteLength(JSON.stringify(withSessions)) <= MAX_RESPONSE_UTF8_BYTES) {
        return finalizeResponse(withSessions);
      }
    }

    return finalizeResponse(baseUnavailable);
  }

  const candidateSlice = matchingRecords.slice(
    startIndex,
    startIndex + boundedLimit
  );

  const selectedItems = [];
  for (let i = 0; i < candidateSlice.length; i += 1) {
    const formatted = formatRecordMetadata(candidateSlice[i], nowMs);
    const nextItems = [...selectedItems, formatted];
    const hasMore = startIndex + nextItems.length < matchingRecords.length;
    const nextCursor = hasMore
      ? candidateSlice[nextItems.length - 1].reportId
      : null;

    const testEnvelope = {
      ok: true,
      status: "ok",
      reports: nextItems,
      pagination: {
        requestedLimit: boundedLimit,
        returnedCount: nextItems.length,
        totalMatching: matchingRecords.length,
        hasNextPage: hasMore,
        nextAfterReportId: nextCursor,
      },
      ...(liveSessions.length > 0 ? { liveSessions } : {}),
    };

    if (utf8ByteLength(JSON.stringify(testEnvelope)) <= MAX_RESPONSE_UTF8_BYTES) {
      selectedItems.push(formatted);
    } else {
      break;
    }
  }

  if (candidateSlice.length > 0 && selectedItems.length === 0) {
    const singleFormatted = formatRecordMetadata(candidateSlice[0], nowMs);
    const hasMoreSingle = startIndex + 1 < matchingRecords.length;
    const fallbackEnvelope = {
      ok: true,
      status: "ok",
      reports: [singleFormatted],
      pagination: {
        requestedLimit: boundedLimit,
        returnedCount: 1,
        totalMatching: matchingRecords.length,
        hasNextPage: hasMoreSingle,
        nextAfterReportId: hasMoreSingle ? singleFormatted.reportId : null,
      },
    };
    if (utf8ByteLength(JSON.stringify(fallbackEnvelope)) <= MAX_RESPONSE_UTF8_BYTES) {
      return finalizeResponse(fallbackEnvelope);
    }

    return finalizeResponse({
      ok: false,
      status: "error",
      code: "metadata_exceeds_response_ceiling",
      message:
        "Single report metadata entry exceeds the 3500 UTF-8 byte response limit.",
    });
  }

  const hasNextPage = startIndex + selectedItems.length < matchingRecords.length;
  const nextAfterReportId =
    selectedItems.length > 0 && hasNextPage
      ? selectedItems[selectedItems.length - 1].reportId
      : null;

  const finalPayload = {
    ok: true,
    status: "ok",
    reports: selectedItems,
    pagination: {
      requestedLimit: boundedLimit,
      returnedCount: selectedItems.length,
      totalMatching: matchingRecords.length,
      hasNextPage,
      nextAfterReportId,
    },
  };

  if (liveSessions.length > 0) {
    const candidateWithSessions = { ...finalPayload, liveSessions };
    if (utf8ByteLength(JSON.stringify(candidateWithSessions)) <= MAX_RESPONSE_UTF8_BYTES) {
      return finalizeResponse(candidateWithSessions);
    }
  }

  return finalizeResponse(finalPayload);
}

export function readTelemetryReport(options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "readTelemetryReport requires a single options object.",
    });
  }

  const {
    shop: rawShop,
    reportId: rawReportId,
    section: rawSection = "report",
    view: rawView = "chunk",
    drawer: rawDrawer = null,
    fieldKey: rawFieldKey = null,
    chunkIndex = 0,
  } = options;

  const shopCheck = validateShop(rawShop);
  if (!shopCheck.ok) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message,
    });
  }
  const shop = shopCheck.shop;

  if (typeof rawReportId !== "string" || !rawReportId.trim()) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_report_id",
      message: "A nonempty reportId string is required.",
    });
  }
  const reportId = rawReportId.trim();

  const section =
    rawSection === null || rawSection === undefined
      ? "report"
      : typeof rawSection === "string"
        ? rawSection.trim()
        : "";

  if (!ALLOWED_READ_SECTIONS_SET.has(section)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_section",
      message: 'section must be either "report" or "ui_audit".',
    });
  }

  const view =
    rawView === null || rawView === undefined
      ? "chunk"
      : typeof rawView === "string"
        ? rawView.trim()
        : "";

  if (!ALLOWED_READ_VIEWS_SET.has(view)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_view",
      message:
        'view must be one of "chunk", "index", "header", "review", "drawer", or "field".',
    });
  }

  if (section === "ui_audit" && view !== "chunk") {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "incompatible_section_and_view",
      message: 'When section is "ui_audit", view must be "chunk" (or omitted).',
    });
  }

  const hasDrawerArg = rawDrawer !== null && rawDrawer !== undefined;
  const hasFieldKeyArg = rawFieldKey !== null && rawFieldKey !== undefined;

  if (hasDrawerArg && typeof rawDrawer !== "string") {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_drawer",
      message: "drawer must be a string when provided.",
    });
  }

  if (hasFieldKeyArg && typeof rawFieldKey !== "string") {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_field_key",
      message: "fieldKey must be a string when provided.",
    });
  }

  const trimmedDrawer = hasDrawerArg ? rawDrawer.trim() : null;
  const trimmedFieldKey = hasFieldKeyArg ? rawFieldKey.trim() : null;

  if (view === "drawer") {
    if (!trimmedDrawer || trimmedDrawer.length > 200) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "missing_drawer",
        message:
          'A nonempty "drawer" string (up to 200 characters) is required when view="drawer".',
      });
    }
    if (trimmedFieldKey !== null && trimmedFieldKey !== "") {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "unexpected_field_key",
        message: 'fieldKey is not accepted when view="drawer".',
      });
    }
  } else if (view === "field") {
    if (!trimmedFieldKey || trimmedFieldKey.length > 200) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "missing_field_key",
        message:
          'A nonempty "fieldKey" string (up to 200 characters) is required when view="field".',
      });
    }
    if (trimmedDrawer !== null && trimmedDrawer !== "") {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "unexpected_drawer",
        message: 'drawer is not accepted when view="field".',
      });
    }
  } else {
    if (trimmedDrawer !== null) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "unexpected_drawer",
        message: `drawer parameter is only supported when view="drawer" (received view="${view}").`,
      });
    }
    if (trimmedFieldKey !== null) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "unexpected_field_key",
        message: `fieldKey parameter is only supported when view="field" (received view="${view}").`,
      });
    }
  }

  if (typeof chunkIndex !== "number" || !Number.isInteger(chunkIndex) || chunkIndex < 0) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_chunk_index",
      message: "chunkIndex must be a non-negative integer.",
    });
  }

  const nowMs = Date.now();
  const state = getCacheState();
  purgeExpiredRecords(state, nowMs);

  const record = state.recordsById.get(reportId);
  if (!record || record.shop !== shop) {
    const shopStats = getShopStats(state, shop);
    const liveSessions = getShopLiveSessionSummaries(state, shop, 2);
    const hadPriorShopActivity =
      shopStats.storedCount > 0 ||
      shopStats.expiredCount > 0 ||
      shopStats.evictedCount > 0 ||
      shopStats.liveSyncCount > 0 ||
      shopStats.liveClearedCount > 0 ||
      shopStats.liveExpiredCount > 0 ||
      shopStats.previewSyncCount > 0 ||
      shopStats.previewRevokedCount > 0 ||
      shopStats.previewExpiredCount > 0;

    const notFoundPayload = {
      ok: false,
      status: "not_found",
      code: hadPriorShopActivity
        ? "expired_superseded_or_not_found"
        : "cache_unavailable_or_not_found",
      reportId,
      section,
      ...(view !== "chunk" ? { view } : {}),
      message:
        "The requested reportId was not found for this shop. It may have been superseded by a newer live bench or preview revision, cleared/revoked, expired, or lost due to a server restart or separate worker process.",
      ...(liveSessions.length > 0 ? { liveSessions } : {}),
    };

    return finalizeResponse(notFoundPayload);
  }

  const buildLiveReadMetadata = (metaObj) => {
    if (!record.isLiveBenchState) {
      return {};
    }
    const effectivePinExpMs = getEffectivePinExpiresAtMs(metaObj);
    const pinExpiresAt =
      effectivePinExpMs !== null && nowMs < effectivePinExpMs
        ? new Date(effectivePinExpMs).toISOString()
        : null;
    return {
      benchSessionId: record.benchSessionId,
      benchRevision: record.benchRevision,
      selectionState: record.selectionState,
      clientStateChangedAt: record.clientStateChangedAt ?? record.capturedAt,
      baselineLoadedAt: record.baselineLoadedAt,
      serverReceivedAt: record.storedAt,
      baselineSource: record.baselineSource,
      workingState: record.workingState,
      isHistoricalSuperseded: Boolean(metaObj?.isSuperseded),
      supersededByRevision: metaObj?.supersededByRevision ?? null,
      pinExpiresAt,
    };
  };

  const buildPreviewReadMetadata = () => {
    if (!record.isPreviewObservation) {
      return {};
    }
    const ageSeconds = computePreviewObservationAgeSeconds(record, nowMs);
    return {
      observationSessionId: record.observationSessionId,
      previewRevision: record.previewRevision,
      boundThemeId: record.boundThemeId,
      provenance: record.provenance || PREVIEW_OBSERVATION_PROVENANCE,
      isSavedThemeState: false,
      observedAt: record.capturedAt,
      serverReceivedAt: record.storedAt,
      observationAgeSeconds: ageSeconds,
      isStale: ageSeconds > PREVIEW_OBSERVATION_STALE_SECONDS,
    };
  };

  const handleVerifiedOrganizedChunkRead = (verifiedChunkIndex) => {
    const updatedMeta = activateOrRenewLiveReadPin(
      state,
      record,
      "report",
      verifiedChunkIndex,
      nowMs
    );
    const effectivePinExpMs = getEffectivePinExpiresAtMs(updatedMeta);
    const pinExpiresAt =
      effectivePinExpMs !== null && nowMs < effectivePinExpMs
        ? new Date(effectivePinExpMs).toISOString()
        : null;
    return {
      isSuperseded: Boolean(updatedMeta?.isSuperseded),
      supersededByRevision: updatedMeta?.supersededByRevision ?? null,
      pinExpiresAt,
    };
  };

  if (section === "ui_audit") {
    if (record.uiAuditState !== "measured" || !record.uiAuditCanonicalJson) {
      const existingMeta = state.recordMetaById.get(record.reportId) || null;
      const liveMetaFields = buildLiveReadMetadata(existingMeta);
      const previewMetaFields = buildPreviewReadMetadata();
      return finalizeResponse({
        ok: true,
        status: "not_measured",
        reportId: record.reportId,
        productId: record.productId,
        mode: record.mode,
        section: "ui_audit",
        uiAuditState: "not_measured",
        capturedAt: record.capturedAt,
        storedAt: record.storedAt,
        expiresAt: record.expiresAt,
        runIdentity: record.runIdentity,
        runTimestamp: record.runTimestamp,
        ...liveMetaFields,
        ...previewMetaFields,
        chunkIndex: 0,
        chunkCount: 0,
        hasMoreChunks: false,
        nextChunkIndex: null,
        text: null,
        message: "UI state was not_measured for this captured report.",
      });
    }

    const chunks = record.uiAuditChunks;
    if (chunkIndex >= chunks.length) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: "chunk_index_out_of_range",
        reportId: record.reportId,
        section: "ui_audit",
        chunkIndex,
        chunkCount: chunks.length,
        message: `chunkIndex ${chunkIndex} is out of bounds for ui_audit with ${chunks.length} chunk(s).`,
      });
    }

    const updatedMeta = activateOrRenewLiveReadPin(
      state,
      record,
      "ui_audit",
      chunkIndex,
      nowMs
    );
    const liveMetaFields = buildLiveReadMetadata(updatedMeta);
    const previewMetaFields = buildPreviewReadMetadata();

    const chunkText = chunks[chunkIndex];
    const hasMoreChunks = chunkIndex + 1 < chunks.length;

    return finalizeResponse({
      ok: true,
      status: "ok",
      reportId: record.reportId,
      productId: record.productId,
      productTitle: record.productTitle,
      mode: record.mode,
      section: "ui_audit",
      uiAuditState: "measured",
      capturedAt: record.capturedAt,
      storedAt: record.storedAt,
      expiresAt: record.expiresAt,
      runIdentity: record.runIdentity,
      runTimestamp: record.runTimestamp,
      ...liveMetaFields,
      ...previewMetaFields,
      chunkIndex,
      chunkCount: chunks.length,
      chunkUtf8Bytes: utf8ByteLength(chunkText),
      totalUtf8Bytes: record.uiAuditUtf8Bytes,
      hasMoreChunks,
      nextChunkIndex: hasMoreChunks ? chunkIndex + 1 : null,
      text: chunkText,
    });
  }

  if (view !== "chunk") {
    const parsedCheck = parseVerifiedLiveBenchSnapshot(record);
    if (!parsedCheck.ok) {
      return finalizeResponse({
        ok: false,
        status: parsedCheck.status,
        code: parsedCheck.code,
        reportId: record.reportId,
        productId: record.productId,
        mode: record.mode,
        view,
        message: parsedCheck.message,
      });
    }

    const snapshot = parsedCheck.snapshot;

    if (view === "index") {
      const indexPayload = buildIndexViewData(record, snapshot);
      return buildBoundedOrganizedViewEnvelope({
        record,
        snapshot,
        view: "index",
        chunkIndex,
        viewPayloadObj: indexPayload,
        onVerifiedChunkRead: handleVerifiedOrganizedChunkRead,
      });
    }

    if (view === "header") {
      const headerPayload = buildHeaderViewData(record, snapshot);
      return buildBoundedOrganizedViewEnvelope({
        record,
        snapshot,
        view: "header",
        chunkIndex,
        viewPayloadObj: headerPayload,
        onVerifiedChunkRead: handleVerifiedOrganizedChunkRead,
      });
    }

    if (view === "review") {
      const reviewPayload = buildReviewViewData(snapshot, record);
      return buildBoundedOrganizedViewEnvelope({
        record,
        snapshot,
        view: "review",
        chunkIndex,
        viewPayloadObj: reviewPayload,
        onVerifiedChunkRead: handleVerifiedOrganizedChunkRead,
      });
    }

    if (view === "drawer") {
      const drawerRes = resolveDrawerTarget(snapshot, trimmedDrawer, record);
      if (!drawerRes.ok) {
        return finalizeResponse({
          ok: false,
          status: "invalid_request",
          code: drawerRes.code,
          reportId: record.reportId,
          productId: record.productId,
          benchSessionId: record.benchSessionId,
          benchRevision: record.benchRevision,
          view: "drawer",
          drawer: trimmedDrawer,
          availableDrawers: drawerRes.availableDrawers || [],
          message: drawerRes.message,
        });
      }

      const drawerPayload = {
        drawer: drawerRes.drawerTitle,
        selectionState: snapshot.selectionState || record.selectionState || "selected",
        manifestLoaded: Boolean(snapshot.manifestLoaded),
        fieldCount: drawerRes.fieldKeys.length,
        fieldKeys: drawerRes.fieldKeys,
        fields: drawerRes.fields,
      };

      return buildBoundedOrganizedViewEnvelope({
        record,
        snapshot,
        view: "drawer",
        drawer: drawerRes.drawerTitle,
        chunkIndex,
        viewPayloadObj: drawerPayload,
        onVerifiedChunkRead: handleVerifiedOrganizedChunkRead,
      });
    }

    if (view === "field") {
      const fieldRes = resolveFieldTarget(snapshot, trimmedFieldKey, record);
      if (!fieldRes.ok) {
        return finalizeResponse({
          ok: false,
          status: "invalid_request",
          code: fieldRes.code,
          reportId: record.reportId,
          productId: record.productId,
          benchSessionId: record.benchSessionId,
          benchRevision: record.benchRevision,
          view: "field",
          fieldKey: trimmedFieldKey,
          message: fieldRes.message,
        });
      }

      const fieldPayload = {
        fieldKey: fieldRes.fieldKey,
        ...(fieldRes.requestedAlias ? { requestedAlias: fieldRes.requestedAlias } : {}),
        selectionState: snapshot.selectionState || record.selectionState || "selected",
        manifestLoaded: Boolean(snapshot.manifestLoaded),
        field: fieldRes.field,
      };

      return buildBoundedOrganizedViewEnvelope({
        record,
        snapshot,
        view: "field",
        fieldKey: fieldRes.fieldKey,
        chunkIndex,
        viewPayloadObj: fieldPayload,
        onVerifiedChunkRead: handleVerifiedOrganizedChunkRead,
      });
    }
  }

  const chunks = record.reportChunks;
  if (chunkIndex >= chunks.length) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "chunk_index_out_of_range",
      reportId: record.reportId,
      section: "report",
      chunkIndex,
      chunkCount: chunks.length,
      message: `chunkIndex ${chunkIndex} is out of bounds for report with ${chunks.length} chunk(s).`,
    });
  }

  const updatedMeta = activateOrRenewLiveReadPin(
    state,
    record,
    "report",
    chunkIndex,
    nowMs
  );
  const liveMetaFields = buildLiveReadMetadata(updatedMeta);
  const previewMetaFields = buildPreviewReadMetadata();

  const chunkText = chunks[chunkIndex];
  const hasMoreChunks = chunkIndex + 1 < chunks.length;

  return finalizeResponse({
    ok: true,
    status: "ok",
    reportId: record.reportId,
    productId: record.productId,
    productTitle: record.productTitle,
    mode: record.mode,
    sectionKey: record.sectionKey,
    sectionLabel: record.sectionLabel,
    section: "report",
    uiAuditState: record.uiAuditState,
    capturedAt: record.capturedAt,
    storedAt: record.storedAt,
    expiresAt: record.expiresAt,
    runIdentity: record.runIdentity,
    runTimestamp: record.runTimestamp,
    ...liveMetaFields,
    ...previewMetaFields,
    limitUsed: record.limitUsed,
    clipboardPartCount: record.clipboardPartCount,
    activePartIndex: record.activePartIndex,
    chunkIndex,
    chunkCount: chunks.length,
    chunkUtf8Bytes: utf8ByteLength(chunkText),
    totalUtf8Bytes: record.reportUtf8Bytes,
    hasMoreChunks,
    nextChunkIndex: hasMoreChunks ? chunkIndex + 1 : null,
    text: chunkText,
  });
}