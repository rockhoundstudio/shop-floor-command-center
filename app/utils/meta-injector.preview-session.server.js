// FILE: app/utils/meta-injector.preview-session.server.js
import { randomBytes, randomInt } from "node:crypto";
import {
  utf8ByteLength,
  isPlainObject,
  finalizeResponse,
  canonicalizeJsonValue,
} from "./meta-injector.sidekick-report-views.server.js";
import {
  THEME_PREVIEW_OBSERVATION_MODE,
  PREVIEW_OBSERVATION_PROVENANCE,
  MAX_FUTURE_SKEW_MS,
  MAX_TOTAL_BYTES,
  PREVIEW_PAIRING_TTL_MS,
  PREVIEW_PAIRING_MAX_ATTEMPTS,
  PREVIEW_PAIRING_MAX_ACTIVE_PER_SHOP,
  PREVIEW_PAIRING_MAX_ACTIVE_GLOBAL,
  PREVIEW_PAIRING_EXCHANGE_WINDOW_MS,
  PREVIEW_PAIRING_EXCHANGE_MAX_PER_WINDOW,
  PREVIEW_PAIRING_ALPHABET,
  PREVIEW_SESSION_IDLE_TTL_MS,
  PREVIEW_SESSION_HARD_TTL_MS,
  PREVIEW_OBSERVATION_STALE_SECONDS,
  PREVIEW_OBSERVE_MIN_INTERVAL_MS,
  MAX_PREVIEW_OBSERVATION_UTF8_BYTES,
  PRODUCT_GID_REGEX,
  PREVIEW_SESSION_ID_REGEX,
  THEME_ID_REGEX,
  getCacheState,
  getShopStats,
  createInitialRecordMeta,
  validateShop,
  containsRecognizableCredentials,
  inspectAuditValue,
  computePreviewObservationAgeSeconds,
  planVerifiedRecordChunksAndEnvelopes,
  parseStrictIsoTimestamp,
  sanitizeOptionalShortString,
  computeReportId,
  buildPreviewSessionCompositeKey,
  buildPreviewPairingCompositeKey,
  sha256Hex,
  timingSafeHexEqual,
  removeRecordFromState,
  removePreviewPairingEntry,
  removePreviewSessionSlot,
  purgeExpiredRecords,
  enforcePreviewSessionCapacityLimits,
  formatRecordMetadata,
} from "./meta-injector.report-cache-state.server.js";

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