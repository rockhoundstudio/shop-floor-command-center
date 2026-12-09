// ============================================================================
// ROCKHOUND STUDIO — BENCH V2 BROWSER REVIEW SESSION & PAIRING AUTHORITY
// File: app/utils/bench-v2.browser-review-session.server.js
//
// Server-only single-process volatile RAM registry, server-authoritative saved
// baseline pairing mint, one-time pairing code exchange, opaque session token
// authentication, status inspection, and session/shop revocation authority for
// purpose-scoped rendered browser-page visual reviews.
// ============================================================================

import { Buffer } from "node:buffer";
import {
  createHash,
  randomBytes,
  randomInt,
  timingSafeEqual
} from "node:crypto";
import { loadSingleProductBaselineSnapshot } from "./bench-v2.baseline.server.jsx";

export const BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE = "bench_v2_browser_review";
export const BENCH_V2_BROWSER_REVIEW_PURPOSE = "bench_v2_browser_review";

export const ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS = Object.freeze([
  "single_frame_review",
  "multi_frame_comparison"
]);

export const ALLOWED_ANALYSIS_INTENTS_SET = new Set(
  ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS
);

const BROWSER_REVIEW_GLOBAL_KEY =
  "__ROCKHOUND_BENCH_V2_BROWSER_REVIEW_COORDINATOR_V1__";
const BROWSER_REVIEW_STATE_VERSION = 1;

const PAIRING_TTL_MS = 3 * 60 * 1000;
const PAIRING_MAX_FAILED_ATTEMPTS = 5;
const MAX_ACTIVE_PAIRINGS_PER_SHOP = 2;
const MAX_ACTIVE_PAIRINGS_GLOBAL = 16;
const PAIRING_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PAIRING_CODE_RAW_LENGTH = 12;

const EXCHANGE_THROTTLE_WINDOW_MS = 60 * 1000;
const EXCHANGE_MAX_ATTEMPTS_GLOBAL_WINDOW = 15;
const EXCHANGE_MAX_ATTEMPTS_PER_SHOP_WINDOW = 10;

export const SESSION_IDLE_TTL_MS = 15 * 60 * 1000;
const SESSION_HARD_TTL_MS = 30 * 60 * 1000;
const MAX_SESSIONS_PER_SHOP = 2;
const MAX_SESSIONS_GLOBAL = 16;
export const MAX_PUBLISHED_REPORTS_PER_SESSION = 20;
const MAX_COORDINATOR_STATE_BYTES = 2 * 1024 * 1024;

const MAX_SOURCE_CONTEXT_UTF8_BYTES = 12 * 1024;

const PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
const BASELINE_REV_TOKEN_REGEX = /^brev_[a-f0-9]{64}$/;
const OBSERVATION_SESSION_ID_REGEX = /^brev_obs_[a-f0-9]{24}$/;
const REVIEW_TOKEN_REGEX = /^brtok_[A-Za-z0-9_-]{32,96}$/;
const NORMALIZED_PAIRING_CODE_REGEX = /^[A-HJ-NP-Z2-9]{12}$/;

