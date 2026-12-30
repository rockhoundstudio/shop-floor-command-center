// FILE: app/utils/meta-injector.report-cache-state.server.js
import { Buffer } from "node:buffer";
import { createHash, timingSafeEqual } from "node:crypto";
import {
  MAX_CHUNK_UTF8_BYTES,
  MAX_RESPONSE_UTF8_BYTES,
  LIVE_BENCH_MODE,
  utf8ByteLength,
  isPlainObject,
  canonicalizeJsonValue,
  buildEnvelopeBoundedTextChunks,
  getMutableLivePinEnvelopeBounds,
} from "./meta-injector.sidekick-report-views.server.js";

export const THEME_PREVIEW_OBSERVATION_MODE = "theme_preview_observation";
export const PREVIEW_OBSERVATION_PROVENANCE =
  "UNTRUSTED_CLIENT_DESIGN_MODE_DOM_OBSERVATION";

const CACHE_GLOBAL_KEY = "__ROCKHOUND_META_INJECTOR_SIDEKICK_REPORT_CACHE_V1__";
// Incremented to 5 so in-process module reloads (HMR) initialize isolated
// theme_preview_observation pairing/session registries cleanly alongside
// existing manual and live_bench_state stores.
const CACHE_SCHEMA_VERSION = 5;
export const GEMINI_GROUNDED_RESEARCH_MODE = "gemini_grounded_research";
export const LIVE_PAGE_AUDIT_MODE = "live_page_audit";

export const TTL_MS = 30 * 60 * 1000;
export const MAX_FUTURE_SKEW_MS = 2 * 60 * 1000;

export const READ_PIN_IDLE_EXTENSION_MS = 3 * 60 * 1000;
export const READ_PIN_MAX_LIFETIME_MS = 10 * 60 * 1000;
export const MAX_PINNED_DETACHED_PER_SESSION = 2;
export const MAX_PINNED_DETACHED_PER_SHOP = 4;

export const MAX_REPORTS_PER_SHOP = 20;
export const MAX_REPORTS_GLOBAL = 200;
export const MAX_LIVE_SESSIONS_PER_SHOP = 8;
export const MAX_LIVE_SESSIONS_GLOBAL = 64;
export const MAX_TOTAL_BYTES = 20 * 1024 * 1024;

// Isolated Multi Tools preview observation bounds
export const PREVIEW_PAIRING_TTL_MS = 3 * 60 * 1000;
export const PREVIEW_PAIRING_MAX_ATTEMPTS = 5;
export const PREVIEW_PAIRING_MAX_ACTIVE_PER_SHOP = 3;
export const PREVIEW_PAIRING_MAX_ACTIVE_GLOBAL = 64;
export const PREVIEW_PAIRING_EXCHANGE_WINDOW_MS = 60 * 1000;
export const PREVIEW_PAIRING_EXCHANGE_MAX_PER_WINDOW = 15;
export const PREVIEW_PAIRING_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export const PREVIEW_SESSION_IDLE_TTL_MS = 15 * 60 * 1000;
export const PREVIEW_SESSION_HARD_TTL_MS = 30 * 60 * 1000;
export const PREVIEW_OBSERVATION_STALE_SECONDS = 90;
export const PREVIEW_OBSERVE_MIN_INTERVAL_MS = 400;
export const MAX_PREVIEW_SESSIONS_PER_SHOP = 2;
export const MAX_PREVIEW_SESSIONS_GLOBAL = 32;
export const MAX_PREVIEW_OBSERVATION_UTF8_BYTES = 16 * 1024;

export const MAX_FULL_TEXT_CODE_UNITS = 1024 * 1024;
export const MAX_FULL_TEXT_UTF8_BYTES = 1024 * 1024;
export const MAX_UI_AUDIT_UTF8_BYTES = 32 * 1024;

export const MIN_LIST_LIMIT = 1;
export const DEFAULT_LIST_LIMIT = 3;
export const MAX_LIST_LIMIT = 5;

export const PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
export const BENCH_SESSION_ID_REGEX = /^[A-Za-z0-9._:-]{6,120}$/;
export const PREVIEW_SESSION_ID_REGEX = /^obs_[a-f0-9]{24}$/;
export const THEME_ID_REGEX = /^\d{1,32}$/;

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

