// ==========================================================================
// ROCKHOUND STUDIO — REPLACEMENT BENCH V2
// File: app/routes/app.bench-v2.jsx
//
// Authoritative Bench V2 route controller:
// - Narrow framework server loader delegation to `bench-v2.loader.server.jsx`.
// - Owns authoritative per-product baseline, staged proposals, exact-value
//   approvals, Keep Original decisions, Clone Test Fence state, on-demand
//   freshness probe & dirty-draft reconciliation, post-save deferred loader
//   replay, shared live-state refs, JSON draft importer, writer controller,
//   AI scan controller, standardized reference loader, and settled Sidekick
//   telemetry coordination (`useBenchV2SettledTelemetryCoordinator`).
// - Delegates stateless workspace rendering to `BenchV2WorkspaceView`.
// ==========================================================================

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  useLoaderData,
  useFetcher,
  useNavigation,
  useRevalidator,
  useSearchParams
} from "react-router";
import {
  loadBenchV2RouteData
} from "../utils/bench-v2.loader.server.jsx";
import {
  BENCH_V2_DRAWER_GROUPS,
  BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS,
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
  buildContractPolicyContext,
  resolveEffectiveFieldContract,
  checkExistingWriterStringFidelity,
  isExactProductGid,
  getFieldContractByDestination,
  inspectStoredReferenceListRawValue,
  buildBaselineObservation,
  evaluateAiHardwareLengthSupport,
  createExactValueApprovalRecord,
  createKeepOriginalRecord,
  canonicalizeSubmittedRepairKey,
  parseTestExecutionContext,
  reconcileWorkingStateAcrossBaselineRefresh
} from "../utils/bench-v2.contract.jsx";
import {
  isExactMetaobjectGid
} from "../utils/meta-injector.standardized.jsx";
import {
  useBenchV2StandardizedReferenceLoader
} from "../utils/bench-v2.reference-loader.jsx";
import {
  getProposalValueString,
  hasExplicitReferenceReplacementFlag,
  useBenchV2JsonDraftImporter
} from "../utils/bench-v2.json-draft-importer.jsx";
import {
  useBenchV2AiScanController,
  useBenchV2DeferredAiReferenceResolver
} from "../utils/bench-v2.ai-scan-controller.jsx";
import {
  useBenchV2SaveController
} from "../utils/bench-v2.save-controller.jsx";
import {
  generateBenchSessionId,
  useBenchV2LiveTelemetryPublisher
} from "../utils/bench-v2.telemetry-sync.jsx";
import {
  computeChannelFlowBaselineRevisionKey,
  useBenchV2SettledTelemetryCoordinator
} from "../utils/bench-v2.reporting-controller.jsx";
import {
  BENCH_V2_FILTER_OPTIONS,
  PLAIN_DRAWER_TITLES,
  matchesBenchV2Filter,
  evaluateActionableScanProposalMeta,
  evaluateBenchV2Drawers,
  projectBenchV2DrawerVisibility
} from "../utils/bench-v2.field-filters.jsx";
import {
  BenchV2WorkspaceView
} from "../utils/bench-v2.workspace-view.jsx";

export {
  checkExistingWriterStringFidelity,
  BENCH_V2_FILTER_OPTIONS,
  matchesBenchV2Filter
};

export const CANYON_RED_PRODUCT_GID = "gid://shopify/Product/9226849616123";

// Shared read-only empty fallback for per-product field maps so empty product
// states keep a stable object identity for semantic evaluation memoization.
const EMPTY_PRODUCT_FIELD_MAP = Object.freeze({});

export const loader = async (args) => loadBenchV2RouteData(args);

function pruneClonePolicyExceptionApprovalsFromState(prevApprovalsByProduct) {
  if (
    !prevApprovalsByProduct ||
    typeof prevApprovalsByProduct !== "object" ||
    Array.isArray(prevApprovalsByProduct)
  ) {
    return prevApprovalsByProduct;
  }

  const cloneProdMap =
    prevApprovalsByProduct[BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID];
  if (!cloneProdMap || typeof cloneProdMap !== "object" || Array.isArray(cloneProdMap)) {
    return prevApprovalsByProduct;
  }

  let removedAny = false;
  const nextCloneProdMap = {};
  for (const [destKey, approvalRec] of Object.entries(cloneProdMap)) {
    const isCloneExceptionApproval = Boolean(
      approvalRec &&
        typeof approvalRec === "object" &&
        !Array.isArray(approvalRec) &&
        approvalRec.clonePolicyExceptionRequired === true
    );
    if (isCloneExceptionApproval) {
      removedAny = true;
    } else {
      nextCloneProdMap[destKey] = approvalRec;
    }
  }

  if (!removedAny) {
    return prevApprovalsByProduct;
  }

  return {
    ...prevApprovalsByProduct,
    [BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID]: nextCloneProdMap
  };
}

function mergeKnownProductsMap(prevMap, pageItems, snap) {
  const next = { ...prevMap };
  if (Array.isArray(pageItems)) {
    for (const item of pageItems) {
      if (item && isExactProductGid(item.id)) {
        const existing = next[item.id];
        next[item.id] = {
          id: item.id,
          title: typeof item.title === "string" ? item.title : existing?.title || item.id,
          pieceName:
            typeof item.pieceName === "string" && item.pieceName.trim() !== ""
              ? item.pieceName.trim()
              : existing?.pieceName || null
        };
      }
    }
  }
  if (snap && isExactProductGid(snap.productId)) {
    const existing = next[snap.productId];
    const snapPieceName =
      typeof snap.currentMetafields?.["custom.piece_name"] === "string" &&
      snap.currentMetafields["custom.piece_name"].trim() !== ""
        ? snap.currentMetafields["custom.piece_name"].trim()
        : existing?.pieceName || null;
    next[snap.productId] = {
      id: snap.productId,
      title: snap.productTitle || existing?.title || snap.productId,
      pieceName: snapPieceName
    };
  }
  return next;
}

function inspectActiveReferenceListDraft(
  row,
  { requireVerifiedMembers = false } = {}
) {
  const rawDraft = typeof row?.proposedValue === "string" ? row.proposedValue : "";
  let parsedDraft = null;
  try {
    parsedDraft = JSON.parse(rawDraft);
  } catch {
    parsedDraft = null;
  }
  const draftCheck = inspectStoredReferenceListRawValue(rawDraft);
  const verifiedMap =
    requireVerifiedMembers &&
    row?.referenceEvidence?.isComplete &&
    row.referenceEvidence.entriesByGid instanceof Map
      ? row.referenceEvidence.entriesByGid
      : null;
  const allDraftMembersVerified = requireVerifiedMembers
    ? Boolean(
        draftCheck.valid &&
          draftCheck.gids.length > 0 &&
          (!verifiedMap || draftCheck.gids.every((g) => verifiedMap.has(g)))
      )
    : true;
  const valid = Boolean(
    Array.isArray(parsedDraft) &&
      parsedDraft.length > 0 &&
      draftCheck.valid &&
      draftCheck.gids.length === parsedDraft.length &&
      JSON.stringify(parsedDraft) === rawDraft &&
      allDraftMembersVerified &&
      (!row?.validation || row.validation.valid === true)
  );

  return {
    valid,
    gids: draftCheck.gids,
    error: draftCheck.error
  };
}

