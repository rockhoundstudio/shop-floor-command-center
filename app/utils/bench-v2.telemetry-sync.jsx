// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 LIVE TELEMETRY PUBLISHER (CLIENT MODULE)
// File: app/utils/bench-v2.telemetry-sync.jsx
//
// Extracted from app/routes/app.bench-v2.jsx (Step 1 of telemetry extraction).
// Contains catalog metadata & telemetry constants, UTF-8 byte measurement,
// session ID generation, actual event ordering, field registry/applicability
// metadata resolution, and the client-safe useBenchV2LiveTelemetryPublisher
// hook for passive dirty/timestamp tracking, explicit manual Sidekick
// snapshot publishing, structured transport outcome reporting, and race-safe
// slot invalidation.
// ==========================================================================

import { useState, useEffect, useRef, useCallback } from "react";
import {
  BENCH_V2_CONTRACT_VERSION,
  BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
  BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS,
  buildContractPolicyContext,
  isDrawerLockedInContext,
  resolveEffectiveFieldContract,
  isDestinationWritableForContext,
  isManualMeasurementDestination,
  isManualOnlyNoAiDestination,
  isExactProductGid,
  buildBaselineObservation,
  checkExistingWriterStringFidelity,
  validateBatch1ProposedValue,
  isKeepOriginalRecordValid
} from "./bench-v2.contract.jsx";
import {
  evaluateActionableScanProposalMeta,
  isRowConfirmedCategoryIneligible
} from "./bench-v2.field-filters.jsx";
import {
  REGISTRY_BY_OWNER_IDENTITY,
  FIELD_CATALOG
} from "./meta-injector.constants.jsx";

const CATALOG_META_BY_OWNER_IDENTITY = Object.freeze(
  (Array.isArray(FIELD_CATALOG) ? FIELD_CATALOG : []).reduce((acc, entry) => {
    if (entry && entry.registryOwner && entry.registryIdentity) {
      acc[`${entry.registryOwner}:${entry.registryIdentity}`] = entry;
    }
    return acc;
  }, {})
);

const TELEMETRY_ENDPOINT_PATH = "/api/meta-injector-telemetry";
const TELEMETRY_LIVE_BENCH_MODE = "live_bench_state";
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

export function resolveActualEventOrdering(aiScanReport, saveReport, refChoicesReport = null) {
  const candidates = [];

  if (aiScanReport && typeof aiScanReport.completedAt === "string") {
    const ms = Date.parse(aiScanReport.completedAt);
    if (Number.isFinite(ms)) {
      candidates.push({
        ms,
        runIdentity: aiScanReport.requestId || null,
        runTimestamp: aiScanReport.completedAt,
        latestEventKind: "ai_scan"
      });
    }
  }

  if (saveReport && typeof saveReport.completedAt === "string") {
    const ms = Date.parse(saveReport.completedAt);
    if (Number.isFinite(ms)) {
      candidates.push({
        ms,
        runIdentity: saveReport.submissionId || null,
        runTimestamp: saveReport.completedAt,
        latestEventKind: "save_attempt"
      });
    }
  }

  if (refChoicesReport && typeof refChoicesReport.completedAt === "string") {
    const ms = Date.parse(refChoicesReport.completedAt);
    if (Number.isFinite(ms)) {
      candidates.push({
        ms,
        runIdentity: refChoicesReport.requestId || null,
        runTimestamp: refChoicesReport.completedAt,
        latestEventKind: "reference_choices_load"
      });
    }
  }

  if (candidates.length === 0) {
    return {
      runIdentity: null,
      runTimestamp: null,
      latestEventKind: null
    };
  }

  candidates.sort((a, b) => b.ms - a.ms);
  return {
    runIdentity: candidates[0].runIdentity,
    runTimestamp: candidates[0].runTimestamp,
    latestEventKind: candidates[0].latestEventKind
  };
}

export function resolveFieldRegistryAndApplicabilityMeta(contract) {
  const owner = contract.owner || "PRODUCT";
  const destKey = contract.destinationKey;
  const compositeKey = `${owner}:${destKey}`;

  const regEntry = REGISTRY_BY_OWNER_IDENTITY?.[compositeKey] || null;
  const catEntry = CATALOG_META_BY_OWNER_IDENTITY?.[compositeKey] || null;

  let registryRole = regEntry?.role || catEntry?.registryRole || null;
  if (!registryRole) {
    if (contract.batchStage === "PROTECTED_READ_ONLY") {
      registryRole = "PROTECTED_DATA";
    } else if (contract.batchStage === "PARKED_EXCLUDED_READ_ONLY") {
      registryRole = "EXCLUDED_INPUT";
    } else if (contract.batchStage === "READ_ONLY_COMPATIBILITY") {
      registryRole = "COMPAT_REP";
    } else if (
      isManualMeasurementDestination(destKey) &&
      contract.writeCapability === "UNVERIFIED_CONTRACT_HOLD"
    ) {
      registryRole = "APPROVED_MEASUREMENT_ADDITION";
    } else {
      registryRole = "PRIMARY_CANDIDATE_DESTINATION";
    }
  }

  const isProtectedAppData =
    registryRole === "PROTECTED_DATA" ||
    contract.batchStage === "PROTECTED_READ_ONLY" ||
    contract.writeCapability === "PROTECTED_NO_WRITE";

  const isParkedExcluded =
    !isProtectedAppData &&
    contract.isClonePolicyExceptionActive !== true &&
    (registryRole === "EXCLUDED_INPUT" ||
      contract.batchStage === "PARKED_EXCLUDED_READ_ONLY" ||
      contract.writeCapability === "PARKED_EXCLUDED_NO_WRITE");

  const applicability =
    typeof catEntry?.applicability === "string" && catEntry.applicability.trim() !== ""
      ? catEntry.applicability.trim()
      : isProtectedAppData
        ? "protected_read_only"
        : isParkedExcluded
          ? "parked_excluded"
          : "not_evaluated";

  return {
    registryOwner: owner,
    registryIdentity: destKey,
    registryRole,
    isProtectedAppData,
    isParkedExcluded,
    applicability
  };
}

function buildClickCaptureIso(earliestAllowedIso) {
  const nowMs = Date.now();
  const earliestMs =
    typeof earliestAllowedIso === "string" ? Date.parse(earliestAllowedIso) : NaN;
  const effectiveMs =
    Number.isFinite(earliestMs) && earliestMs > nowMs ? earliestMs : nowMs;
  return new Date(effectiveMs).toISOString();
}