export function getCacheState() {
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

export function getShopStats(state, shop) {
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

export function createInitialRecordMeta() {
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

export function getOrCreateRecordMeta(state, reportId) {
  let meta = state.recordMetaById.get(reportId);
  if (!meta) {
    meta = createInitialRecordMeta();
    state.recordMetaById.set(reportId, meta);
  }
  return meta;
}

export function getEffectivePinExpiresAtMs(meta) {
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

export function hasActiveReadPin(meta, nowMs) {
  const effectivePinExp = getEffectivePinExpiresAtMs(meta);
  if (effectivePinExp === null) {
    return false;
  }
  return nowMs < effectivePinExp;
}

export function isRecordSuperseded(state, record) {
  if (!record) {
    return false;
  }
  const meta = state.recordMetaById.get(record.reportId);
  return Boolean(meta && meta.isSuperseded === true);
}

export function activateOrRenewLiveReadPin(state, record, section, chunkIndex, nowMs) {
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

export function enforceDetachedPinCaps(state, shop, benchSessionId, nowMs) {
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

export function detachOrRemoveLiveRecord(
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

export function validateShop(shop) {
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

export function containsRecognizableCredentials(text) {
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

export function inspectAuditValue(value, depth = 0) {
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
export function normalizeUiAudit(uiAudit) {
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

export function computePreviewObservationAgeSeconds(record, nowMs) {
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
export function planVerifiedRecordChunksAndEnvelopes({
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

export function parseStrictIsoTimestamp(value) {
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

export function sanitizeOptionalShortString(value, maxCodeUnits = 300) {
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

export function sanitizeOptionalNumber(value) {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return null;
}

export function sanitizePartsMetadata(parts, activePartIndex) {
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

export function computeReportId({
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

export function buildLiveSessionCompositeKey(shop, benchSessionId) {
  return `${shop}::${benchSessionId}`;
}

export function buildPreviewSessionCompositeKey(shop, observationSessionId) {
  return `${shop}::${observationSessionId}`;
}

export function buildPreviewPairingCompositeKey(shop, codeHashHex) {
  return `${shop}::${codeHashHex}`;
}

export function sha256Hex(value) {
  return createHash("sha256").update(String(value), "utf8").digest("hex");
}

export function timingSafeHexEqual(hexA, hexB) {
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

export function removeRecordFromState(state, record, reason = "evicted") {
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

export function removeLiveSessionSlot(
  state,
  sessionEntry,
  reason = "expired",
  nowMs = Date.now()
) {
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

export function removePreviewPairingEntry(state, pairingEntry) {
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

export function removePreviewSessionSlot(state, sessionEntry, reason = "expired") {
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

export function purgeExpiredPreviewRegistries(state, nowMs) {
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

export function purgeExpiredRecords(state, nowMs) {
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

export function compareOldestFirst(a, b) {
  if (a.capturedAtMs !== b.capturedAtMs) {
    return a.capturedAtMs - b.capturedAtMs;
  }
  if (a.storedAtMs !== b.storedAtMs) {
    return a.storedAtMs - b.storedAtMs;
  }
  return a.reportId.localeCompare(b.reportId);
}

export function compareNewestFirst(a, b) {
  if (a.capturedAtMs !== b.capturedAtMs) {
    return b.capturedAtMs - a.capturedAtMs;
  }
  if (a.storedAtMs !== b.storedAtMs) {
    return b.storedAtMs - a.storedAtMs;
  }
  return a.reportId.localeCompare(b.reportId);
}

export function compareLiveSessionsOldestFirst(a, b) {
  if (a.updatedAtMs !== b.updatedAtMs) {
    return a.updatedAtMs - b.updatedAtMs;
  }
  return a.benchSessionId.localeCompare(b.benchSessionId);
}

export function compareLiveSessionsNewestFirst(a, b) {
  if (a.updatedAtMs !== b.updatedAtMs) {
    return b.updatedAtMs - a.updatedAtMs;
  }
  return a.benchSessionId.localeCompare(b.benchSessionId);
}

export function comparePreviewSessionsOldestFirst(a, b) {
  if (a.updatedAtMs !== b.updatedAtMs) {
    return a.updatedAtMs - b.updatedAtMs;
  }
  return a.observationSessionId.localeCompare(b.observationSessionId);
}

export function enforceManualCapacityLimits(
  state,
  targetShop,
  incomingBytes,
  nowMs = Date.now()
) {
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

export function enforceLiveSessionCapacityLimits(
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

export function enforcePreviewSessionCapacityLimits(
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

export function formatRecordMetadata(record, nowMs = Date.now()) {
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
      record.selectionState === "unsaved_intake_draft"
        ? "Snapshot reflects unsaved Tab 1 intake browser draft at clientStateChangedAt (productId is null; not created or saved in Shopify). Volatile process RAM only; server receipt time (serverReceivedAt) does not prove saved store state."
        : record.selectionState === "unselected_preview"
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

export function formatLiveSessionSlotSummary(sessionEntry) {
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