export default function BenchV2Route() {
  const loaderData = useLoaderData();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const pickerFetcher = useFetcher();
  const freshnessFetcher = useFetcher();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawUrlProductId = searchParams.get("productId");
  const requestedUrlProductId =
    rawUrlProductId && isExactProductGid(rawUrlProductId.trim())
      ? rawUrlProductId.trim()
      : null;

  const activeProductId = isExactProductGid(loaderData?.targetProductId)
    ? loaderData.targetProductId
    : CANYON_RED_PRODUCT_GID;

  const isSwitchingSelectedProduct = Boolean(
    requestedUrlProductId && requestedUrlProductId !== activeProductId
  );

  const pendingNavigationProductId = React.useMemo(() => {
    if (navigation.state === "idle" || !navigation.location) {
      return null;
    }
    const navParams = new URLSearchParams(navigation.location.search || "");
    if (navParams.get("pickerOnly") === "1") {
      return null;
    }
    const rawNavProductId = navParams.get("productId");
    return rawNavProductId && isExactProductGid(rawNavProductId.trim())
      ? rawNavProductId.trim()
      : null;
  }, [navigation.state, navigation.location]);

  const isForegroundProductSwitchLoading = Boolean(
    navigation.state !== "idle" &&
      ((pendingNavigationProductId && pendingNavigationProductId !== activeProductId) ||
        isSwitchingSelectedProduct)
  );

  // 1. Authoritative Baseline State (Strictly separated from proposals, keyed by Product GID)
  const [baselineByProduct, setBaselineByProduct] = useState(() => {
    const initialSnap = loaderData?.baselineSnapshot;
    if (initialSnap && isExactProductGid(initialSnap.productId)) {
      return { [initialSnap.productId]: initialSnap };
    }
    return {};
  });

  // 2. Known Product Metadata Cache
  const [knownProductsById, setKnownProductsById] = useState(() =>
    mergeKnownProductsMap(
      {
        [CANYON_RED_PRODUCT_GID]: {
          id: CANYON_RED_PRODUCT_GID,
          title: "Canyon Red",
          pieceName: null
        }
      },
      loaderData?.selectorPage?.items,
      loaderData?.baselineSnapshot
    )
  );

  // 3. Dedicated Product Search & Paginated Picker State
  const [pickerPageState, setPickerPageState] = useState(() => {
    return (
      loaderData?.selectorPage || {
        ok: false,
        items: [],
        pageInfo: { hasNextPage: false, endCursor: null },
        requestedCursor: null,
        appliedSearch: "",
        error: null
      }
    );
  });
  const [searchInputText, setSearchInputText] = useState(
    () => loaderData?.selectorPage?.appliedSearch || ""
  );
  const [committedSearchQuery, setCommittedSearchQuery] = useState(
    () => loaderData?.selectorPage?.appliedSearch || ""
  );
  const [pickerCursorHistory, setPickerCursorHistory] = useState([]);
  const [currentPickerCursor, setCurrentPickerCursor] = useState(null);
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);

  // 4. Staged Proposals State (Never pre-seeded from baseline, preserved per productId)
  const [proposedByProduct, setProposedByProduct] = useState({});

  // 6. Exact-Value Approval Records State
  const [approvalsByProduct, setApprovalsByProduct] = useState({});

  // 7. Keep Original Decision Records State
  const [keepOriginalByProduct, setKeepOriginalByProduct] = useState({});

  // 8. Client Prevalidation Notice Banner State
  const [clientPrevalidationBanner, setClientPrevalidationBanner] = useState(null);

  // 10. Presentation-Only State: All drawers initially collapsed + View-Only Drawer Filter + Hardware Visibility
  const [openDrawersById, setOpenDrawersById] = useState(() =>
    BENCH_V2_DRAWER_GROUPS.reduce((acc, drawer) => {
      acc[drawer.drawerId] = false;
      return acc;
    }, {})
  );
  const [activeFilter, setActiveFilter] = useState("All");
  const [showHardwareFields, setShowHardwareFields] = useState(true);

  const handleToggleShowHardwareFields = useCallback((nextShown) => {
    setShowHardwareFields(Boolean(nextShown));
  }, []);

  // 11. Focus Retention State for Filtered Views
  const [retainedFieldEditorsByProduct, setRetainedFieldEditorsByProduct] = useState({});
  const blurClearTimersRef = useRef(new Map());
  const isMountedRef = useRef(true);

  // 12. Shared Bench Session Identity (Owned by Bench, shared by Reference Loader, Importer, AI Controller & Telemetry)
  const benchSessionIdRef = useRef(null);
  if (!benchSessionIdRef.current) {
    benchSessionIdRef.current = generateBenchSessionId();
  }

  // 13. Explicit Operator-Controlled Clone Test Mode State (Default OFF; NEVER inferred from title)
  const [isCloneTestModeEnabled, setIsCloneTestModeEnabled] = useState(false);
  const [allowClonePolicyHeldFieldsFlag, setAllowClonePolicyHeldFieldsFlag] = useState(false);
  const [allowCloneTestTitleUpdate, setAllowCloneTestTitleUpdate] = useState(false);
  const [cloneTestJobIdInput, setCloneTestJobIdInput] = useState("");
  const [cloneTestAllowedDestinationsInput, setCloneTestAllowedDestinationsInput] = useState("");

  // 14. On-Demand Freshness Probe & Dirty-Draft Reconciliation State
  const [freshnessStatusByProduct, setFreshnessStatusByProduct] = useState({});
  const [reconciliationNoticeByProduct, setReconciliationNoticeByProduct] = useState({});
  const activeFreshnessProbeMetaRef = useRef(null);
  const processedFreshnessProbeIdRef = useRef(null);
  const deferredLoaderSnapshotByProductRef = useRef(new Map());
  const lastAppliedBaselineIdentityByProductRef = useRef(new Map());
  const isWriterBusyBridgeRef = useRef(false);
  const activeSaveProductIdBridgeRef = useRef(null);

  const effectiveClonePolicyContext = React.useMemo(
    () =>
      buildContractPolicyContext(
        activeProductId,
        null,
        isCloneTestModeEnabled && allowClonePolicyHeldFieldsFlag === true
          ? true
          : false
      ),
    [activeProductId, isCloneTestModeEnabled, allowClonePolicyHeldFieldsFlag]
  );

  const effectiveAllowClonePolicyHeldFields = Boolean(effectiveClonePolicyContext);

  const cloneTestAllowedDestinationsValidation = React.useMemo(() => {
    if (!isCloneTestModeEnabled) {
      return Object.freeze({
        hasNonBlankInput: false,
        valid: true,
        allowedDestinations: null,
        invalidTokens: Object.freeze([]),
        errorMessage: null
      });
    }
    const rawInput =
      typeof cloneTestAllowedDestinationsInput === "string"
        ? cloneTestAllowedDestinationsInput
        : "";
    if (rawInput.trim() === "") {
      return Object.freeze({
        hasNonBlankInput: false,
        valid: true,
        allowedDestinations: null,
        invalidTokens: Object.freeze([]),
        errorMessage: null
      });
    }

    const rawSegments = rawInput.split(",");
    const canonicalScopedList = [];
    const invalidTokens = [];

    for (let i = 0; i < rawSegments.length; i += 1) {
      const segment = rawSegments[i].trim();
      if (!segment) {
        invalidTokens.push("(empty comma-separated entry)");
        continue;
      }
      const canon = canonicalizeSubmittedRepairKey(segment);
      const contract = canon
        ? resolveEffectiveFieldContract(canon, effectiveClonePolicyContext)
        : null;
      const isWritableInCloneCtx = Boolean(
        contract &&
          contract.isWritableInBatch1 === true &&
          (BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS.has(canon) ||
            (effectiveClonePolicyContext &&
              contract.isClonePolicyExceptionActive === true))
      );
      if (!canon || !isWritableInCloneCtx) {
        invalidTokens.push(
          canon && canon !== segment ? `${segment} (-> ${canon})` : segment
        );
        continue;
      }
      if (!canonicalScopedList.includes(canon)) {
        canonicalScopedList.push(canon);
      }
    }

    if (invalidTokens.length > 0) {
      return Object.freeze({
        hasNonBlankInput: true,
        valid: false,
        allowedDestinations: Object.freeze([]),
        invalidTokens: Object.freeze(invalidTokens),
        errorMessage: `Blocked by Clone Test Destination Filter: invalid, empty, or non-writable destination entry [${invalidTokens.join(", ")}]. Fix or clear the Allowed Destinations filter before running preflight or save.`
      });
    }

    if (canonicalScopedList.length === 0) {
      return Object.freeze({
        hasNonBlankInput: true,
        valid: false,
        allowedDestinations: Object.freeze([]),
        invalidTokens: Object.freeze([rawInput.trim()]),
        errorMessage:
          "Blocked by Clone Test Destination Filter: non-blank Allowed Destinations input resolved to zero valid Batch 1 writable clone destinations."
      });
    }

    return Object.freeze({
      hasNonBlankInput: true,
      valid: true,
      allowedDestinations: Object.freeze(canonicalScopedList),
      invalidTokens: Object.freeze([]),
      errorMessage: null
    });
  }, [
    isCloneTestModeEnabled,
    cloneTestAllowedDestinationsInput,
    effectiveClonePolicyContext
  ]);

  const activeTestExecutionContext = React.useMemo(() => {
    if (!isCloneTestModeEnabled) {
      return null;
    }
    const cleanJobId = cloneTestJobIdInput.trim();
    const resolvedAllowedDestinations =
      !cloneTestAllowedDestinationsValidation.hasNonBlankInput
        ? null
        : cloneTestAllowedDestinationsValidation.valid
          ? cloneTestAllowedDestinationsValidation.allowedDestinations
          : Object.freeze([]);

    return Object.freeze({
      enabled: true,
      mode: "clone_stage_test",
      allowedProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
      allowedDestinations: resolvedAllowedDestinations,
      allowCloneTitleUpdate: Boolean(allowCloneTestTitleUpdate),
      [BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD]: Boolean(
        activeProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID &&
          allowClonePolicyHeldFieldsFlag === true
      ),
      allowExplicitFixtureRemnantRemoval: false,
      approvedFixtureRemnantRemovals: [],
      jobId: cleanJobId ? cleanJobId.slice(0, 120) : null
    });
  }, [
    isCloneTestModeEnabled,
    allowCloneTestTitleUpdate,
    allowClonePolicyHeldFieldsFlag,
    activeProductId,
    cloneTestJobIdInput,
    cloneTestAllowedDestinationsValidation
  ]);

  const parsedActiveCloneTestContext = React.useMemo(
    () => parseTestExecutionContext(activeTestExecutionContext, null),
    [activeTestExecutionContext]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      for (const timerId of blurClearTimersRef.current.values()) {
        clearTimeout(timerId);
      }
      blurClearTimersRef.current.clear();
    };
  }, []);

  const handleFieldEditorFocus = useCallback(
    (destinationKey) => {
      if (typeof destinationKey !== "string" || !destinationKey.trim()) return;
      const timerKey = `${activeProductId}::${destinationKey}`;
      const existingTimer = blurClearTimersRef.current.get(timerKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
        blurClearTimersRef.current.delete(timerKey);
      }
      setRetainedFieldEditorsByProduct((prev) => {
        const prodMap = prev[activeProductId] || {};
        if (prodMap[destinationKey] === true) return prev;
        return {
          ...prev,
          [activeProductId]: {
            ...prodMap,
            [destinationKey]: true
          }
        };
      });
    },
    [activeProductId]
  );

  const handleFieldEditorBlur = useCallback(
    (destinationKey) => {
      if (typeof destinationKey !== "string" || !destinationKey.trim()) return;
      const timerKey = `${activeProductId}::${destinationKey}`;
      const existingTimer = blurClearTimersRef.current.get(timerKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timerId = setTimeout(() => {
        blurClearTimersRef.current.delete(timerKey);
        if (!isMountedRef.current) return;
        setRetainedFieldEditorsByProduct((prev) => {
          const prodMap = prev[activeProductId];
          if (!prodMap || prodMap[destinationKey] === undefined) return prev;
          const nextProdMap = { ...prodMap };
          delete nextProdMap[destinationKey];
          return {
            ...prev,
            [activeProductId]: nextProdMap
          };
        });
      }, 200);
      blurClearTimersRef.current.set(timerKey, timerId);
    },
    [activeProductId]
  );

  const releaseRetainedFieldEditor = useCallback(
    (productId, destinationKey) => {
      if (!productId || !destinationKey) return;
      const timerKey = `${productId}::${destinationKey}`;
      const existingTimer = blurClearTimersRef.current.get(timerKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
        blurClearTimersRef.current.delete(timerKey);
      }
      setRetainedFieldEditorsByProduct((prev) => {
        const prodMap = prev[productId];
        if (!prodMap || prodMap[destinationKey] === undefined) return prev;
        const nextProdMap = { ...prodMap };
        delete nextProdMap[destinationKey];
        return {
          ...prev,
          [productId]: nextProdMap
        };
      });
    },
    []
  );

  const clearDecisionForDestination = useCallback((setter, productId, destinationKey) => {
    if (setter === setProposedByProduct) {
      const prevProd = proposedByProductRef.current?.[productId];
      if (prevProd && Object.prototype.hasOwnProperty.call(prevProd, destinationKey)) {
        const nextProd = { ...prevProd };
        delete nextProd[destinationKey];
        proposedByProductRef.current = {
          ...proposedByProductRef.current,
          [productId]: nextProd
        };
      }
    } else if (setter === setApprovalsByProduct) {
      const prevProd = approvalsByProductRef.current?.[productId];
      if (prevProd && prevProd[destinationKey]) {
        const nextProd = { ...prevProd };
        delete nextProd[destinationKey];
        approvalsByProductRef.current = {
          ...approvalsByProductRef.current,
          [productId]: nextProd
        };
      }
    } else if (setter === setKeepOriginalByProduct) {
      const prevProd = keepOriginalByProductRef.current?.[productId];
      if (prevProd && prevProd[destinationKey]) {
        const nextProd = { ...prevProd };
        delete nextProd[destinationKey];
        keepOriginalByProductRef.current = {
          ...keepOriginalByProductRef.current,
          [productId]: nextProd
        };
      }
    }

    setter((prev) => {
      const prodMap = prev[productId];
      if (!prodMap || !Object.prototype.hasOwnProperty.call(prodMap, destinationKey)) {
        return prev;
      }
      const nextMap = { ...prodMap };
      delete nextMap[destinationKey];
      return { ...prev, [productId]: nextMap };
    });
  }, []);

  const handleToggleDrawer = (drawerId) => {
    setOpenDrawersById((prev) => ({
      ...prev,
      [drawerId]: !prev[drawerId]
    }));
  };

  const handleSetAllDrawers = (isOpen) => {
    setOpenDrawersById(
      BENCH_V2_DRAWER_GROUPS.reduce((acc, drawer) => {
        acc[drawer.drawerId] = Boolean(isOpen);
        return acc;
      }, {})
    );
  };

  const baselineByProductRef = useRef(baselineByProduct);
  useEffect(() => {
    baselineByProductRef.current = baselineByProduct;
  }, [baselineByProduct]);

  const proposedByProductRef = useRef(proposedByProduct);
  useEffect(() => {
    proposedByProductRef.current = proposedByProduct;
  }, [proposedByProduct]);

  const approvalsByProductRef = useRef(approvalsByProduct);
  useEffect(() => {
    approvalsByProductRef.current = approvalsByProduct;
  }, [approvalsByProduct]);

  const keepOriginalByProductRef = useRef(keepOriginalByProduct);
  useEffect(() => {
    keepOriginalByProductRef.current = keepOriginalByProduct;
  }, [keepOriginalByProduct]);

  const pruneCloneExceptionApprovalsOnly = useCallback(() => {
    const prunedRefSnapshot = pruneClonePolicyExceptionApprovalsFromState(
      approvalsByProductRef.current
    );
    if (prunedRefSnapshot !== approvalsByProductRef.current) {
      approvalsByProductRef.current = prunedRefSnapshot;
    }

    setApprovalsByProduct((prev) => {
      const next = pruneClonePolicyExceptionApprovalsFromState(prev);
      if (next === prev) {
        return prev;
      }
      approvalsByProductRef.current = next;
      return next;
    });
  }, []);

  // F10.2: Whenever effective clone policy-held permission is inactive, synchronize
  // allowClonePolicyHeldFieldsFlag and retire ONLY approval records explicitly carrying
  // `clonePolicyExceptionRequired === true` under `gid://shopify/Product/15455045550331`.
  useEffect(() => {
    const isNavigatingAwayFromClone = Boolean(
      (requestedUrlProductId &&
        requestedUrlProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID) ||
        (pendingNavigationProductId &&
          pendingNavigationProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID)
    );
    const hasEffectiveCloneExceptionPermission = Boolean(
      effectiveClonePolicyContext && !isNavigatingAwayFromClone
    );

    if (
      activeProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID &&
      allowClonePolicyHeldFieldsFlag
    ) {
      setAllowClonePolicyHeldFieldsFlag(false);
    }

    if (!hasEffectiveCloneExceptionPermission) {
      pruneCloneExceptionApprovalsOnly();
    }
  }, [
    activeProductId,
    requestedUrlProductId,
    pendingNavigationProductId,
    effectiveClonePolicyContext,
    allowClonePolicyHeldFieldsFlag,
    pruneCloneExceptionApprovalsOnly
  ]);

  const applyIncomingBaselineSnapshotReconciled = useCallback(
    (snap, sourceLabel = "loader") => {
      if (!snap || typeof snap !== "object" || !isExactProductGid(snap.productId)) {
        return;
      }
      const pid = snap.productId;
      const incomingIdentity = `${snap.baselineRevisionToken || "no_rev"}::${snap.loadedAt || "no_ts"}`;
      if (lastAppliedBaselineIdentityByProductRef.current.get(pid) === incomingIdentity) {
        return;
      }

      const previousSnap = baselineByProductRef.current?.[pid] || null;
      lastAppliedBaselineIdentityByProductRef.current.set(pid, incomingIdentity);

      const reconcilePolicyContext = buildContractPolicyContext(
        pid,
        null,
        isCloneTestModeEnabled && allowClonePolicyHeldFieldsFlag === true
          ? true
          : false
      );

      if (previousSnap && previousSnap.productId === pid) {
        const prevToken = previousSnap.baselineRevisionToken || null;
        const nextToken = snap.baselineRevisionToken || null;
        const shouldReconcileWorkingState =
          prevToken === null || nextToken === null || prevToken !== nextToken;

        if (shouldReconcileWorkingState) {
          const currentProdProposals = proposedByProductRef.current?.[pid] || {};
          const currentProdApprovals = approvalsByProductRef.current?.[pid] || {};
          const currentProdKeepOrig = keepOriginalByProductRef.current?.[pid] || {};

          const reconciled = reconcileWorkingStateAcrossBaselineRefresh({
            productId: pid,
            previousBaselineSnapshot: previousSnap,
            nextBaselineSnapshot: snap,
            proposedMapForProduct: currentProdProposals,
            approvalsMapForProduct: currentProdApprovals,
            keepOriginalMapForProduct: currentProdKeepOrig,
            policyContext: reconcilePolicyContext
          });

          // Strictly preserve all dirty drafts in proposedByProduct; retire ONLY drifted approvals/keepOriginal
          proposedByProductRef.current = {
            ...proposedByProductRef.current,
            [pid]: reconciled.preservedProposedMap
          };
          setProposedByProduct((prev) => ({
            ...prev,
            [pid]: reconciled.preservedProposedMap
          }));

          if (reconciled.invalidatedApprovalDestinations.length > 0) {
            approvalsByProductRef.current = {
              ...approvalsByProductRef.current,
              [pid]: reconciled.nextApprovalsMap
            };
            setApprovalsByProduct((prev) => ({
              ...prev,
              [pid]: reconciled.nextApprovalsMap
            }));
          }

          if (reconciled.invalidatedKeepOriginalDestinations.length > 0) {
            keepOriginalByProductRef.current = {
              ...keepOriginalByProductRef.current,
              [pid]: reconciled.nextKeepOriginalMap
            };
            setKeepOriginalByProduct((prev) => ({
              ...prev,
              [pid]: reconciled.nextKeepOriginalMap
            }));
          }

          if (
            reconciled.externallyChangedDestinations.length > 0 ||
            reconciled.invalidatedApprovalDestinations.length > 0 ||
            reconciled.invalidatedKeepOriginalDestinations.length > 0 ||
            reconciled.draftsNowMatchingSavedDestinations.length > 0
          ) {
            setReconciliationNoticeByProduct((prev) => ({
              ...prev,
              [pid]: {
                reconciledAt: new Date().toISOString(),
                sourceLabel,
                baselineRevisionToken: nextToken,
                preservedDraftCount: Object.keys(reconciled.preservedProposedMap).length,
                externallyChangedDestinations: reconciled.externallyChangedDestinations,
                invalidatedApprovalDestinations: reconciled.invalidatedApprovalDestinations,
                invalidatedKeepOriginalDestinations: reconciled.invalidatedKeepOriginalDestinations,
                draftsNowMatchingSavedDestinations: reconciled.draftsNowMatchingSavedDestinations
              }
            }));
          }
        }
      }

      baselineByProductRef.current = {
        ...baselineByProductRef.current,
        [pid]: snap
      };
      setBaselineByProduct((prev) => ({
        ...prev,
        [pid]: snap
      }));

      setFreshnessStatusByProduct((prev) => {
        const existingProbe = prev[pid];
        if (!existingProbe) return prev;
        if (
          snap.baselineRevisionToken &&
          existingProbe.latestRevisionToken &&
          snap.baselineRevisionToken === existingProbe.latestRevisionToken
        ) {
          return {
            ...prev,
            [pid]: {
              ...existingProbe,
              state: "fresh_reconciled",
              hasChanged: false,
              knownRevisionToken: snap.baselineRevisionToken,
              reconciledAt: new Date().toISOString(),
              summary:
                "Baseline reloaded and reconciled with latest Shopify revision token. Dirty drafts were preserved."
            }
          };
        }
        return prev;
      });
    },
    [isCloneTestModeEnabled, allowClonePolicyHeldFieldsFlag]
  );

  useEffect(() => {
    const snap = loaderData?.baselineSnapshot;
    if (snap && isExactProductGid(snap.productId)) {
      // Save-race protection: queue incoming loader snapshot while a save is actively in flight
      // for this exact product, and replay immediately once the save settles.
      if (
        isWriterBusyBridgeRef.current &&
        (!activeSaveProductIdBridgeRef.current ||
          activeSaveProductIdBridgeRef.current === snap.productId)
      ) {
        deferredLoaderSnapshotByProductRef.current.set(snap.productId, snap);
      } else {
        deferredLoaderSnapshotByProductRef.current.delete(snap.productId);
        applyIncomingBaselineSnapshotReconciled(snap, "loader_navigation_or_revalidate");
      }
    }

    if (loaderData?.selectorPage && !loaderData?.pickerOnly && !loaderData?.freshnessProbe) {
      setPickerPageState((prev) => {
        if (
          prev.appliedSearch === (loaderData.selectorPage.appliedSearch || "") &&
          prev.requestedCursor === (loaderData.selectorPage.requestedCursor || null)
        ) {
          return loaderData.selectorPage;
        }
        return prev;
      });
    }

    setKnownProductsById((prev) =>
      mergeKnownProductsMap(prev, loaderData?.selectorPage?.items, snap)
    );
  }, [
    loaderData?.baselineSnapshot,
    loaderData?.selectorPage,
    loaderData?.loadedAt,
    loaderData?.pickerOnly,
    loaderData?.freshnessProbe,
    applyIncomingBaselineSnapshotReconciled
  ]);

  useEffect(() => {
    if (pickerFetcher.state !== "idle" || !pickerFetcher.data) return;
    const fetchedPage = pickerFetcher.data.selectorPage;
    if (!fetchedPage || typeof fetchedPage !== "object") return;

    setPickerPageState(fetchedPage);
    if (Array.isArray(fetchedPage.items) && fetchedPage.items.length > 0) {
      setKnownProductsById((prev) =>
        mergeKnownProductsMap(prev, fetchedPage.items, null)
      );
    }
  }, [pickerFetcher.state, pickerFetcher.data]);

  const rawCurrentBaseline =
    baselineByProduct[activeProductId] &&
    baselineByProduct[activeProductId].productId === activeProductId
      ? baselineByProduct[activeProductId]
      : loaderData?.baselineSnapshot?.productId === activeProductId
        ? loaderData.baselineSnapshot
        : null;

  const isBaselineReloading = revalidator.state !== "idle";
  const isPickerLoading = pickerFetcher.state !== "idle";

  const activeProductKnownEntry = knownProductsById[activeProductId] || null;
  const activeProductTitle =
    rawCurrentBaseline?.productTitle ||
    activeProductKnownEntry?.title ||
    (activeProductId === CANYON_RED_PRODUCT_GID ? "Canyon Red" : activeProductId);

  // Declare shared live-state refs prior to hooks and synchronize immediately after
  // each hook so neither hook experiences temporal-dead-zone reads or circular busy state.
  const activeProductIdRef = useRef(activeProductId);
  activeProductIdRef.current = activeProductId;
  const isSwitchingSelectedProductRef = useRef(isSwitchingSelectedProduct);
  isSwitchingSelectedProductRef.current = isSwitchingSelectedProduct;
  const rawCurrentBaselineRef = useRef(rawCurrentBaseline);
  rawCurrentBaselineRef.current = rawCurrentBaseline;
  const currentBaselineRef = useRef(rawCurrentBaseline);
  const currentRefChoicesRecordRef = useRef(null);
  const isCurrentRefChoicesBoundAndFreshRef = useRef(false);
  const isAiScanBusyRef = useRef(false);
  const isRefChoicesBusyRef = useRef(false);
  const isAnyOperationBusyRef = useRef(false);
  const isScanBlockingBusyRef = useRef(false);
  const ensureStandardizedReferenceChoicesLoadedOrInFlightRef = useRef(null);

  const effectiveClonePolicyContextRef = useRef(effectiveClonePolicyContext);
  effectiveClonePolicyContextRef.current = effectiveClonePolicyContext;
  const effectiveAllowClonePolicyHeldFieldsRef = useRef(
    effectiveAllowClonePolicyHeldFields
  );
  effectiveAllowClonePolicyHeldFieldsRef.current =
    effectiveAllowClonePolicyHeldFields;
  const activeTestExecutionContextRef = useRef(activeTestExecutionContext);
  activeTestExecutionContextRef.current = activeTestExecutionContext;

  // 9D. Atomic JSON Draft Importer Hook & Replay Protection
  const {
    isJsonImportPanelOpen,
    setIsJsonImportPanelOpen,
    jsonImportPasteText,
    setJsonImportPasteText,
    isJsonImportBusy,
    currentJsonImportReport,
    handleJsonDraftFileSelect,
    handleApplyPastedJsonDraftPacket,
    handleClearJsonImportPasteText,
    handleDismissJsonImportReport,
    captureImportPreconditions
  } = useBenchV2JsonDraftImporter({
    activeProductId,
    activeProductIdRef,
    benchSessionIdRef,
    baselineByProductRef,
    rawCurrentBaselineRef,
    currentBaselineRef,
    isCurrentRefChoicesBoundAndFreshRef,
    isSwitchingSelectedProductRef,
    isAnyOperationBusyRef,
    proposedByProductRef,
    setProposedByProduct,
    approvalsByProductRef,
    keepOriginalByProductRef,
    setClientPrevalidationBanner,
    activeTestExecutionContext,
    activeTestExecutionContextRef,
    policyContext: effectiveClonePolicyContext,
    policyContextRef: effectiveClonePolicyContextRef,
    allowClonePolicyHeldFields: effectiveAllowClonePolicyHeldFields,
    allowClonePolicyHeldFieldsRef: effectiveAllowClonePolicyHeldFieldsRef
  });

  // 8. Save Request Tracking, Prevalidation, No-Write Preflight & Verified-Only Readback Controller Hook
  const {
    isWriterBusy,
    activeSaveSubmission,
    lastSaveReport,
    setLastSaveReport,
    handleExplicitSaveApprovedChanges,
    handleExplicitNoWritePreflightApprovedChanges,
    inspectSaveCancellationBounds
  } = useBenchV2SaveController({
    activeProductId,
    activeProductTitle,
    revalidator,
    currentBaselineRef,
    isAiScanBusyRef,
    isRefChoicesBusyRef,
    isJsonImportBusy,
    proposedByProduct,
    setProposedByProduct,
    approvalsByProduct,
    setApprovalsByProduct,
    keepOriginalByProduct,
    setBaselineByProduct,
    setKnownProductsById,
    setClientPrevalidationBanner,
    setOpenDrawersById,
    activeTestExecutionContext
  });

  isWriterBusyBridgeRef.current = Boolean(isWriterBusy);
  activeSaveProductIdBridgeRef.current = activeSaveSubmission?.productId || null;

  // Replay any loader baseline refresh that arrived during an in-flight save so it is never silently dropped.
  useEffect(() => {
    if (isWriterBusy) return;
    if (deferredLoaderSnapshotByProductRef.current.size === 0) return;
    const entries = Array.from(deferredLoaderSnapshotByProductRef.current.entries());
    deferredLoaderSnapshotByProductRef.current.clear();
    for (let i = 0; i < entries.length; i += 1) {
      const [pid, queuedSnap] = entries[i];
      const currentSnap = baselineByProductRef.current?.[pid] || null;
      const currentLoadedMs = currentSnap?.loadedAt ? Date.parse(currentSnap.loadedAt) : NaN;
      const queuedLoadedMs = queuedSnap?.loadedAt ? Date.parse(queuedSnap.loadedAt) : NaN;
      if (
        Number.isFinite(currentLoadedMs) &&
        Number.isFinite(queuedLoadedMs) &&
        queuedLoadedMs < currentLoadedMs
      ) {
        if (revalidator.state === "idle") {
          revalidator.revalidate();
        }
      } else {
        applyIncomingBaselineSnapshotReconciled(queuedSnap, "deferred_post_save_replay");
      }
    }
  }, [isWriterBusy, revalidator, applyIncomingBaselineSnapshotReconciled]);

  const isFreshnessProbeBusy = freshnessFetcher.state !== "idle";

  const handleCheckProductFreshness = useCallback(() => {
    if (
      isFreshnessProbeBusy ||
      isWriterBusy ||
      isBaselineReloading ||
      isSwitchingSelectedProductRef.current
    ) {
      return;
    }
    const targetPid = activeProductIdRef.current;
    const snap = currentBaselineRef.current;
    if (!isExactProductGid(targetPid) || !snap || snap.productId !== targetPid) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: "Cannot check freshness: baseline not loaded",
        reasons: ["Load or reload the selected product baseline first."]
      });
      return;
    }

    const probeRequestId = `fprobe_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const knownRevToken =
      typeof snap.baselineRevisionToken === "string" && snap.baselineRevisionToken.trim() !== ""
        ? snap.baselineRevisionToken.trim()
        : null;
    const knownUpdatedAt =
      typeof snap.productUpdatedAt === "string" && snap.productUpdatedAt.trim() !== ""
        ? snap.productUpdatedAt.trim()
        : typeof snap.nativeTargets?.updatedAt === "string" &&
            snap.nativeTargets.updatedAt.trim() !== ""
          ? snap.nativeTargets.updatedAt.trim()
          : null;

    activeFreshnessProbeMetaRef.current = {
      probeRequestId,
      productId: targetPid,
      knownRevisionToken: knownRevToken,
      knownProductUpdatedAt: knownUpdatedAt,
      startedAt: new Date().toISOString()
    };

    setFreshnessStatusByProduct((prev) => ({
      ...prev,
      [targetPid]: {
        state: "probing",
        probeRequestId,
        productId: targetPid,
        knownRevisionToken: knownRevToken,
        latestRevisionToken: null,
        hasChanged: null,
        probedAt: null,
        summary: "Checking live Shopify product, variant, media, and metafield freshness..."
      }
    }));

    const params = new URLSearchParams();
    params.set("freshnessProbe", "1");
    params.set("productId", targetPid);
    params.set("probeRequestId", probeRequestId);
    if (knownRevToken) {
      params.set("knownRevisionToken", knownRevToken);
    }
    if (knownUpdatedAt) {
      params.set("knownProductUpdatedAt", knownUpdatedAt);
    }
    freshnessFetcher.load(`/app/bench-v2?${params.toString()}`);
  }, [
    freshnessFetcher,
    isFreshnessProbeBusy,
    isWriterBusy,
    isBaselineReloading,
    setClientPrevalidationBanner
  ]);

  useEffect(() => {
    if (freshnessFetcher.state !== "idle" || !freshnessFetcher.data) return;
    const rawData = freshnessFetcher.data;
    if (rawData.freshnessProbe !== true || !rawData.probe) return;

    const expectedMeta = activeFreshnessProbeMetaRef.current;
    if (!expectedMeta) return;
    if (processedFreshnessProbeIdRef.current === expectedMeta.probeRequestId) return;
    if (rawData.probeRequestId && rawData.probeRequestId !== expectedMeta.probeRequestId) {
      return;
    }
    processedFreshnessProbeIdRef.current = expectedMeta.probeRequestId;

    const probe = rawData.probe;
    const targetPid = expectedMeta.productId;

    if (
      probe.productId !== targetPid ||
      activeProductIdRef.current !== targetPid ||
      isSwitchingSelectedProductRef.current ||
      isWriterBusyBridgeRef.current
    ) {
      return;
    }

    const latestSnapForPid = baselineByProductRef.current?.[targetPid] || null;
    const currentSnapRevToken = latestSnapForPid?.baselineRevisionToken || null;
    if (
      expectedMeta.knownRevisionToken &&
      currentSnapRevToken &&
      expectedMeta.knownRevisionToken !== currentSnapRevToken
    ) {
      return;
    }

    if (!probe.ok || !probe.probeComplete) {
      setFreshnessStatusByProduct((prev) => ({
        ...prev,
        [targetPid]: {
          state: "incomplete_or_error",
          probeRequestId: expectedMeta.probeRequestId,
          productId: targetPid,
          knownRevisionToken: expectedMeta.knownRevisionToken,
          latestRevisionToken: probe.baselineRevisionToken || null,
          productStatus: probe.productStatus || null,
          hasChanged: null,
          probedAt: probe.probedAt || rawData.loadedAt || new Date().toISOString(),
          summary:
            probe.error ||
            "Freshness probe was incomplete; live change status could not be confirmed."
        }
      }));
      return;
    }

    if (probe.hasChanged === true) {
      setFreshnessStatusByProduct((prev) => ({
        ...prev,
        [targetPid]: {
          state: "drift_detected",
          probeRequestId: expectedMeta.probeRequestId,
          productId: targetPid,
          knownRevisionToken: expectedMeta.knownRevisionToken,
          latestRevisionToken: probe.baselineRevisionToken,
          latestProductUpdatedAt: probe.productUpdatedAt || null,
          productStatus: probe.productStatus || null,
          comparisonBasis: probe.comparisonBasis,
          hasChanged: true,
          probedAt: probe.probedAt || rawData.loadedAt || new Date().toISOString(),
          summary:
            "Live Shopify baseline changed since your current Bench load. Click 'Reload & Reconcile Baseline' to preserve your dirty drafts and revalidate approvals."
        }
      }));
      return;
    }

    if (probe.hasChanged === false) {
      setFreshnessStatusByProduct((prev) => ({
        ...prev,
        [targetPid]: {
          state: "up_to_date",
          probeRequestId: expectedMeta.probeRequestId,
          productId: targetPid,
          knownRevisionToken: expectedMeta.knownRevisionToken,
          latestRevisionToken: probe.baselineRevisionToken,
          latestProductUpdatedAt: probe.productUpdatedAt || null,
          productStatus: probe.productStatus || null,
          comparisonBasis: probe.comparisonBasis,
          hasChanged: false,
          probedAt: probe.probedAt || rawData.loadedAt || new Date().toISOString(),
          summary: `Verified up to date with Shopify (${probe.comparisonBasis}; token ${probe.baselineRevisionToken?.slice(0, 18) || "verified"}…).`
        }
      }));
      return;
    }

    setFreshnessStatusByProduct((prev) => ({
      ...prev,
      [targetPid]: {
        state: "reference_token_missing",
        probeRequestId: expectedMeta.probeRequestId,
        productId: targetPid,
        knownRevisionToken: expectedMeta.knownRevisionToken,
        latestRevisionToken: probe.baselineRevisionToken,
        latestProductUpdatedAt: probe.productUpdatedAt || null,
        productStatus: probe.productStatus || null,
        comparisonBasis: probe.comparisonBasis,
        hasChanged: null,
        probedAt: probe.probedAt || rawData.loadedAt || new Date().toISOString(),
        summary:
          "Live Shopify token read succeeded, but local baseline had no revision token (e.g., immediately after partial in-place update). Click 'Reload & Reconcile Baseline' to bind the fresh token."
      }
    }));
  }, [freshnessFetcher.state, freshnessFetcher.data]);

  const isMutatingOrSwitchingBusy = Boolean(
    isWriterBusy || isJsonImportBusy || isBaselineReloading || isSwitchingSelectedProduct
  );
  isScanBlockingBusyRef.current = isMutatingOrSwitchingBusy;

  // 9. Explicit AI Scan Request, Candidate Resolution & Held Alternatives Controller Hook
  const {
    isAiScanBusy,
    currentAiAlternativesMap,
    currentAiScanReport,
    currentScanProposalsMetaMap,
    stagedVisionCandidatesByProduct,
    stagedVisionCandidatesByProductRef,
    handleExplicitAiScanProduct,
    handleAcceptAiAlternative,
    handleDismissAiAlternative,
    handleDismissAiScanReport,
    deferredResolverContext
  } = useBenchV2AiScanController({
    activeProductId,
    activeProductIdRef,
    activeProductTitle,
    benchSessionIdRef,
    baselineByProductRef,
    currentBaselineRef,
    currentRefChoicesRecordRef,
    isCurrentRefChoicesBoundAndFreshRef,
    isAnyOperationBusyRef,
    isScanBlockingBusyRef,
    ensureStandardizedReferenceChoicesLoadedOrInFlightRef,
    isJsonImportBusy,
    proposedByProduct,
    proposedByProductRef,
    setProposedByProduct,
    approvalsByProduct,
    approvalsByProductRef,
    setApprovalsByProduct,
    keepOriginalByProduct,
    keepOriginalByProductRef,
    setKeepOriginalByProduct,
    setClientPrevalidationBanner,
    clearDecisionForDestination
  });

  const {
    currentBaseline,
    currentRefChoicesRecord,
    isCurrentRefChoicesBoundAndFresh,
    isRefChoicesBusy,
    canRetryRefChoicesForCurrentProduct,
    handleLoadStandardizedReferenceChoices,
    ensureStandardizedReferenceChoicesLoadedOrInFlight,
    dismissCurrentRefChoicesRecord
  } = useBenchV2StandardizedReferenceLoader({
    benchSessionId: benchSessionIdRef.current,
    activeProductId,
    activeProductTitle,
    isSwitchingSelectedProduct,
    rawCurrentBaseline,
    baselineByProductRef,
    stagedVisionCandidatesByProductRef,
    isWriterBusy: isWriterBusy || isJsonImportBusy,
    isAiScanBusy,
    isBaselineReloading,
    setClientPrevalidationBanner
  });

  currentBaselineRef.current = currentBaseline;
  currentRefChoicesRecordRef.current = currentRefChoicesRecord;
  isCurrentRefChoicesBoundAndFreshRef.current = isCurrentRefChoicesBoundAndFresh;
  isAiScanBusyRef.current = isAiScanBusy;
  isRefChoicesBusyRef.current = isRefChoicesBusy;
  ensureStandardizedReferenceChoicesLoadedOrInFlightRef.current =
    ensureStandardizedReferenceChoicesLoadedOrInFlight;

  const isAnyOperationBusy =
    isWriterBusy || isAiScanBusy || isRefChoicesBusy || isBaselineReloading;

  isAnyOperationBusyRef.current = isAnyOperationBusy;

  // 9C. Deferred Geology & Vision Reference Candidate Resolution Hook (Reactive)
  useBenchV2DeferredAiReferenceResolver({
    activeProductId,
    benchSessionIdRef,
    baselineByProductRef,
    proposedByProductRef,
    setProposedByProduct,
    approvalsByProductRef,
    keepOriginalByProductRef,
    isCurrentRefChoicesBoundAndFresh,
    currentRefChoicesRecord,
    currentBaseline,
    deferredResolverContext
  });

  const currentProposedMap = proposedByProduct[activeProductId] || EMPTY_PRODUCT_FIELD_MAP;
  const currentApprovalsMap = approvalsByProduct[activeProductId] || EMPTY_PRODUCT_FIELD_MAP;
  const currentKeepOriginalMap = keepOriginalByProduct[activeProductId] || EMPTY_PRODUCT_FIELD_MAP;

  const syncAiHardwareLengthApprovalForNextHardwareState = useCallback(
    (productId, nextProposedForProduct, nextKeepOriginalForProduct) => {
      if (!isExactProductGid(productId)) return;

      const safeNextProposed =
        nextProposedForProduct &&
        typeof nextProposedForProduct === "object" &&
        !Array.isArray(nextProposedForProduct)
          ? nextProposedForProduct
          : {};
      const safeNextKeepOrig =
        nextKeepOriginalForProduct &&
        typeof nextKeepOriginalForProduct === "object" &&
        !Array.isArray(nextKeepOriginalForProduct)
          ? nextKeepOriginalForProduct
          : {};

      const rawLengthEntry = safeNextProposed["custom.chain_cord_length_in"];
      const existingLengthApproval =
        approvalsByProductRef.current?.[productId]?.["custom.chain_cord_length_in"] || null;

      if (!existingLengthApproval || typeof existingLengthApproval !== "object") {
        return;
      }

      const isAiLengthEntry = Boolean(
        rawLengthEntry &&
          typeof rawLengthEntry === "object" &&
          !Array.isArray(rawLengthEntry) &&
          rawLengthEntry.origin === "AI"
      );
      const hasRecordedAiSignature = Boolean(
        existingLengthApproval.aiHardwareBasisSignature !== undefined &&
          existingLengthApproval.aiHardwareBasisSignature !== null
      );

      if (!isAiLengthEntry && !hasRecordedAiSignature) {
        return;
      }

      if (
        !isAiLengthEntry ||
        typeof existingLengthApproval.aiHardwareBasisSignature !== "string" ||
        existingLengthApproval.aiHardwareBasisSignature === ""
      ) {
        clearDecisionForDestination(
          setApprovalsByProduct,
          productId,
          "custom.chain_cord_length_in"
        );
        return;
      }

      const baselineSnap =
        currentBaselineRef.current && currentBaselineRef.current.productId === productId
          ? currentBaselineRef.current
          : baselineByProductRef.current?.[productId] || null;

      const supportEval = evaluateAiHardwareLengthSupport({
        productId,
        rawLengthPropEntry: rawLengthEntry,
        baselineSnapshot: baselineSnap,
        proposedMapForProduct: safeNextProposed,
        keepOriginalMapForProduct: safeNextKeepOrig
      });

      if (
        !supportEval.isAiHardwareDerived ||
        !supportEval.supported ||
        supportEval.effectiveHardwareSignature !== existingLengthApproval.aiHardwareBasisSignature
      ) {
        clearDecisionForDestination(
          setApprovalsByProduct,
          productId,
          "custom.chain_cord_length_in"
        );
      }
    },
    [clearDecisionForDestination]
  );

  const activeProductPieceName =
    (typeof currentBaseline?.currentMetafields?.["custom.piece_name"] === "string" &&
      currentBaseline.currentMetafields["custom.piece_name"].trim() !== ""
      ? currentBaseline.currentMetafields["custom.piece_name"].trim()
      : null) ||
    activeProductKnownEntry?.pieceName ||
    null;

  const activeProductHeadline =
    activeProductPieceName && activeProductPieceName !== activeProductTitle
      ? `${activeProductPieceName} — ${activeProductTitle}`
      : activeProductTitle;

  const activeProductMediaItems = React.useMemo(() => {
    if (!currentBaseline || currentBaseline.productId !== activeProductId) {
      return [];
    }
    const edges = currentBaseline.nativeTargets?.media?.edges;
    if (!Array.isArray(edges)) return [];
    const list = [];
    for (let i = 0; i < edges.length; i++) {
      const node = edges[i]?.node;
      const url = node?.preview?.image?.url;
      if (node && typeof url === "string" && url.trim() !== "") {
        list.push({
          id: node.id || `media_${i}`,
          url: url.trim(),
          alt: typeof node.alt === "string" ? node.alt : ""
        });
      }
    }
    return list;
  }, [currentBaseline, activeProductId]);

  const submitPickerQuery = (targetSearch, targetCursor) => {
    const params = new URLSearchParams();
    params.set("pickerOnly", "1");
    if (typeof targetSearch === "string" && targetSearch.trim() !== "") {
      params.set("q", targetSearch.trim());
    }
    if (typeof targetCursor === "string" && targetCursor.trim() !== "") {
      params.set("cursor", targetCursor.trim());
    }
    pickerFetcher.load(`/app/bench-v2?${params.toString()}`);
  };

  const handleSearchFormSubmit = (e) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    if (isAnyOperationBusy || isJsonImportBusy || isPickerLoading) return;
    const cleanQuery = searchInputText.trim();
    setCommittedSearchQuery(cleanQuery);
    setPickerCursorHistory([]);
    setCurrentPickerCursor(null);
    setIsProductPickerOpen(true);
    submitPickerQuery(cleanQuery, null);
  };

  const handleClearProductSearch = () => {
    if (isAnyOperationBusy || isJsonImportBusy || isPickerLoading) return;
    setSearchInputText("");
    setCommittedSearchQuery("");
    setPickerCursorHistory([]);
    setCurrentPickerCursor(null);
    submitPickerQuery("", null);
  };

  const handleNextProductPage = () => {
    if (isAnyOperationBusy || isJsonImportBusy || isPickerLoading) return;
    const nextCursor = pickerPageState?.pageInfo?.endCursor;
    if (!pickerPageState?.pageInfo?.hasNextPage || !nextCursor) return;

    setPickerCursorHistory((prev) => [...prev, currentPickerCursor]);
    setCurrentPickerCursor(nextCursor);
    submitPickerQuery(committedSearchQuery, nextCursor);
  };

  const handlePreviousProductPage = () => {
    if (
      isAnyOperationBusy ||
      isJsonImportBusy ||
      isPickerLoading ||
      pickerCursorHistory.length === 0
    ) {
      return;
    }
    const prevCursor = pickerCursorHistory[pickerCursorHistory.length - 1] ?? null;
    setPickerCursorHistory((prev) => prev.slice(0, -1));
    setCurrentPickerCursor(prevCursor);
    submitPickerQuery(committedSearchQuery, prevCursor);
  };

  const handleSelectProductGid = (nextProductGid) => {
    if (isWriterBusy || isAiScanBusy || isRefChoicesBusy || isJsonImportBusy) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: isWriterBusy
          ? "Cannot switch products while saving"
          : isAiScanBusy
            ? "Cannot switch products while AI Scan is running"
            : isJsonImportBusy
              ? "Cannot switch products while reading JSON draft packet"
              : "Cannot switch products while loading reference choices",
        reasons: [
          isWriterBusy
            ? "Wait for the current save request to finish before switching products."
            : isAiScanBusy
              ? "Wait for the current AI Scan to finish before switching products."
              : isJsonImportBusy
                ? "Wait for the current JSON draft import to finish before switching products."
                : "Wait for the current reference choices request to finish before switching products."
        ]
      });
      return;
    }

    if (!isExactProductGid(nextProductGid)) {
      return;
    }

    if (nextProductGid === activeProductId) {
      setIsProductPickerOpen(false);
      return;
    }

    setClientPrevalidationBanner(null);
    setIsProductPickerOpen(false);
    setIsJsonImportPanelOpen(false);
    if (nextProductGid !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID) {
      setAllowClonePolicyHeldFieldsFlag(false);
      pruneCloneExceptionApprovalsOnly();
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("productId", nextProductGid);
    if (committedSearchQuery) {
      nextParams.set("q", committedSearchQuery);
    } else {
      nextParams.delete("q");
    }
    if (currentPickerCursor) {
      nextParams.set("cursor", currentPickerCursor);
    } else {
      nextParams.delete("cursor");
    }
    setSearchParams(nextParams);
  };

  const handleReloadProduct = useCallback(() => {
    revalidator.revalidate();
  }, [revalidator]);

  const stageManualProposalForDestination = (
    destinationKey,
    rawNewValue,
    allowExplicitReplacement = false
  ) => {
    setClientPrevalidationBanner(null);
    const exactString = typeof rawNewValue === "string" ? rawNewValue : String(rawNewValue ?? "");
    const contract =
      resolveEffectiveFieldContract(destinationKey, effectiveClonePolicyContext) ||
      getFieldContractByDestination(destinationKey);
    const shouldBindExplicitReplacement = Boolean(
      allowExplicitReplacement === true &&
        contract?.namespace === "shopify" &&
        contract?.expectedType === "list.metaobject_reference" &&
        exactString.trim() !== ""
    );

    const manualProposalEntry = {
      value: exactString,
      source: "Manual",
      origin: "Manual",
      ...(shouldBindExplicitReplacement
        ? {
            allowExplicitReferenceListReplacement: true,
            explicitReplacementValue: exactString
          }
        : {}),
      updatedAt: new Date().toISOString()
    };

    const nextProdProposals = {
      ...(proposedByProductRef.current?.[activeProductId] || {}),
      [destinationKey]: manualProposalEntry
    };
    proposedByProductRef.current = {
      ...proposedByProductRef.current,
      [activeProductId]: nextProdProposals
    };

    setProposedByProduct((prev) => ({
      ...prev,
      [activeProductId]: {
        ...(prev[activeProductId] || {}),
        [destinationKey]: manualProposalEntry
      }
    }));

    clearDecisionForDestination(setApprovalsByProduct, activeProductId, destinationKey);
    clearDecisionForDestination(setKeepOriginalByProduct, activeProductId, destinationKey);

    if (destinationKey === "custom.chain_material") {
      const nextProdKeepOriginal = {
        ...(keepOriginalByProductRef.current?.[activeProductId] || {})
      };
      delete nextProdKeepOriginal[destinationKey];
      syncAiHardwareLengthApprovalForNextHardwareState(
        activeProductId,
        nextProdProposals,
        nextProdKeepOriginal
      );
    }
  };

  const handleManualProposalChange = (destinationKey, rawNewValue) => {
    stageManualProposalForDestination(destinationKey, rawNewValue, false);
  };

  const handleStageVerifiedFlowReferenceRemedy = (remedy, expectedRevisionKey) => {
    if (!remedy || typeof remedy !== "object") return;
    const latestSnap = currentBaselineRef.current;
    const latestRevKey = computeChannelFlowBaselineRevisionKey(latestSnap);
    if (
      isAnyOperationBusyRef.current ||
      isJsonImportBusy ||
      isSwitchingSelectedProductRef.current ||
      !isCurrentRefChoicesBoundAndFreshRef.current ||
      !latestSnap ||
      latestSnap.productId !== activeProductIdRef.current ||
      remedy.productId !== activeProductIdRef.current ||
      latestRevKey !== expectedRevisionKey
    ) {
      return;
    }

    const contract =
      resolveEffectiveFieldContract(
        remedy.destinationKey,
        effectiveClonePolicyContextRef.current
      ) || getFieldContractByDestination(remedy.destinationKey);
    if (
      !contract ||
      !contract.isWritableInBatch1 ||
      contract.namespace !== "shopify" ||
      contract.expectedType !== "list.metaobject_reference"
    ) {
      return;
    }

    const obs = buildBaselineObservation(
      latestSnap,
      remedy.destinationKey,
      effectiveClonePolicyContextRef.current
    );
    if (!obs?.evidenceAvailable) return;
    const storedCheck = inspectStoredReferenceListRawValue(obs.rawValue);
    if (!storedCheck.valid) return;

    let proposedArray = null;
    try {
      proposedArray = JSON.parse(remedy.proposedSerializedGidList);
    } catch {
      proposedArray = null;
    }
    if (!Array.isArray(proposedArray) || proposedArray.length === 0) return;
    if (!proposedArray.every((g) => typeof g === "string" && isExactMetaobjectGid(g))) return;

    const proposedSet = new Set(proposedArray);
    const omitsAnyStored = storedCheck.gids.some((g) => !proposedSet.has(g));
    if (omitsAnyStored) {
      return;
    }

    stageManualProposalForDestination(
      remedy.destinationKey,
      JSON.stringify(proposedArray),
      false
    );

    if (contract.drawerId) {
      setOpenDrawersById((prev) => ({
        ...prev,
        [contract.drawerId]: true
      }));
    }
  };

  const handleRemoveReferenceChoiceGid = (row, gidToRemove) => {
    if (!row || !row.contract) return;
    const { contract, baselineObservation: obs } = row;
    const destKey = contract.destinationKey;

    if (
      !contract.isWritableInBatch1 ||
      contract.namespace !== "shopify" ||
      contract.expectedType !== "list.metaobject_reference"
    ) {
      return;
    }

    if (isAnyOperationBusy || isJsonImportBusy) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: "Cannot edit reference list while an operation is busy",
        reasons: ["Wait for the current operation to finish before removing a reference choice."]
      });
      return;
    }

    if (!isExactMetaobjectGid(gidToRemove)) {
      return;
    }
    const cleanGidToRemove = gidToRemove.trim();

    const storedCheck = inspectStoredReferenceListRawValue(obs?.rawValue);
    if (!storedCheck.valid) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot remove reference choice on ${destKey}`,
        reasons: [
          storedCheck.error || "Stored baseline reference list could not be parsed safely."
        ]
      });
      return;
    }

    let activeGids = [];
    if (row.hasProposalKey) {
      const draftCheck = inspectActiveReferenceListDraft(row, {
        requireVerifiedMembers: false
      });

      if (!draftCheck.valid) {
        setClientPrevalidationBanner({
          tone: "error",
          title: `Cannot remove reference choice on ${destKey}: active draft is invalid`,
          reasons: [
            row.validation?.reason ||
              draftCheck.error ||
              "Fix the active draft or click Reset to Saved before removing an entry."
          ]
        });
        return;
      }
      activeGids = draftCheck.gids;
    } else {
      activeGids = storedCheck.gids;
    }

    if (!activeGids.includes(cleanGidToRemove)) {
      return;
    }

    if (activeGids.length <= 1) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: `Cannot remove the last remaining reference entry on ${destKey}`,
        reasons: [
          "Removing the last remaining reference entry is disabled because this app's current validation and writer do not support clearing a reference list to empty. Use Reset to Saved or Keep Original to abandon unsaved draft changes."
        ]
      });
      return;
    }

    const nextGids = activeGids.filter((g) => g !== cleanGidToRemove);
    if (nextGids.length === 0) {
      return;
    }

    const nextSerialized = JSON.stringify(nextGids);
    const nextSet = new Set(nextGids);
    const omitsAnyStoredGid = storedCheck.gids.some((g) => !nextSet.has(g));

    stageManualProposalForDestination(destKey, nextSerialized, omitsAnyStoredGid);
  };

  const handleSelectPresetOption = (row, selectedOptionValue) => {
    const destKey = row.contract.destinationKey;
    const obs = row.baselineObservation;

    if (
      row.contract.namespace !== "shopify" ||
      row.contract.expectedType !== "list.metaobject_reference"
    ) {
      const exactOptionStr =
        typeof selectedOptionValue === "string"
          ? selectedOptionValue
          : String(selectedOptionValue ?? "");
      const matchesStoredNonRefBaseline = Boolean(
        obs?.evidenceAvailable &&
          obs.presence === "present" &&
          typeof obs.rawValue === "string" &&
          obs.rawValue === exactOptionStr
      );

      if (matchesStoredNonRefBaseline) {
        if (!row.hasProposalKey) {
          setClientPrevalidationBanner({
            tone: "info",
            title: `Already saved on product (no change to approve): ${row.plainLabel || destKey}`,
            reasons: [
              `The selected value "${exactOptionStr}" is already saved on ${activeProductTitle} for ${destKey}. No new draft was staged.`
            ]
          });
          return;
        }
        setClientPrevalidationBanner(null);
        releaseRetainedFieldEditor(activeProductId, destKey);

        const nextProdProposals = {
          ...(proposedByProductRef.current?.[activeProductId] || {})
        };
        delete nextProdProposals[destKey];

        clearDecisionForDestination(setProposedByProduct, activeProductId, destKey);
        clearDecisionForDestination(setApprovalsByProduct, activeProductId, destKey);

        if (destKey === "custom.chain_material") {
          const currentKeepOrigForProd =
            keepOriginalByProductRef.current?.[activeProductId] || {};
          syncAiHardwareLengthApprovalForNextHardwareState(
            activeProductId,
            nextProdProposals,
            currentKeepOrigForProd
          );
        }
        return;
      }

      handleManualProposalChange(destKey, selectedOptionValue);
      return;
    }

    const storedCheck = inspectStoredReferenceListRawValue(obs?.rawValue);
    if (!storedCheck.valid) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot select reference choice on ${destKey}`,
        reasons: [
          storedCheck.error || "Stored baseline reference list could not be parsed safely."
        ]
      });
      return;
    }

    let selectedGids = [];
    try {
      const parsedOpt = JSON.parse(selectedOptionValue);
      if (Array.isArray(parsedOpt)) {
        selectedGids = parsedOpt.filter((g) => typeof g === "string" && isExactMetaobjectGid(g));
      }
    } catch {
      if (isExactMetaobjectGid(selectedOptionValue)) {
        selectedGids = [selectedOptionValue.trim()];
      }
    }

    if (selectedGids.length === 0) {
      return;
    }

    let baseGids = [];
    const rawPropEntry = currentProposedMap[destKey];
    const priorWasExplicitReplacement = Boolean(
      row.allowExplicitReferenceListReplacement === true ||
        hasExplicitReferenceReplacementFlag(rawPropEntry, destKey, row.proposedValue)
    );

    if (row.hasProposalKey) {
      const draftCheck = inspectActiveReferenceListDraft(row, {
        requireVerifiedMembers: true
      });

      if (!draftCheck.valid) {
        setClientPrevalidationBanner({
          tone: "error",
          title: `Cannot append reference choice on ${destKey}: active draft is invalid or empty`,
          reasons: [
            row.validation?.reason ||
              draftCheck.error ||
              "Fix the active draft or click Reset to Saved before selecting another option."
          ]
        });
        return;
      }

      baseGids = draftCheck.gids;
    } else {
      baseGids = storedCheck.gids;
    }

    const mergedGids = [];
    const pushUnique = (gid) => {
      if (isExactMetaobjectGid(gid) && !mergedGids.includes(gid)) {
        mergedGids.push(gid);
      }
    };

    baseGids.forEach(pushUnique);
    selectedGids.forEach(pushUnique);

    const nextSerialized = JSON.stringify(mergedGids);
    const mergedSet = new Set(mergedGids);
    const stillOmitsStoredGid = storedCheck.gids.some((g) => !mergedSet.has(g));

    const isIdenticalToStoredRefBaseline = Boolean(
      !stillOmitsStoredGid &&
        obs?.evidenceAvailable &&
        obs.presence === "present" &&
        storedCheck.gids.length === mergedGids.length &&
        storedCheck.gids.every((g, idx) => g === mergedGids[idx]) &&
        typeof obs.rawValue === "string" &&
        obs.rawValue === nextSerialized
    );

    if (isIdenticalToStoredRefBaseline) {
      if (!row.hasProposalKey) {
        setClientPrevalidationBanner({
          tone: "info",
          title: `Already saved on product (no change to approve): ${row.plainLabel || destKey}`,
          reasons: [
            `The selected reference choice is already saved in ${destKey} on ${activeProductTitle} (${row.readableSaved || nextSerialized}). No new draft was staged.`
          ]
        });
        return;
      }
      setClientPrevalidationBanner(null);
      releaseRetainedFieldEditor(activeProductId, destKey);
      clearDecisionForDestination(setProposedByProduct, activeProductId, destKey);
      clearDecisionForDestination(setApprovalsByProduct, activeProductId, destKey);
      return;
    }

    stageManualProposalForDestination(
      destKey,
      nextSerialized,
      Boolean(priorWasExplicitReplacement && stillOmitsStoredGid)
    );
  };

  const handleClearDraftProposal = (destinationKey) => {
    setClientPrevalidationBanner(null);
    releaseRetainedFieldEditor(activeProductId, destinationKey);

    const nextProdProposals = {
      ...(proposedByProductRef.current?.[activeProductId] || {})
    };
    delete nextProdProposals[destinationKey];

    const nextProdKeepOriginal = {
      ...(keepOriginalByProductRef.current?.[activeProductId] || {})
    };
    delete nextProdKeepOriginal[destinationKey];

    clearDecisionForDestination(setProposedByProduct, activeProductId, destinationKey);
    clearDecisionForDestination(setApprovalsByProduct, activeProductId, destinationKey);
    clearDecisionForDestination(setKeepOriginalByProduct, activeProductId, destinationKey);

    if (destinationKey === "custom.chain_material") {
      syncAiHardwareLengthApprovalForNextHardwareState(
        activeProductId,
        nextProdProposals,
        nextProdKeepOriginal
      );
    }
  };

  const handleToggleApproval = (destinationKey, currentlyApproved) => {
    setClientPrevalidationBanner(null);
    releaseRetainedFieldEditor(activeProductId, destinationKey);

    if (currentlyApproved) {
      clearDecisionForDestination(setApprovalsByProduct, activeProductId, destinationKey);
      return;
    }

    const latestProposedMap =
      proposedByProductRef.current?.[activeProductId] || currentProposedMap;
    const latestKeepOriginalMap =
      keepOriginalByProductRef.current?.[activeProductId] || currentKeepOriginalMap;

    const rawPropEntry = latestProposedMap[destinationKey];
    const exactProposedValue = getProposalValueString(rawPropEntry);
    const allowExplicitReplacement = hasExplicitReferenceReplacementFlag(
      rawPropEntry,
      destinationKey,
      exactProposedValue
    );

    const fidelity = checkExistingWriterStringFidelity(exactProposedValue);
    if (!fidelity.faithful) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot approve ${destinationKey} yet`,
        reasons: [fidelity.reason]
      });
      return;
    }

    const nextKeepOriginalMapForApproval = {
      ...latestKeepOriginalMap
    };
    delete nextKeepOriginalMapForApproval[destinationKey];

    const created = createExactValueApprovalRecord({
      productId: activeProductId,
      destinationKey,
      proposedValue: exactProposedValue,
      baselineSnapshot: currentBaseline,
      allowExplicitReferenceListReplacement: allowExplicitReplacement,
      rawProposalEntry: rawPropEntry,
      proposedMapForProduct: latestProposedMap,
      keepOriginalMapForProduct: nextKeepOriginalMapForApproval,
      policyContext: effectiveClonePolicyContext
    });

    if (!created.ok || !created.record) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot approve ${destinationKey}`,
        reasons: [created.error || "Proposal failed validation."]
      });
      return;
    }

    clearDecisionForDestination(setKeepOriginalByProduct, activeProductId, destinationKey);

    const nextApprovalsForProd = {
      ...(approvalsByProductRef.current?.[activeProductId] || {}),
      [destinationKey]: created.record
    };
    approvalsByProductRef.current = {
      ...approvalsByProductRef.current,
      [activeProductId]: nextApprovalsForProd
    };

    setApprovalsByProduct((prev) => ({
      ...prev,
      [activeProductId]: {
        ...(prev[activeProductId] || {}),
        [destinationKey]: created.record
      }
    }));
  };

  const handleToggleKeepOriginal = (destinationKey, currentlyKeepOriginal) => {
    setClientPrevalidationBanner(null);
    releaseRetainedFieldEditor(activeProductId, destinationKey);

    const latestProposedMap =
      proposedByProductRef.current?.[activeProductId] || currentProposedMap;
    const latestKeepOriginalMap =
      keepOriginalByProductRef.current?.[activeProductId] || currentKeepOriginalMap;

    if (currentlyKeepOriginal) {
      const nextProdKeepOriginal = { ...latestKeepOriginalMap };
      delete nextProdKeepOriginal[destinationKey];

      clearDecisionForDestination(setKeepOriginalByProduct, activeProductId, destinationKey);

      if (destinationKey === "custom.chain_material") {
        syncAiHardwareLengthApprovalForNextHardwareState(
          activeProductId,
          latestProposedMap,
          nextProdKeepOriginal
        );
      }
      return;
    }

    const hasProposalKey = Boolean(
      latestProposedMap &&
        typeof latestProposedMap === "object" &&
        Object.prototype.hasOwnProperty.call(latestProposedMap, destinationKey)
    );
    const exactStagedProposalValue = hasProposalKey
      ? getProposalValueString(latestProposedMap[destinationKey])
      : "";

    let rejectedTargetValue = exactStagedProposalValue;

    if (!hasProposalKey) {
      const contract =
        resolveEffectiveFieldContract(destinationKey, effectiveClonePolicyContext) ||
        getFieldContractByDestination(destinationKey);
      const baselineObs = buildBaselineObservation(
        currentBaseline,
        destinationKey,
        effectiveClonePolicyContext
      );
      const verifiedInLastSave = Boolean(
        lastSaveReport &&
          lastSaveReport.productId === activeProductId &&
          Array.isArray(lastSaveReport.verifiedDestinations) &&
          lastSaveReport.verifiedDestinations.includes(destinationKey)
      );
      const actionableScanMeta = evaluateActionableScanProposalMeta({
        contract,
        baselineObservation: baselineObs,
        hasProposalKey: false,
        proposedValue: "",
        scanProposalMeta: currentScanProposalsMetaMap[destinationKey] || null,
        verifiedInLastSave,
        currentBaseline,
        activeProductId,
        policyContext: effectiveClonePolicyContext
      });
      if (actionableScanMeta && typeof actionableScanMeta.candidateValue === "string") {
        rejectedTargetValue = actionableScanMeta.candidateValue.trim();
      }
    }

    const created = createKeepOriginalRecord({
      productId: activeProductId,
      destinationKey,
      rejectedProposedValue: rejectedTargetValue,
      baselineSnapshot: currentBaseline,
      policyContext: effectiveClonePolicyContext
    });

    if (!created.ok || !created.record) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot mark Keep Original for ${destinationKey}`,
        reasons: [created.error || "Cannot bind Keep Original record."]
      });
      return;
    }

    clearDecisionForDestination(setApprovalsByProduct, activeProductId, destinationKey);

    const nextProdKeepOriginal = {
      ...latestKeepOriginalMap,
      [destinationKey]: created.record
    };
    keepOriginalByProductRef.current = {
      ...keepOriginalByProductRef.current,
      [activeProductId]: nextProdKeepOriginal
    };

    setKeepOriginalByProduct((prev) => ({
      ...prev,
      [activeProductId]: {
        ...(prev[activeProductId] || {}),
        [destinationKey]: created.record
      }
    }));

    if (destinationKey === "custom.chain_material") {
      syncAiHardwareLengthApprovalForNextHardwareState(
        activeProductId,
        latestProposedMap,
        nextProdKeepOriginal
      );
    }
  };

  const stableAiAlternativesMapForEval =
    currentAiAlternativesMap &&
    typeof currentAiAlternativesMap === "object" &&
    !Array.isArray(currentAiAlternativesMap) &&
    (Object.getPrototypeOf(currentAiAlternativesMap) === Object.prototype ||
      Object.getPrototypeOf(currentAiAlternativesMap) === null) &&
    Object.keys(currentAiAlternativesMap).length === 0
      ? EMPTY_PRODUCT_FIELD_MAP
      : currentAiAlternativesMap;
  const stableScanProposalsMetaMapForEval =
    currentScanProposalsMetaMap &&
    typeof currentScanProposalsMetaMap === "object" &&
    !Array.isArray(currentScanProposalsMetaMap) &&
    (Object.getPrototypeOf(currentScanProposalsMetaMap) === Object.prototype ||
      Object.getPrototypeOf(currentScanProposalsMetaMap) === null) &&
    Object.keys(currentScanProposalsMetaMap).length === 0
      ? EMPTY_PRODUCT_FIELD_MAP
      : currentScanProposalsMetaMap;

  // Semantic Bench V2 evaluation memoized on meaningful data/policy inputs only
  // (independent of activeFilter, showHardwareFields, retained editors, and drawer-open state).
  const benchEvaluation = React.useMemo(
    () =>
      evaluateBenchV2Drawers({
        activeProductId,
        currentBaseline,
        currentProposedMap,
        currentAiAlternativesMap: stableAiAlternativesMapForEval,
        currentApprovalsMap,
        currentKeepOriginalMap,
        currentScanProposalsMetaMap: stableScanProposalsMetaMapForEval,
        lastSaveReport,
        isRefChoicesBusy,
        isCurrentRefChoicesBoundAndFresh,
        policyContext: effectiveClonePolicyContext
      }),
    [
      activeProductId,
      currentBaseline,
      currentProposedMap,
      stableAiAlternativesMapForEval,
      currentApprovalsMap,
      currentKeepOriginalMap,
      stableScanProposalsMetaMapForEval,
      lastSaveReport,
      isRefChoicesBusy,
      isCurrentRefChoicesBoundAndFresh,
      effectiveClonePolicyContext
    ]
  );

  // Presentation-only projection over the shared `benchEvaluation` for render.
  const {
    activeSaveReportForCurrentProduct,
    evaluatedDrawerGroups,
    visibleDrawerGroups,
    allEvaluatedRows,
    totalVisibleFilteredRowCount,
    stagedProposalRows,
    validApprovedRows,
    keepOriginalRows,
    heldAiAlternativesCount,
    overallNeedsReviewCount,
    hardwareNeedsReviewCount,
    missingApplicableCount,
    unresolvedApplicabilityCount,
    activeMissingApplicableCount,
    activeUnresolvedApplicabilityCount,
    hiddenHardwareRowCount
  } = React.useMemo(
    () =>
      projectBenchV2DrawerVisibility({
        evaluation: benchEvaluation,
        activeFilter,
        showHardwareFields,
        retainedFieldEditorsByProduct
      }),
    [
      benchEvaluation,
      activeFilter,
      showHardwareFields,
      retainedFieldEditorsByProduct
    ]
  );

  // Event-driven auxiliary callback for Filter Fields select:
  // `setActiveFilter` retains sole filter state ownership; this callback ONLY projects
  // the existing `benchEvaluation` for `nextFilter` and opens matching nonempty drawers
  // when the user actually changes to a non-"All" filter, preserving manual drawer state.
  const handleSelectFilterAndOpenNextDrawer = useCallback(
    (nextFilter) => {
      if (
        typeof nextFilter !== "string" ||
        nextFilter === "" ||
        nextFilter === "All" ||
        nextFilter === activeFilter
      ) {
        return;
      }

      const nextProjection = projectBenchV2DrawerVisibility({
        evaluation: benchEvaluation,
        activeFilter: nextFilter,
        showHardwareFields,
        retainedFieldEditorsByProduct
      });

      const matchingDrawerGroups = Array.isArray(nextProjection?.visibleDrawerGroups)
        ? nextProjection.visibleDrawerGroups
        : [];
      if (matchingDrawerGroups.length === 0) {
        return;
      }

      setOpenDrawersById((prev) => {
        let changed = false;
        const next = { ...prev };
        for (let i = 0; i < matchingDrawerGroups.length; i += 1) {
          const grp = matchingDrawerGroups[i];
          if (
            grp &&
            typeof grp.drawerId === "string" &&
            Array.isArray(grp.visibleRows) &&
            grp.visibleRows.length > 0 &&
            !next[grp.drawerId]
          ) {
            next[grp.drawerId] = true;
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    },
    [
      activeFilter,
      benchEvaluation,
      showHardwareFields,
      retainedFieldEditorsByProduct
    ]
  );

  const hasBaselineErrors = Boolean(
    loaderData?.selectionError ||
      pickerPageState?.error ||
      loaderData?.loadError ||
      (Array.isArray(currentBaseline?.errors) && currentBaseline.errors.length > 0) ||
      currentBaseline?.metafieldsReadComplete !== true ||
      currentBaseline?.defsReadComplete !== true
  );

  const currentImportPreconditions = captureImportPreconditions();

  // ==========================================================================
  // SIDEKICK LIVE BENCH SNAPSHOT BUILDER & SINGLE-FLIGHT PUBLISHER
  // ==========================================================================
  const { telemetrySyncStatus, handleSyncForSidekick } = useBenchV2LiveTelemetryPublisher({
    benchSessionId: benchSessionIdRef.current,
    isSwitchingSelectedProduct: isForegroundProductSwitchLoading,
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
    isWriterBusy: isWriterBusy || isJsonImportBusy,
    isAiScanBusy,
    isRefChoicesBusy,
    isBaselineReloading,
    isPickerLoading,
    hasBaselineErrors,
    selectionError: loaderData?.selectionError || null,
    loadError: loaderData?.loadError || null,
    clientPrevalidationBanner,
    plainDrawerTitles: PLAIN_DRAWER_TITLES,
    policyContext: effectiveClonePolicyContext,
    allowClonePolicyHeldFields: effectiveAllowClonePolicyHeldFields,
    showHardwareFields,
    overallNeedsReviewCount,
    hardwareNeedsReviewCount,
    missingApplicableCount,
    unresolvedApplicabilityCount,
    activeMissingApplicableCount,
    activeUnresolvedApplicabilityCount,
    hiddenHardwareRowCount,
    currentJsonImportReport,
    currentBaselineContextSignature: currentImportPreconditions.expectedContextSigAtStart,
    currentImportPolicySignature: currentImportPreconditions.expectedPolicySigAtStart
  });

  // ==========================================================================
  // SETTLED POST-SCAN (F4) & DEBOUNCED WORKING-STATE AUTO-REPORT COORDINATOR
  // ==========================================================================
  useBenchV2SettledTelemetryCoordinator({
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
  });

  const pickerItems = Array.isArray(pickerPageState?.items) ? pickerPageState.items : [];
  const isSelectedProductInCurrentPickerPage = pickerItems.some(
    (item) => item.id === activeProductId
  );

  const prevPageDisabled =
    isAnyOperationBusy || isJsonImportBusy || isPickerLoading || pickerCursorHistory.length === 0;
  const nextPageDisabled =
    isAnyOperationBusy ||
    isJsonImportBusy ||
    isPickerLoading ||
    !pickerPageState?.pageInfo?.hasNextPage ||
    !pickerPageState?.pageInfo?.endCursor;

  const currentFlowBaselineRevisionKey = React.useMemo(
    () => computeChannelFlowBaselineRevisionKey(currentBaseline),
    [currentBaseline]
  );

  const handleToggleCloneTestMode = useCallback(
    (checked) => {
      const nextEnabled = Boolean(checked);
      setIsCloneTestModeEnabled(nextEnabled);
      if (!nextEnabled) {
        setAllowClonePolicyHeldFieldsFlag(false);
        pruneCloneExceptionApprovalsOnly();
      }
    },
    [pruneCloneExceptionApprovalsOnly]
  );

  const handleToggleAllowClonePolicyHeldFields = useCallback(
    (checked) => {
      const nextAllow = Boolean(
        checked &&
          activeProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
      );
      setAllowClonePolicyHeldFieldsFlag(nextAllow);
      if (!nextAllow) {
        pruneCloneExceptionApprovalsOnly();
      }
    },
    [activeProductId, pruneCloneExceptionApprovalsOnly]
  );

  const handleDismissReconciliationNotice = useCallback(() => {
    setReconciliationNoticeByProduct((prev) => {
      const next = { ...prev };
      delete next[activeProductId];
      return next;
    });
  }, [activeProductId]);

  const currentFreshnessStatus = freshnessStatusByProduct[activeProductId] || null;
  const currentReconciliationNotice = reconciliationNoticeByProduct[activeProductId] || null;

  return (
    <BenchV2WorkspaceView
      activeProductId={activeProductId}
      activeProductTitle={activeProductTitle}
      activeProductPieceName={activeProductPieceName}
      activeProductHeadline={activeProductHeadline}
      activeProductMediaItems={activeProductMediaItems}
      benchSessionId={benchSessionIdRef.current}
      currentBaseline={currentBaseline}
      currentFlowBaselineRevisionKey={currentFlowBaselineRevisionKey}
      serverChannelFlowTelemetryMeta={loaderData?.channelFlowTelemetryMeta || null}
      stagedProposalRowsCount={stagedProposalRows.length}
      validApprovedRowsCount={validApprovedRows.length}
      keepOriginalRowsCount={keepOriginalRows.length}
      heldAiAlternativesCount={heldAiAlternativesCount}
      totalVisibleFilteredRowCount={totalVisibleFilteredRowCount}
      allEvaluatedRowsCount={allEvaluatedRows.length}
      visibleDrawerGroups={visibleDrawerGroups}
      openDrawersById={openDrawersById}
      activeFilter={activeFilter}
      setActiveFilter={setActiveFilter}
      isAnyOperationBusy={isAnyOperationBusy}
      isMutatingOrSwitchingBusy={isMutatingOrSwitchingBusy}
      isForegroundProductSwitchLoading={isForegroundProductSwitchLoading}
      isAiScanBusy={isAiScanBusy}
      isWriterBusy={isWriterBusy}
      isBaselineReloading={isBaselineReloading}
      isPickerLoading={isPickerLoading}
      isRefChoicesBusy={isRefChoicesBusy}
      isJsonImportBusy={isJsonImportBusy}
      isFreshnessProbeBusy={isFreshnessProbeBusy}
      canRetryRefChoicesForCurrentProduct={canRetryRefChoicesForCurrentProduct}
      isCurrentRefChoicesBoundAndFresh={isCurrentRefChoicesBoundAndFresh}
      currentRefChoicesRecord={currentRefChoicesRecord}
      dismissCurrentRefChoicesRecord={dismissCurrentRefChoicesRecord}
      searchInputText={searchInputText}
      setSearchInputText={setSearchInputText}
      committedSearchQuery={committedSearchQuery}
      isProductPickerOpen={isProductPickerOpen}
      setIsProductPickerOpen={setIsProductPickerOpen}
      pickerItems={pickerItems}
      pickerCursorHistoryLength={pickerCursorHistory.length}
      isSelectedProductInCurrentPickerPage={isSelectedProductInCurrentPickerPage}
      prevPageDisabled={prevPageDisabled}
      nextPageDisabled={nextPageDisabled}
      proposedByProduct={proposedByProduct}
      approvalsByProduct={approvalsByProduct}
      currentProposedMap={currentProposedMap}
      currentApprovalsMap={currentApprovalsMap}
      telemetrySyncStatus={telemetrySyncStatus}
      handleSyncForSidekick={handleSyncForSidekick}
      hasBaselineErrors={hasBaselineErrors}
      selectionError={loaderData?.selectionError || null}
      pickerPageError={pickerPageState?.error || null}
      loadError={loaderData?.loadError || null}
      currentAiScanReport={currentAiScanReport}
      handleDismissAiScanReport={handleDismissAiScanReport}
      clientPrevalidationBanner={clientPrevalidationBanner}
      setClientPrevalidationBanner={setClientPrevalidationBanner}
      lastSaveReport={lastSaveReport}
      setLastSaveReport={setLastSaveReport}
      activeSaveReportForCurrentProduct={activeSaveReportForCurrentProduct}
      isJsonImportPanelOpen={isJsonImportPanelOpen}
      setIsJsonImportPanelOpen={setIsJsonImportPanelOpen}
      jsonImportPasteText={jsonImportPasteText}
      setJsonImportPasteText={setJsonImportPasteText}
      currentJsonImportReport={currentJsonImportReport}
      handleJsonDraftFileSelect={handleJsonDraftFileSelect}
      handleApplyPastedJsonDraftPacket={handleApplyPastedJsonDraftPacket}
      handleClearJsonImportPasteText={handleClearJsonImportPasteText}
      handleDismissJsonImportReport={handleDismissJsonImportReport}
      isCloneTestModeEnabled={isCloneTestModeEnabled}
      onToggleCloneTestMode={handleToggleCloneTestMode}
      allowClonePolicyHeldFieldsFlag={allowClonePolicyHeldFieldsFlag}
      onToggleAllowClonePolicyHeldFields={handleToggleAllowClonePolicyHeldFields}
      allowCloneTestTitleUpdate={allowCloneTestTitleUpdate}
      setAllowCloneTestTitleUpdate={setAllowCloneTestTitleUpdate}
      cloneTestJobIdInput={cloneTestJobIdInput}
      setCloneTestJobIdInput={setCloneTestJobIdInput}
      cloneTestAllowedDestinationsInput={cloneTestAllowedDestinationsInput}
      setCloneTestAllowedDestinationsInput={setCloneTestAllowedDestinationsInput}
      cloneTestAllowedDestinationsValidation={cloneTestAllowedDestinationsValidation}
      parsedActiveCloneTestContext={parsedActiveCloneTestContext}
      effectiveClonePolicyContext={effectiveClonePolicyContext}
      effectiveAllowClonePolicyHeldFields={effectiveAllowClonePolicyHeldFields}
      currentFreshnessStatus={currentFreshnessStatus}
      handleCheckProductFreshness={handleCheckProductFreshness}
      currentReconciliationNotice={currentReconciliationNotice}
      onDismissReconciliationNotice={handleDismissReconciliationNotice}
      handleExplicitNoWritePreflightApprovedChanges={
        handleExplicitNoWritePreflightApprovedChanges
      }
      inspectSaveCancellationBounds={inspectSaveCancellationBounds}
      handleExplicitAiScanProduct={handleExplicitAiScanProduct}
      handleLoadStandardizedReferenceChoices={handleLoadStandardizedReferenceChoices}
      handleReloadProduct={handleReloadProduct}
      handleExplicitSaveApprovedChanges={handleExplicitSaveApprovedChanges}
      handleSearchFormSubmit={handleSearchFormSubmit}
      handleClearProductSearch={handleClearProductSearch}
      handlePreviousProductPage={handlePreviousProductPage}
      handleNextProductPage={handleNextProductPage}
      handleSelectProductGid={handleSelectProductGid}
      handleSetAllDrawers={handleSetAllDrawers}
      handleToggleDrawer={handleToggleDrawer}
      handleStageVerifiedFlowReferenceRemedy={handleStageVerifiedFlowReferenceRemedy}
      handleFieldEditorFocus={handleFieldEditorFocus}
      handleFieldEditorBlur={handleFieldEditorBlur}
      handleSelectPresetOption={handleSelectPresetOption}
      handleRemoveReferenceChoiceGid={handleRemoveReferenceChoiceGid}
      handleManualProposalChange={handleManualProposalChange}
      handleClearDraftProposal={handleClearDraftProposal}
      handleAcceptAiAlternative={handleAcceptAiAlternative}
      handleDismissAiAlternative={handleDismissAiAlternative}
      handleToggleApproval={handleToggleApproval}
      handleToggleKeepOriginal={handleToggleKeepOriginal}
      showHardwareFields={showHardwareFields}
      onToggleShowHardwareFields={handleToggleShowHardwareFields}
      overallNeedsReviewCount={overallNeedsReviewCount}
      hardwareNeedsReviewCount={hardwareNeedsReviewCount}
      missingApplicableCount={activeMissingApplicableCount}
      unresolvedApplicabilityCount={activeUnresolvedApplicabilityCount}
      hiddenHardwareRowCount={hiddenHardwareRowCount}
      onSelectFilterAndOpenNextDrawer={handleSelectFilterAndOpenNextDrawer}
    />
  );
}