const CREDENTIAL_SCRUB_PATTERNS = Object.freeze([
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
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/i,
  /\b(?:access_token|refresh_token|client_secret|private_key|api_key|authorization|review_token|obs_token)\b\s*[:=]\s*["']?[A-Za-z0-9._~+/=-]{12,}/i
]);

const ALLOWLISTED_BASELINE_METAFIELD_KEYS = Object.freeze([
  "custom.piece_name",
  "custom.stone_family",
  "custom.material",
  "custom.primary_medium",
  "custom.secondary_medium",
  "custom.origin_location",
  "custom.origin_page_handle",
  "custom.collection_name",
  "custom.found_object",
  "custom.treated",
  "custom.is_one_of_a_kind",
  "custom.surface_finish",
  "custom.color_pattern",
  "custom.primary_color",
  "custom.secondary_colors",
  "custom.dimensions_mm",
  "custom.weight_grams",
  "custom.jewelry_type",
  "custom.setting_ready",
  "custom.bail_included",
  "custom.jewelry_finding_type",
  "custom.wire_material",
  "custom.chain_material",
  "custom.chain_link_type",
  "custom.chain_cord_length_in",
  "custom.honest_flaws_and_character",
  "custom.mohs_hardness",
  "custom.specific_gravity",
  "custom.crystal_system",
  "custom.luster",
  "custom.cleavage",
  "custom.fracture_pattern",
  "custom.diaphaneity",
  "custom.mineral_class",
  "custom.rock_composition",
  "custom.rock_formation",
  "custom.geological_age"
]);

export const SINGLE_PROCESS_SCOPE_NOTE =
  "Single-process volatile RAM coordinator only; state does not persist across worker restarts or coordinate across separate server instances.";

const REMOTE_REVOKE_HONESTY_NOTE =
  "Server-side session credentials and unspent pairing codes were revoked immediately in this worker process, blocking any further frame uploads or Vision dispatches and discarding any late in-flight result. Remote server revoke alone does not stop an active browser MediaStreamTrack in another open tab until that tab observes revocation or the user clicks Stop / Stop sharing in the browser.";

export function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function utf8ByteLength(value) {
  return Buffer.byteLength(String(value ?? ""), "utf8");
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

export function containsRecognizableCredentials(text) {
  if (typeof text !== "string" || text.length === 0) {
    return false;
  }
  const rawGeminiKey =
    typeof process.env.GEMINI_API_KEY === "string"
      ? process.env.GEMINI_API_KEY.trim()
      : "";
  if (rawGeminiKey.length >= 6 && text.includes(rawGeminiKey)) {
    return true;
  }
  for (let i = 0; i < CREDENTIAL_SCRUB_PATTERNS.length; i += 1) {
    if (CREDENTIAL_SCRUB_PATTERNS[i].test(text)) {
      return true;
    }
  }
  return false;
}

export function cleanSafeControlChars(value) {
  return String(value ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim();
}

function validateShopDomain(rawShop) {
  if (typeof rawShop !== "string") {
    return { ok: false, message: "A non-empty authenticated shop string is required." };
  }
  const normalized = rawShop.trim().toLowerCase();
  if (
    !normalized ||
    normalized.length > 255 ||
    /\s/.test(normalized) ||
    containsRecognizableCredentials(normalized)
  ) {
    return { ok: false, message: "Invalid authenticated shop identifier." };
  }
  return { ok: true, shop: normalized };
}

export function validateExactProductGid(rawProductId) {
  if (typeof rawProductId !== "string") {
    return {
      ok: false,
      message: "productId is required and must match gid://shopify/Product/<digits>."
    };
  }
  const trimmed = rawProductId.trim();
  if (!PRODUCT_GID_REGEX.test(trimmed)) {
    return {
      ok: false,
      message: "productId must match exact gid://shopify/Product/<digits>."
    };
  }
  return { ok: true, productId: trimmed };
}

export function getCoordinatorState() {
  const existing = globalThis[BROWSER_REVIEW_GLOBAL_KEY];
  if (
    existing &&
    typeof existing === "object" &&
    existing.version === BROWSER_REVIEW_STATE_VERSION &&
    existing.pairingsById instanceof Map &&
    existing.shopPairings instanceof Map &&
    existing.sessionsById instanceof Map &&
    existing.shopSessions instanceof Map &&
    existing.shopExchangeWindows instanceof Map &&
    existing.globalExchangeWindow &&
    typeof existing.totalBytes === "number"
  ) {
    return existing;
  }

  const initialized = {
    version: BROWSER_REVIEW_STATE_VERSION,
    createdAtMs: Date.now(),
    totalBytes: 0,
    pairingsById: new Map(),
    shopPairings: new Map(),
    sessionsById: new Map(),
    shopSessions: new Map(),
    globalExchangeWindow: {
      count: 0,
      resetAtMs: 0
    },
    shopExchangeWindows: new Map()
  };

  Object.defineProperty(globalThis, BROWSER_REVIEW_GLOBAL_KEY, {
    value: initialized,
    writable: false,
    enumerable: false,
    configurable: true
  });

  return initialized;
}

function removePairingRecord(state, entry) {
  if (!entry) return;
  if (state.pairingsById.delete(entry.pairingId)) {
    state.totalBytes = Math.max(0, state.totalBytes - (entry.estimatedBytes || 0));
  }
  const shopSet = state.shopPairings.get(entry.shop);
  if (shopSet) {
    shopSet.delete(entry.pairingId);
    if (shopSet.size === 0) {
      state.shopPairings.delete(entry.shop);
    }
  }
}

function terminateAndRemoveSessionRecord(state, session, reason = "expired") {
  if (!session) return false;
  session.revoked = true;
  session.revokeEpoch += 1;
  session.revokedReason = reason;

  if (session.inFlightAnalysis?.abortController) {
    try {
      session.inFlightAnalysis.abortController.abort();
    } catch {
      // Ignore abort cleanup error
    }
    session.inFlightAnalysis = null;
  }

  const existed = state.sessionsById.delete(session.observationSessionId);
  if (existed) {
    state.totalBytes = Math.max(0, state.totalBytes - (session.estimatedBytes || 0));
  }

  const shopSet = state.shopSessions.get(session.shop);
  if (shopSet) {
    shopSet.delete(session.observationSessionId);
    if (shopSet.size === 0) {
      state.shopSessions.delete(session.shop);
    }
  }
  return existed;
}

export function getEffectiveSessionExpiresAtMs(session) {
  return Math.min(session.idleExpiresAtMs, session.hardExpiresAtMs);
}

export function purgeExpiredBrowserReviewState(state, nowMs) {
  for (const entry of state.pairingsById.values()) {
    if (
      entry.used ||
      entry.expiresAtMs <= nowMs ||
      entry.failedAttempts >= PAIRING_MAX_FAILED_ATTEMPTS
    ) {
      removePairingRecord(state, entry);
    }
  }

  if (state.globalExchangeWindow.resetAtMs <= nowMs) {
    state.globalExchangeWindow.count = 0;
    state.globalExchangeWindow.resetAtMs = 0;
  }

  for (const [shopKey, win] of state.shopExchangeWindows.entries()) {
    if (!win || win.resetAtMs <= nowMs) {
      state.shopExchangeWindows.delete(shopKey);
    }
  }

  for (const session of state.sessionsById.values()) {
    if (session.revoked || getEffectiveSessionExpiresAtMs(session) <= nowMs) {
      terminateAndRemoveSessionRecord(state, session, "expired");
    }
  }
}

function enforcePairingCapacityLimits(state, targetShop, incomingBytes) {
  const shopSet = state.shopPairings.get(targetShop);
  if (shopSet && shopSet.size >= MAX_ACTIVE_PAIRINGS_PER_SHOP) {
    const shopEntries = [];
    for (const pid of shopSet) {
      const rec = state.pairingsById.get(pid);
      if (rec) shopEntries.push(rec);
    }
    shopEntries.sort((a, b) => a.createdAtMs - b.createdAtMs);
    const removeCount = shopEntries.length - MAX_ACTIVE_PAIRINGS_PER_SHOP + 1;
    for (let i = 0; i < removeCount && i < shopEntries.length; i += 1) {
      removePairingRecord(state, shopEntries[i]);
    }
  }

  if (state.pairingsById.size >= MAX_ACTIVE_PAIRINGS_GLOBAL) {
    const allEntries = Array.from(state.pairingsById.values()).sort(
      (a, b) => a.createdAtMs - b.createdAtMs
    );
    const removeCount = allEntries.length - MAX_ACTIVE_PAIRINGS_GLOBAL + 1;
    for (let i = 0; i < removeCount && i < allEntries.length; i += 1) {
      removePairingRecord(state, allEntries[i]);
    }
  }

  if (state.totalBytes + incomingBytes > MAX_COORDINATOR_STATE_BYTES) {
    const oldestPairings = Array.from(state.pairingsById.values()).sort(
      (a, b) => a.createdAtMs - b.createdAtMs
    );
    for (let i = 0; i < oldestPairings.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_COORDINATOR_STATE_BYTES) break;
      removePairingRecord(state, oldestPairings[i]);
    }
  }
}

function enforceSessionCapacityLimits(state, targetShop, incomingBytes) {
  const shopSet = state.shopSessions.get(targetShop);
  if (shopSet && shopSet.size >= MAX_SESSIONS_PER_SHOP) {
    const shopEntries = [];
    for (const sid of shopSet) {
      const sess = state.sessionsById.get(sid);
      if (sess) shopEntries.push(sess);
    }
    shopEntries.sort((a, b) => a.updatedAtMs - b.updatedAtMs);
    const removeCount = shopEntries.length - MAX_SESSIONS_PER_SHOP + 1;
    for (let i = 0; i < removeCount && i < shopEntries.length; i += 1) {
      terminateAndRemoveSessionRecord(state, shopEntries[i], "evicted_capacity");
    }
  }

  if (state.sessionsById.size >= MAX_SESSIONS_GLOBAL) {
    const allSessions = Array.from(state.sessionsById.values()).sort(
      (a, b) => a.updatedAtMs - b.updatedAtMs
    );
    const removeCount = allSessions.length - MAX_SESSIONS_GLOBAL + 1;
    for (let i = 0; i < removeCount && i < allSessions.length; i += 1) {
      terminateAndRemoveSessionRecord(state, allSessions[i], "evicted_capacity");
    }
  }

  if (state.totalBytes + incomingBytes > MAX_COORDINATOR_STATE_BYTES) {
    const oldestSessions = Array.from(state.sessionsById.values()).sort(
      (a, b) => a.updatedAtMs - b.updatedAtMs
    );
    for (let i = 0; i < oldestSessions.length; i += 1) {
      if (state.totalBytes + incomingBytes <= MAX_COORDINATOR_STATE_BYTES) break;
      terminateAndRemoveSessionRecord(state, oldestSessions[i], "evicted_memory_cap");
    }
  }
}

function stripHtmlForPlainExcerpt(rawHtml, maxChars = 800) {
  if (typeof rawHtml !== "string" || !rawHtml.trim()) {
    return "";
  }
  const stripped = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&(apos|#39);/gi, "'")
    .replace(/&mdash;/gi, "—")
    .replace(/&ndash;/gi, "–")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+/g, " ")
    .trim();

  if (stripped.length <= maxChars) {
    return stripped;
  }
  return `${stripped.slice(0, maxChars)}...`;
}

export function sanitizeBoundedContextString(rawVal, maxChars = 240) {
  if (typeof rawVal !== "string") {
    return null;
  }
  const cleaned = cleanSafeControlChars(rawVal);
  if (!cleaned || containsRecognizableCredentials(cleaned)) {
    return null;
  }
  return cleaned.length <= maxChars ? cleaned : `${cleaned.slice(0, maxChars)}...`;
}

function buildAuthoritativeSavedSourceContext(baselineSnapshot) {
  const nt = isPlainObject(baselineSnapshot.nativeTargets)
    ? baselineSnapshot.nativeTargets
    : {};
  const rawDescriptionHtml =
    typeof nt.descriptionHtml === "string" ? nt.descriptionHtml : "";
  const descriptionExcerpt = stripHtmlForPlainExcerpt(rawDescriptionHtml, 800);

  const allowlistedSavedMetafields = {};
  const currentMetafields = isPlainObject(baselineSnapshot.currentMetafields)
    ? baselineSnapshot.currentMetafields
    : {};

  for (let i = 0; i < ALLOWLISTED_BASELINE_METAFIELD_KEYS.length; i += 1) {
    const mfKey = ALLOWLISTED_BASELINE_METAFIELD_KEYS[i];
    const rawVal = currentMetafields[mfKey];
    if (rawVal === undefined || rawVal === null) continue;
    const strVal = sanitizeBoundedContextString(String(rawVal), 240);
    if (strVal !== null && strVal !== "" && strVal !== "[]") {
      allowlistedSavedMetafields[mfKey] = strVal;
    }
  }

  const rawMediaItems = Array.isArray(baselineSnapshot.mediaItems)
    ? baselineSnapshot.mediaItems
    : [];
  const photos = rawMediaItems.slice(0, 10).map((item, idx) =>
    Object.freeze({
      index: typeof item?.index === "number" ? item.index : idx,
      mediaId: sanitizeBoundedContextString(item?.id, 96),
      alt: sanitizeBoundedContextString(item?.alt, 160),
      width:
        typeof item?.width === "number" && Number.isFinite(item.width)
          ? item.width
          : null,
      height:
        typeof item?.height === "number" && Number.isFinite(item.height)
          ? item.height
          : null
    })
  );

  const singleVariantOffer =
    baselineSnapshot.variantTargetStatus === "single_variant_verified"
      ? Object.freeze({
          variantId: sanitizeBoundedContextString(
            baselineSnapshot.primaryVariantId,
            96
          ),
          priceUsd: sanitizeBoundedContextString(nt.price, 32),
          availableForSale:
            typeof baselineSnapshot.primaryVariantAvailableForSale === "boolean"
              ? baselineSnapshot.primaryVariantAvailableForSale
              : null
        })
      : null;

  const sourceContext = Object.freeze({
    authority: "SERVER_VERIFIED_SHOPIFY_SAVED_BASELINE",
    includesUnsavedBenchDrafts: false,
    productId: baselineSnapshot.productId,
    baselineRevisionToken: baselineSnapshot.baselineRevisionToken,
    baselineLoadedAt: sanitizeBoundedContextString(baselineSnapshot.loadedAt, 64),
    productUpdatedAt: sanitizeBoundedContextString(
      baselineSnapshot.productUpdatedAt,
      64
    ),
    productTitle: sanitizeBoundedContextString(baselineSnapshot.productTitle, 255),
    productHandle: sanitizeBoundedContextString(
      baselineSnapshot.productHandle,
      200
    ),
    productStatus: sanitizeBoundedContextString(
      baselineSnapshot.productStatus,
      32
    ),
    productVendor: sanitizeBoundedContextString(
      baselineSnapshot.productVendor,
      120
    ),
    productCategory: isPlainObject(baselineSnapshot.productCategory)
      ? Object.freeze({
          id: sanitizeBoundedContextString(
            baselineSnapshot.productCategory.id,
            120
          ),
          fullName: sanitizeBoundedContextString(
            baselineSnapshot.productCategory.fullName,
            240
          )
        })
      : null,
    variantTargetStatus: sanitizeBoundedContextString(
      baselineSnapshot.variantTargetStatus,
      64
    ),
    variantCount:
      typeof baselineSnapshot.variantCount === "number" &&
      Number.isInteger(baselineSnapshot.variantCount)
        ? baselineSnapshot.variantCount
        : null,
    singleVariantOffer,
    seo: isPlainObject(nt.seo)
      ? Object.freeze({
          title: sanitizeBoundedContextString(nt.seo.title, 120),
          description: sanitizeBoundedContextString(nt.seo.description, 240)
        })
      : null,
    descriptionHtmlCharLength: rawDescriptionHtml.length,
    descriptionExcerpt:
      descriptionExcerpt && !containsRecognizableCredentials(descriptionExcerpt)
        ? descriptionExcerpt
        : null,
    mediaSummary: Object.freeze({
      mediaCount:
        typeof baselineSnapshot.mediaCount === "number"
          ? baselineSnapshot.mediaCount
          : photos.length,
      photos: Object.freeze(photos)
    }),
    allowlistedSavedMetafields: Object.freeze(allowlistedSavedMetafields)
  });

  const serializedBytes = utf8ByteLength(JSON.stringify(sourceContext));
  if (serializedBytes > MAX_SOURCE_CONTEXT_UTF8_BYTES) {
    return null;
  }

  return sourceContext;
}

function generateCollisionCheckedPairingCode(state) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const chars = [];
    for (let i = 0; i < PAIRING_CODE_RAW_LENGTH; i += 1) {
      chars.push(
        PAIRING_CODE_ALPHABET[randomInt(0, PAIRING_CODE_ALPHABET.length)]
      );
    }
    const rawNormalized = chars.join("");
    const codeHashHex = sha256Hex(
      `bench_v2_browser_review_pair_v1::${rawNormalized}`
    );

    let collides = false;
    for (const existing of state.pairingsById.values()) {
      if (timingSafeHexEqual(existing.codeHashHex, codeHashHex)) {
        collides = true;
        break;
      }
    }

    if (!collides) {
      const displayCode = `${rawNormalized.slice(0, 4)}-${rawNormalized.slice(
        4,
        8
      )}-${rawNormalized.slice(8, 12)}`;
      return { displayCode, codeHashHex };
    }
  }
  return null;
}