function resolveTelemetryClonePolicyContext({
  activeProductId,
  rawPolicyContext = null,
  rawAllowClonePolicyHeldFields = undefined
}) {
  if (
    rawAllowClonePolicyHeldFields !== undefined &&
    typeof rawAllowClonePolicyHeldFields !== "boolean"
  ) {
    return null;
  }
  if (rawPolicyContext !== null && rawPolicyContext !== undefined) {
    if (typeof rawPolicyContext !== "object" || Array.isArray(rawPolicyContext)) {
      return null;
    }
    if (
      Object.prototype.hasOwnProperty.call(
        rawPolicyContext,
        BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD
      ) &&
      rawPolicyContext[BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD] !== undefined &&
      typeof rawPolicyContext[BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD] !== "boolean"
    ) {
      return null;
    }
  }
  return buildContractPolicyContext(
    activeProductId,
    rawPolicyContext,
    rawAllowClonePolicyHeldFields
  );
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
  allowClonePolicyHeldFields = undefined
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
  // NEVER triggers field snapshot network requests automatically.
  useEffect(() => {
    if (isSwitchingSelectedProduct) {
      return;
    }

    if (!isExactProductGid(activeProductId)) {
      return;
    }

    const effectivePolicyContext = resolveTelemetryClonePolicyContext({
      activeProductId,
      rawPolicyContext: policyContext,
      rawAllowClonePolicyHeldFields: allowClonePolicyHeldFields
    });

    const hasMatchedBaseline = Boolean(
      currentBaseline && currentBaseline.productId === activeProductId
    );
    const isManifestFullyLoaded = Boolean(
      hasMatchedBaseline &&
        currentBaseline.metafieldsReadComplete === true &&
        currentBaseline.defsReadComplete === true
    );
    const baselineLoadedAt =
      hasMatchedBaseline &&
      typeof currentBaseline.loadedAt === "string" &&
      currentBaseline.loadedAt.trim() !== ""
        ? currentBaseline.loadedAt.trim()
        : null;

    const baselineState = !hasMatchedBaseline
      ? "not_loaded"
      : isManifestFullyLoaded
        ? "complete"
        : "incomplete_read";

    const baselineEventKind = isBaselineReloading
      ? "reloading"
      : isWriterBusy
        ? "saving"
        : isAiScanBusy
          ? "ai_scanning"
          : isRefChoicesBusy
            ? "loading_reference_choices"
            : "idle";

    const orderedEvents = resolveActualEventOrdering(
      currentAiScanReport,
      activeSaveReportForCurrentProduct,
      currentRefChoicesRecord
    );

    const fieldsByKey = {};
    const sectionOrder = [];

    for (let dIdx = 0; dIdx < evaluatedDrawerGroups.length; dIdx += 1) {
      const drawer = evaluatedDrawerGroups[dIdx];
      const sectionTitle = plainDrawerTitles?.[drawer.drawerId] || drawer.heading;
      const drawerFieldKeys = [];
      const isDrawerAlignedWithPolicyContext =
        typeof drawer.isLockedInContext !== "boolean" ||
        drawer.isLockedInContext ===
          isDrawerLockedInContext(drawer.drawerId, effectivePolicyContext);

      for (let rIdx = 0; rIdx < drawer.evaluatedRows.length; rIdx += 1) {
        const row = drawer.evaluatedRows[rIdx];
        const {
          contract: rawContract,
          baselineObservation: obs,
          typeAndCompleteness,
          referenceEvidence,
          baselineDisplayValue,
          hasProposalKey,
          proposedValue,
          proposedDisplayValue,
          proposalSource,
          proposalOrigin,
          heldAiAlternative,
          scanProposalMeta,
          actionableScanMeta: rawActionableScanMetaFromRow,
          validation,
          isApproved,
          isKeepOriginal,
          fidelityCheck,
          hasSaveErrorOrConflict,
          effectiveConnectionStatus,
          effectiveReviewStatus,
          effectiveStatusReason,
          plainLabel,
          readableSaved,
          canSelectKeepOriginal,
          isConfirmedCategoryIneligible
        } = row;

        const destKey = rawContract.destinationKey;
        const contract =
          resolveEffectiveFieldContract(destKey, effectivePolicyContext) ||
          rawContract;
        const isRowContractAligned = Boolean(
          rawContract &&
            contract &&
            rawContract.destinationKey === contract.destinationKey &&
            rawContract.owner === contract.owner &&
            rawContract.batchStage === contract.batchStage &&
            rawContract.writeCapability === contract.writeCapability &&
            rawContract.isWritableInBatch1 === contract.isWritableInBatch1 &&
            Boolean(rawContract.isClonePolicyExceptionActive) ===
              Boolean(contract.isClonePolicyExceptionActive) &&
            (rawContract.clonePolicyExceptionProductId || null) ===
              (contract.clonePolicyExceptionProductId || null)
        );
        const isObsProductAligned = Boolean(
          !obs ||
            obs.evidenceAvailable !== true ||
            (typeof obs.signature === "string" &&
              obs.signature.startsWith(`${activeProductId}::`))
        );
        const isRowAlignedWithEffectiveContext = Boolean(
          isDrawerAlignedWithPolicyContext &&
            isRowContractAligned &&
            isObsProductAligned
        );
        const isWritableInCtx = isDestinationWritableForContext(
          contract,
          effectivePolicyContext
        );
        const isClonePolicyExceptionRow = Boolean(
          effectivePolicyContext &&
            contract.isClonePolicyExceptionActive === true &&
            isWritableInCtx &&
            BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS.has(destKey)
        );
        const isNativeShippingWeightRow =
          contract.owner === "INVENTORYITEM" && destKey === "native_shipping_weight";
        const isNativeImageAltCollectionRow =
          contract.owner === "MEDIAIMAGE" && destKey === "native_image_alt";

        drawerFieldKeys.push(destKey);

        const regMeta = resolveFieldRegistryAndApplicabilityMeta(contract);
        const isMediaCapabilityDescriptor = destKey === "native_image_alt";
        const isShopifyReference = contract.namespace === "shopify";
        const usesMeaningDisplay = Boolean(
          contract.usesYesNoMeaningDisplay || isShopifyReference
        );

        const rawBaselineExists =
          obs.evidenceAvailable &&
          obs.presence === "present" &&
          obs.rawValue !== undefined &&
          obs.rawValue !== null &&
          String(obs.rawValue) !== "";

        const canKeepOriginal = canSelectKeepOriginal;

        const isExplicitlyApprovedValid = Boolean(
          isApproved && fidelityCheck.faithful
        );

        const wasSubmittedInLastRepair = Boolean(
          activeSaveReportForCurrentProduct?.submittedDestinations?.includes(destKey)
        );
        const verifiedInLastRepair = Boolean(
          !hasSaveErrorOrConflict &&
            activeSaveReportForCurrentProduct?.writesExecuted !== false &&
            activeSaveReportForCurrentProduct?.verifiedDestinations?.includes(destKey)
        );
        const blockedInLastRepair =
          activeSaveReportForCurrentProduct?.blockedFields?.[destKey] || null;
        const unconfirmedInLastRepair = Boolean(
          activeSaveReportForCurrentProduct?.unconfirmedDestinations?.includes(destKey)
        );

        const effectiveObsForScanMeta = isRowAlignedWithEffectiveContext
          ? obs
          : hasMatchedBaseline
            ? buildBaselineObservation(currentBaseline, destKey, effectivePolicyContext)
            : obs;

        const resolvedConfirmedCategoryIneligible =
          isRowAlignedWithEffectiveContext &&
          typeof isConfirmedCategoryIneligible === "boolean"
            ? isConfirmedCategoryIneligible
            : isRowConfirmedCategoryIneligible({
                contract,
                baselineObservation: effectiveObsForScanMeta,
                currentBaseline,
                activeProductId
              });

        let resolvedActionableScanMeta;
        if (
          isRowAlignedWithEffectiveContext &&
          rawActionableScanMetaFromRow !== undefined
        ) {
          resolvedActionableScanMeta = rawActionableScanMetaFromRow;
        } else {
          const fallbackKeepOrigRec = currentKeepOriginalMap?.[destKey] || null;
          const fallbackStagedKeepOriginal = Boolean(
            hasProposalKey &&
              typeof proposedValue === "string" &&
              proposedValue.trim() !== "" &&
              (isRowAlignedWithEffectiveContext
                ? isKeepOriginal
                : isKeepOriginalRecordValid({
                    keepOriginalRecord: fallbackKeepOrigRec,
                    productId: activeProductId,
                    destinationKey: destKey,
                    currentProposedValue: proposedValue,
                    baselineSnapshot: currentBaseline,
                    policyContext: effectivePolicyContext
                  }))
          );
          const rawUnstagedScanCandidateValue =
            !hasProposalKey &&
            scanProposalMeta &&
            typeof scanProposalMeta === "object" &&
            !Array.isArray(scanProposalMeta) &&
            typeof scanProposalMeta.value === "string"
              ? scanProposalMeta.value.trim()
              : "";
          const hasValidKeepOriginalForScanCandidate = Boolean(
            !hasProposalKey &&
              rawUnstagedScanCandidateValue !== "" &&
              isKeepOriginalRecordValid({
                keepOriginalRecord: fallbackKeepOrigRec,
                productId: activeProductId,
                destinationKey: destKey,
                currentProposedValue: rawUnstagedScanCandidateValue,
                baselineSnapshot: currentBaseline,
                policyContext: effectivePolicyContext
              })
          );
          const hasAnyKeepOriginalDecision = Boolean(
            fallbackStagedKeepOriginal ||
              hasValidKeepOriginalForScanCandidate ||
              (isRowAlignedWithEffectiveContext && isKeepOriginal)
          );

          const rawFallbackActionableScanMeta = evaluateActionableScanProposalMeta({
            contract,
            baselineObservation: effectiveObsForScanMeta,
            hasProposalKey,
            proposedValue,
            scanProposalMeta,
            verifiedInLastSave: Boolean(!hasProposalKey && verifiedInLastRepair),
            currentBaseline,
            activeProductId,
            isConfirmedCategoryIneligible: resolvedConfirmedCategoryIneligible,
            heldAiAlternative,
            isApproved,
            isKeepOriginal: hasAnyKeepOriginalDecision,
            hasSaveErrorOrConflict,
            policyContext: effectivePolicyContext
          });

          const unstagedCandidateValue =
            !hasProposalKey &&
            rawFallbackActionableScanMeta &&
            typeof rawFallbackActionableScanMeta.candidateValue === "string"
              ? rawFallbackActionableScanMeta.candidateValue.trim()
              : "";
          const isKeepOriginalForUnstagedCandidate = Boolean(
            !hasProposalKey &&
              unstagedCandidateValue !== "" &&
              hasValidKeepOriginalForScanCandidate
          );
          const effectiveFallbackIsKeepOriginal = Boolean(
            fallbackStagedKeepOriginal ||
              isKeepOriginalForUnstagedCandidate ||
              (isRowAlignedWithEffectiveContext && isKeepOriginal)
          );

          const fallbackFidelityCheck =
            hasProposalKey && typeof proposedValue === "string" && proposedValue !== ""
              ? isRowAlignedWithEffectiveContext &&
                fidelityCheck &&
                typeof fidelityCheck.faithful === "boolean"
                ? fidelityCheck
                : checkExistingWriterStringFidelity(proposedValue)
              : { faithful: true, reason: null };

          const fallbackValidation =
            hasProposalKey &&
            typeof proposedValue === "string" &&
            proposedValue.trim() !== ""
              ? isRowAlignedWithEffectiveContext &&
                validation &&
                typeof validation.valid === "boolean"
                ? validation
                : validateBatch1ProposedValue({
                    productId: activeProductId,
                    destinationKey: destKey,
                    proposedValue,
                    baselineSnapshot: currentBaseline,
                    allowExplicitReferenceListReplacement: Boolean(
                      row.allowExplicitReferenceListReplacement
                    ),
                    policyContext: effectivePolicyContext
                  })
              : null;

          const hasValidStagedProposal = Boolean(
            hasProposalKey &&
              fallbackValidation?.valid === true &&
              !fallbackValidation?.isUnchangedFromStored &&
              fallbackFidelityCheck.faithful === true
          );

          resolvedActionableScanMeta =
            effectiveFallbackIsKeepOriginal || hasValidStagedProposal
              ? null
              : rawFallbackActionableScanMeta;
        }

        const hasActionableUnresolvedScanCandidate = Boolean(
          !regMeta.isParkedExcluded &&
            !regMeta.isProtectedAppData &&
            resolvedActionableScanMeta
        );

        const isActualBlockedProposal = Boolean(
          (hasProposalKey &&
            (!validation?.valid || !fidelityCheck.faithful)) ||
            hasActionableUnresolvedScanCandidate
        );

        const hasTechnicalBlock = Boolean(
          !obs.evidenceAvailable ||
            obs.metafieldsCompleteState !== "complete" ||
            obs.defsCompleteState !== "complete" ||
            Boolean(obs.destinationDefError) ||
            (isWritableInCtx && typeAndCompleteness?.ready !== true)
        );

        const hasContractOrOwnerHold = Boolean(!isWritableInCtx);

        let mappedFieldStatus = "Unchanged";
        if (!obs.evidenceAvailable) {
          if (obs.presence === "unknown_incomplete_read") {
            mappedFieldStatus = "Incomplete Read";
          } else if (
            obs.presence === "multiple_variants_hold" ||
            obs.presence === "zero_variants_hold"
          ) {
            mappedFieldStatus = "Held (Variant Target)";
          } else if (
            obs.presence === "unsupported_shipping_weight_unit" ||
            obs.presence === "invalid_shipping_weight_baseline"
          ) {
            mappedFieldStatus = "Blocked (Shipping Weight Baseline)";
          } else {
            mappedFieldStatus = "Baseline Not Loaded";
          }
        } else if (hasSaveErrorOrConflict) {
          const isBlockedInSave = Boolean(
            activeSaveReportForCurrentProduct?.blockedFields &&
              Object.prototype.hasOwnProperty.call(
                activeSaveReportForCurrentProduct.blockedFields,
                destKey
              )
          );
          mappedFieldStatus = isBlockedInSave ? "API Error / Blocked" : "Save Conflict";
        } else if (isKeepOriginal && !hasActionableUnresolvedScanCandidate) {
          mappedFieldStatus = "Keep original (suggestion rejected)";
        } else if (
          isApproved &&
          (!fidelityCheck.faithful || !validation?.valid)
        ) {
          mappedFieldStatus = "Approved, blocked";
        } else if (isExplicitlyApprovedValid && !hasActionableUnresolvedScanCandidate) {
          mappedFieldStatus =
            isNativeImageAltCollectionRow && isClonePolicyExceptionRow
              ? "Approved (preflight only — media write blocked)"
              : "Approved, not saved";
        } else if (hasProposalKey && (!validation?.valid || !fidelityCheck.faithful)) {
          mappedFieldStatus =
            validation?.code === "exceeds_max_length"
              ? "Over limit"
              : "API Error / Blocked";
        } else if (hasProposalKey && !validation?.isUnchangedFromStored) {
          mappedFieldStatus = "Proposed";
        } else if (hasActionableUnresolvedScanCandidate) {
          mappedFieldStatus = "Unverified proposal";
        } else if (
          !regMeta.isParkedExcluded &&
          !regMeta.isProtectedAppData &&
          obs.evidenceAvailable &&
          (obs.presence === "absent" ||
            obs.presence === "null" ||
            obs.presence === "empty_string") &&
          (destKey === "native_title" || destKey === "native_price")
        ) {
          mappedFieldStatus = "Required missing";
        }

        const proposalStatus = !hasProposalKey
          ? hasActionableUnresolvedScanCandidate
            ? "blocked"
            : "none"
          : isKeepOriginal
            ? "rejected_keep_original"
            : !validation?.valid || !fidelityCheck.faithful
              ? "blocked"
              : validation?.isUnchangedFromStored
                ? "unchanged"
                : "proposed";

        const contentNeedsReview = Boolean(
          !regMeta.isParkedExcluded &&
            !regMeta.isProtectedAppData &&
            (hasSaveErrorOrConflict ||
              Boolean(heldAiAlternative) ||
              hasActionableUnresolvedScanCandidate ||
              (!isKeepOriginal &&
                hasProposalKey &&
                !isExplicitlyApprovedValid &&
                !validation?.isUnchangedFromStored))
        );

        const reasonsList = [];
        if (effectiveStatusReason) reasonsList.push(effectiveStatusReason);
        if (hasProposalKey && validation && !validation.valid && validation.reason) {
          if (!reasonsList.includes(validation.reason)) {
            reasonsList.push(validation.reason);
          }
        }
        if (hasProposalKey && !fidelityCheck.faithful && fidelityCheck.reason) {
          if (!reasonsList.includes(fidelityCheck.reason)) {
            reasonsList.push(fidelityCheck.reason);
          }
        }
        if (resolvedActionableScanMeta) {
          if (
            resolvedActionableScanMeta.summaryText &&
            !reasonsList.includes(resolvedActionableScanMeta.summaryText)
          ) {
            reasonsList.push(resolvedActionableScanMeta.summaryText);
          }
          if (
            resolvedActionableScanMeta.reason &&
            !reasonsList.some((r) => r.includes(resolvedActionableScanMeta.reason))
          ) {
            reasonsList.push(resolvedActionableScanMeta.reason);
          }
        }
        if (isClonePolicyExceptionRow) {
          if (isNativeShippingWeightRow) {
            const shipGapNote =
              "Clone policy exception active on 15455045550331 (OUNCES baseline/validation/preflight), but single-variant native_shipping_weight write execution lacks a supported writer adapter.";
            if (!reasonsList.includes(shipGapNote)) {
              reasonsList.push(shipGapNote);
            }
          } else if (isNativeImageAltCollectionRow) {
            const mediaGapNote =
              "Clone policy exception active on 15455045550331 (collection draft/preflight only), but actual native_image_alt writes remain fail-closed because 5 MediaImage IDs are shared with Canyon Red and 4 other IDs have unverified server media isolation.";
            if (!reasonsList.includes(mediaGapNote)) {
              reasonsList.push(mediaGapNote);
            }
          }
        }

        const saveConflictEntry =
          activeSaveReportForCurrentProduct?.conflicts?.[destKey] ||
          activeSaveReportForCurrentProduct?.unresolvedChanges?.[destKey] ||
          null;

        const combinedConflictData =
          heldAiAlternative && saveConflictEntry
            ? {
                heldAiAlternative,
                saveConflict: saveConflictEntry
              }
            : heldAiAlternative
              ? {
                  kind: "held_ai_alternative",
                  ...heldAiAlternative
                }
              : saveConflictEntry || null;

        const rawValueToStore = obs.rawValue !== undefined ? obs.rawValue : null;
        const readableBaselineStr =
          typeof baselineDisplayValue === "string" && baselineDisplayValue !== ""
            ? baselineDisplayValue
            : readableSaved;

        const rawStoredBaselineObj = {
          evidenceAvailable: obs.evidenceAvailable,
          exists: rawBaselineExists,
          presence: obs.presence,
          value: rawValueToStore,
          ...(obs.variantId ? { variantId: obs.variantId } : {}),
          ...(obs.variantTargetStatus
            ? { variantTargetStatus: obs.variantTargetStatus }
            : {}),
          ...(obs.shippingWeightUnit
            ? { shippingWeightUnit: obs.shippingWeightUnit }
            : {}),
          ...(typeof obs.mediaCount === "number"
            ? { mediaCount: obs.mediaCount }
            : {}),
          ...(Array.isArray(obs.mediaImageGids)
            ? { mediaImageGids: obs.mediaImageGids }
            : {}),
          ...(obs.storedType ? { storedType: obs.storedType } : {}),
          ...(obs.liveDefType ? { liveDefType: obs.liveDefType } : {}),
          ...(obs.restrictedMetaobjectDefinitionId
            ? { restrictedMetaobjectDefinitionId: obs.restrictedMetaobjectDefinitionId }
            : {}),
          ...(obs.metafieldsCompleteState !== "complete"
            ? { metafieldsCompleteState: obs.metafieldsCompleteState }
            : {}),
          ...(obs.defsCompleteState !== "complete"
            ? { defsCompleteState: obs.defsCompleteState }
            : {}),
          ...(obs.destinationDefError
            ? { destinationDefError: obs.destinationDefError }
            : {})
        };

        const evaluatedBaselineObj = {
          currentExists: rawBaselineExists,
          ...(readableBaselineStr !== rawValueToStore
            ? { displayValue: readableBaselineStr }
            : {}),
          ...(usesMeaningDisplay ? { usesYesNoMeaningDisplay: true } : {}),
          ...(isMediaCapabilityDescriptor
            ? { isDisplayOnlyPlaceholderOrNa: true }
            : {})
        };

        const effectiveSource =
          hasProposalKey && proposalSource && proposalSource !== "None"
            ? proposalSource
            : resolvedActionableScanMeta?.source || scanProposalMeta?.source || null;

        const workingStateObj = {
          proposalExists: hasProposalKey,
          isProposed: Boolean(
            hasProposalKey && !isKeepOriginal && !validation?.isUnchangedFromStored
          ),
          proposedValue: hasProposalKey ? proposedValue : null,
          ...(hasProposalKey &&
          proposedDisplayValue &&
          proposedDisplayValue !== proposedValue
            ? { proposedDisplayValue }
            : {}),
          ...(proposalStatus !== "none" ? { proposalStatus } : {}),
          ...(effectiveSource ? { source: effectiveSource } : {}),
          ...(proposalOrigin !== "None" ? { origin: proposalOrigin } : {}),
          ...(hasProposalKey && proposalOrigin === "Manual"
            ? { isManualEdit: true }
            : {}),
          ...(isExplicitlyApprovedValid ? { isApproved: true } : {}),
          ...(currentApprovalsMap?.[destKey]
            ? { approvalRecord: currentApprovalsMap[destKey] }
            : {}),
          ...(isKeepOriginal ? { isKeepOriginal: true } : {}),
          ...(currentKeepOriginalMap?.[destKey]
            ? { keepOriginalDecision: currentKeepOriginalMap[destKey] }
            : {}),
          ...(canKeepOriginal ? { canKeepOriginal: true } : {}),
          ...(contentNeedsReview ? { contentNeedsReview: true } : {}),
          ...(heldAiAlternative ? { heldAiAlternative } : {}),
          ...(scanProposalMeta ? { lastAiScanOutcome: scanProposalMeta } : {}),
          ...(resolvedActionableScanMeta
            ? {
                unresolvedAiCandidate: {
                  value: resolvedActionableScanMeta.candidateValue,
                  source: resolvedActionableScanMeta.source,
                  disposition: resolvedActionableScanMeta.disposition,
                  reason: resolvedActionableScanMeta.reason,
                  reviewStatusLabel: resolvedActionableScanMeta.reviewStatusLabel
                }
              }
            : {})
        };

        const isVariantOwner =
          contract.owner === "PRODUCTVARIANT" && contract.namespace !== "native";
        const isVariantHold =
          isVariantOwner &&
          (!isWritableInCtx || !obs.evidenceAvailable);
        const isExplicitStorageHold =
          contract.writeCapability === "UNVERIFIED_CONTRACT_HOLD";
        const isChannelFlagHold =
          contract.destinationKey === "mm-google-shopping.custom_product";

        const statusAndHoldsObj = {
          fieldStatus: mappedFieldStatus,
          connectionStatus: effectiveConnectionStatus,
          ...(effectiveReviewStatus !== "Unchanged"
            ? { reviewStatus: effectiveReviewStatus }
            : {}),
          applicability: regMeta.applicability,
          writeCapability: contract.writeCapability,
          batchStage: contract.batchStage,
          expectedType: contract.expectedType,
          ...(Array.isArray(contract.allowedTypes) &&
          (contract.allowedTypes.length > 1 ||
            contract.allowedTypes[0] !== contract.expectedType)
            ? { allowedTypes: contract.allowedTypes }
            : {}),
          ...(contract.reviewedExactContractType
            ? { reviewedExactContractType: contract.reviewedExactContractType }
            : {}),
          ...(typeAndCompleteness?.typeEvidenceSource
            ? { typeEvidenceSource: typeAndCompleteness.typeEvidenceSource }
            : {}),
          ...(typeAndCompleteness?.verifiedActualType
            ? { verifiedActualType: typeAndCompleteness.verifiedActualType }
            : {}),
          ...(isClonePolicyExceptionRow
            ? {
                isClonePolicyExceptionActive: true,
                clonePolicyExceptionProductId:
                  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
                ...(isNativeShippingWeightRow
                  ? { writerExecutionGap: "unsupported_single_variant_shipping_writer" }
                  : {}),
                ...(isNativeImageAltCollectionRow
                  ? {
                      mediaIsolationStatus: "unverified_server_isolation_write_held",
                      actualMediaWritePermitted: false
                    }
                  : {})
              }
            : {}),
          ...(isShopifyReference
            ? {
                restrictedMetaobjectDefinitionId:
                  obs.restrictedMetaobjectDefinitionId || null,
                categoryEligibilityStatus: obs.categoryEligibility?.status || null,
                referenceChoicesLoaded: Boolean(referenceEvidence?.evidenceLoaded),
                referenceChoicesVerifiedComplete: Boolean(referenceEvidence?.isComplete),
                verifiedReferenceChoiceCount: referenceEvidence?.isComplete
                  ? referenceEvidence.entriesByGid.size
                  : 0
              }
            : {}),
          ...(contract.maxLength !== null ? { maxLength: contract.maxLength } : {}),
          ...(contract.canonicalTarget
            ? { canonicalTarget: contract.canonicalTarget }
            : {}),
          ...(regMeta.isParkedExcluded ? { isParkedExcluded: true } : {}),
          ...(regMeta.isProtectedAppData ? { isProtectedAppData: true } : {}),
          ...(isMediaCapabilityDescriptor
            ? { isImageAltCapabilityPlaceholder: true }
            : {}),
          ...(isActualBlockedProposal ? { isActualBlockedProposal: true } : {}),
          ...(hasActionableUnresolvedScanCandidate
            ? { hasExplicitProducerHold: true }
            : {}),
          ...(hasTechnicalBlock ? { hasTechnicalBlock: true } : {}),
          ...(hasContractOrOwnerHold ? { hasContractOrOwnerHold: true } : {}),
          ...(isExplicitStorageHold ? { hasExplicitStorageHold: true } : {}),
          ...(isVariantHold ? { isVariantMetafieldHold: true } : {}),
          ...(!isWritableInCtx ? { isPendingReadOnly: true } : {}),
          ...(isChannelFlagHold ? { isChannelFlagReadOnly: true } : {}),
          ...(reasonsList.length > 0 ? { reasons: reasonsList } : {})
        };

        const hasAnySaveOrConflictEvidence = Boolean(
          combinedConflictData ||
            wasSubmittedInLastRepair ||
            verifiedInLastRepair ||
            blockedInLastRepair ||
            unconfirmedInLastRepair
        );

        const fieldEntry = {
          key: destKey,
          section: sectionTitle,
          drawerId: contract.drawerId,
          label: plainLabel || contract.label,
          registryOwner: regMeta.registryOwner,
          ...(obs.variantId ? { variantId: obs.variantId } : {}),
          ...(regMeta.registryIdentity !== destKey
            ? { registryIdentity: regMeta.registryIdentity }
            : {}),
          registryRole: regMeta.registryRole,
          ...(regMeta.isParkedExcluded ? { isParkedExcluded: true } : {}),
          ...(regMeta.isProtectedAppData ? { isProtectedAppData: true } : {}),
          ...(isManualOnlyNoAiDestination(destKey, contract)
            ? { isManualOnlyNoAi: true }
            : {}),
          rawStoredBaseline: rawStoredBaselineObj,
          evaluatedBaseline: evaluatedBaselineObj,
          workingState: workingStateObj,
          statusAndHolds: statusAndHoldsObj,
          ...(hasAnySaveOrConflictEvidence
            ? {
                conflictsAndSaveEvidence: {
                  ...(combinedConflictData ? { conflictData: combinedConflictData } : {}),
                  ...(wasSubmittedInLastRepair ? { wasSubmittedInLastRepair: true } : {}),
                  ...(verifiedInLastRepair ? { verifiedInLastRepair: true } : {}),
                  ...(blockedInLastRepair ? { blockedInLastRepair } : {}),
                  ...(unconfirmedInLastRepair ? { unconfirmedInLastRepair: true } : {})
                }
              }
            : {})
        };

        fieldsByKey[destKey] = fieldEntry;

        if (
          isMediaCapabilityDescriptor &&
          hasMatchedBaseline &&
          Array.isArray(currentBaseline?.nativeTargets?.media?.edges)
        ) {
          const mediaComplete =
            currentBaseline.mediaReadComplete !== false &&
            currentBaseline.nativeTargets?.isComplete === true &&
            !currentBaseline.nativeTargets?.loadError &&
            !(
              Array.isArray(currentBaseline.nativeTargets?.unverifiedFields) &&
              currentBaseline.nativeTargets.unverifiedFields.includes("media")
            );
          const mediaEdges = currentBaseline.nativeTargets.media.edges;

          for (let mIdx = 0; mIdx < mediaEdges.length; mIdx += 1) {
            const mediaNode = mediaEdges[mIdx]?.node;
            if (!mediaNode || typeof mediaNode.id !== "string" || !mediaNode.id.trim()) {
              continue;
            }
            const mediaGid = mediaNode.id.trim();
            const mediaKey = `native_image_alts_${mediaGid}`;
            const rawAlt =
              typeof mediaNode.alt === "string" ? mediaNode.alt : "";
            const hasAltText = rawAlt.trim() !== "";

            drawerFieldKeys.push(mediaKey);
            fieldsByKey[mediaKey] = {
              key: mediaKey,
              mediaImageGid: mediaGid,
              photoIndex: mIdx + 1,
              section: sectionTitle,
              drawerId: contract.drawerId,
              label: `Photo ${mIdx + 1} Alt Text (${mediaGid})`,
              registryOwner: "MEDIAIMAGE",
              registryIdentity: "native_image_alt",
              registryRole: "PRIMARY_CANDIDATE_DESTINATION",
              rawStoredBaseline: {
                evidenceAvailable: mediaComplete,
                exists: mediaComplete && hasAltText,
                presence: !mediaComplete
                  ? "unknown_incomplete_read"
                  : hasAltText
                    ? "present"
                    : "empty_string",
                value: mediaComplete ? rawAlt : null,
                storedType: "native_media_alt",
                liveDefType: "native_media_alt"
              },
              evaluatedBaseline: {
                currentExists: mediaComplete && hasAltText,
                ...(!mediaComplete
                  ? { displayValue: "Read incomplete" }
                  : !hasAltText
                    ? { displayValue: "Not set" }
                    : {})
              },
              workingState: {
                proposalExists: false,
                isProposed: false,
                proposedValue: null
              },
              statusAndHolds: {
                fieldStatus: !mediaComplete ? "Incomplete Read" : "Unchanged",
                connectionStatus: isClonePolicyExceptionRow
                  ? "Clone Policy Exception — Per-Photo Write Held (Media Isolation Unverified)"
                  : "Read-Only Descriptor (FUTURE_BATCH_3_DESCRIPTOR)",
                applicability: "all_products",
                writeCapability: contract.writeCapability,
                batchStage: contract.batchStage,
                expectedType: "single_line_text_field",
                maxLength: 125,
                ...(!mediaComplete ? { hasTechnicalBlock: true } : {}),
                hasContractOrOwnerHold: true,
                isPendingReadOnly: true,
                actualMediaWritePermitted: false,
                reasons: [
                  isClonePolicyExceptionRow
                    ? "Per-image media alt writes remain fail-closed until server-side clone/source media isolation is verified."
                    : "Per-image media alt writes are scheduled for Future Batch 3; read-only in Batch 1."
                ]
              }
            };
          }
        }
      }

      sectionOrder.push({
        sectionTitle,
        drawerId: drawer.drawerId,
        fieldKeys: drawerFieldKeys
      });
    }

    const manualEditedKeys = allEvaluatedRows
      .filter((r) => r.hasProposalKey && r.proposalOrigin === "Manual")
      .map((r) => r.contract.destinationKey);

    const explicitlyApprovedKeys = validApprovedRows.map(
      (r) => r.contract.destinationKey
    );

    const keepOriginalKeys = keepOriginalRows.map(
      (r) => r.contract.destinationKey
    );

    // Aggregate across all 18 retained standardized reference rows (matching old Drawer 10 scope:
    // non-parked/excluded shopify.* reference rows, including both connected and any held rows).
    const drawer10Rows = allEvaluatedRows.filter(
      (r) =>
        r.contract.namespace === "shopify" &&
        r.contract.batchStage !== "PARKED_EXCLUDED_READ_ONLY" &&
        r.contract.writeCapability !== "PARKED_EXCLUDED_NO_WRITE" &&
        (BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS.has(r.contract.destinationKey) ||
          r.contract.isWritableInBatch1 === true ||
          r.contract.writeCapability === "STANDARDIZED_REFERENCE_LOCKED")
    );
    const eligibleStandardizedDestKeys = drawer10Rows
      .filter(
        (r) =>
          r.contract.isWritableInBatch1 === true &&
          r.typeAndCompleteness?.ready === true
      )
      .map((r) => r.contract.destinationKey);
    const blockedStandardizedDestKeys = drawer10Rows
      .filter(
        (r) =>
          r.contract.isWritableInBatch1 !== true ||
          r.typeAndCompleteness?.ready !== true
      )
      .map((r) => r.contract.destinationKey);
    const verifiedChoiceReadyDestKeys = drawer10Rows
      .filter(
        (r) =>
          r.contract.isWritableInBatch1 === true &&
          r.typeAndCompleteness?.ready === true &&
          r.referenceEvidence?.isComplete === true &&
          r.referenceEvidence.entriesByGid.size > 0
      )
      .map((r) => r.contract.destinationKey);
    const emptyChoiceEligibleDestKeys = drawer10Rows
      .filter(
        (r) =>
          r.contract.isWritableInBatch1 === true &&
          r.typeAndCompleteness?.ready === true &&
          r.referenceEvidence?.isComplete === true &&
          r.referenceEvidence.entriesByGid.size === 0
      )
      .map((r) => r.contract.destinationKey);
    const incompleteChoiceDestKeys = drawer10Rows
      .filter(
        (r) =>
          (r.contract.isWritableInBatch1 === true &&
            r.typeAndCompleteness?.ready === true &&
            r.referenceEvidence?.evidenceLoaded === true &&
            r.referenceEvidence?.isComplete !== true) ||
          r.typeAndCompleteness?.code === "category_eligibility_incomplete" ||
          r.baselineObservation?.categoryEligibility?.isComplete === false ||
          (isCurrentRefChoicesBoundAndFresh &&
            currentRefChoicesRecord?.verifiedReferenceEntriesByDestination?.[
              r.contract.destinationKey
            ]?.status === "incomplete")
      )
      .map((r) => r.contract.destinationKey);

    const currentVisionCandidates =
      stagedVisionCandidatesByProduct?.[activeProductId] || {};

    let standardizedReadinessState = "choices_not_loaded";
    let standardizedReadinessReason =
      `${drawer10Rows.length} retained shopify.* reference attributes connected (${eligibleStandardizedDestKeys.length} category/definition-eligible on product, ${blockedStandardizedDestKeys.length} blocked by category/definition). Reference choices load automatically when the product baseline is ready.`;

    if (isRefChoicesBusy) {
      standardizedReadinessState = "loading_reference_choices";
      standardizedReadinessReason =
        "Loading and verifying Metaobject reference choices from Shopify...";
    } else if (currentRefChoicesRecord && !isCurrentRefChoicesBoundAndFresh) {
      standardizedReadinessState = "stale_reference_choices_discarded";
      standardizedReadinessReason =
        "Previously loaded reference choices were invalidated because the product baseline or category changed; reloading reference choices for the updated baseline.";
    } else if (isCurrentRefChoicesBoundAndFresh && currentRefChoicesRecord) {
      if (currentRefChoicesRecord.state === "failed_or_incomplete") {
        standardizedReadinessState = "failed_or_incomplete";
        standardizedReadinessReason =
          currentRefChoicesRecord.summary ||
          "Reference choices load was incomplete or reported errors.";
      } else if (!currentRefChoicesRecord.ok || incompleteChoiceDestKeys.length > 0) {
        standardizedReadinessState =
          verifiedChoiceReadyDestKeys.length > 0
            ? "partial_verified_choices_loaded"
            : "failed_or_incomplete";
        standardizedReadinessReason =
          currentRefChoicesRecord.summary ||
          "Reference choices load completed with partial or incomplete attributes.";
      } else if (verifiedChoiceReadyDestKeys.length > 0) {
        standardizedReadinessState = "verified_choices_loaded";
        standardizedReadinessReason = currentRefChoicesRecord.summary;
      } else {
        standardizedReadinessState = "no_verified_choices_available";
        standardizedReadinessReason = currentRefChoicesRecord.summary;
      }
    }

    const saveVerificationEvidence = {
      hasRepairAttemptInSession: Boolean(activeSaveReportForCurrentProduct),
      lastRepairSubmissionId: activeSaveReportForCurrentProduct?.submissionId || null,
      lastRepairVariantTargetId: activeSaveReportForCurrentProduct?.variantTargetId || null,
      lastRepairCompletedAt: activeSaveReportForCurrentProduct?.completedAt || null,
      lastRepairOverallOutcome: activeSaveReportForCurrentProduct?.overallOutcome || null,
      lastRepairStatus: activeSaveReportForCurrentProduct?.writerStatus || null,
      lastRepairMessage: activeSaveReportForCurrentProduct?.message || null,
      lastRepairSuccess: activeSaveReportForCurrentProduct
        ? activeSaveReportForCurrentProduct.overallOutcome ===
          "ALL_SUBMITTED_DESTINATIONS_VERIFIED"
        : null,
      readBackVerified:
        activeSaveReportForCurrentProduct?.readBackVerified !== undefined
          ? activeSaveReportForCurrentProduct.readBackVerified
          : null,
      verifiedDestinations: Array.isArray(
        activeSaveReportForCurrentProduct?.verifiedDestinations
      )
        ? activeSaveReportForCurrentProduct.verifiedDestinations
        : [],
      attemptedDestinations: Array.isArray(
        activeSaveReportForCurrentProduct?.submittedDestinations
      )
        ? activeSaveReportForCurrentProduct.submittedDestinations
        : [],
      unconfirmedDestinations: Array.isArray(
        activeSaveReportForCurrentProduct?.unconfirmedDestinations
      )
        ? activeSaveReportForCurrentProduct.unconfirmedDestinations
        : [],
      skippedKeys: Array.isArray(activeSaveReportForCurrentProduct?.skippedKeys)
        ? activeSaveReportForCurrentProduct.skippedKeys
        : [],
      unsupportedKeys: Array.isArray(activeSaveReportForCurrentProduct?.unsupportedKeys)
        ? activeSaveReportForCurrentProduct.unsupportedKeys
        : [],
      unchanged: Array.isArray(activeSaveReportForCurrentProduct?.unchanged)
        ? activeSaveReportForCurrentProduct.unchanged
        : [],
      blockedFields:
        activeSaveReportForCurrentProduct?.blockedFields &&
        typeof activeSaveReportForCurrentProduct.blockedFields === "object"
          ? activeSaveReportForCurrentProduct.blockedFields
          : {},
      conflicts:
        activeSaveReportForCurrentProduct?.conflicts &&
        typeof activeSaveReportForCurrentProduct.conflicts === "object"
          ? activeSaveReportForCurrentProduct.conflicts
          : {},
      unresolvedChanges:
        activeSaveReportForCurrentProduct?.unresolvedChanges &&
        typeof activeSaveReportForCurrentProduct.unresolvedChanges === "object"
          ? activeSaveReportForCurrentProduct.unresolvedChanges
          : {},
      errors: Array.isArray(activeSaveReportForCurrentProduct?.errors)
        ? activeSaveReportForCurrentProduct.errors
        : []
    };

    const clonePolicyContextSnapshot = effectivePolicyContext
      ? {
          active: true,
          productId: BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
          allowClonePolicyHeldFields: true,
          unlockedPolicyDestinations: Array.from(
            BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS
          ),
          actualMediaWritePermitted: false,
          shippingWriterGap: "unsupported_single_variant_shipping_writer"
        }
      : {
          active: false,
          productId: null,
          allowClonePolicyHeldFields: false,
          unlockedPolicyDestinations: [],
          actualMediaWritePermitted: false,
          shippingWriterGap: null
        };

    const snapshotBodyWithoutRevision = {
      schemaVersion: 1,
      stateKind: TELEMETRY_LIVE_BENCH_MODE,
      productTitle: activeProductHeadline,
      pieceName: activeProductPieceName,
      rawShopifyProductTitle: activeProductTitle,
      manifestLoaded: isManifestFullyLoaded,
      baselineState,
      baselineEventKind,
      productQueueStatus: null,
      clonePolicyContext: clonePolicyContextSnapshot,
      dataAuthorityNote:
        "rawStoredBaseline reflects the last Shopify Admin GraphQL baseline read at baselineLoadedAt (not a fresh live Shopify query on snapshot read). workingState reflects unsaved browser drafts, exact approvals, and Keep Original decisions at clientStateChangedAt.",
      runIdentity: orderedEvents.runIdentity,
      runTimestamp: orderedEvents.runTimestamp,
      latestEventKind: orderedEvents.latestEventKind,
      systemStatus: {
        contractVersion: BENCH_V2_CONTRACT_VERSION,
        activeFilter,
        openDrawerIds: Object.entries(openDrawersById || {})
          .filter(([, isOpen]) => Boolean(isOpen))
          .map(([id]) => id),
        isWriterBusy,
        isAiScanBusy,
        isRefChoicesBusy,
        isBaselineReloading,
        isPickerLoading,
        hasBaselineErrors,
        metafieldsReadComplete: currentBaseline?.metafieldsReadComplete ?? null,
        defsReadComplete: currentBaseline?.defsReadComplete ?? null,
        variantsReadComplete: currentBaseline?.variantsReadComplete ?? null,
        primaryVariantId: currentBaseline?.primaryVariantId ?? null,
        variantCount: currentBaseline?.variantCount ?? null,
        variantTargetStatus: currentBaseline?.variantTargetStatus ?? null,
        variantMetafieldsReadComplete:
          currentBaseline?.variantMetafieldsReadComplete ?? null,
        variantDefsReadComplete: currentBaseline?.variantDefsReadComplete ?? null,
        nativeTargetsComplete: currentBaseline?.nativeTargets?.isComplete ?? null,
        selectionError: selectionError || null,
        loadError: loadError || null,
        baselineErrors: Array.isArray(currentBaseline?.errors)
          ? currentBaseline.errors
          : [],
        variantMetafieldsReadError:
          currentBaseline?.variantMetafieldsReadError || null,
        variantDefReadErrors: Array.isArray(currentBaseline?.variantDefReadErrors)
          ? currentBaseline.variantDefReadErrors
          : [],
        clientPrevalidationBanner: clientPrevalidationBanner || null
      },
      diagnosticsStats: {
        totalContractFields: allEvaluatedRows.length,
        totalFieldsInSnapshotMap: Object.keys(fieldsByKey).length,
        visibleFilteredRowCount: totalVisibleFilteredRowCount,
        stagedDraftCount: stagedProposalRows.length,
        approvedToSaveCount: validApprovedRows.length,
        keepOriginalCount: keepOriginalRows.length,
        heldAiAlternativesCount,
        mediaPhotoCount: activeProductMediaItems.length,
        lastAiScanSummary: currentAiScanReport
          ? {
              requestId: currentAiScanReport.requestId,
              completedAt: currentAiScanReport.completedAt,
              ok: currentAiScanReport.ok,
              summary: currentAiScanReport.summary,
              receivedCount: currentAiScanReport.receivedCount,
              stagedCount: currentAiScanReport.stagedCount,
              heldConflictCount: currentAiScanReport.heldConflictCount,
              unchangedSkippedCount: currentAiScanReport.unchangedSkippedCount,
              rejectedInvalidCount: currentAiScanReport.rejectedInvalidCount,
              ignoredManualOnlyCount: currentAiScanReport.ignoredManualOnlyCount,
              diagnostics: currentAiScanReport.diagnostics || {},
              details: Array.isArray(currentAiScanReport.details)
                ? currentAiScanReport.details
                : [],
              proposalsByDestination:
                currentAiScanReport.proposalsByDestination || {}
            }
          : null
      },
      manualEditedKeys,
      explicitlyApprovedKeys,
      keepOriginalKeys,
      standardizedReferenceState: {
        readinessState: standardizedReadinessState,
        readinessReason: standardizedReadinessReason,
        stagedCandidateCount: Object.keys(currentVisionCandidates).length,
        stagedCandidates: currentVisionCandidates,
        eligibleDestinationKeys: eligibleStandardizedDestKeys,
        verifiedChoiceReadyDestinationKeys: verifiedChoiceReadyDestKeys,
        emptyChoiceEligibleDestinationKeys: emptyChoiceEligibleDestKeys,
        incompleteChoiceDestinationKeys: incompleteChoiceDestKeys,
        blockedDestinationKeys: blockedStandardizedDestKeys,
        lastMatchRequestId: isCurrentRefChoicesBoundAndFresh
          ? currentRefChoicesRecord?.requestId || null
          : null,
        lastMatchedAt: isCurrentRefChoicesBoundAndFresh
          ? currentRefChoicesRecord?.completedAt || null
          : null,
        lastMatchSuccess: isCurrentRefChoicesBoundAndFresh
          ? Boolean(currentRefChoicesRecord?.ok)
          : null,
        lastMatchIsComplete: isCurrentRefChoicesBoundAndFresh
          ? Boolean(currentRefChoicesRecord?.rawResponse?.isComplete)
          : null,
        productCategory: currentBaseline?.productCategory || null
      },
      saveVerificationEvidence,
      sectionOrder,
      fieldsByKey
    };

    const fingerprintObj = {
      benchSessionId: benchSessionIdRef.current,
      selectionState: "selected",
      productId: activeProductId,
      clonePolicyContext: clonePolicyContextSnapshot,
      baselineLoadedAt,
      snapshotBodyWithoutRevision
    };

    const contentFingerprint = JSON.stringify(fingerprintObj);
    const prevFingerprint = lastObservedFingerprintByProductRef.current.get(activeProductId);

    if (contentFingerprint === prevFingerprint && latestSpecByProductRef.current.has(activeProductId)) {
      return;
    }

    const editTimestampIso = new Date().toISOString();
    lastObservedFingerprintByProductRef.current.set(activeProductId, contentFingerprint);
    lastClientStateChangedAtByProductRef.current.set(activeProductId, editTimestampIso);

    latestSpecByProductRef.current.set(activeProductId, {
      benchSessionId: benchSessionIdRef.current,
      selectionState: "selected",
      productId: activeProductId,
      productTitle: activeProductHeadline,
      baselineLoadedAt,
      clientStateChangedAt: editTimestampIso,
      runIdentity: orderedEvents.runIdentity,
      runTimestamp: orderedEvents.runTimestamp,
      snapshotBodyWithoutRevision,
      contentFingerprint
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
      ? currentAckMeta.serverReceivedAt || null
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