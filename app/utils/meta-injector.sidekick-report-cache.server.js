// FILE: app/utils/meta-injector.sidekick-report-cache.server.js
import {
  MAX_RESPONSE_UTF8_BYTES,
  LIVE_BENCH_MODE,
  ALLOWED_READ_SECTIONS,
  ALLOWED_READ_VIEWS,
  ALLOWED_READ_SECTIONS_SET,
  ALLOWED_READ_VIEWS_SET,
  utf8ByteLength,
  isPlainObject,
  finalizeResponse,
  parseVerifiedLiveBenchSnapshot,
  buildIndexViewData,
  buildHeaderViewData,
  buildReviewViewData,
  resolveDrawerTarget,
  resolveFieldTarget,
  buildBoundedOrganizedViewEnvelope,
} from "./meta-injector.sidekick-report-views.server.js";
import {
  THEME_PREVIEW_OBSERVATION_MODE,
  PREVIEW_OBSERVATION_PROVENANCE,
  GEMINI_GROUNDED_RESEARCH_MODE,
  LIVE_PAGE_AUDIT_MODE,
  TTL_MS,
  MAX_FUTURE_SKEW_MS,
  PREVIEW_OBSERVATION_STALE_SECONDS,
  MAX_TOTAL_BYTES,
  MAX_FULL_TEXT_CODE_UNITS,
  MAX_FULL_TEXT_UTF8_BYTES,
  MIN_LIST_LIMIT,
  DEFAULT_LIST_LIMIT,
  MAX_LIST_LIMIT,
  PRODUCT_GID_REGEX,
  getCacheState,
  getShopStats,
  createInitialRecordMeta,
  getEffectivePinExpiresAtMs,
  isRecordSuperseded,
  activateOrRenewLiveReadPin,
  validateShop,
  containsRecognizableCredentials,
  normalizeUiAudit,
  computePreviewObservationAgeSeconds,
  planVerifiedRecordChunksAndEnvelopes,
  parseStrictIsoTimestamp,
  sanitizeOptionalShortString,
  sanitizeOptionalNumber,
  sanitizePartsMetadata,
  computeReportId,
  purgeExpiredRecords,
  compareNewestFirst,
  enforceManualCapacityLimits,
  formatRecordMetadata,
} from "./meta-injector.report-cache-state.server.js";
import {
  storeLiveBenchStateInternal,
  getShopLiveSessionSummaries,
} from "./meta-injector.live-report-store.server.js";
import {
  mintThemePreviewPairingCode,
  exchangeThemePreviewPairingCode,
  storeThemePreviewObservation,
  revokeThemePreviewObservationSession,
  getThemePreviewObservationStatus,
} from "./meta-injector.preview-session.server.js";

export {
  ALLOWED_READ_SECTIONS,
  ALLOWED_READ_VIEWS,
  THEME_PREVIEW_OBSERVATION_MODE,
  PREVIEW_OBSERVATION_PROVENANCE,
  mintThemePreviewPairingCode,
  exchangeThemePreviewPairingCode,
  storeThemePreviewObservation,
  revokeThemePreviewObservationSession,
  getThemePreviewObservationStatus,
};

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
  if ((packetMode === GEMINI_GROUNDED_RESEARCH_MODE || packetMode === LIVE_PAGE_AUDIT_MODE) && packet.productId === null) {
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
  if (productId === null && mode !== GEMINI_GROUNDED_RESEARCH_MODE && mode !== LIVE_PAGE_AUDIT_MODE) {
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
    const hasUnsavedIntakeSession =
      liveSessions.length > 0 &&
      liveSessions.some((s) => s.selectionState === "unsaved_intake_draft");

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
      hasUnsavedIntakeSession &&
      !liveSessions.some((s) => s.selectionState === "selected")
    ) {
      unavailableReason = "unsaved_intake_draft_active_no_saved_product";
      unavailableMessage =
        'No matching report for the requested productId. Active browser session is an unsaved Tab 1 intake draft (selectionState="unsaved_intake_draft", productId=null); omit productId to inspect the unsaved draft and never substitute it for a saved product.';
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