function normalizeSubmittedPairingCode(rawCode) {
  if (typeof rawCode !== "string") {
    return null;
  }
  const stripped = rawCode.trim().toUpperCase().replace(/[\s-]+/g, "");
  if (!NORMALIZED_PAIRING_CODE_REGEX.test(stripped)) {
    return null;
  }
  return stripped;
}

function formatSafeSessionStatusSummary(session, nowMs) {
  const effectiveExpMs = getEffectiveSessionExpiresAtMs(session);
  return Object.freeze({
    observationSessionId: session.observationSessionId,
    purpose: session.purpose,
    boundProductId: session.boundProductId,
    boundProductTitle: session.boundProductTitle,
    boundBaselineRevisionToken: session.boundBaselineRevisionToken,
    boundBaselineLoadedAt: session.boundBaselineLoadedAt,
    highestReservedFrameRevision: session.highestReservedFrameRevision,
    nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
    completedFrameCount: session.completedFrameCount,
    analysisInFlight: Boolean(session.inFlightAnalysis),
    inFlightFrameRevision: session.inFlightAnalysis?.frameRevision ?? null,
    lastReportId: session.lastReportId,
    publishedReportCount: session.publishedReportIds.length,
    publishedReports: Object.freeze(
      session.publishedReportIds.map((item) =>
        Object.freeze({
          reportId: item.reportId,
          frameRevision: item.frameRevision,
          captureRef: item.captureRef,
          capturedAt: item.capturedAt
        })
      )
    ),
    createdAt: new Date(session.createdAtMs).toISOString(),
    expiresAt: new Date(effectiveExpMs).toISOString(),
    hardExpiresAt: new Date(session.hardExpiresAtMs).toISOString(),
    remainingIdleSeconds: Math.max(
      0,
      Math.floor((effectiveExpMs - nowMs) / 1000)
    )
  });
}

