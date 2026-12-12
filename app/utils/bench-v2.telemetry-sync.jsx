// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 LIVE TELEMETRY PUBLISHER (CLIENT MODULE)
// File: app/utils/bench-v2.telemetry-sync.jsx
//
// Client-safe telemetry transport & lifecycle module:
// - Owns UTF-8 byte measurement, session ID generation, and the
//   useBenchV2LiveTelemetryPublisher hook for passive dirty/timestamp tracking,
//   explicit manual Sidekick snapshot publishing, structured transport outcome
//   reporting, and race-safe slot invalidation.
// - Delegates pure passive snapshot assembly to bench-v2.telemetry-serializer.jsx
//   while preserving all original public exports via compatibility re-exports.
// ==========================================================================

import { useState, useEffect, useRef, useCallback } from "react";
import {
  isExactProductGid
} from "./bench-v2.contract.jsx";
import {
  TELEMETRY_LIVE_BENCH_MODE,
  resolveActualEventOrdering,
  resolveFieldRegistryAndApplicabilityMeta,
  buildLiveBenchSnapshotSpec
} from "./bench-v2.telemetry-serializer.jsx";

export {
  resolveActualEventOrdering,
  resolveFieldRegistryAndApplicabilityMeta
};

const TELEMETRY_ENDPOINT_PATH = "/api/meta-injector-telemetry";
const TELEMETRY_MAX_FULL_TEXT_CODE_UNITS = 1024 * 1024;
const TELEMETRY_MAX_FULL_TEXT_UTF8_BYTES = 1024 * 1024;
const TELEMETRY_MAX_POST_BODY_BYTES = 2 * 1024 * 1024;
const TELEMETRY_SYNC_TIMEOUT_MS = 8000;

function isPlainSyncOptionsObject(val) {
  if (val === null || typeof val !== "object" || Array.isArray(val)) {
    return false;
  }
  // Distinguish React SyntheticEvents / DOM Events from plain caller option objects
  if (
    typeof val.preventDefault === "function" ||
    typeof val.stopPropagation === "function" ||
    Object.prototype.hasOwnProperty.call(val, "nativeEvent") ||
    (typeof Event !== "undefined" && val instanceof Event)
  ) {
    return false;
  }
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function parseSyncCallOptions(rawOptionsOrEvent) {
  if (!isPlainSyncOptionsObject(rawOptionsOrEvent)) {
    return {
      trigger: "manual",
      signal: null
    };
  }
  const rawTrigger = rawOptionsOrEvent.trigger;
  const trigger =
    typeof rawTrigger === "string" && rawTrigger.trim() !== ""
      ? rawTrigger.trim().slice(0, 64)
      : "manual";
  const rawSignal = rawOptionsOrEvent.signal;
  const signal =
    rawSignal &&
    typeof rawSignal === "object" &&
    typeof rawSignal.aborted === "boolean" &&
    typeof rawSignal.addEventListener === "function" &&
    typeof rawSignal.removeEventListener === "function"
      ? rawSignal
      : null;
  return {
    trigger,
    signal
  };
}

function buildStructuredSyncOutcome({
  status,
  trigger = "manual",
  acknowledgedRevision = null,
  reportId = null,
  productId = null,
  benchSessionId = null,
  sentFingerprint = null,
  ackFingerprint = null,
  errorCode = null,
  message = null
}) {
  return Object.freeze({
    status,
    trigger,
    acknowledgedRevision:
      typeof acknowledgedRevision === "number" &&
      Number.isSafeInteger(acknowledgedRevision) &&
      acknowledgedRevision > 0
        ? acknowledgedRevision
        : null,
    reportId: typeof reportId === "string" && reportId.trim() !== "" ? reportId.trim() : null,
    productId: typeof productId === "string" && productId.trim() !== "" ? productId.trim() : null,
    benchSessionId:
      typeof benchSessionId === "string" && benchSessionId.trim() !== ""
        ? benchSessionId.trim()
        : null,
    sentFingerprint: typeof sentFingerprint === "string" ? sentFingerprint : null,
    ackFingerprint: typeof ackFingerprint === "string" ? ackFingerprint : null,
    errorCode: typeof errorCode === "string" && errorCode.trim() !== "" ? errorCode.trim() : null,
    message: typeof message === "string" && message.trim() !== "" ? message.trim() : null
  });
}

export function measureUtf8BytesClient(str) {
  if (typeof str !== "string" || str.length === 0) return 0;
  try {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str).byteLength;
    }
  } catch {
    // Fallback below
  }
  let bytes = 0;
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

