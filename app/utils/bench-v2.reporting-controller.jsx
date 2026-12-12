// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 REPORTING & SETTLED TELEMETRY CONTROLLERS
// File: app/utils/bench-v2.reporting-controller.jsx
//
// Browser-safe controller module housing TWO DISTINCT reporting hooks:
// 1. `useBenchV2ChannelFlowInspectorController`:
//    Owns the Channel & Category Flow Inspector's controlled UI state, abort
//    and product/revision reset lifecycle, fresh-reference choice stripping,
//    canonical `evaluateProductChannelAndCategoryFlow` evaluation, validated
//    session-local ChannelMappingSnapshot JSON application, verified remedy
//    staging guards, and explicit session-flow cache publication
//    (`BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE`).
// 2. `useBenchV2SettledTelemetryCoordinator`:
//    Owns the F4 per-scan settled `live_bench_state` auto-publication and the
//    900ms debounced working-state auto-report scheduler, delegating strictly
//    to the sole `handleSyncForSidekick` transport owner from
//    `useBenchV2LiveTelemetryPublisher` with shared root refs passed intact.
// ==========================================================================

import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
  isExactProductGid
} from "./bench-v2.contract.jsx";
import {
  validateChannelMappingSnapshotRecord,
  evaluateProductChannelAndCategoryFlow
} from "./meta-injector.constants.jsx";
import {
  buildStandardizedBaselineContextSignature
} from "./bench-v2.reference-loader.jsx";
import {
  measureUtf8BytesClient
} from "./bench-v2.telemetry-sync.jsx";
import {
  useCommandCenterAutoReportScheduler
} from "./command-center.auto-report-scheduler.jsx";

const POST_SCAN_LIVE_TELEMETRY_HISTORY_MAX_ENTRIES = 64;
const BENCH_V2_AUTO_SYNC_DEBOUNCE_MS = 900;

const CHANNEL_FLOW_TELEMETRY_ENDPOINT = "/api/meta-injector-telemetry";
const CHANNEL_FLOW_TELEMETRY_MAX_CODE_UNITS = 1024 * 1024;
const CHANNEL_FLOW_TELEMETRY_MAX_UTF8_BYTES = 1024 * 1024;
const CHANNEL_FLOW_TELEMETRY_MAX_POST_BYTES = 2 * 1024 * 1024;
const CHANNEL_FLOW_TELEMETRY_TIMEOUT_MS = 8000;

const DEFAULT_DRY_RUN_EXPRESSION =
  "{{ product.description }} | Material: {{ product.metafields.custom.material }} | Mohs: {{ product.metafields.custom.mohs_hardness }} | Chain: {{ product.metafields.custom.chain_material }}";

export function recordBoundedPostScanTelemetryHistoryEntry(historyMap, phaseKey, entry) {
  if (!(historyMap instanceof Map) || typeof phaseKey !== "string" || !phaseKey) {
    return;
  }
  if (historyMap.has(phaseKey)) {
    historyMap.delete(phaseKey);
  }
  historyMap.set(phaseKey, entry);
  while (historyMap.size > POST_SCAN_LIVE_TELEMETRY_HISTORY_MAX_ENTRIES) {
    const oldestKey = historyMap.keys().next().value;
    if (oldestKey === undefined) break;
    historyMap.delete(oldestKey);
  }
}

export function computeChannelFlowBaselineRevisionKey(baseline) {
  if (!baseline || typeof baseline !== "object" || !isExactProductGid(baseline.productId)) {
    return "no_baseline";
  }
  const revToken =
    typeof baseline.baselineRevisionToken === "string" &&
    baseline.baselineRevisionToken.trim() !== ""
      ? baseline.baselineRevisionToken.trim()
      : "no_rev_token";
  const mfCount =
    baseline.currentMetafields && typeof baseline.currentMetafields === "object"
      ? Object.keys(baseline.currentMetafields).length
      : -1;
  const varMfCount =
    baseline.currentVariantMetafields && typeof baseline.currentVariantMetafields === "object"
      ? Object.keys(baseline.currentVariantMetafields).length
      : -1;
  return [
    baseline.productId,
    revToken,
    baseline.productUpdatedAt || "no_updated_at",
    baseline.loadedAt || "no_loaded_at",
    baseline.productCategory?.id || "unassigned",
    String(Boolean(baseline.metafieldsReadComplete)),
    String(Boolean(baseline.defsReadComplete)),
    String(Boolean(baseline.variantMetafieldsReadComplete)),
    String(mfCount),
    String(varMfCount)
  ].join("::");
}

// ==========================================================================
// HOOK 1: CHANNEL & CATEGORY FLOW INSPECTOR CONTROLLER
// Matches the exact controlled prop interface of BenchV2ChannelFlowInspectorView
// in app/utils/bench-v2.channel-flow-view.jsx.
// ==========================================================================