/**
- Mints a single-use 3-minute pairing code bound to `{ purpose, shop, productId,
- baselineRevisionToken, sourceContext }` after loading the authoritative saved
- Shopify product baseline server-side via `loadSingleProductBaselineSnapshot`.
 *
- Contract:
-   `mintBrowserReviewPairingCode({ shop, admin, productId, operatorContextNote = null })`
 */
export async function mintBrowserReviewPairingCode(options = {}) {
  if (!isPlainObject(options)) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "mintBrowserReviewPairingCode requires a plain options object."
    });
  }

  if (
    options.currentBaseline !== undefined ||
    options.baselineSnapshot !== undefined ||
    options.sourceContext !== undefined
  ) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "client_baseline_override_forbidden",
      message:
        "Client baseline payloads are not accepted; saved product baseline is loaded exclusively on the server."
    });
  }

  const shopCheck = validateShopDomain(options.shop);
  if (!shopCheck.ok) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message
    });
  }

  if (!options.admin || typeof options.admin.graphql !== "function") {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "missing_authenticated_admin_client",
      message: "An authenticated Shopify Admin GraphQL client is required."
    });
  }

  const prodCheck = validateExactProductGid(options.productId);
  if (!prodCheck.ok) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_product_id",
      message: prodCheck.message
    });
  }

  let operatorContextNote = null;
  if (
    options.operatorContextNote !== undefined &&
    options.operatorContextNote !== null
  ) {
    if (typeof options.operatorContextNote !== "string") {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "invalid_operator_context_note",
        message: "operatorContextNote must be a string or null when provided."
      });
    }
    const cleanedNote = cleanSafeControlChars(options.operatorContextNote);
    if (cleanedNote.length > 300) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "operator_context_note_too_long",
        message: "operatorContextNote exceeds the 300-character limit."
      });
    }
    if (containsRecognizableCredentials(cleanedNote)) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "credential_material_rejected",
        message: "operatorContextNote contains recognizable credential material."
      });
    }
    operatorContextNote = cleanedNote || null;
  }

  let baselineLoadResult;
  try {
    baselineLoadResult = await loadSingleProductBaselineSnapshot(
      options.admin,
      prodCheck.productId
    );
  } catch {
    return Object.freeze({
      ok: false,
      status: "unavailable",
      code: "server_baseline_load_failed",
      message: "Failed to load saved Shopify product baseline on the server."
    });
  }

  const snap = baselineLoadResult?.baselineSnapshot;
  if (
    !baselineLoadResult?.success ||
    !isPlainObject(snap) ||
    snap.productId !== prodCheck.productId ||
    typeof snap.baselineRevisionToken !== "string" ||
    !BASELINE_REV_TOKEN_REGEX.test(snap.baselineRevisionToken)
  ) {
    return Object.freeze({
      ok: false,
      status: "unavailable",
      code: "server_baseline_incomplete",
      message:
        "Server-side Shopify baseline read was incomplete or product was unavailable; refusing to mint an unverified browser-review session."
    });
  }

  const sourceContext = buildAuthoritativeSavedSourceContext(snap);
  if (!sourceContext) {
    return Object.freeze({
      ok: false,
      status: "error",
      code: "source_context_budget_exceeded",
      message:
        "Bounded saved baseline summary exceeded internal memory safety ceiling."
    });
  }

  const nowMs = Date.now();
  const state = getCoordinatorState();
  purgeExpiredBrowserReviewState(state, nowMs);

  const generated = generateCollisionCheckedPairingCode(state);
  if (!generated) {
    return Object.freeze({
      ok: false,
      status: "error",
      code: "pairing_code_generation_failed",
      message: "Unable to mint a unique pairing code; retry momentarily."
    });
  }

  const pairingId = `brpair_${randomBytes(8).toString("hex")}`;
  const expiresAtMs = nowMs + PAIRING_TTL_MS;
  const estimatedBytes =
    768 +
    utf8ByteLength(shopCheck.shop) +
    utf8ByteLength(JSON.stringify(sourceContext));

  enforcePairingCapacityLimits(state, shopCheck.shop, estimatedBytes);
  if (state.totalBytes + estimatedBytes > MAX_COORDINATOR_STATE_BYTES) {
    return Object.freeze({
      ok: false,
      status: "unavailable",
      code: "coordinator_memory_cap_reached",
      message:
        "Browser-review coordinator in-memory capacity is full; revoke an existing session before minting."
    });
  }

  const pairingRecord = {
    pairingId,
    purpose: BENCH_V2_BROWSER_REVIEW_PURPOSE,
    shop: shopCheck.shop,
    codeHashHex: generated.codeHashHex,
    boundProductId: prodCheck.productId,
    boundProductTitle: sourceContext.productTitle,
    boundBaselineRevisionToken: snap.baselineRevisionToken,
    boundBaselineLoadedAt: sourceContext.baselineLoadedAt,
    boundProductUpdatedAt: sourceContext.productUpdatedAt,
    sourceContext,
    operatorContextNote,
    createdAtMs: nowMs,
    expiresAtMs,
    failedAttempts: 0,
    used: false,
    estimatedBytes
  };

  state.pairingsById.set(pairingId, pairingRecord);
  state.totalBytes += estimatedBytes;

  let shopSet = state.shopPairings.get(shopCheck.shop);
  if (!shopSet) {
    shopSet = new Set();
    state.shopPairings.set(shopCheck.shop, shopSet);
  }
  shopSet.add(pairingId);

  return Object.freeze({
    ok: true,
    status: "minted",
    purpose: BENCH_V2_BROWSER_REVIEW_PURPOSE,
    pairingCode: generated.displayCode,
    boundProductId: pairingRecord.boundProductId,
    boundProductTitle: pairingRecord.boundProductTitle,
    boundBaselineRevisionToken: pairingRecord.boundBaselineRevisionToken,
    boundBaselineLoadedAt: pairingRecord.boundBaselineLoadedAt,
    expiresAt: new Date(expiresAtMs).toISOString(),
    ttlSeconds: Math.floor(PAIRING_TTL_MS / 1000),
    processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
  });
}

