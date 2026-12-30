// FILE: app/utils/meta-injector.live-report-store.server.js
import {
  MAX_RESPONSE_UTF8_BYTES,
  LIVE_BENCH_MODE,
  utf8ByteLength,
  isPlainObject,
  finalizeResponse,
} from "./meta-injector.sidekick-report-views.server.js";
import {
  TTL_MS,
  MAX_FUTURE_SKEW_MS,
  MAX_TOTAL_BYTES,
  MAX_FULL_TEXT_CODE_UNITS,
  MAX_FULL_TEXT_UTF8_BYTES,
  PRODUCT_GID_REGEX,
  BENCH_SESSION_ID_REGEX,
  getShopStats,
  createInitialRecordMeta,
  isRecordSuperseded,
  detachOrRemoveLiveRecord,
  containsRecognizableCredentials,
  normalizeUiAudit,
  planVerifiedRecordChunksAndEnvelopes,
  parseStrictIsoTimestamp,
  sanitizeOptionalShortString,
  sanitizeOptionalNumber,
  sanitizePartsMetadata,
  computeReportId,
  buildLiveSessionCompositeKey,
  removeRecordFromState,
  compareLiveSessionsNewestFirst,
  enforceLiveSessionCapacityLimits,
  formatRecordMetadata,
  formatLiveSessionSlotSummary,
} from "./meta-injector.report-cache-state.server.js";

export function validateAndExtractLiveBenchMetadata(packet, rawLiveState) {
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
    rawSelectionState !== "unselected_preview" &&
    rawSelectionState !== "unsaved_intake_draft"
  ) {
    return {
      ok: false,
      code: "invalid_selection_state",
      message:
        'selectionState must be "selected", "unselected_preview", "unsaved_intake_draft", or "none".',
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
    if (selectionState === "unselected_preview" || selectionState === "unsaved_intake_draft") {
      const isUnsavedDraft = selectionState === "unsaved_intake_draft";
      return {
        ok: false,
        code: isUnsavedDraft ? "inconsistent_unsaved_draft_baseline_loaded_at" : "inconsistent_preview_baseline_loaded_at",
        message: `When selectionState is "${selectionState}", baselineLoadedAt must be null.`,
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

export function storeLiveBenchStateInternal({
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
        selectionState === "unselected_preview" || selectionState === "unsaved_intake_draft"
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
  const isUnsavedIntakeDraft = selectionState === "unsaved_intake_draft";
  const isProductFreeLiveState = isUnselectedPreview || isUnsavedIntakeDraft;

  if (!isPlainObject(packet)) {
    return finalizeResponse({
      ok: false,
      status: "invalid_request",
      code: "invalid_packet",
      message: `A valid packet object is required when selectionState is "${selectionState}".`,
    });
  }

  let productId = null;
  if (isProductFreeLiveState) {
    const nullProdCode = isUnsavedIntakeDraft ? "inconsistent_unsaved_draft_product_id" : "inconsistent_preview_product_id";
    const nullManifestCode = isUnsavedIntakeDraft ? "inconsistent_unsaved_draft_manifest_loaded" : "inconsistent_preview_manifest_loaded";
    if (packet.productId !== null && packet.productId !== undefined) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: nullProdCode,
        message: `When selectionState is "${selectionState}", packet.productId must be null.`,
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
        code: nullProdCode,
        message: `When selectionState is "${selectionState}", liveState.productId must be null.`,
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
        code: nullProdCode,
        message:
          `When selectionState is "${selectionState}", productId inside serialized fullText JSON must be null.`,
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
        message: `When selectionState is "${selectionState}", uiAudit.productId must be null.`,
      });
    }
    if (parsedFullTextObj && parsedFullTextObj.manifestLoaded === true) {
      return finalizeResponse({
        ok: false,
        status: "invalid_request",
        code: nullManifestCode,
        message:
          `When selectionState is "${selectionState}", manifestLoaded inside serialized fullText JSON must be false.`,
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
      (isUnsavedIntakeDraft
        ? "LIVE TAB 1 INTAKE DRAFT (UNSAVED — NO PRODUCT ID)"
        : isUnselectedPreview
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
      : isUnsavedIntakeDraft
        ? "LIVE TAB 1 INTAKE DRAFT (UNSAVED — NO PRODUCT ID)"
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

  const effectiveBaselineSource = isUnsavedIntakeDraft
    ? "unsaved_tab1_intake_draft"
    : isUnselectedPreview
      ? "unselected_blank_preview"
      : parsedFullTextObj && parsedFullTextObj.manifestLoaded === false
        ? "manifest_not_loaded"
        : "last_loaded_manifest";
  const effectiveWorkingState = isUnsavedIntakeDraft
    ? "unsaved_tab1_intake_draft"
    : isUnselectedPreview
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

export function getShopLiveSessionSummaries(state, shop, maxItems = 3) {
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