export function useBenchV2ChannelFlowInspectorController({
  activeProductId,
  activeProductHeadline,
  currentBaseline,
  baselineRevisionKey,
  serverChannelFlowTelemetryMeta = null,
  isCurrentRefChoicesBoundAndFresh,
  canRetryRefChoicesForCurrentProduct,
  isRefChoicesBusy,
  isAnyOperationBusy,
  isSwitchingSelectedProduct,
  currentProposedMap,
  currentApprovalsMap,
  currentAiScanReport = null,
  onLoadReferenceChoices,
  onStageVerifiedReferenceRemedy
}) {
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [customMappingSnapshots, setCustomMappingSnapshots] = useState({});
  const [snapshotJsonInput, setSnapshotJsonInput] = useState("");
  const [snapshotFeedback, setSnapshotFeedback] = useState(null);
  const [dryRunExpressionInput, setDryRunExpressionInput] = useState(
    DEFAULT_DRY_RUN_EXPRESSION
  );
  const [remedyActionNotice, setRemedyActionNotice] = useState(null);
  const [sessionFlowPublishState, setSessionFlowPublishState] = useState({
    status: "idle",
    reportId: null,
    productId: null,
    baselineRevisionKey: null,
    publishedFingerprint: null,
    capturedAt: null,
    expiresAt: null,
    message: null
  });
  const [openFactGroups, setOpenFactGroups] = useState({
    core_identity_and_offer: false,
    geology_custom_and_references: false,
    wearable_setting_and_measurements: false,
    channel_demographics_and_holds: false
  });
  const [showFullConsumerMatrix, setShowFullConsumerMatrix] = useState(false);

  const inspectorMountedRef = useRef(true);
  const sessionFlowPublishSeqRef = useRef(0);
  const sessionFlowAbortRef = useRef(null);
  const latestProductIdRef = useRef(activeProductId);
  latestProductIdRef.current = activeProductId;
  const latestRevisionKeyRef = useRef(baselineRevisionKey);
  latestRevisionKeyRef.current = baselineRevisionKey;
  const latestSwitchingRef = useRef(Boolean(isSwitchingSelectedProduct));
  latestSwitchingRef.current = Boolean(isSwitchingSelectedProduct);

  useEffect(() => {
    inspectorMountedRef.current = true;
    return () => {
      inspectorMountedRef.current = false;
      if (sessionFlowAbortRef.current) {
        try {
          sessionFlowAbortRef.current.abort();
        } catch {
          // Ignore abort cleanup error
        }
        sessionFlowAbortRef.current = null;
      }
    };
  }, []);

  // Clear product-bound action notices and abort stale session-flow publishes whenever product or baseline revision changes
  useEffect(() => {
    setRemedyActionNotice(null);
    sessionFlowPublishSeqRef.current += 1;
    if (sessionFlowAbortRef.current) {
      try {
        sessionFlowAbortRef.current.abort();
      } catch {
        // Ignore abort cleanup error
      }
      sessionFlowAbortRef.current = null;
    }
    setSessionFlowPublishState((prev) => {
      if (prev.productId === activeProductId && prev.baselineRevisionKey === baselineRevisionKey) {
        return prev;
      }
      return {
        status: "idle",
        reportId: null,
        productId: activeProductId,
        baselineRevisionKey,
        publishedFingerprint: null,
        capturedAt: null,
        expiresAt: null,
        message: null
      };
    });
  }, [activeProductId, baselineRevisionKey]);

  const effectiveBaselineForEval = useMemo(() => {
    if (
      !currentBaseline ||
      typeof currentBaseline !== "object" ||
      currentBaseline.productId !== activeProductId ||
      isSwitchingSelectedProduct
    ) {
      return null;
    }
    // Strip stale standardized reference choice pools unless bound & fresh for the active product/baseline
    if (!isCurrentRefChoicesBoundAndFresh) {
      const stripped = { ...currentBaseline };
      delete stripped.standardizedReferenceResolutions;
      delete stripped.verifiedReferenceEntriesByDestination;
      return stripped;
    }
    return currentBaseline;
  }, [
    currentBaseline,
    activeProductId,
    isSwitchingSelectedProduct,
    isCurrentRefChoicesBoundAndFresh
  ]);

  const flowEvaluationContext = useMemo(() => {
    if (!effectiveBaselineForEval) return null;
    const trimmedDryRun =
      typeof dryRunExpressionInput === "string" ? dryRunExpressionInput.trim() : "";
    return Object.freeze({
      baseline: effectiveBaselineForEval,
      mappingSnapshots: customMappingSnapshots,
      rawDryRunExpression: dryRunExpressionInput,
      evaluation: evaluateProductChannelAndCategoryFlow({
        snapshot: effectiveBaselineForEval,
        channelMappingSnapshots: customMappingSnapshots,
        customSimulationExpressions: trimmedDryRun
          ? { operator_dry_run: dryRunExpressionInput }
          : null
      })
    });
  }, [effectiveBaselineForEval, customMappingSnapshots, dryRunExpressionInput]);
  const flowEvaluation = flowEvaluationContext?.evaluation ?? null;

  const currentInspectorSessionFingerprint = useMemo(() => {
    const trimmedDry = typeof dryRunExpressionInput === "string" ? dryRunExpressionInput.trim() : "";
    return JSON.stringify({
      productId: activeProductId,
      baselineRevisionKey,
      isCurrentRefChoicesBoundAndFresh: Boolean(isCurrentRefChoicesBoundAndFresh),
      customMappingSnapshots,
      dryRunExpression: trimmedDry
    });
  }, [
    activeProductId,
    baselineRevisionKey,
    isCurrentRefChoicesBoundAndFresh,
    customMappingSnapshots,
    dryRunExpressionInput
  ]);

  const hasUnpublishedSessionInspectorChanges = Boolean(
    (Object.keys(customMappingSnapshots).length > 0 ||
      sessionFlowPublishState.publishedFingerprint !== null) &&
      sessionFlowPublishState.publishedFingerprint !== currentInspectorSessionFingerprint
  );

  const publishSessionChannelFlowReport = useCallback(
    async ({
      overrideSnapshots = undefined,
      overrideDryRunExpression = undefined,
      triggerLabel = "manual_inspector_publish"
    } = {}) => {
      if (!effectiveBaselineForEval || latestSwitchingRef.current) {
        return;
      }
      const targetProductId = effectiveBaselineForEval.productId;
      const targetRevKey = computeChannelFlowBaselineRevisionKey(effectiveBaselineForEval);
      if (
        !isExactProductGid(targetProductId) ||
        targetProductId !== latestProductIdRef.current ||
        targetRevKey !== latestRevisionKeyRef.current
      ) {
        return;
      }

      const effectiveSnapshots =
        overrideSnapshots !== undefined ? overrideSnapshots : customMappingSnapshots;
      const effectiveDryExpr =
        overrideDryRunExpression !== undefined
          ? overrideDryRunExpression
          : dryRunExpressionInput;
      const trimmedDry =
        typeof effectiveDryExpr === "string" ? effectiveDryExpr.trim() : "";

      // Apply/reset can publish before React commits: reuse only exact effective inputs.
      // The display fingerprint trims dry-run text and is not a reuse identity.
      const canReuseFlowEvaluation = Boolean(
        flowEvaluationContext &&
          flowEvaluationContext.baseline === effectiveBaselineForEval &&
          flowEvaluationContext.mappingSnapshots === effectiveSnapshots &&
          flowEvaluationContext.rawDryRunExpression === effectiveDryExpr
      );
      const evalForPublish = canReuseFlowEvaluation
        ? flowEvaluationContext.evaluation
        : evaluateProductChannelAndCategoryFlow({
            snapshot: effectiveBaselineForEval,
            channelMappingSnapshots: effectiveSnapshots,
            customSimulationExpressions: trimmedDry
              ? { operator_dry_run: effectiveDryExpr }
              : null
          });

      const targetFingerprint = JSON.stringify({
        productId: targetProductId,
        baselineRevisionKey: targetRevKey,
        isCurrentRefChoicesBoundAndFresh: Boolean(isCurrentRefChoicesBoundAndFresh),
        customMappingSnapshots: effectiveSnapshots,
        dryRunExpression: trimmedDry
      });

      if (sessionFlowAbortRef.current) {
        try {
          sessionFlowAbortRef.current.abort();
        } catch {
          // Ignore abort error
        }
        sessionFlowAbortRef.current = null;
      }

      sessionFlowPublishSeqRef.current += 1;
      const publishSeq = sessionFlowPublishSeqRef.current;
      const capturedAt = new Date().toISOString();
      const revToken = effectiveBaselineForEval.baselineRevisionToken || null;
      const customConsumerIds = Object.keys(effectiveSnapshots || {});

      const payloadBody = {
        schemaVersion: 1,
        reportKind: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
        provenance: "browser_session_local_inspector",
        triggerLabel,
        includesSessionLocalInspectorOverrides: customConsumerIds.length > 0,
        sessionOverrideConsumerIds: customConsumerIds,
        includesLocalDryRunSimulation: Boolean(trimmedDry),
        referenceChoicesBoundAndFresh: Boolean(isCurrentRefChoicesBoundAndFresh),
        epistemicBoundaryNote:
          "Contains server-loaded SAVED_AT_SOURCE baseline facts plus browser session-local mapping snapshot overrides and local SIMULATED_SOURCE_OUTPUT dry-runs. Never proves Shopify-native PREVIEWED_OUTGOING or external channel SENT, RECEIVED, APPROVED, or DISPLAYED states (all external receipt remains UNKNOWN). Explicit publish only; keystroke edits are not auto-streamed.",
        productId: targetProductId,
        productTitle: activeProductHeadline,
        baselineLoadedAt: effectiveBaselineForEval.loadedAt || null,
        baselineRevisionToken: revToken,
        productUpdatedAt: effectiveBaselineForEval.productUpdatedAt || null,
        categoryMismatchTestBypass:
          effectiveBaselineForEval.categoryMismatchTestBypass || null,
        flowEvaluation: evalForPublish
      };

      const fullText = JSON.stringify(payloadBody);
      const fullTextBytes = measureUtf8BytesClient(fullText);
      if (
        fullText.length > CHANNEL_FLOW_TELEMETRY_MAX_CODE_UNITS ||
        fullTextBytes > CHANNEL_FLOW_TELEMETRY_MAX_UTF8_BYTES
      ) {
        setSessionFlowPublishState({
          status: "error",
          reportId: null,
          productId: targetProductId,
          baselineRevisionKey: targetRevKey,
          publishedFingerprint: null,
          capturedAt,
          expiresAt: null,
          message: `Session Channel Flow report (${fullTextBytes} bytes) exceeds 1 MiB cache limit; refused to truncate.`
        });
        return;
      }

      const revShort = revToken ? revToken.slice(0, 21) : "unverified_rev";
      const postEnvelope = {
        packet: {
          productId: targetProductId,
          productTitle:
            typeof activeProductHeadline === "string" && activeProductHeadline.trim() !== ""
              ? activeProductHeadline.trim().slice(0, 240)
              : null,
          mode: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
          sectionKey: "browser_session_channel_flow",
          sectionLabel:
            `CHANNEL FLOW SESSION | overrides:${customConsumerIds.length} | ${revShort}`.slice(
              0,
              180
            ),
          runIdentity:
            `ui_flow:${targetProductId.split("/").pop()}|${revShort}|${Date.now()}`.slice(
              0,
              200
            ),
          runTimestamp: capturedAt,
          capturedAt,
          fullText
        },
        uiAudit: null
      };

      const serializedPost = JSON.stringify(postEnvelope);
      if (measureUtf8BytesClient(serializedPost) > CHANNEL_FLOW_TELEMETRY_MAX_POST_BYTES) {
        setSessionFlowPublishState({
          status: "error",
          reportId: null,
          productId: targetProductId,
          baselineRevisionKey: targetRevKey,
          publishedFingerprint: null,
          capturedAt,
          expiresAt: null,
          message: "Session Channel Flow POST body exceeded 2 MiB telemetry endpoint limit."
        });
        return;
      }

      setSessionFlowPublishState((prev) => ({
        ...prev,
        status: "publishing",
        productId: targetProductId,
        baselineRevisionKey: targetRevKey,
        message: "Publishing session-local Channel Flow snapshot to Sidekick cache..."
      }));

      const controller =
        typeof AbortController !== "undefined" ? new AbortController() : null;
      if (controller) {
        sessionFlowAbortRef.current = controller;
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
      }, CHANNEL_FLOW_TELEMETRY_TIMEOUT_MS);

      try {
        const response = await fetch(CHANNEL_FLOW_TELEMETRY_ENDPOINT, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json"
          },
          body: serializedPost,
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

        if (
          !inspectorMountedRef.current ||
          sessionFlowPublishSeqRef.current !== publishSeq ||
          latestProductIdRef.current !== targetProductId ||
          latestRevisionKeyRef.current !== targetRevKey ||
          latestSwitchingRef.current
        ) {
          return;
        }

        if (
          (response.status === 200 || response.status === 201) &&
          parsedJson?.ok === true &&
          parsedJson?.status === "stored" &&
          typeof parsedJson?.report?.reportId === "string" &&
          parsedJson.report.productId === targetProductId
        ) {
          setSessionFlowPublishState({
            status: "stored",
            reportId: parsedJson.report.reportId,
            productId: targetProductId,
            baselineRevisionKey: targetRevKey,
            publishedFingerprint: targetFingerprint,
            capturedAt: parsedJson.report.capturedAt || capturedAt,
            expiresAt: parsedJson.report.expiresAt || null,
            message: `Published session Channel Flow report (${parsedJson.report.reportId}; read via view="chunk").`
          });
        } else {
          setSessionFlowPublishState({
            status: "error",
            reportId: null,
            productId: targetProductId,
            baselineRevisionKey: targetRevKey,
            publishedFingerprint: null,
            capturedAt,
            expiresAt: null,
            message:
              parsedJson?.message ||
              `Telemetry endpoint returned HTTP ${response.status} (non-fatal; local Inspector remains active).`
          });
        }
      } catch (err) {
        if (
          !inspectorMountedRef.current ||
          sessionFlowPublishSeqRef.current !== publishSeq ||
          latestProductIdRef.current !== targetProductId ||
          latestRevisionKeyRef.current !== targetRevKey
        ) {
          return;
        }
        setSessionFlowPublishState({
          status: "error",
          reportId: null,
          productId: targetProductId,
          baselineRevisionKey: targetRevKey,
          publishedFingerprint: null,
          capturedAt,
          expiresAt: null,
          message: timedOut
            ? "Session Channel Flow publish timed out (non-fatal; local Inspector unaffected)."
            : `Session Channel Flow publish failed (${err?.message || "network error"}; non-fatal).`
        });
      } finally {
        clearTimeout(timeoutId);
        if (sessionFlowAbortRef.current === controller) {
          sessionFlowAbortRef.current = null;
        }
      }
    },
    [
      effectiveBaselineForEval,
      customMappingSnapshots,
      dryRunExpressionInput,
      flowEvaluationContext,
      isCurrentRefChoicesBoundAndFresh,
      activeProductHeadline
    ]
  );

  // Publish session Channel Flow snapshot once per completed AI scan on the active product
  // when the Inspector is open so Inspector visibility reflects post-scan state without loops.
  const publishedScanRequestKeyRef = useRef(null);
  useEffect(() => {
    if (!isInspectorOpen || !effectiveBaselineForEval || isAnyOperationBusy || isSwitchingSelectedProduct) {
      return;
    }
    const scanReqId =
      currentAiScanReport &&
      currentAiScanReport.productId === activeProductId &&
      typeof currentAiScanReport.requestId === "string" &&
      currentAiScanReport.requestId.trim() !== ""
        ? `${activeProductId}::${baselineRevisionKey}::${currentAiScanReport.requestId.trim()}`
        : null;
    if (!scanReqId || publishedScanRequestKeyRef.current === scanReqId) {
      return;
    }
    publishedScanRequestKeyRef.current = scanReqId;
    void publishSessionChannelFlowReport({
      triggerLabel: "post_scan_inspector_visibility"
    });
  }, [
    isInspectorOpen,
    effectiveBaselineForEval,
    isAnyOperationBusy,
    isSwitchingSelectedProduct,
    currentAiScanReport,
    activeProductId,
    baselineRevisionKey,
    publishSessionChannelFlowReport
  ]);

  const handleToggleInspectorOpen = useCallback(() => {
    setIsInspectorOpen((prev) => !prev);
  }, []);

  const handlePublishSessionFlowReport = useCallback(() => {
    void publishSessionChannelFlowReport({
      triggerLabel: "explicit_button_publish"
    });
  }, [publishSessionChannelFlowReport]);

  const handleApplySnapshotJson = useCallback(
    (e) => {
      if (e && typeof e.preventDefault === "function") e.preventDefault();
      const trimmed = snapshotJsonInput.trim();
      if (!trimmed) {
        setSnapshotFeedback({
          tone: "warning",
          text: "Paste a JSON ChannelMappingSnapshot object (with consumerId, mappingStatus, rules, etc.) before applying."
        });
        return;
      }
      if (trimmed.length > 65536) {
        setSnapshotFeedback({
          tone: "error",
          text: "Rejected snapshot JSON exceeding 64 KB safety bound."
        });
        return;
      }
      let parsed;
      try {
        parsed = JSON.parse(trimmed);
      } catch (err) {
        setSnapshotFeedback({
          tone: "error",
          text: `Invalid JSON: ${err.message}`
        });
        return;
      }

      const candidates = Array.isArray(parsed) ? parsed : [parsed];
      const nextUpdates = {};
      for (let i = 0; i < candidates.length; i += 1) {
        const check = validateChannelMappingSnapshotRecord(candidates[i]);
        if (!check.valid || !check.record) {
          setSnapshotFeedback({
            tone: "error",
            text: `Snapshot validation failed${candidates.length > 1 ? ` at index ${i}` : ""}: ${check.error}`
          });
          return;
        }
        nextUpdates[check.record.consumerId] = check.record;
      }

      const mergedSnapshots = {
        ...customMappingSnapshots,
        ...nextUpdates
      };
      setCustomMappingSnapshots(mergedSnapshots);
      setSnapshotFeedback({
        tone: "success",
        text: `Validated and applied ${Object.keys(nextUpdates).length} session-local mapping snapshot(s) (${Object.keys(nextUpdates).join(", ")}). Publishing updated session Channel Flow report to Sidekick cache...`
      });
      void publishSessionChannelFlowReport({
        overrideSnapshots: mergedSnapshots,
        triggerLabel: "apply_mapping_snapshot_json"
      });
    },
    [snapshotJsonInput, customMappingSnapshots, publishSessionChannelFlowReport]
  );

  const handleResetSnapshots = useCallback(() => {
    setCustomMappingSnapshots({});
    setSnapshotFeedback({
      tone: "info",
      text: "Reset channel mapping snapshots to initial bounded baseline (Meta 8-field historical snapshot; all other channels UNKNOWN)."
    });
    void publishSessionChannelFlowReport({
      overrideSnapshots: {},
      triggerLabel: "reset_mapping_snapshots"
    });
  }, [publishSessionChannelFlowReport]);

  const handleClickStageRemedy = useCallback(
    (remedy) => {
      if (!remedy || !effectiveBaselineForEval) return;
      const liveEvalKey = computeChannelFlowBaselineRevisionKey(effectiveBaselineForEval);
      if (
        isAnyOperationBusy ||
        isSwitchingSelectedProduct ||
        remedy.productId !== activeProductId ||
        liveEvalKey !== baselineRevisionKey
      ) {
        setRemedyActionNotice({
          tone: "error",
          text: "Rejected stale remedy action: active product or baseline changed. Re-inspect current baseline first."
        });
        return;
      }
      if (!isCurrentRefChoicesBoundAndFresh) {
        setRemedyActionNotice({
          tone: "warning",
          text: `Verified reference choices are not fresh for ${activeProductHeadline}. Click "Load / Refresh Reference Choices" first.`
        });
        return;
      }

      onStageVerifiedReferenceRemedy(remedy, liveEvalKey);
      setRemedyActionNotice({
        tone: "success",
        text: `Staged UNAPPROVED draft on ${remedy.destinationKey}: "${remedy.matchedCanonicalLabel}" (${remedy.matchedMetaobjectGid}), preserving ${remedy.existingSavedGidsPreserved.length} existing saved reference(s). Open the corresponding drawer below, review, check Approve, and click Save Approved Changes when ready.`
      });
    },
    [
      effectiveBaselineForEval,
      isAnyOperationBusy,
      isSwitchingSelectedProduct,
      activeProductId,
      baselineRevisionKey,
      isCurrentRefChoicesBoundAndFresh,
      activeProductHeadline,
      onStageVerifiedReferenceRemedy
    ]
  );

  const handleToggleFactGroup = useCallback((groupId) => {
    setOpenFactGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId]
    }));
  }, []);

  return {
    activeProductId,
    activeProductHeadline,
    currentBaseline,
    serverChannelFlowTelemetryMeta,
    flowEvaluation,
    isCurrentRefChoicesBoundAndFresh,
    canRetryRefChoicesForCurrentProduct,
    isRefChoicesBusy,
    isAnyOperationBusy,
    isSwitchingSelectedProduct,
    currentProposedMap,
    currentApprovalsMap,
    isInspectorOpen,
    dryRunExpressionInput,
    snapshotJsonInput,
    snapshotFeedback,
    remedyActionNotice,
    sessionFlowPublishState,
    hasUnpublishedSessionInspectorChanges,
    openFactGroups,
    showFullConsumerMatrix,
    onToggleInspectorOpen: handleToggleInspectorOpen,
    onLoadReferenceChoices,
    onPublishSessionFlowReport: handlePublishSessionFlowReport,
    onDryRunExpressionChange: setDryRunExpressionInput,
    onSnapshotJsonInputChange: setSnapshotJsonInput,
    onApplySnapshotJson: handleApplySnapshotJson,
    onResetSnapshots: handleResetSnapshots,
    onClickStageRemedy: handleClickStageRemedy,
    onToggleFactGroup: handleToggleFactGroup,
    onToggleShowFullConsumerMatrix: setShowFullConsumerMatrix
  };
}