export function generateBenchSessionId() {
  let randPart = "";
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      randPart = crypto.randomUUID().replace(/[^A-Za-z0-9_-]/g, "");
    }
  } catch {
    // Fallback below
  }
  if (!randPart) {
    randPart = `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
  }
  const candidate = `bv2_${Date.now()}_${randPart}`.replace(/[^A-Za-z0-9._:-]/g, "");
  return candidate.slice(0, 96);
}

function buildClickCaptureIso(earliestAllowedIso) {
  const nowMs = Date.now();
  const earliestMs =
    typeof earliestAllowedIso === "string" ? Date.parse(earliestAllowedIso) : NaN;
  const effectiveMs =
    Number.isFinite(earliestMs) && earliestMs > nowMs ? earliestMs : nowMs;
  return new Date(effectiveMs).toISOString();
}

export function useBenchV2LiveTelemetryPublisher({
  benchSessionId,
  isSwitchingSelectedProduct,
  activeProductId,
  activeProductHeadline,
  activeProductPieceName,
  activeProductTitle,
  currentBaseline,
  evaluatedDrawerGroups,
  allEvaluatedRows,
  totalVisibleFilteredRowCount,
  stagedProposalRows,
  validApprovedRows,
  keepOriginalRows,
  heldAiAlternativesCount,
  activeProductMediaItems,
  currentApprovalsMap,
  currentKeepOriginalMap,
  currentAiScanReport,
  activeSaveReportForCurrentProduct,
  currentRefChoicesRecord,
  isCurrentRefChoicesBoundAndFresh,
  stagedVisionCandidatesByProduct,
  activeFilter,
  openDrawersById,
  isWriterBusy,
  isAiScanBusy,
  isRefChoicesBusy,
  isBaselineReloading,
  isPickerLoading,
  hasBaselineErrors,
  selectionError,
  loadError,
  clientPrevalidationBanner,
  plainDrawerTitles,
  // Optional clone-policy context props (safe backward-compatible defaults)
  policyContext = null,
  allowClonePolicyHeldFields = undefined,
  // Optional hardware visibility & pre-visibility review count props (safe backward-compatible defaults)
  showHardwareFields = true,
  overallNeedsReviewCount = undefined,
  hardwareNeedsReviewCount = undefined,
  missingApplicableCount = undefined,
  unresolvedApplicabilityCount = undefined,
  activeMissingApplicableCount = undefined,
  activeUnresolvedApplicabilityCount = undefined,
  hiddenHardwareRowCount = undefined,
  // Optional packet/session/context-bound JSON import observation props (safe backward-compatible defaults)
  currentJsonImportReport = null,
  currentBaselineContextSignature = null,
  currentImportPolicySignature = null
}) {
  const isMountedRef = useRef(true);
  const benchSessionIdRef = useRef(benchSessionId);
  benchSessionIdRef.current = benchSessionId;

  const activeProductIdRef = useRef(activeProductId);
  activeProductIdRef.current = activeProductId;

  const isSwitchingSelectedProductRef = useRef(Boolean(isSwitchingSelectedProduct));
  isSwitchingSelectedProductRef.current = Boolean(isSwitchingSelectedProduct);

  // Monotonic client revision counter (0 before any sync/clear POST is dispatched)
  const benchRevisionRef = useRef(0);

  // Generation / request token incremented on every manual/auto sync invocation,
  // product switch, or explicit clear so late responses from superseded requests
  // or prior generations never mutate state or clear newer edits.
  const generationTokenRef = useRef(0);
  const activeSyncRequestTokenRef = useRef(null);
  const activeClearRequestTokenRef = useRef(null);
  const activeSyncAbortControllerRef = useRef(null);
  const activeClearAbortControllerRef = useRef(null);
  const isSyncInFlightRef = useRef(false);

  // Slot exposure tracking:
  // "never_dispatched" -> no field snapshot POST dispatched in this session/slot
  // "exposed_unconfirmed" -> field snapshot POST was dispatched (or clear failed/uncertain),
  //                          so server slot may exist even if abort/network error occurred
  // "acknowledged" -> server confirmed HTTP 200/201 for `exposedProductIdRef.current`
  // "cleared_confirmed" -> server confirmed HTTP 200/201 `selectionState: "none"`
  const slotExposureStateRef = useRef("never_dispatched");
  const exposedProductIdRef = useRef(null);

  // Per-product passive candidate & acknowledgment tracking
  const latestSpecByProductRef = useRef(new Map());
  const lastObservedFingerprintByProductRef = useRef(new Map());
  const lastClientStateChangedAtByProductRef = useRef(new Map());
  const lastAckFingerprintByProductRef = useRef(new Map());
  const lastAckMetaByProductRef = useRef(new Map());
  const lastErrorByProductRef = useRef(new Map());

  const [syncVersion, setSyncVersion] = useState(0);
  const bumpSyncVersion = useCallback(() => {
    if (isMountedRef.current) {
      setSyncVersion((v) => v + 1);
    }
  }, []);

  const abortInFlightSyncRequest = useCallback(() => {
    activeSyncRequestTokenRef.current = null;
    isSyncInFlightRef.current = false;
    if (activeSyncAbortControllerRef.current) {
      try {
        activeSyncAbortControllerRef.current.abort();
      } catch {
        // Browser abort does not cancel an already-dispatched server POST
      }
      activeSyncAbortControllerRef.current = null;
    }
  }, []);

  const dispatchSelectionClearRequest = useCallback(
    ({ reason = "product_switch", useKeepalive = false } = {}) => {
      const targetSessionId = benchSessionIdRef.current;
      if (typeof targetSessionId !== "string" || !targetSessionId.trim()) {
        return;
      }

      // Only send a `selectionState: "none"` invalidation if a field snapshot
      // was dispatched/acknowledged or a prior clear remained uncertain.
      if (slotExposureStateRef.current === "never_dispatched") {
        return;
      }

      if (!useKeepalive) {
        abortInFlightSyncRequest();
      }

      if (activeClearAbortControllerRef.current && !useKeepalive) {
        try {
          activeClearAbortControllerRef.current.abort();
        } catch {
          // Ignore abort error
        }
        activeClearAbortControllerRef.current = null;
      }

      generationTokenRef.current += 1;
      const clearToken = generationTokenRef.current;
      activeClearRequestTokenRef.current = clearToken;

      benchRevisionRef.current = Math.max(1, benchRevisionRef.current + 1);
      const nextRevision = benchRevisionRef.current;
      const nowIso = new Date().toISOString();

      // Invalidate local acknowledgment digests and ack metadata synchronously
      // when dispatching a slot clear so returning to a prior product cannot
      // advertise cleared reportId/revision/timestamps; keep slot exposure as
      // "exposed_unconfirmed" until the server confirms clear.
      lastAckFingerprintByProductRef.current.clear();
      lastAckMetaByProductRef.current.clear();
      slotExposureStateRef.current = "exposed_unconfirmed";

      const currentProdForUi = activeProductIdRef.current || null;
      if (!useKeepalive && currentProdForUi) {
        lastErrorByProductRef.current.set(currentProdForUi, {
          code: "clearing_previous_slot",
          message:
            reason === "clear_bench"
              ? `Clearing Sidekick live slot (rev ${nextRevision})...`
              : `Clearing previous Sidekick live slot (rev ${nextRevision})...`
        });
        bumpSyncVersion();
      }

      const clearPayload = {
        liveState: {
          mode: TELEMETRY_LIVE_BENCH_MODE,
          benchSessionId: targetSessionId,
          benchRevision: nextRevision,
          selectionState: "none",
          productId: null,
          clientStateChangedAt: nowIso
        }
      };

      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      if (!useKeepalive && controller) {
        activeClearAbortControllerRef.current = controller;
      }

      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        if (controller) {
          try {
            controller.abort();
          } catch {
            // Ignore timeout abort
          }
        }
      }, TELEMETRY_SYNC_TIMEOUT_MS);

      fetch(TELEMETRY_ENDPOINT_PATH, {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(clearPayload),
        ...(useKeepalive ? { keepalive: true } : {}),
        ...(controller ? { signal: controller.signal } : {})
      })
        .then(async (response) => {
          if (useKeepalive || !isMountedRef.current) return;
          if (
            benchSessionIdRef.current !== targetSessionId ||
            activeClearRequestTokenRef.current !== clearToken
          ) {
            return;
          }

          let parsedJson = null;
          const contentType = response.headers.get("content-type") || "";
          if (contentType.toLowerCase().includes("application/json")) {
            try {
              parsedJson = await response.json();
            } catch {
              parsedJson = null;
            }
          }

          if (
            (response.status === 200 || response.status === 201) &&
            parsedJson?.ok === true &&
            parsedJson?.selectionState === "none"
          ) {
            slotExposureStateRef.current = "cleared_confirmed";
            exposedProductIdRef.current = null;
            const activeProd = activeProductIdRef.current;
            if (activeProd) {
              lastErrorByProductRef.current.delete(activeProd);
            }
            bumpSyncVersion();
            return;
          }

          if (
            response.status === 409 &&
            parsedJson?.code === "stale_bench_revision" &&
            typeof parsedJson?.highestRevision === "number" &&
            Number.isSafeInteger(parsedJson.highestRevision) &&
            parsedJson.highestRevision >= benchRevisionRef.current
          ) {
            benchRevisionRef.current = parsedJson.highestRevision;
          }

          // Server outcome of clear is uncertain (network/5xx/409/non-JSON); do NOT
          // claim guaranteed cleanup or auto-retry.
          slotExposureStateRef.current = "exposed_unconfirmed";
          const activeProd = activeProductIdRef.current;
          if (activeProd) {
            lastErrorByProductRef.current.set(activeProd, {
              code: parsedJson?.code || `clear_http_${response.status}`,
              message:
                parsedJson?.message ||
                `Previous Sidekick slot clear unconfirmed (HTTP ${response.status}); cleanup state is uncertain.`
            });
          }
          bumpSyncVersion();
        })
        .catch(() => {
          if (useKeepalive || !isMountedRef.current) return;
          if (
            benchSessionIdRef.current !== targetSessionId ||
            activeClearRequestTokenRef.current !== clearToken
          ) {
            return;
          }
          // Browser abort or network/timeout error does NOT prove server did not process or discard
          slotExposureStateRef.current = "exposed_unconfirmed";
          const activeProd = activeProductIdRef.current;
          if (activeProd) {
            lastErrorByProductRef.current.set(activeProd, {
              code: timedOut ? "clear_timeout_uncertain" : "clear_network_uncertain",
              message: timedOut
                ? "Previous Sidekick slot clear timed out; server cleanup state is uncertain."
                : "Previous Sidekick slot clear encountered a network/abort error; server cleanup state is uncertain."
            });
          }
          bumpSyncVersion();
        })
        .finally(() => {
          clearTimeout(timeoutId);
          if (activeClearAbortControllerRef.current === controller) {
            activeClearAbortControllerRef.current = null;
          }
        });
    },
    [abortInFlightSyncRequest, bumpSyncVersion]
  );

  // Track product transitions and real unmounts (safe under React 18 StrictMode replay)
  const prevTrackedProductIdRef = useRef(activeProductId);
  const prevTrackedSwitchingRef = useRef(Boolean(isSwitchingSelectedProduct));

  useEffect(() => {
    isMountedRef.current = true;

    const prevProd = prevTrackedProductIdRef.current;
    const prevSwitching = prevTrackedSwitchingRef.current;
    const currProd = activeProductId;
    const currSwitching = Boolean(isSwitchingSelectedProduct);

    const switchedProduct = Boolean(
      (prevProd && currProd && prevProd !== currProd) ||
        (!prevSwitching && currSwitching)
    );

    prevTrackedProductIdRef.current = currProd;
    prevTrackedSwitchingRef.current = currSwitching;

    if (
      switchedProduct &&
      slotExposureStateRef.current !== "never_dispatched" &&
      slotExposureStateRef.current !== "cleared_confirmed"
    ) {
      dispatchSelectionClearRequest({ reason: "product_switch", useKeepalive: false });
    }

    return () => {
      isMountedRef.current = false;
      // Defer unmount check past microtask so React 18 StrictMode's immediate
      // remount re-sets `isMountedRef.current = true` without sending a bogus clear.
      queueMicrotask(() => {
        if (
          !isMountedRef.current &&
          slotExposureStateRef.current !== "never_dispatched" &&
          slotExposureStateRef.current !== "cleared_confirmed"
        ) {
          dispatchSelectionClearRequest({ reason: "unmount", useKeepalive: true });
        }
      });
    };
  }, [activeProductId, isSwitchingSelectedProduct, dispatchSelectionClearRequest]);

  // Passive snapshot builder & dirty-fingerprint / edit-timestamp tracker.
  // Delegates pure snapshot construction to buildLiveBenchSnapshotSpec using ALL
  // evaluated rows (never visibleRows/hardware-filtered subsets) and NEVER triggers
  // field snapshot network requests automatically.
  useEffect(() => {
    if (isSwitchingSelectedProduct) {
      return;
    }

    if (!isExactProductGid(activeProductId)) {
      return;
    }

    const builtSpec = buildLiveBenchSnapshotSpec({
      benchSessionId: benchSessionIdRef.current,
      activeProductId,
      activeProductHeadline,
      activeProductPieceName,
      activeProductTitle,
      currentBaseline,
      evaluatedDrawerGroups,
      allEvaluatedRows,
      totalVisibleFilteredRowCount,
      stagedProposalRows,
      validApprovedRows,
      keepOriginalRows,
      heldAiAlternativesCount,
      activeProductMediaItems,
      currentApprovalsMap,
      currentKeepOriginalMap,
      currentAiScanReport,
      activeSaveReportForCurrentProduct,
      currentRefChoicesRecord,
      isCurrentRefChoicesBoundAndFresh,
      stagedVisionCandidatesByProduct,
      activeFilter,
      openDrawersById,
      isWriterBusy,
      isAiScanBusy,
      isRefChoicesBusy,
      isBaselineReloading,
      isPickerLoading,
      hasBaselineErrors,
      selectionError,
      loadError,
      clientPrevalidationBanner,
      plainDrawerTitles,
      policyContext,
      allowClonePolicyHeldFields,
      showHardwareFields,
      overallNeedsReviewCount,
      hardwareNeedsReviewCount,
      missingApplicableCount,
      unresolvedApplicabilityCount,
      activeMissingApplicableCount,
      activeUnresolvedApplicabilityCount,
      hiddenHardwareRowCount,
      currentJsonImportReport,
      currentBaselineContextSignature,
      currentImportPolicySignature
    });

    if (!builtSpec) {
      return;
    }

    const contentFingerprint = builtSpec.contentFingerprint;
    const prevFingerprint = lastObservedFingerprintByProductRef.current.get(activeProductId);

    if (
      contentFingerprint === prevFingerprint &&
      latestSpecByProductRef.current.has(activeProductId)
    ) {
      return;
    }

    const editTimestampIso = new Date().toISOString();
    lastObservedFingerprintByProductRef.current.set(activeProductId, contentFingerprint);
    lastClientStateChangedAtByProductRef.current.set(activeProductId, editTimestampIso);

    latestSpecByProductRef.current.set(activeProductId, {
      ...builtSpec,
      clientStateChangedAt: editTimestampIso
    });

    bumpSyncVersion();
  }, [
    isSwitchingSelectedProduct,
    activeProductId,
    activeProductHeadline,
    activeProductPieceName,
    activeProductTitle,
    currentBaseline,
    evaluatedDrawerGroups,
    allEvaluatedRows,
    totalVisibleFilteredRowCount,
    stagedProposalRows,
    validApprovedRows,
    keepOriginalRows,
    heldAiAlternativesCount,
    activeProductMediaItems,
    currentApprovalsMap,
    currentKeepOriginalMap,
    currentAiScanReport,
    activeSaveReportForCurrentProduct,
    currentRefChoicesRecord,
    isCurrentRefChoicesBoundAndFresh,
    stagedVisionCandidatesByProduct,
    activeFilter,
    openDrawersById,
    isWriterBusy,
    isAiScanBusy,
    isRefChoicesBusy,
    isBaselineReloading,
    isPickerLoading,
    hasBaselineErrors,
    selectionError,
    loadError,
    clientPrevalidationBanner,
    plainDrawerTitles,
    policyContext,
    allowClonePolicyHeldFields,
    showHardwareFields,
    overallNeedsReviewCount,
    hardwareNeedsReviewCount,
    missingApplicableCount,
    unresolvedApplicabilityCount,
    activeMissingApplicableCount,
    activeUnresolvedApplicabilityCount,
    hiddenHardwareRowCount,
    currentJsonImportReport,
    currentBaselineContextSignature,
    currentImportPolicySignature,
    bumpSyncVersion
  ]);

  const handleSyncForSidekick = useCallback(
    async (rawOptionsOrEvent = undefined) => {
      const { trigger, signal: callerSignal } = parseSyncCallOptions(rawOptionsOrEvent);
      const currentProdSnapshot = activeProductIdRef.current || null;
      const currentSessionSnapshot =
        typeof benchSessionIdRef.current === "string" && benchSessionIdRef.current.trim() !== ""
          ? benchSessionIdRef.current.trim()
          : null;

      if (callerSignal?.aborted) {
        return buildStructuredSyncOutcome({
          status: "superseded",
          trigger,
          productId: currentProdSnapshot,
          benchSessionId: currentSessionSnapshot,
          errorCode: "caller_aborted",
          message: "Sync cancelled before dispatch by caller AbortSignal."
        });
      }

      if (isSyncInFlightRef.current) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: currentProdSnapshot,
          benchSessionId: currentSessionSnapshot,
          errorCode: "sync_in_flight",
          message: "A Sidekick sync request is already in flight."
        });
      }

      if (isSwitchingSelectedProductRef.current) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: currentProdSnapshot,
          benchSessionId: currentSessionSnapshot,
          errorCode: "switching_product",
          message: "Skipped Sidekick sync while switching active product."
        });
      }

      if (isWriterBusy) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: currentProdSnapshot,
          benchSessionId: currentSessionSnapshot,
          errorCode: "writer_busy",
          message: "Skipped Sidekick sync while Save or JSON import is busy."
        });
      }

      if (isAiScanBusy) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: currentProdSnapshot,
          benchSessionId: currentSessionSnapshot,
          errorCode: "ai_scan_busy",
          message: "Skipped Sidekick sync while AI Scan is running."
        });
      }

      if (isRefChoicesBusy) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: currentProdSnapshot,
          benchSessionId: currentSessionSnapshot,
          errorCode: "ref_choices_busy",
          message: "Skipped Sidekick sync while standardized reference choices are loading."
        });
      }

      if (isBaselineReloading) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: currentProdSnapshot,
          benchSessionId: currentSessionSnapshot,
          errorCode: "baseline_reloading",
          message: "Skipped Sidekick sync while product baseline is reloading."
        });
      }

      const targetProductId = activeProductIdRef.current;
      const targetSessionId = currentSessionSnapshot;
      if (!isExactProductGid(targetProductId) || !targetSessionId) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: isExactProductGid(targetProductId) ? targetProductId : null,
          benchSessionId: targetSessionId,
          errorCode: "invalid_product_or_session",
          message: "Valid product GID and benchSessionId are required for Sidekick sync."
        });
      }

      if (!currentBaseline || currentBaseline.productId !== targetProductId) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: targetProductId,
          benchSessionId: targetSessionId,
          errorCode: "baseline_not_ready",
          message: "Product baseline is not loaded for the active product."
        });
      }

      const candidateSpec = latestSpecByProductRef.current.get(targetProductId);
      if (!candidateSpec || candidateSpec.productId !== targetProductId) {
        return buildStructuredSyncOutcome({
          status: "skipped",
          trigger,
          productId: targetProductId,
          benchSessionId: targetSessionId,
          errorCode: "snapshot_spec_not_ready",
          message: "Passive bench snapshot spec has not yet committed for the active product."
        });
      }

      // Freeze immutable dispatch snapshot candidate (ackFingerprint always binds
      // strictly to this exact `sentFingerprint`, never to newer drafts edited while in flight)
      const sentFingerprint = candidateSpec.contentFingerprint;
      const sentClientStateChangedAt =
        lastClientStateChangedAtByProductRef.current.get(targetProductId) ||
        candidateSpec.clientStateChangedAt;
      const sentCapturedAt = buildClickCaptureIso(sentClientStateChangedAt);
      const sentSnapshotBody = candidateSpec.snapshotBodyWithoutRevision;
      const sentProductTitle = candidateSpec.productTitle;
      const sentBaselineLoadedAt = candidateSpec.baselineLoadedAt;
      const sentRunIdentity = candidateSpec.runIdentity;
      const sentRunTimestamp = candidateSpec.runTimestamp;

      generationTokenRef.current += 1;
      const requestToken = generationTokenRef.current;
      activeSyncRequestTokenRef.current = requestToken;
      activeClearRequestTokenRef.current = null;
      isSyncInFlightRef.current = true;

      lastErrorByProductRef.current.delete(targetProductId);

      benchRevisionRef.current = Math.max(1, benchRevisionRef.current + 1);
      let activeRevision = benchRevisionRef.current;

      bumpSyncVersion();

      const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
      activeSyncAbortControllerRef.current = controller;

      let timedOut = false;
      let callerAborted = false;

      const onCallerSignalAbort = () => {
        callerAborted = true;
        if (activeSyncRequestTokenRef.current === requestToken) {
          activeSyncRequestTokenRef.current = null;
          isSyncInFlightRef.current = false;
          if (controller) {
            try {
              controller.abort();
            } catch {
              // Ignore caller relay abort error
            }
          }
          if (activeSyncAbortControllerRef.current === controller) {
            activeSyncAbortControllerRef.current = null;
          }
        }
      };

      if (callerSignal) {
        if (callerSignal.aborted) {
          onCallerSignalAbort();
        } else {
          callerSignal.addEventListener("abort", onCallerSignalAbort, { once: true });
        }
      }

      const timeoutId = setTimeout(() => {
        timedOut = true;
        if (controller) {
          try {
            controller.abort();
          } catch {
            // Ignore timeout abort
          }
        }
      }, TELEMETRY_SYNC_TIMEOUT_MS);

      const isStillCurrentRequest = () =>
        Boolean(
          !callerAborted &&
            !callerSignal?.aborted &&
            isMountedRef.current &&
            benchSessionIdRef.current === targetSessionId &&
            activeProductIdRef.current === targetProductId &&
            !isSwitchingSelectedProductRef.current &&
            activeSyncRequestTokenRef.current === requestToken
        );

      const postOnce = async (revisionToSend) => {
        const fullSnapshotObj = {
          ...sentSnapshotBody,
          benchSessionId: targetSessionId,
          benchRevision: revisionToSend,
          selectionState: "selected",
          productId: targetProductId,
          baselineLoadedAt: sentBaselineLoadedAt,
          clientStateChangedAt: sentClientStateChangedAt
        };

        const fullText = JSON.stringify(fullSnapshotObj);
        const fullTextCodeUnits = fullText.length;
        const fullTextUtf8Bytes = measureUtf8BytesClient(fullText);

        if (
          fullTextCodeUnits > TELEMETRY_MAX_FULL_TEXT_CODE_UNITS ||
          fullTextUtf8Bytes > TELEMETRY_MAX_FULL_TEXT_UTF8_BYTES
        ) {
          return {
            localOversize: true,
            message: `Snapshot payload (${fullTextUtf8Bytes} UTF-8 bytes / ${fullTextCodeUnits} chars) exceeds cache limit (${TELEMETRY_MAX_FULL_TEXT_CODE_UNITS} chars / ${TELEMETRY_MAX_FULL_TEXT_UTF8_BYTES} bytes); refused to clip or truncate.`
          };
        }

        const postEnvelope = {
          packet: {
            productId: targetProductId,
            productTitle: sentProductTitle,
            mode: TELEMETRY_LIVE_BENCH_MODE,
            sectionKey: TELEMETRY_LIVE_BENCH_MODE,
            sectionLabel: "LIVE BENCH FIELD STATE",
            runIdentity: sentRunIdentity,
            runTimestamp: sentRunTimestamp,
            capturedAt: sentCapturedAt,
            clientStateChangedAt: sentClientStateChangedAt,
            benchSessionId: targetSessionId,
            benchRevision: revisionToSend,
            selectionState: "selected",
            baselineLoadedAt: sentBaselineLoadedAt,
            fullText
          },
          uiAudit: null,
          liveState: {
            mode: TELEMETRY_LIVE_BENCH_MODE,
            benchSessionId: targetSessionId,
            benchRevision: revisionToSend,
            selectionState: "selected",
            productId: targetProductId,
            clientStateChangedAt: sentClientStateChangedAt,
            baselineLoadedAt: sentBaselineLoadedAt
          }
        };

        const serializedEnvelope = JSON.stringify(postEnvelope);
        const envelopeBytes = measureUtf8BytesClient(serializedEnvelope);
        if (envelopeBytes > TELEMETRY_MAX_POST_BODY_BYTES) {
          return {
            localOversize: true,
            message: `POST body (${envelopeBytes} bytes) exceeds ${TELEMETRY_MAX_POST_BODY_BYTES}-byte endpoint limit; refused to clip.`
          };
        }

        if (!isStillCurrentRequest()) {
          return {
            supersededBeforeDispatch: true
          };
        }

        // Mark slot exposure immediately before actual fetch() dispatch so
        // local pre-dispatch oversize rejections preserve prior server-slot
        // ownership while any dispatched request can still be cleared on
        // product switch or unmount even if aborted or timed out.
        slotExposureStateRef.current = "exposed_unconfirmed";
        exposedProductIdRef.current = targetProductId;

        const response = await fetch(TELEMETRY_ENDPOINT_PATH, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json"
          },
          body: serializedEnvelope,
          ...(controller ? { signal: controller.signal } : {})
        });

        const contentType = response.headers.get("content-type") || "";
        let parsedJson = null;
        if (contentType.toLowerCase().includes("application/json")) {
          try {
            parsedJson = await response.json();
          } catch {
            parsedJson = null;
          }
        }

        return {
          localOversize: false,
          httpStatus: response.status,
          redirected: response.redirected,
          parsedJson
        };
      };

      try {
        let attemptRes = await postOnce(activeRevision);

        // At most ONE 409 stale_bench_revision reconciliation when this exact
        // request is still the active un-superseded sync request.
        if (
          isStillCurrentRequest() &&
          !attemptRes.supersededBeforeDispatch &&
          !attemptRes.localOversize &&
          attemptRes.httpStatus === 409 &&
          attemptRes.parsedJson?.code === "stale_bench_revision" &&
          typeof attemptRes.parsedJson?.highestRevision === "number" &&
          Number.isSafeInteger(attemptRes.parsedJson.highestRevision) &&
          attemptRes.parsedJson.highestRevision >= activeRevision
        ) {
          activeRevision = attemptRes.parsedJson.highestRevision + 1;
          benchRevisionRef.current = Math.max(benchRevisionRef.current, activeRevision);
          attemptRes = await postOnce(activeRevision);
        }

        if (!isStillCurrentRequest() || attemptRes.supersededBeforeDispatch) {
          return buildStructuredSyncOutcome({
            status: "superseded",
            trigger,
            productId: targetProductId,
            benchSessionId: targetSessionId,
            sentFingerprint,
            errorCode:
              callerAborted || callerSignal?.aborted
                ? "caller_aborted"
                : "request_superseded",
            message:
              callerAborted || callerSignal?.aborted
                ? "Sync cancelled by caller AbortSignal."
                : "Sync request was superseded by a product switch, unmount, or newer sync/clear request."
          });
        }

        if (attemptRes.localOversize) {
          lastErrorByProductRef.current.set(targetProductId, {
            code: "payload_too_large_unclipped",
            message: attemptRes.message
          });
          return buildStructuredSyncOutcome({
            status: "failed",
            trigger,
            productId: targetProductId,
            benchSessionId: targetSessionId,
            sentFingerprint,
            errorCode: "payload_too_large_unclipped",
            message: attemptRes.message
          });
        }

        const { httpStatus, redirected, parsedJson } = attemptRes;
        const reportMeta = parsedJson?.report && typeof parsedJson.report === "object"
          ? parsedJson.report
          : null;
        const sessionMeta = parsedJson?.liveSession && typeof parsedJson.liveSession === "object"
          ? parsedJson.liveSession
          : null;

        const ackReportId =
          typeof reportMeta?.reportId === "string" && reportMeta.reportId.trim()
            ? reportMeta.reportId.trim()
            : typeof sessionMeta?.activeReportId === "string" && sessionMeta.activeReportId.trim()
              ? sessionMeta.activeReportId.trim()
              : null;
        const ackSessionId =
          typeof reportMeta?.benchSessionId === "string"
            ? reportMeta.benchSessionId.trim()
            : typeof sessionMeta?.benchSessionId === "string"
              ? sessionMeta.benchSessionId.trim()
              : null;
        const ackProductId =
          reportMeta && Object.prototype.hasOwnProperty.call(reportMeta, "productId")
            ? reportMeta.productId
            : null;
        const ackRevision =
          typeof reportMeta?.benchRevision === "number"
            ? reportMeta.benchRevision
            : typeof sessionMeta?.benchRevision === "number"
              ? sessionMeta.benchRevision
              : null;

        const isValidAckForSentRequest = Boolean(
          (httpStatus === 200 || httpStatus === 201) &&
            parsedJson?.ok === true &&
            parsedJson?.status === "stored" &&
            ackReportId &&
            ackSessionId === targetSessionId &&
            ackProductId === targetProductId &&
            ackRevision === activeRevision
        );

        if (isValidAckForSentRequest) {
          slotExposureStateRef.current = "acknowledged";
          exposedProductIdRef.current = targetProductId;
          benchRevisionRef.current = Math.max(benchRevisionRef.current, activeRevision);

          lastAckFingerprintByProductRef.current.set(targetProductId, sentFingerprint);
          lastAckMetaByProductRef.current.set(targetProductId, {
            benchSessionId: targetSessionId,
            benchRevision: activeRevision,
            reportId: ackReportId,
            productId: targetProductId,
            clientStateChangedAt:
              typeof reportMeta?.clientStateChangedAt === "string" && reportMeta.clientStateChangedAt.trim()
                ? reportMeta.clientStateChangedAt.trim()
                : sentClientStateChangedAt,
            capturedAt:
              typeof reportMeta?.capturedAt === "string" && reportMeta.capturedAt.trim()
                ? reportMeta.capturedAt.trim()
                : sentCapturedAt,
            serverReceivedAt:
              typeof reportMeta?.serverReceivedAt === "string" && reportMeta.serverReceivedAt.trim()
                ? reportMeta.serverReceivedAt.trim()
                : typeof reportMeta?.storedAt === "string" && reportMeta.storedAt.trim()
                  ? reportMeta.storedAt.trim()
                  : null,
            expiresAt:
              typeof reportMeta?.expiresAt === "string" && reportMeta.expiresAt.trim()
                ? reportMeta.expiresAt.trim()
                : typeof sessionMeta?.expiresAt === "string" && sessionMeta.expiresAt.trim()
                  ? sessionMeta.expiresAt.trim()
                  : null
          });
          lastErrorByProductRef.current.delete(targetProductId);

          return buildStructuredSyncOutcome({
            status: "acknowledged",
            trigger,
            acknowledgedRevision: activeRevision,
            reportId: ackReportId,
            productId: targetProductId,
            benchSessionId: targetSessionId,
            sentFingerprint,
            ackFingerprint: sentFingerprint,
            errorCode: null,
            message: `Revision ${activeRevision} acknowledged (${ackReportId}).`
          });
        }

        if (
          typeof parsedJson?.highestRevision === "number" &&
          Number.isSafeInteger(parsedJson.highestRevision) &&
          parsedJson.highestRevision > benchRevisionRef.current
        ) {
          benchRevisionRef.current = parsedJson.highestRevision;
        }
        const errCode =
          parsedJson?.code ||
          (redirected || httpStatus === 401 || httpStatus === 403
            ? "auth_or_origin_rejected"
            : `http_${httpStatus}`);
        const errMsg =
          parsedJson?.message ||
          (redirected
            ? "Telemetry POST was redirected (session authentication required)."
            : `Telemetry POST returned HTTP ${httpStatus}.`);
        lastErrorByProductRef.current.set(targetProductId, {
          code: errCode,
          message: errMsg
        });

        return buildStructuredSyncOutcome({
          status: "failed",
          trigger,
          productId: targetProductId,
          benchSessionId: targetSessionId,
          sentFingerprint,
          errorCode: errCode,
          message: errMsg
        });
      } catch (networkErr) {
        if (!isStillCurrentRequest()) {
          return buildStructuredSyncOutcome({
            status: "superseded",
            trigger,
            productId: targetProductId,
            benchSessionId: targetSessionId,
            sentFingerprint,
            errorCode:
              callerAborted || callerSignal?.aborted
                ? "caller_aborted"
                : "request_superseded",
            message:
              callerAborted || callerSignal?.aborted
                ? "Sync cancelled by caller AbortSignal."
                : "Sync request was superseded before completion."
          });
        }
        const errCode = timedOut ? "request_timeout" : "network_error";
        const errMsg = timedOut
          ? `Sidekick sync timed out after ${TELEMETRY_SYNC_TIMEOUT_MS}ms; server cache state is uncertain.`
          : `Sidekick sync failed (${networkErr?.message || "Network error"}); server cache state is uncertain.`;
        lastErrorByProductRef.current.set(targetProductId, {
          code: errCode,
          message: errMsg
        });

        return buildStructuredSyncOutcome({
          status: "failed",
          trigger,
          productId: targetProductId,
          benchSessionId: targetSessionId,
          sentFingerprint,
          errorCode: errCode,
          message: errMsg
        });
      } finally {
        clearTimeout(timeoutId);
        if (callerSignal) {
          try {
            callerSignal.removeEventListener("abort", onCallerSignalAbort);
          } catch {
            // Ignore listener cleanup error
          }
        }
        if (activeSyncAbortControllerRef.current === controller) {
          activeSyncAbortControllerRef.current = null;
        }
        if (activeSyncRequestTokenRef.current === requestToken) {
          activeSyncRequestTokenRef.current = null;
          isSyncInFlightRef.current = false;
        }
        bumpSyncVersion();
      }
    },
    [
      currentBaseline,
      isWriterBusy,
      isAiScanBusy,
      isRefChoicesBusy,
      isBaselineReloading,
      bumpSyncVersion
    ]
  );

  // Expose `syncVersion` in closure usage so `telemetrySyncStatus` recomputes cleanly
  void syncVersion;

  const isCurrentProductReadyToSync = Boolean(
    !isSwitchingSelectedProduct &&
      isExactProductGid(activeProductId) &&
      currentBaseline &&
      currentBaseline.productId === activeProductId &&
      latestSpecByProductRef.current.has(activeProductId)
  );

  const currentObservedFingerprint = isExactProductGid(activeProductId)
    ? lastObservedFingerprintByProductRef.current.get(activeProductId) || null
    : null;
  const currentAckMeta = isExactProductGid(activeProductId)
    ? lastAckMetaByProductRef.current.get(activeProductId) || null
    : null;
  const isAckBoundToCurrentSessionAndProduct = Boolean(
    currentAckMeta &&
      currentAckMeta.productId === activeProductId &&
      currentAckMeta.benchSessionId === benchSessionIdRef.current &&
      typeof currentAckMeta.benchRevision === "number" &&
      currentAckMeta.benchRevision > 0
  );
  const currentAckFingerprint =
    isAckBoundToCurrentSessionAndProduct && isExactProductGid(activeProductId)
      ? lastAckFingerprintByProductRef.current.get(activeProductId) || null
      : null;
  const currentErrorMeta = isExactProductGid(activeProductId)
    ? lastErrorByProductRef.current.get(activeProductId) || null
    : null;
  const currentEditTimestamp = isExactProductGid(activeProductId)
    ? lastClientStateChangedAtByProductRef.current.get(activeProductId) || null
    : null;

  const hasUnsyncedChanges = Boolean(
    currentObservedFingerprint &&
      currentObservedFingerprint !== currentAckFingerprint
  );

  // Drawer-facing `benchRevision` reflects ONLY the last acknowledged revision
  // for the current product, or 0 when not currently synced for this product.
  const currentProductAckRevision = isAckBoundToCurrentSessionAndProduct
    ? currentAckMeta.benchRevision
    : 0;

  let derivedState = "not_synced";
  let derivedMessage =
    "Not synced to Sidekick yet. Click Sync for Sidekick when ready.";

  if (isSyncInFlightRef.current) {
    derivedState = "syncing";
    derivedMessage = "Syncing current bench snapshot to Sidekick...";
  } else if (currentErrorMeta) {
    derivedState = "error";
    derivedMessage = currentErrorMeta.message;
  } else if (hasUnsyncedChanges) {
    derivedState = "unsynced";
    derivedMessage = isAckBoundToCurrentSessionAndProduct
      ? `Unsynced local edits since acknowledged rev ${currentAckMeta.benchRevision}. Click Sync for Sidekick to publish newer edits.`
      : "Unsynced local bench state. Click Sync for Sidekick to publish snapshot.";
  } else if (
    isAckBoundToCurrentSessionAndProduct &&
    currentObservedFingerprint &&
    currentObservedFingerprint === currentAckFingerprint
  ) {
    derivedState = "stored";
    derivedMessage = `Revision ${currentAckMeta.benchRevision} stored in process memory cache (expires ${currentAckMeta.expiresAt || "after 30m from capture"}; volatile across server restarts or separate workers).`;
  } else if (!isCurrentProductReadyToSync) {
    derivedState = "not_synced";
    derivedMessage = isSwitchingSelectedProduct
      ? "Switching product..."
      : "Product baseline not ready for Sidekick sync.";
  }

  const telemetrySyncStatus = {
    state: derivedState,
    benchSessionId: benchSessionIdRef.current,
    benchRevision: currentProductAckRevision,
    acknowledgedRevision: currentProductAckRevision,
    observedFingerprint: currentObservedFingerprint,
    acknowledgedFingerprint: currentAckFingerprint,
    hasUnsyncedChanges,
    isSyncInFlight: Boolean(isSyncInFlightRef.current),
    canSyncCurrentProduct: Boolean(
      isCurrentProductReadyToSync &&
        !isSyncInFlightRef.current &&
        !isWriterBusy &&
        !isAiScanBusy &&
        !isRefChoicesBusy &&
        !isBaselineReloading
    ),
    slotExposureState: slotExposureStateRef.current,
    reportId: isAckBoundToCurrentSessionAndProduct ? currentAckMeta.reportId || null : null,
    productId: isAckBoundToCurrentSessionAndProduct
      ? currentAckMeta.productId
      : activeProductId || null,
    clientStateChangedAt:
      currentEditTimestamp ||
      (isAckBoundToCurrentSessionAndProduct ? currentAckMeta.clientStateChangedAt || null : null),
    capturedAt: isAckBoundToCurrentSessionAndProduct ? currentAckMeta.capturedAt || null : null,
    serverReceivedAt: isAckBoundToCurrentSessionAndProduct
      ? currentAckMeta.serverReceivedAt
      : null,
    expiresAt: isAckBoundToCurrentSessionAndProduct ? currentAckMeta.expiresAt || null : null,
    errorCode: currentErrorMeta?.code || null,
    message: derivedMessage
  };

  return {
    telemetrySyncStatus,
    handleSyncForSidekick
  };
}