/**
- Exchanges a single-use pairing code for a high-entropy `brtok_...` session
- token. Derives shop, product, and saved baseline strictly from the matched
- server pairing entry (never from caller claims).
 *
- Contract:
-   `exchangeBrowserReviewPairingCode({ pairingCode, authenticatedShop = null, clientClaims = null })`
 */
export function exchangeBrowserReviewPairingCode(options = {}) {
  if (!isPlainObject(options)) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "exchangeBrowserReviewPairingCode requires a plain options object."
    });
  }

  if (
    Object.prototype.hasOwnProperty.call(options, "shop") ||
    Object.prototype.hasOwnProperty.call(options, "sourceContext")
  ) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "shop_or_context_claim_forbidden",
      message:
        "Caller shop and sourceContext claims are forbidden on pairing exchange."
    });
  }

  let verifiedAuthShop = null;
  if (
    options.authenticatedShop !== undefined &&
    options.authenticatedShop !== null
  ) {
    const shopCheck = validateShopDomain(options.authenticatedShop);
    if (!shopCheck.ok) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "invalid_authenticated_shop",
        message: shopCheck.message
      });
    }
    verifiedAuthShop = shopCheck.shop;
  }

  let expectedProductIdClaim = null;
  if (options.clientClaims !== undefined && options.clientClaims !== null) {
    if (!isPlainObject(options.clientClaims)) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "invalid_client_claims",
        message: "clientClaims must be a plain object or null when provided."
      });
    }
    if (Object.prototype.hasOwnProperty.call(options.clientClaims, "shop")) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "shop_claim_forbidden",
        message: "shop field is forbidden inside clientClaims."
      });
    }
    if (
      options.clientClaims.expectedPurpose !== undefined &&
      options.clientClaims.expectedPurpose !== null &&
      options.clientClaims.expectedPurpose !== BENCH_V2_BROWSER_REVIEW_PURPOSE
    ) {
      return Object.freeze({
        ok: false,
        status: "forbidden",
        code: "purpose_mismatch",
        message: "Requested pairing purpose does not match bench_v2_browser_review."
      });
    }
    if (
      options.clientClaims.expectedProductId !== undefined &&
      options.clientClaims.expectedProductId !== null
    ) {
      const prodClaimCheck = validateExactProductGid(
        options.clientClaims.expectedProductId
      );
      if (!prodClaimCheck.ok) {
        return Object.freeze({
          ok: false,
          status: "invalid_request",
          code: "invalid_expected_product_id",
          message: prodClaimCheck.message
        });
      }
      expectedProductIdClaim = prodClaimCheck.productId;
    }
  }

  const nowMs = Date.now();
  const state = getCoordinatorState();
  purgeExpiredBrowserReviewState(state, nowMs);

  // Process-wide exchange rate limit
  if (state.globalExchangeWindow.resetAtMs <= nowMs) {
    state.globalExchangeWindow.count = 0;
    state.globalExchangeWindow.resetAtMs = nowMs + EXCHANGE_THROTTLE_WINDOW_MS;
  }
  state.globalExchangeWindow.count += 1;
  if (
    state.globalExchangeWindow.count > EXCHANGE_MAX_ATTEMPTS_GLOBAL_WINDOW
  ) {
    return Object.freeze({
      ok: false,
      status: "rate_limited",
      code: "pairing_exchange_rate_limited",
      message:
        "Too many pairing exchange attempts in this worker window; wait before retrying."
    });
  }

  if (verifiedAuthShop) {
    let shopWin = state.shopExchangeWindows.get(verifiedAuthShop);
    if (!shopWin || shopWin.resetAtMs <= nowMs) {
      shopWin = {
        count: 0,
        resetAtMs: nowMs + EXCHANGE_THROTTLE_WINDOW_MS
      };
      state.shopExchangeWindows.set(verifiedAuthShop, shopWin);
    }
    shopWin.count += 1;
    if (shopWin.count > EXCHANGE_MAX_ATTEMPTS_PER_SHOP_WINDOW) {
      return Object.freeze({
        ok: false,
        status: "rate_limited",
        code: "pairing_exchange_rate_limited",
        message:
          "Too many pairing exchange attempts for this shop; wait before retrying."
      });
    }
  }

  const normalizedCode = normalizeSubmittedPairingCode(options.pairingCode);
  if (!normalizedCode) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_pairing_code_format",
      message:
        "Pairing code must be a 12-character unambiguous alphanumeric code (XXXX-XXXX-XXXX)."
    });
  }

  const candidateHashHex = sha256Hex(
    `bench_v2_browser_review_pair_v1::${normalizedCode}`
  );

  const activeEntries = Array.from(state.pairingsById.values());
  let matchedEntry = null;

  // Scan all active entries without early exit for uniform comparison flow
  for (let i = 0; i < activeEntries.length; i += 1) {
    const entry = activeEntries[i];
    if (!entry || entry.used || entry.expiresAtMs <= nowMs) {
      continue;
    }
    const hashMatches = timingSafeHexEqual(entry.codeHashHex, candidateHashHex);
    if (hashMatches) {
      matchedEntry = entry;
    }
  }

  if (!matchedEntry) {
    for (let i = 0; i < activeEntries.length; i += 1) {
      const entry = activeEntries[i];
      if (!entry || entry.used) continue;
      if (!verifiedAuthShop || entry.shop === verifiedAuthShop) {
        entry.failedAttempts += 1;
        if (entry.failedAttempts >= PAIRING_MAX_FAILED_ATTEMPTS) {
          removePairingRecord(state, entry);
        }
      }
    }
    return Object.freeze({
      ok: false,
      status: "unauthorized",
      code: "pairing_code_invalid_or_expired",
      message:
        "Pairing code is invalid, expired, already used, or locked out."
    });
  }

  if (verifiedAuthShop && matchedEntry.shop !== verifiedAuthShop) {
    matchedEntry.failedAttempts += 1;
    if (matchedEntry.failedAttempts >= PAIRING_MAX_FAILED_ATTEMPTS) {
      removePairingRecord(state, matchedEntry);
    }
    return Object.freeze({
      ok: false,
      status: "forbidden",
      code: "shop_ownership_mismatch",
      message: "Pairing code does not belong to the authenticated shop."
    });
  }

  let matchedShopWin = state.shopExchangeWindows.get(matchedEntry.shop);
  if (!matchedShopWin || matchedShopWin.resetAtMs <= nowMs) {
    matchedShopWin = {
      count: 0,
      resetAtMs: nowMs + EXCHANGE_THROTTLE_WINDOW_MS
    };
    state.shopExchangeWindows.set(matchedEntry.shop, matchedShopWin);
  }
  matchedShopWin.count += 1;
  if (matchedShopWin.count > EXCHANGE_MAX_ATTEMPTS_PER_SHOP_WINDOW) {
    return Object.freeze({
      ok: false,
      status: "rate_limited",
      code: "pairing_exchange_rate_limited",
      message:
        "Too many pairing exchange attempts for this shop; wait before retrying."
    });
  }

  if (
    expectedProductIdClaim &&
    expectedProductIdClaim !== matchedEntry.boundProductId
  ) {
    matchedEntry.failedAttempts += 1;
    if (matchedEntry.failedAttempts >= PAIRING_MAX_FAILED_ATTEMPTS) {
      removePairingRecord(state, matchedEntry);
    }
    return Object.freeze({
      ok: false,
      status: "forbidden",
      code: "product_scope_mismatch",
      message:
        "Pairing code is bound to a different Shopify Product GID than expectedProductId."
    });
  }

  // Consume single-use pairing code atomically BEFORE minting session credentials
  matchedEntry.used = true;
  removePairingRecord(state, matchedEntry);

  const observationSessionId = `brev_obs_${randomBytes(12).toString("hex")}`;
  const reviewToken = `brtok_${randomBytes(32).toString("base64url")}`;
  const tokenHashHex = sha256Hex(
    `bench_v2_browser_review_token_v1::${observationSessionId}::${reviewToken}`
  );

  const idleExpiresAtMs = nowMs + SESSION_IDLE_TTL_MS;
  const hardExpiresAtMs = nowMs + SESSION_HARD_TTL_MS;
  const effectiveExpiresAtMs = Math.min(idleExpiresAtMs, hardExpiresAtMs);
  const estimatedBytes =
    1024 +
    utf8ByteLength(matchedEntry.shop) +
    utf8ByteLength(JSON.stringify(matchedEntry.sourceContext));

  enforceSessionCapacityLimits(state, matchedEntry.shop, estimatedBytes);
  if (state.totalBytes + estimatedBytes > MAX_COORDINATOR_STATE_BYTES) {
    return Object.freeze({
      ok: false,
      status: "unavailable",
      code: "coordinator_memory_cap_reached",
      message:
        "Browser-review coordinator memory cap is full; single-use pairing code was consumed without opening a session."
    });
  }

  const sessionRecord = {
    purpose: BENCH_V2_BROWSER_REVIEW_PURPOSE,
    shop: matchedEntry.shop,
    observationSessionId,
    tokenHashHex,
    boundProductId: matchedEntry.boundProductId,
    boundProductTitle: matchedEntry.boundProductTitle,
    boundBaselineRevisionToken: matchedEntry.boundBaselineRevisionToken,
    boundBaselineLoadedAt: matchedEntry.boundBaselineLoadedAt,
    boundProductUpdatedAt: matchedEntry.boundProductUpdatedAt,
    sourceContext: matchedEntry.sourceContext,
    operatorContextNote: matchedEntry.operatorContextNote,
    createdAtMs: nowMs,
    updatedAtMs: nowMs,
    idleExpiresAtMs,
    hardExpiresAtMs,
    highestReservedFrameRevision: 0,
    completedFrameCount: 0,
    lastReportId: null,
    publishedReportIds: [],
    inFlightAnalysis: null,
    revokeEpoch: 0,
    revoked: false,
    revokedReason: null,
    estimatedBytes
  };

  state.sessionsById.set(observationSessionId, sessionRecord);
  state.totalBytes += estimatedBytes;

  let shopSessSet = state.shopSessions.get(matchedEntry.shop);
  if (!shopSessSet) {
    shopSessSet = new Set();
    state.shopSessions.set(matchedEntry.shop, shopSessSet);
  }
  shopSessSet.add(observationSessionId);

  return Object.freeze({
    ok: true,
    status: "paired",
    purpose: BENCH_V2_BROWSER_REVIEW_PURPOSE,
    mode: BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE,
    observationSessionId,
    reviewToken,
    boundProductId: sessionRecord.boundProductId,
    boundProductTitle: sessionRecord.boundProductTitle,
    boundBaselineRevisionToken: sessionRecord.boundBaselineRevisionToken,
    boundBaselineLoadedAt: sessionRecord.boundBaselineLoadedAt,
    nextExpectedFrameRevision: 1,
    allowedAnalysisIntents: ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS,
    expiresAt: new Date(effectiveExpiresAtMs).toISOString(),
    hardExpiresAt: new Date(hardExpiresAtMs).toISOString(),
    processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
  });
}