// ==========================================================================
// HOOK 2: BENCH SETTLED TELEMETRY & AUTO-REPORT COORDINATOR
// Owns F4 immediate per-scan settled `live_bench_state` publication and the
// 900ms debounced working-state auto-report scheduler, using the SAME shared
// root refs and sole `handleSyncForSidekick` publisher owner.
// ==========================================================================

export function useBenchV2SettledTelemetryCoordinator({
  isMountedRef,
  benchSessionIdRef,
  activeProductIdRef,
  isSwitchingSelectedProductRef,
  activeProductId,
  isForegroundProductSwitchLoading,
  isSwitchingSelectedProduct,
  isWriterBusy,
  isJsonImportBusy,
  isAiScanBusy,
  isRefChoicesBusy,
  isBaselineReloading,
  rawCurrentBaseline,
  currentBaseline,
  isCurrentRefChoicesBoundAndFresh,
  currentRefChoicesRecord,
  currentAiScanReport,
  deferredResolverContext,
  activeSaveReportForCurrentProduct,
  effectiveAllowClonePolicyHeldFields,
  telemetrySyncStatus,
  handleSyncForSidekick
}) {
  const telemetrySyncStatusRef = useRef(telemetrySyncStatus);
  telemetrySyncStatusRef.current = telemetrySyncStatus;
  const currentAiScanReportRef = useRef(currentAiScanReport);
  currentAiScanReportRef.current = currentAiScanReport;
  const isForegroundProductSwitchLoadingRef = useRef(isForegroundProductSwitchLoading);
  isForegroundProductSwitchLoadingRef.current = isForegroundProductSwitchLoading;

  // F4: Bounded session-owned per-scan settled `live_bench_state` auto-publication.
  const activePostScanPublishAttemptRef = useRef(null);
  const postScanPublishHistoryMapRef = useRef(new Map());
  const postScanPublishAttemptSeqRef = useRef(0);
  const [, setF4LifecycleTick] = useState(0);

  const currentBaselineContextSigForAutoSync = useMemo(
    () => buildStandardizedBaselineContextSignature(rawCurrentBaseline),
    [rawCurrentBaseline]
  );

  const currentPostScanSettlementDescriptor = useMemo(() => {
    const scanReport = currentAiScanReport;
    const currentSessionId = benchSessionIdRef.current;

    if (
      !scanReport ||
      !isExactProductGid(activeProductId) ||
      scanReport.productId !== activeProductId ||
      typeof scanReport.requestId !== "string" ||
      scanReport.requestId.trim() === "" ||
      typeof currentSessionId !== "string" ||
      currentSessionId.trim() === "" ||
      isForegroundProductSwitchLoading ||
      isSwitchingSelectedProduct ||
      isAiScanBusy
    ) {
      return null;
    }

    if (
      !rawCurrentBaseline ||
      rawCurrentBaseline.productId !== activeProductId ||
      !currentBaseline ||
      currentBaseline.productId !== activeProductId
    ) {
      return null;
    }

    const scanRequestId = scanReport.requestId.trim();
    const baselineContextSig = currentBaselineContextSigForAutoSync;
    if (!baselineContextSig || baselineContextSig === "no_baseline") {
      return null;
    }

    const pendingRefMap = deferredResolverContext?.pendingGeologyRefCandidatesByProduct;
    const pendingBundleForProduct =
      pendingRefMap && typeof pendingRefMap === "object"
        ? pendingRefMap[activeProductId] || null
        : null;

    const matchingPendingBundle =
      pendingBundleForProduct &&
      typeof pendingBundleForProduct === "object" &&
      pendingBundleForProduct.requestId === scanRequestId &&
      pendingBundleForProduct.sessionId === currentSessionId &&
      pendingBundleForProduct.productId === activeProductId &&
      pendingBundleForProduct.baselineContextSig === baselineContextSig &&
      pendingBundleForProduct.candidatesByDest &&
      typeof pendingBundleForProduct.candidatesByDest === "object" &&
      Object.keys(pendingBundleForProduct.candidatesByDest).length > 0
        ? pendingBundleForProduct
        : null;

    // Case 1: Zero pending deferred standardized reference candidates remain for this scan.
    if (!matchingPendingBundle) {
      if (isRefChoicesBusy) {
        return {
          settled: false,
          reason: "waiting_in_flight_ref_choices"
        };
      }
      const boundRefTag =
        isCurrentRefChoicesBoundAndFresh &&
        currentRefChoicesRecord &&
        currentRefChoicesRecord.productId === activeProductId &&
        typeof currentRefChoicesRecord.requestId === "string" &&
        currentRefChoicesRecord.requestId.trim() !== ""
          ? `resolved_or_none:${currentRefChoicesRecord.requestId.trim()}`
          : "no_pending_deferred_refs";

      return {
        settled: true,
        sessionId: currentSessionId,
        productId: activeProductId,
        scanRequestId,
        baselineContextSig,
        settlementTag: boundRefTag,
        phaseKey: `${currentSessionId}::${activeProductId}::${scanRequestId}::${baselineContextSig}::${boundRefTag}`
      };
    }

    // Case 2: Scan retained pending standardized reference candidates.
    if (isRefChoicesBusy) {
      return {
        settled: false,
        reason: "waiting_deferred_ref_choices_load"
      };
    }

    const isPrerequisiteMissingForLookup =
      rawCurrentBaseline.metafieldsReadComplete !== true ||
      rawCurrentBaseline.defsReadComplete !== true ||
      rawCurrentBaseline.productCategoryReadComplete !== true;

    if (isPrerequisiteMissingForLookup) {
      return {
        settled: true,
        sessionId: currentSessionId,
        productId: activeProductId,
        scanRequestId,
        baselineContextSig,
        settlementTag: "ref_prerequisites_incomplete",
        phaseKey: `${currentSessionId}::${activeProductId}::${scanRequestId}::${baselineContextSig}::ref_prerequisites_incomplete`
      };
    }

    const currentRefReqId =
      currentRefChoicesRecord &&
      currentRefChoicesRecord.productId === activeProductId &&
      typeof currentRefChoicesRecord.requestId === "string" &&
      currentRefChoicesRecord.requestId.trim() !== ""
        ? currentRefChoicesRecord.requestId.trim()
        : null;

    if (isCurrentRefChoicesBoundAndFresh && currentRefReqId) {
      if (matchingPendingBundle.lastAttemptedRefRequestId !== currentRefReqId) {
        return {
          settled: false,
          reason: "waiting_deferred_resolver_commit"
        };
      }
      return {
        settled: true,
        sessionId: currentSessionId,
        productId: activeProductId,
        scanRequestId,
        baselineContextSig,
        settlementTag: `partial_or_incomplete_ref:${currentRefReqId}`,
        phaseKey: `${currentSessionId}::${activeProductId}::${scanRequestId}::${baselineContextSig}::partial_or_incomplete_ref:${currentRefReqId}`
      };
    }

    if (
      currentRefChoicesRecord &&
      currentRefChoicesRecord.productId === activeProductId &&
      (currentRefChoicesRecord.sessionId ?? currentRefChoicesRecord.benchSessionId) ===
        currentSessionId
    ) {
      const failedOrStaleState = currentRefChoicesRecord.state || "unbound";
      if (
        failedOrStaleState === "failed_or_incomplete" ||
        failedOrStaleState === "discarded_stale"
      ) {
        const refTag = `${failedOrStaleState}:${currentRefReqId || "no_req"}`;
        return {
          settled: true,
          sessionId: currentSessionId,
          productId: activeProductId,
          scanRequestId,
          baselineContextSig,
          settlementTag: refTag,
          phaseKey: `${currentSessionId}::${activeProductId}::${scanRequestId}::${baselineContextSig}::${refTag}`
        };
      }
    }

    return {
      settled: false,
      reason: "waiting_auto_ref_loader_dispatch"
    };
  }, [
    currentAiScanReport,
    activeProductId,
    isForegroundProductSwitchLoading,
    isSwitchingSelectedProduct,
    isAiScanBusy,
    rawCurrentBaseline,
    currentBaseline,
    currentBaselineContextSigForAutoSync,
    deferredResolverContext?.pendingGeologyRefCandidatesByProduct,
    isRefChoicesBusy,
    isCurrentRefChoicesBoundAndFresh,
    currentRefChoicesRecord,
    benchSessionIdRef
  ]);

  useEffect(() => {
    // Supersede any active attempt immediately if session, product, or active scan changed
    const existingActiveAttempt = activePostScanPublishAttemptRef.current;
    if (existingActiveAttempt) {
      const latestScanForActive = currentAiScanReportRef.current;
      const latestScanReqId =
        latestScanForActive &&
        latestScanForActive.productId === activeProductId &&
        typeof latestScanForActive.requestId === "string"
          ? latestScanForActive.requestId.trim()
          : null;
      if (
        existingActiveAttempt.sessionId !== benchSessionIdRef.current ||
        existingActiveAttempt.productId !== activeProductId ||
        isForegroundProductSwitchLoading ||
        isSwitchingSelectedProduct ||
        (latestScanReqId !== null && latestScanReqId !== existingActiveAttempt.scanRequestId)
      ) {
        if (activePostScanPublishAttemptRef.current === existingActiveAttempt) {
          activePostScanPublishAttemptRef.current = null;
          if (isMountedRef.current) setF4LifecycleTick((value) => value + 1);
        }
      }
    }

    if (!currentPostScanSettlementDescriptor || !currentPostScanSettlementDescriptor.settled) {
      return;
    }

    const {
      sessionId: targetSessionId,
      productId: targetProductId,
      scanRequestId: targetScanRequestId,
      baselineContextSig: targetBaselineContextSig,
      settlementTag,
      phaseKey
    } = currentPostScanSettlementDescriptor;

    if (
      !telemetrySyncStatus.canSyncCurrentProduct ||
      telemetrySyncStatus.isSyncInFlight ||
      telemetrySyncStatus.benchSessionId !== targetSessionId
    ) {
      return;
    }

    if (postScanPublishHistoryMapRef.current.has(phaseKey)) {
      return;
    }
    if (activePostScanPublishAttemptRef.current) {
      return;
    }

    const priorAckRevision =
      typeof telemetrySyncStatus.acknowledgedRevision === "number"
        ? telemetrySyncStatus.acknowledgedRevision
        : 0;
    const priorReportId = telemetrySyncStatus.reportId || null;
    const priorCapturedAt = telemetrySyncStatus.capturedAt || null;

    postScanPublishAttemptSeqRef.current += 1;
    const attemptId = postScanPublishAttemptSeqRef.current;
    const startedAt = new Date().toISOString();

    const attemptRecord = {
      attemptId,
      phaseKey,
      sessionId: targetSessionId,
      productId: targetProductId,
      scanRequestId: targetScanRequestId,
      baselineContextSig: targetBaselineContextSig,
      settlementTag,
      priorAckRevision,
      priorReportId,
      priorCapturedAt,
      startedAt,
      status: "in_flight"
    };

    activePostScanPublishAttemptRef.current = attemptRecord;
    recordBoundedPostScanTelemetryHistoryEntry(
      postScanPublishHistoryMapRef.current,
      phaseKey,
      attemptRecord
    );
    if (isMountedRef.current) setF4LifecycleTick((value) => value + 1);

    Promise.resolve()
      .then(() => handleSyncForSidekick({ trigger: "post_scan" }))
      .then((syncOutcome) => {
        let f4NotifyOnSettle = false;
        try {
          if (!isMountedRef.current) {
            if (activePostScanPublishAttemptRef.current?.attemptId === attemptId) {
              activePostScanPublishAttemptRef.current = null;
            }
            return;
          }

          const currentActive = activePostScanPublishAttemptRef.current;
          const latestSessionId = benchSessionIdRef.current;
          const latestProductId = activeProductIdRef.current;
          const latestScan = currentAiScanReportRef.current;
          const latestScanReqId =
            latestScan &&
            latestScan.productId === latestProductId &&
            typeof latestScan.requestId === "string"
              ? latestScan.requestId.trim()
              : null;

          const wasSuperseded = Boolean(
            !currentActive ||
              currentActive.attemptId !== attemptId ||
              latestSessionId !== targetSessionId ||
              latestProductId !== targetProductId ||
              isForegroundProductSwitchLoadingRef.current ||
              isSwitchingSelectedProductRef.current ||
              latestScanReqId !== targetScanRequestId
          );

          const f4OwnedAtSettlement =
            activePostScanPublishAttemptRef.current?.attemptId === attemptId;
          if (f4OwnedAtSettlement) {
            activePostScanPublishAttemptRef.current = null;
            f4NotifyOnSettle = true;
          }

          if (wasSuperseded) {
            const recorded = postScanPublishHistoryMapRef.current.get(phaseKey);
            if (recorded && recorded.attemptId === attemptId) {
              postScanPublishHistoryMapRef.current.delete(phaseKey);
            }
            return;
          }
          if (!f4OwnedAtSettlement) return;

          const liveStatus = telemetrySyncStatusRef.current;
          const outcomeAckRevision =
            syncOutcome && typeof syncOutcome.acknowledgedRevision === "number"
              ? syncOutcome.acknowledgedRevision
              : typeof liveStatus?.acknowledgedRevision === "number"
                ? liveStatus.acknowledgedRevision
                : 0;
          const outcomeReportId =
            syncOutcome &&
            typeof syncOutcome.reportId === "string" &&
            syncOutcome.reportId.trim() !== ""
              ? syncOutcome.reportId.trim()
              : typeof liveStatus?.reportId === "string" &&
                  liveStatus.reportId.trim() !== ""
                ? liveStatus.reportId.trim()
                : null;

          const isExactValidAckForAttempt = Boolean(
            syncOutcome?.status === "acknowledged" &&
              syncOutcome.benchSessionId === targetSessionId &&
              syncOutcome.productId === targetProductId &&
              typeof syncOutcome.ackFingerprint === "string" &&
              syncOutcome.ackFingerprint !== "" &&
              outcomeReportId &&
              outcomeAckRevision > priorAckRevision
          );

          const resolvedErrorCode =
            syncOutcome?.errorCode || liveStatus?.errorCode || null;

          const terminalOutcome = isExactValidAckForAttempt
            ? "acknowledged"
            : resolvedErrorCode
              ? "failed_no_auto_retry"
              : "skipped_or_unconfirmed_no_auto_retry";

          recordBoundedPostScanTelemetryHistoryEntry(
            postScanPublishHistoryMapRef.current,
            phaseKey,
            {
              ...attemptRecord,
              status: terminalOutcome,
              completedAt: new Date().toISOString(),
              acknowledgedRevision: isExactValidAckForAttempt ? outcomeAckRevision : null,
              acknowledgedReportId: isExactValidAckForAttempt ? outcomeReportId : null,
              errorCode: resolvedErrorCode
            }
          );
        } finally {
          if (f4NotifyOnSettle && isMountedRef.current) {
            setF4LifecycleTick((value) => value + 1);
          }
        }
      })
      .catch((err) => {
        let f4NotifyOnReject = false;
        try {
          const currentActive = activePostScanPublishAttemptRef.current;
          const latestSessionId = benchSessionIdRef.current;
          const latestProductId = activeProductIdRef.current;
          const latestScan = currentAiScanReportRef.current;
          const latestScanReqId =
            latestScan &&
            latestScan.productId === latestProductId &&
            typeof latestScan.requestId === "string"
              ? latestScan.requestId.trim()
              : null;

          const wasSuperseded = Boolean(
            !currentActive ||
              currentActive.attemptId !== attemptId ||
              latestSessionId !== targetSessionId ||
              latestProductId !== targetProductId ||
              isForegroundProductSwitchLoadingRef.current ||
              isSwitchingSelectedProductRef.current ||
              latestScanReqId !== targetScanRequestId
          );
          const f4OwnedAtRejection =
            activePostScanPublishAttemptRef.current?.attemptId === attemptId;
          if (f4OwnedAtRejection) {
            activePostScanPublishAttemptRef.current = null;
            f4NotifyOnReject = true;
          }
          if (!isMountedRef.current) {
            return;
          }
          if (!f4OwnedAtRejection || wasSuperseded) {
            if (wasSuperseded) {
              const f4RecordedAfterReject =
                postScanPublishHistoryMapRef.current.get(phaseKey);
              if (
                f4RecordedAfterReject &&
                f4RecordedAfterReject.attemptId === attemptId
              ) {
                postScanPublishHistoryMapRef.current.delete(phaseKey);
              }
            }
            return;
          }
          const f4RecordedAfterReject =
            postScanPublishHistoryMapRef.current.get(phaseKey);
          if (
            f4RecordedAfterReject &&
            f4RecordedAfterReject.attemptId !== attemptId
          ) {
            return;
          }
          recordBoundedPostScanTelemetryHistoryEntry(
            postScanPublishHistoryMapRef.current,
            phaseKey,
            {
              ...attemptRecord,
              status: "rejected_no_auto_retry",
              completedAt: new Date().toISOString(),
              acknowledgedRevision: null,
              acknowledgedReportId: null,
              errorCode: err?.message || "sync_promise_rejected"
            }
          );
        } finally {
          if (f4NotifyOnReject && isMountedRef.current) {
            setF4LifecycleTick((value) => value + 1);
          }
        }
      });
  }, [
    currentPostScanSettlementDescriptor,
    activeProductId,
    isForegroundProductSwitchLoading,
    isSwitchingSelectedProduct,
    telemetrySyncStatus.canSyncCurrentProduct,
    telemetrySyncStatus.isSyncInFlight,
    telemetrySyncStatus.benchSessionId,
    telemetrySyncStatus.acknowledgedRevision,
    telemetrySyncStatus.reportId,
    telemetrySyncStatus.capturedAt,
    handleSyncForSidekick,
    benchSessionIdRef,
    activeProductIdRef,
    isSwitchingSelectedProductRef,
    isMountedRef
  ]);

  // Connected multi-tools debounced working-state auto-report scheduler
  const benchAutoReportScopeKey =
    typeof benchSessionIdRef.current === "string" &&
    benchSessionIdRef.current.trim() !== "" &&
    isExactProductGid(activeProductId)
      ? `${benchSessionIdRef.current.trim()}::${activeProductId}`
      : null;

  const benchAutoReportEnabled = Boolean(benchAutoReportScopeKey);

  const benchAutoReportRefSettlement = useMemo(() => {
    const currentSessionId = benchSessionIdRef.current;
    if (
      !rawCurrentBaseline ||
      rawCurrentBaseline.productId !== activeProductId ||
      !currentBaseline ||
      currentBaseline.productId !== activeProductId
    ) {
      return { settled: false };
    }

    if (isRefChoicesBusy) {
      return { settled: false };
    }

    if (
      currentAiScanReport &&
      currentAiScanReport.productId === activeProductId &&
      typeof currentAiScanReport.requestId === "string" &&
      currentAiScanReport.requestId.trim() !== "" &&
      (!currentPostScanSettlementDescriptor ||
        currentPostScanSettlementDescriptor.settled !== true)
    ) {
      return { settled: false };
    }

    const isBaselineLookupReadyForRefs = Boolean(
      rawCurrentBaseline.metafieldsReadComplete === true &&
        rawCurrentBaseline.defsReadComplete === true &&
        rawCurrentBaseline.productCategoryReadComplete === true
    );
    if (!isBaselineLookupReadyForRefs) {
      return { settled: true };
    }

    if (isCurrentRefChoicesBoundAndFresh) {
      return { settled: true };
    }

    if (
      activeSaveReportForCurrentProduct &&
      activeSaveReportForCurrentProduct.productId === activeProductId
    ) {
      return { settled: true };
    }

    if (
      currentRefChoicesRecord &&
      currentRefChoicesRecord.productId === activeProductId &&
      (currentRefChoicesRecord.sessionId ?? currentRefChoicesRecord.benchSessionId) ===
        currentSessionId &&
      (currentRefChoicesRecord.state === "failed_or_incomplete" ||
        currentRefChoicesRecord.state === "discarded_stale")
    ) {
      return { settled: true };
    }

    return { settled: false };
  }, [
    rawCurrentBaseline,
    currentBaseline,
    activeProductId,
    isRefChoicesBusy,
    currentAiScanReport,
    currentPostScanSettlementDescriptor,
    isCurrentRefChoicesBoundAndFresh,
    activeSaveReportForCurrentProduct,
    currentRefChoicesRecord,
    benchSessionIdRef
  ]);

  const isF4PostScanPhasePendingImmediatePublish = Boolean(
    currentPostScanSettlementDescriptor &&
      currentPostScanSettlementDescriptor.settled === true &&
      !postScanPublishHistoryMapRef.current.has(
        currentPostScanSettlementDescriptor.phaseKey
      )
  );

  const isBenchAutoReportBusy = Boolean(
    isForegroundProductSwitchLoading ||
      isSwitchingSelectedProduct ||
      isWriterBusy ||
      isJsonImportBusy ||
      isAiScanBusy ||
      isRefChoicesBusy ||
      isBaselineReloading ||
      telemetrySyncStatus.isSyncInFlight ||
      activePostScanPublishAttemptRef.current
  );

  const isBenchAutoReportReady = Boolean(
    benchAutoReportEnabled &&
      !isForegroundProductSwitchLoading &&
      !isSwitchingSelectedProduct &&
      rawCurrentBaseline &&
      rawCurrentBaseline.productId === activeProductId &&
      currentBaseline &&
      currentBaseline.productId !== undefined &&
      currentBaseline.productId === activeProductId &&
      telemetrySyncStatus.benchSessionId === benchSessionIdRef.current &&
      typeof telemetrySyncStatus.observedFingerprint === "string" &&
      telemetrySyncStatus.observedFingerprint !== "" &&
      benchAutoReportRefSettlement.settled &&
      !isF4PostScanPhasePendingImmediatePublish
  );

  const benchAutoReportReadinessKey = useMemo(() => {
    const sessionPart = benchSessionIdRef.current || "no_session";
    const revTokenPart = rawCurrentBaseline?.baselineRevisionToken || "no_rev_token";
    const loadedAtPart = rawCurrentBaseline?.loadedAt || "no_loaded_at";
    const refFreshPart = isCurrentRefChoicesBoundAndFresh ? "ref_fresh" : "ref_not_fresh";
    const refReqPart =
      currentRefChoicesRecord && currentRefChoicesRecord.productId === activeProductId
        ? currentRefChoicesRecord.requestId || "no_ref_req"
        : "no_ref_rec";
    const refStatePart =
      currentRefChoicesRecord && currentRefChoicesRecord.productId === activeProductId
        ? currentRefChoicesRecord.state || "no_ref_state"
        : "no_ref_state";
    const scanReqPart =
      currentAiScanReport && currentAiScanReport.productId === activeProductId
        ? currentAiScanReport.requestId || "no_scan_req"
        : "no_scan_rec";
    const saveSubPart = activeSaveReportForCurrentProduct?.submissionId || "no_save_sub";
    const clonePolicyPart = effectiveAllowClonePolicyHeldFields
      ? "clone_policy_on"
      : "clone_policy_off";

    return [
      sessionPart,
      activeProductId,
      revTokenPart,
      loadedAtPart,
      currentBaselineContextSigForAutoSync,
      refFreshPart,
      refReqPart,
      refStatePart,
      scanReqPart,
      saveSubPart,
      clonePolicyPart
    ].join("::");
  }, [
    activeProductId,
    rawCurrentBaseline?.baselineRevisionToken,
    rawCurrentBaseline?.loadedAt,
    currentBaselineContextSigForAutoSync,
    isCurrentRefChoicesBoundAndFresh,
    currentRefChoicesRecord,
    currentAiScanReport,
    activeSaveReportForCurrentProduct?.submissionId,
    effectiveAllowClonePolicyHeldFields,
    benchSessionIdRef
  ]);

  const invokeBenchAutoPublish = useCallback(
    async ({ scopeKey: capturedScopeKey, candidateFingerprint: capturedCandidateFp, signal }) => {
      const liveSession =
        typeof benchSessionIdRef.current === "string" &&
        benchSessionIdRef.current.trim() !== ""
          ? benchSessionIdRef.current.trim()
          : null;
      const liveProduct = activeProductIdRef.current;
      const liveScopeKey =
        liveSession && isExactProductGid(liveProduct)
          ? `${liveSession}::${liveProduct}`
          : null;

      if (!liveScopeKey || liveScopeKey !== capturedScopeKey) {
        return {
          status: "superseded",
          ackFingerprint: null,
          errorCode: "scope_changed_before_dispatch"
        };
      }

      const liveObservedFp = telemetrySyncStatusRef.current?.observedFingerprint || null;
      if (!liveObservedFp || liveObservedFp !== capturedCandidateFp) {
        return {
          status: "superseded",
          ackFingerprint: null,
          errorCode: "candidate_changed_before_dispatch"
        };
      }

      return handleSyncForSidekick({
        trigger: "auto",
        signal
      });
    },
    [handleSyncForSidekick, benchSessionIdRef, activeProductIdRef]
  );

  useCommandCenterAutoReportScheduler({
    enabled: benchAutoReportEnabled,
    scopeKey: benchAutoReportScopeKey,
    candidateFingerprint: telemetrySyncStatus.observedFingerprint,
    acknowledgedFingerprint: telemetrySyncStatus.acknowledgedFingerprint,
    isReady: isBenchAutoReportReady,
    isBusy: isBenchAutoReportBusy,
    readinessKey: benchAutoReportReadinessKey,
    debounceMs: BENCH_V2_AUTO_SYNC_DEBOUNCE_MS,
    invokePublish: invokeBenchAutoPublish
  });

  return {
    currentBaselineContextSigForAutoSync,
    currentPostScanSettlementDescriptor,
    isBenchAutoReportReady,
    isBenchAutoReportBusy
  };
}