/**
- Returns sanitized pending-pairing and active-session summaries for an
- Admin-authenticated `shop` (optionally filtered by exact `productId`).
 *
- Contract:
-   `getBrowserReviewStatusByShop({ shop, productId = null })`
 */
export function getBrowserReviewStatusByShop(options = {}) {
  if (!isPlainObject(options)) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "getBrowserReviewStatusByShop requires a plain options object."
    });
  }

  const shopCheck = validateShopDomain(options.shop);
  if (!shopCheck.ok) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message
    });
  }

  let filterProductId = null;
  if (options.productId !== undefined && options.productId !== null) {
    const prodCheck = validateExactProductGid(options.productId);
    if (!prodCheck.ok) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "invalid_product_id",
        message: prodCheck.message
      });
    }
    filterProductId = prodCheck.productId;
  }

  const nowMs = Date.now();
  const state = getCoordinatorState();
  purgeExpiredBrowserReviewState(state, nowMs);

  const activePairings = [];
  const shopPairingSet = state.shopPairings.get(shopCheck.shop);
  if (shopPairingSet) {
    for (const pid of shopPairingSet) {
      const p = state.pairingsById.get(pid);
      if (
        p &&
        p.shop === shopCheck.shop &&
        !p.used &&
        p.expiresAtMs > nowMs &&
        (!filterProductId || p.boundProductId === filterProductId)
      ) {
        activePairings.push(
          Object.freeze({
            boundProductId: p.boundProductId,
            boundProductTitle: p.boundProductTitle,
            boundBaselineRevisionToken: p.boundBaselineRevisionToken,
            expiresAt: new Date(p.expiresAtMs).toISOString(),
            failedAttempts: p.failedAttempts
          })
        );
      }
    }
  }

  const activeSessions = [];
  const shopSessionSet = state.shopSessions.get(shopCheck.shop);
  if (shopSessionSet) {
    for (const sid of shopSessionSet) {
      const sess = state.sessionsById.get(sid);
      if (
        sess &&
        sess.shop === shopCheck.shop &&
        !sess.revoked &&
        (!filterProductId || sess.boundProductId === filterProductId)
      ) {
        activeSessions.push(formatSafeSessionStatusSummary(sess, nowMs));
      }
    }
  }

  return Object.freeze({
    ok: true,
    status: "ok",
    mode: BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE,
    activePairingCount: activePairings.length,
    activePairings: Object.freeze(activePairings),
    activeSessionCount: activeSessions.length,
    activeSessions: Object.freeze(activeSessions),
    processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
  });
}

export function authenticatePairedSessionCredentials(
  state,
  rawObservationSessionId,
  rawReviewToken,
  nowMs
) {
  const sessionId =
    typeof rawObservationSessionId === "string"
      ? rawObservationSessionId.trim()
      : "";
  const reviewToken =
    typeof rawReviewToken === "string" ? rawReviewToken.trim() : "";

  if (
    !OBSERVATION_SESSION_ID_REGEX.test(sessionId) ||
    !REVIEW_TOKEN_REGEX.test(reviewToken)
  ) {
    return {
      ok: false,
      status: "unauthorized",
      code: "invalid_session_credentials",
      message: "Valid observationSessionId and reviewToken are required.",
      session: null
    };
  }

  const session = state.sessionsById.get(sessionId);
  if (
    !session ||
    session.revoked ||
    getEffectiveSessionExpiresAtMs(session) <= nowMs
  ) {
    if (session) {
      terminateAndRemoveSessionRecord(state, session, "expired");
    }
    return {
      ok: false,
      status: "not_found",
      code: "session_not_found",
      message:
        "Browser-review session was not found in this worker process (expired, revoked, or worker restarted); pair a fresh session from Bench V2.",
      session: null
    };
  }

  const candidateHashHex = sha256Hex(
    `bench_v2_browser_review_token_v1::${sessionId}::${reviewToken}`
  );
  if (!timingSafeHexEqual(session.tokenHashHex, candidateHashHex)) {
    return {
      ok: false,
      status: "unauthorized",
      code: "invalid_session_credentials",
      message: "Browser-review session token verification failed.",
      session: null
    };
  }

  return {
    ok: true,
    status: "ok",
    code: null,
    message: null,
    session
  };
}

/**
- Returns sanitized status for the paired browser-review tab using its opaque
- `observationSessionId` + `reviewToken` (allowing the capture tab to detect
- server-side revocation or expiry cleanly).
 *
- Contract:
-   `getBrowserReviewSessionStatusByToken({ observationSessionId, reviewToken })`
 */
export function getBrowserReviewSessionStatusByToken(options = {}) {
  if (!isPlainObject(options)) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      sessionActive: false,
      message:
        "getBrowserReviewSessionStatusByToken requires a plain options object."
    });
  }

  if (Object.prototype.hasOwnProperty.call(options, "shop")) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "shop_claim_forbidden",
      sessionActive: false,
      message: "Caller shop claims are forbidden on token-authenticated calls."
    });
  }

  const nowMs = Date.now();
  const state = getCoordinatorState();
  purgeExpiredBrowserReviewState(state, nowMs);

  const auth = authenticatePairedSessionCredentials(
    state,
    options.observationSessionId,
    options.reviewToken,
    nowMs
  );
  if (!auth.ok || !auth.session) {
    return Object.freeze({
      ok: false,
      status: auth.status,
      code: auth.code,
      sessionActive: false,
      message: auth.message,
      processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
    });
  }

  return Object.freeze({
    ok: true,
    status: "ok",
    sessionActive: true,
    session: formatSafeSessionStatusSummary(auth.session, nowMs),
    processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
  });
}

/**
- Revokes active browser-review sessions and unspent pairing codes owned by
- an Admin-authenticated `shop` (optionally scoped to `observationSessionId`
- or `productId` after verifying exact shop ownership). Aborts any waiting
- Vision controller and prevents late result publication.
 *
- Contract:
-   `revokeBrowserReviewByShop({ shop, observationSessionId = null, productId = null })`
 */
export function revokeBrowserReviewByShop(options = {}) {
  if (!isPlainObject(options)) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "revokeBrowserReviewByShop requires a plain options object."
    });
  }

  const shopCheck = validateShopDomain(options.shop);
  if (!shopCheck.ok) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_shop",
      message: shopCheck.message
    });
  }

  let targetSessionId = null;
  if (
    options.observationSessionId !== undefined &&
    options.observationSessionId !== null
  ) {
    const trimmedSid =
      typeof options.observationSessionId === "string"
        ? options.observationSessionId.trim()
        : "";
    if (!OBSERVATION_SESSION_ID_REGEX.test(trimmedSid)) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "invalid_observation_session_id",
        message: "observationSessionId must match brev_obs_<24 hex chars>."
      });
    }
    targetSessionId = trimmedSid;
  }

  let filterProductId = null;
  if (options.productId !== undefined && options.productId !== null) {
    const prodCheck = validateExactProductGid(options.productId);
    if (!prodCheck.ok) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "invalid_product_id",
        message: prodCheck.message
      });
    }
    filterProductId = prodCheck.productId;
  }

  const nowMs = Date.now();
  const state = getCoordinatorState();
  purgeExpiredBrowserReviewState(state, nowMs);

  let revokedSessionCount = 0;
  let revokedPairingCount = 0;
  let abortedInFlightCount = 0;

  if (targetSessionId) {
    const existingSess = state.sessionsById.get(targetSessionId);
    if (existingSess) {
      if (existingSess.shop !== shopCheck.shop) {
        return Object.freeze({
          ok: false,
          status: "forbidden",
          code: "shop_ownership_mismatch",
          message:
            "observationSessionId does not belong to the authenticated shop."
        });
      }
      if (!filterProductId || existingSess.boundProductId === filterProductId) {
        if (existingSess.inFlightAnalysis) {
          abortedInFlightCount += 1;
        }
        if (terminateAndRemoveSessionRecord(state, existingSess, "revoked_by_shop")) {
          revokedSessionCount += 1;
        }
      }
    }
  } else {
    const shopSessionSet = state.shopSessions.get(shopCheck.shop);
    if (shopSessionSet) {
      for (const sid of Array.from(shopSessionSet)) {
        const sess = state.sessionsById.get(sid);
        if (
          sess &&
          sess.shop === shopCheck.shop &&
          (!filterProductId || sess.boundProductId === filterProductId)
        ) {
          if (sess.inFlightAnalysis) {
            abortedInFlightCount += 1;
          }
          if (terminateAndRemoveSessionRecord(state, sess, "revoked_by_shop")) {
            revokedSessionCount += 1;
          }
        }
      }
    }

    const shopPairingSet = state.shopPairings.get(shopCheck.shop);
    if (shopPairingSet) {
      for (const pid of Array.from(shopPairingSet)) {
        const p = state.pairingsById.get(pid);
        if (
          p &&
          p.shop === shopCheck.shop &&
          (!filterProductId || p.boundProductId === filterProductId)
        ) {
          removePairingRecord(state, p);
          revokedPairingCount += 1;
        }
      }
    }
  }

  return Object.freeze({
    ok: true,
    status: "revoked",
    revokedSessionCount,
    revokedPairingCount,
    abortedInFlightCount,
    remoteBrowserTrackStoppedGuaranteed: false,
    remoteBrowserTrackNote: REMOTE_REVOKE_HONESTY_NOTE,
    processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
  });
}

/**
- Revokes a paired browser-review session using its opaque `reviewToken` (and
- optional `observationSessionId` cross-check), aborting any waiting Vision
- request and preventing late result publication.
 *
- Contract:
-   `revokeBrowserReviewByToken({ observationSessionId = null, reviewToken })`
 */
export function revokeBrowserReviewByToken(options = {}) {
  if (!isPlainObject(options)) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      message: "revokeBrowserReviewByToken requires a plain options object."
    });
  }

  if (Object.prototype.hasOwnProperty.call(options, "shop")) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "shop_claim_forbidden",
      message: "Caller shop claims are forbidden on token-authenticated calls."
    });
  }

  const cleanToken =
    typeof options.reviewToken === "string" ? options.reviewToken.trim() : "";
  if (!REVIEW_TOKEN_REGEX.test(cleanToken)) {
    return Object.freeze({
      ok: false,
      status: "unauthorized",
      code: "invalid_session_credentials",
      message: "A valid reviewToken is required."
    });
  }

  let explicitSessionId = null;
  if (
    options.observationSessionId !== undefined &&
    options.observationSessionId !== null
  ) {
    const trimmedSid =
      typeof options.observationSessionId === "string"
        ? options.observationSessionId.trim()
        : "";
    if (!OBSERVATION_SESSION_ID_REGEX.test(trimmedSid)) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "invalid_observation_session_id",
        message: "observationSessionId must match brev_obs_<24 hex chars>."
      });
    }
    explicitSessionId = trimmedSid;
  }

  const nowMs = Date.now();
  const state = getCoordinatorState();
  purgeExpiredBrowserReviewState(state, nowMs);

  let matchedSession = null;
  const allSessions = Array.from(state.sessionsById.values());
  for (let i = 0; i < allSessions.length; i += 1) {
    const sess = allSessions[i];
    if (!sess || sess.revoked) continue;
    const candidateHash = sha256Hex(
      `bench_v2_browser_review_token_v1::${sess.observationSessionId}::${cleanToken}`
    );
    if (timingSafeHexEqual(sess.tokenHashHex, candidateHash)) {
      matchedSession = sess;
    }
  }

  if (!matchedSession) {
    return Object.freeze({
      ok: true,
      status: "revoked",
      revokedSessionCount: 0,
      abortedInFlightCount: 0,
      alreadyInactiveOrNotFound: true,
      cancellationNote:
        "Session was already revoked, expired, or absent in this worker process; no further uploads or dispatches can use this token.",
      processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
    });
  }

  if (
    explicitSessionId &&
    matchedSession.observationSessionId !== explicitSessionId
  ) {
    return Object.freeze({
      ok: false,
      status: "unauthorized",
      code: "session_token_mismatch",
      message: "observationSessionId did not match the supplied reviewToken."
    });
  }

  const hadInFlight = Boolean(matchedSession.inFlightAnalysis);
  const removed = terminateAndRemoveSessionRecord(
    state,
    matchedSession,
    "revoked_by_paired_token"
  );

  return Object.freeze({
    ok: true,
    status: "revoked",
    observationSessionId: matchedSession.observationSessionId,
    revokedSessionCount: removed ? 1 : 0,
    abortedInFlightCount: hadInFlight ? 1 : 0,
    alreadyInactiveOrNotFound: false,
    cancellationNote: hadInFlight
      ? "Session revoked and waiting host controller aborted; any late response will be discarded without publishing. Bytes already sent or provider work already begun are not unsent or cancelled."
      : "Session revoked immediately; no further frame uploads or Vision dispatches are permitted.",
    processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
  });
}