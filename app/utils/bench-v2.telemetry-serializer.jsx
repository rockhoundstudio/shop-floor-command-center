// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 PURE LIVE TELEMETRY SNAPSHOT SERIALIZER
// File: app/utils/bench-v2.telemetry-serializer.jsx
//
// Pure browser-safe snapshot assembly module extracted from
// app/utils/bench-v2.telemetry-sync.jsx:
// - Zero React hooks/refs/schedulers/DOM/storage/fetch/POST/clock/randomness.
// - Zero server/DB/network imports, zero import back to telemetry-sync or root/UI.
// - Assembles live_bench_state snapshots strictly from ALL evaluated rows
//   (never visibleRows or hardware-filtered subsets) with active missing-applicable
//   and unresolved-applicability review parity for Sidekick organized views,
//   plus bounded packet/session/context-bound post-render JSON import observation.
// ==========================================================================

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
  resolveBenchV2ActiveInputReviewState
} from "./bench-v2.review-visibility.jsx";
import {
  evaluateActionableScanProposalMeta,
  isRowConfirmedCategoryIneligible,
  doesBenchV2RowNeedReview,
  deduplicateRowsByCanonicalIdentity
} from "./bench-v2.field-filters.jsx";
import {
  REGISTRY_BY_OWNER_IDENTITY,
  FIELD_CATALOG
} from "./meta-injector.constants.jsx";

export const TELEMETRY_LIVE_BENCH_MODE = "live_bench_state";

const CATALOG_META_BY_OWNER_IDENTITY = Object.freeze(
  (Array.isArray(FIELD_CATALOG) ? FIELD_CATALOG : []).reduce((acc, entry) => {
    if (entry && entry.registryOwner && entry.registryIdentity) {
      acc[`${entry.registryOwner}:${entry.registryIdentity}`] = entry;
    }
    return acc;
  }, {})
);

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

export function resolveTelemetryClonePolicyContext({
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

function resolveFiniteNonNegativeCount(rawCount, fallbackCount) {
  if (typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount >= 0) {
    return rawCount;
  }
  return fallbackCount;
}

// Evaluates bounded packet/session/context-linked JSON import observation by
// comparing the frozen importer receipt's typed `stagedEntries` against the
// actual post-render serialized `fieldsByKey` and trusted context signatures.
// Never emits raw proposal text values into diagnosticsStats, never claims
// approval or Shopify Save, and never equates missing context with a match.
function buildLastJsonImportObservation({
  currentJsonImportReport,
  activeProductId,
  benchSessionId,
  currentBaselineContextSignature,
  currentImportPolicySignature,
  fieldsByKey
}) {
  if (
    !currentJsonImportReport ||
    typeof currentJsonImportReport !== "object" ||
    Array.isArray(currentJsonImportReport)
  ) {
    return null;
  }

  const reportOk = currentJsonImportReport.ok === true;
  const reportPacketId =
    typeof currentJsonImportReport.packetId === "string" &&
    currentJsonImportReport.packetId.trim() !== ""
      ? currentJsonImportReport.packetId.trim()
      : null;
  const reportProductId =
    typeof currentJsonImportReport.productId === "string" &&
    currentJsonImportReport.productId.trim() !== ""
      ? currentJsonImportReport.productId.trim()
      : null;
  const reportSessionId =
    typeof currentJsonImportReport.benchSessionId === "string" &&
    currentJsonImportReport.benchSessionId.trim() !== ""
      ? currentJsonImportReport.benchSessionId.trim()
      : null;
  const reportSourceName =
    typeof currentJsonImportReport.sourceName === "string" &&
    currentJsonImportReport.sourceName.trim() !== ""
      ? currentJsonImportReport.sourceName.trim().slice(0, 120)
      : null;
  const reportCompletedAt =
    typeof currentJsonImportReport.completedAt === "string" &&
    currentJsonImportReport.completedAt.trim() !== ""
      ? currentJsonImportReport.completedAt.trim()
      : null;
  const reportStagedCount =
    typeof currentJsonImportReport.stagedCount === "number" &&
    Number.isFinite(currentJsonImportReport.stagedCount) &&
    currentJsonImportReport.stagedCount >= 0
      ? currentJsonImportReport.stagedCount
      : 0;
  const reportStagedDestinations = Array.isArray(
    currentJsonImportReport.stagedDestinations
  )
    ? currentJsonImportReport.stagedDestinations.filter(
        (d) => typeof d === "string" && d.trim() !== ""
      )
    : [];

  const liveSessionId =
    typeof benchSessionId === "string" && benchSessionId.trim() !== ""
      ? benchSessionId.trim()
      : null;

  const mismatchReasons = [];
  const pushReason = (code) => {
    if (!mismatchReasons.includes(code)) {
      mismatchReasons.push(code);
    }
  };

  const productMatches = Boolean(reportProductId && reportProductId === activeProductId);
  const sessionMatches = Boolean(
    reportSessionId && liveSessionId && reportSessionId === liveSessionId
  );

  if (!reportProductId) {
    pushReason("missing_report_product_id");
  } else if (!productMatches) {
    pushReason("product_mismatch");
  }

  if (!reportSessionId || !liveSessionId) {
    pushReason("missing_bench_session_id");
  } else if (!sessionMatches) {
    pushReason("session_mismatch");
  }

  // Do not compare another product's or session's entries against this snapshot,
  // and do not silently discard mismatches in a way that implies success.
  if (!productMatches || !sessionMatches) {
    const isHardMismatch =
      (reportProductId && !productMatches) ||
      (reportSessionId && liveSessionId && !sessionMatches);
    return {
      ok: reportOk,
      packetId: reportPacketId,
      productId: reportProductId,
      benchSessionId: reportSessionId,
      sourceName: reportSourceName,
      completedAt: reportCompletedAt,
      stagedCount: reportStagedCount,
      stagedDestinations: reportStagedDestinations,
      observationStatus: isHardMismatch ? "conflicted" : "unknown",
      matchedCount: 0,
      conflictedCount: 0,
      unknownCount: 0,
      mismatchReasons,
      approvedByImport: false,
      savedByImport: false
    };
  }

  if (!reportOk) {
    return {
      ok: false,
      packetId: reportPacketId,
      productId: reportProductId,
      benchSessionId: reportSessionId,
      sourceName: reportSourceName,
      completedAt: reportCompletedAt,
      stagedCount: 0,
      stagedDestinations: [],
      observationStatus: "rejected_not_staged",
      matchedCount: 0,
      conflictedCount: 0,
      unknownCount: 0,
      approvedByImport: false,
      savedByImport: false
    };
  }

  const reportBaselineSig =
    typeof currentJsonImportReport.baselineContextSignature === "string" &&
    currentJsonImportReport.baselineContextSignature.trim() !== ""
      ? currentJsonImportReport.baselineContextSignature.trim()
      : null;
  const reportPolicySig =
    typeof currentJsonImportReport.policySignature === "string" &&
    currentJsonImportReport.policySignature.trim() !== ""
      ? currentJsonImportReport.policySignature.trim()
      : null;
  const liveBaselineSig =
    typeof currentBaselineContextSignature === "string" &&
    currentBaselineContextSignature.trim() !== ""
      ? currentBaselineContextSignature.trim()
      : null;
  const livePolicySig =
    typeof currentImportPolicySignature === "string" &&
    currentImportPolicySignature.trim() !== ""
      ? currentImportPolicySignature.trim()
      : null;

  let hasContextConflict = false;
  let hasContextUnknown = false;

  if (!reportBaselineSig || !liveBaselineSig) {
    hasContextUnknown = true;
    pushReason("missing_baseline_context_signature");
  } else if (reportBaselineSig !== liveBaselineSig) {
    hasContextConflict = true;
    pushReason("baseline_context_drift");
  }

  if (!reportPolicySig || !livePolicySig) {
    hasContextUnknown = true;
    pushReason("missing_policy_context_signature");
  } else if (reportPolicySig !== livePolicySig) {
    hasContextConflict = true;
    pushReason("policy_context_drift");
  }

  const stagedEntries = Array.isArray(currentJsonImportReport.stagedEntries)
    ? currentJsonImportReport.stagedEntries
    : null;

  if (
    !stagedEntries ||
    stagedEntries.length === 0 ||
    stagedEntries.length !== reportStagedCount
  ) {
    pushReason("missing_or_mismatched_staged_entries");
    return {
      ok: true,
      packetId: reportPacketId,
      productId: reportProductId,
      benchSessionId: reportSessionId,
      sourceName: reportSourceName,
      completedAt: reportCompletedAt,
      stagedCount: reportStagedCount,
      stagedDestinations: reportStagedDestinations,
      observationStatus: hasContextConflict ? "conflicted" : "unknown",
      matchedCount: 0,
      conflictedCount: 0,
      unknownCount: reportStagedCount,
      mismatchReasons,
      approvedByImport: false,
      savedByImport: false
    };
  }

  const matchedDestinations = [];
  const conflictedDestinations = [];
  const unknownDestinations = [];

  for (let i = 0; i < stagedEntries.length; i += 1) {
    const entry = stagedEntries[i];
    const destKey =
      typeof entry?.destinationKey === "string" && entry.destinationKey.trim() !== ""
        ? entry.destinationKey.trim()
        : null;
    if (!destKey) {
      pushReason("invalid_staged_entry_destination");
      unknownDestinations.push(`index_${i}`);
      continue;
    }

    const fieldEntry = fieldsByKey[destKey] || null;
    if (!fieldEntry) {
      pushReason("destination_missing_from_snapshot");
      unknownDestinations.push(destKey);
      continue;
    }

    const expectedOwner =
      typeof entry.owner === "string" && entry.owner.trim() !== ""
        ? entry.owner.trim()
        : null;
    const actualOwner =
      typeof fieldEntry.registryOwner === "string"
        ? fieldEntry.registryOwner
        : null;

    if (!expectedOwner || !actualOwner) {
      pushReason("missing_owner_evidence");
      unknownDestinations.push(destKey);
      continue;
    }
    if (expectedOwner !== actualOwner) {
      pushReason("owner_mismatch");
      conflictedDestinations.push(destKey);
      continue;
    }

    const isVariantBound =
      expectedOwner === "PRODUCTVARIANT" ||
      (expectedOwner === "INVENTORYITEM" && destKey === "native_shipping_weight");
    const expectedVariantId =
      typeof entry.variantId === "string" && entry.variantId.trim() !== ""
        ? entry.variantId.trim()
        : null;
    const actualVariantId =
      typeof fieldEntry.variantId === "string" && fieldEntry.variantId.trim() !== ""
        ? fieldEntry.variantId.trim()
        : typeof fieldEntry.rawStoredBaseline?.variantId === "string" &&
            fieldEntry.rawStoredBaseline.variantId.trim() !== ""
          ? fieldEntry.rawStoredBaseline.variantId.trim()
          : null;

    if (isVariantBound || expectedVariantId !== null) {
      if (!expectedVariantId || !actualVariantId) {
        pushReason("missing_variant_owner_evidence");
        unknownDestinations.push(destKey);
        continue;
      }
      if (expectedVariantId !== actualVariantId) {
        pushReason("variant_owner_mismatch");
        conflictedDestinations.push(destKey);
        continue;
      }
    }

    const working = fieldEntry.workingState || {};
    const expectedVal = entry.expectedProposedValue;
    if (typeof expectedVal !== "string") {
      pushReason("missing_expected_proposed_value");
      unknownDestinations.push(destKey);
      continue;
    }

    if (working.isKeepOriginal === true) {
      pushReason("overridden_by_keep_original");
      conflictedDestinations.push(destKey);
      continue;
    }

    if (working.proposalExists !== true || working.proposedValue !== expectedVal) {
      pushReason("proposal_cleared_or_modified");
      conflictedDestinations.push(destKey);
      continue;
    }

    matchedDestinations.push(destKey);
  }

  let observationStatus = "matched";
  if (hasContextConflict || conflictedDestinations.length > 0) {
    observationStatus = "conflicted";
  } else if (
    hasContextUnknown ||
    unknownDestinations.length > 0 ||
    matchedDestinations.length !== stagedEntries.length
  ) {
    observationStatus = "unknown";
  }

  return {
    ok: true,
    packetId: reportPacketId,
    productId: reportProductId,
    benchSessionId: reportSessionId,
    sourceName: reportSourceName,
    completedAt: reportCompletedAt,
    stagedCount: reportStagedCount,
    stagedDestinations: reportStagedDestinations,
    observationStatus,
    matchedCount: matchedDestinations.length,
    conflictedCount: conflictedDestinations.length,
    unknownCount: unknownDestinations.length,
    ...(conflictedDestinations.length > 0 ? { conflictedDestinations } : {}),
    ...(unknownDestinations.length > 0 ? { unknownDestinations } : {}),
    ...(mismatchReasons.length > 0 ? { mismatchReasons } : {}),
    approvedByImport: false,
    savedByImport: false
  };
}

// Validates a standalone canonical row that was present in `allEvaluatedRows`
// but not encountered in `evaluatedDrawerGroups`, using the exact same
// serializer-validated inputs rather than trusting cached row booleans.
function resolveValidatedActiveInputStateForStandaloneRow({
  row,
  activeProductId,
  currentBaseline,
  hasMatchedBaseline,
  effectivePolicyContext,
  activeSaveReportForCurrentProduct,
  currentKeepOriginalMap
}) {
  const rawContract = row?.contract;
  if (!rawContract || typeof rawContract.destinationKey !== "string") {
    return {
      isActiveMissingApplicable: false,
      isActiveUnresolvedApplicability: false
    };
  }
  const destKey = rawContract.destinationKey;
  const contract =
    resolveEffectiveFieldContract(destKey, effectivePolicyContext) || rawContract;
  const isWritableInCtx =
    isDestinationWritableForContext(contract, effectivePolicyContext) === true;
  const regMeta = resolveFieldRegistryAndApplicabilityMeta(contract);
  const obs = row.baselineObservation;
  const effectiveObs =
    obs &&
    (obs.evidenceAvailable !== true ||
      (typeof obs.signature === "string" &&
        obs.signature.startsWith(`${activeProductId}::`)))
      ? obs
      : hasMatchedBaseline
        ? buildBaselineObservation(currentBaseline, destKey, effectivePolicyContext)
        : obs;

  const resolvedConfirmedCategoryIneligible = isRowConfirmedCategoryIneligible({
    contract,
    baselineObservation: effectiveObs,
    currentBaseline,
    activeProductId
  });

  const verifiedInLastRepair = Boolean(
    !row.hasSaveErrorOrConflict &&
      activeSaveReportForCurrentProduct?.writesExecuted !== false &&
      activeSaveReportForCurrentProduct?.verifiedDestinations?.includes(destKey)
  );

  const fallbackKeepOrigRec = currentKeepOriginalMap?.[destKey] || null;
  const rawUnstagedScanCandidateValue =
    !row.hasProposalKey &&
    row.scanProposalMeta &&
    typeof row.scanProposalMeta === "object" &&
    !Array.isArray(row.scanProposalMeta) &&
    typeof row.scanProposalMeta.value === "string"
      ? row.scanProposalMeta.value.trim()
      : "";
  const hasValidKeepOriginalForScanCandidate = Boolean(
    !row.hasProposalKey &&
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
  const effectiveKeepOriginal = Boolean(
    row.isKeepOriginal || hasValidKeepOriginalForScanCandidate
  );
  const rawActionableScanMeta = evaluateActionableScanProposalMeta({
    contract,
    baselineObservation: effectiveObs,
    hasProposalKey: Boolean(row.hasProposalKey),
    proposedValue: row.proposedValue,
    scanProposalMeta: row.scanProposalMeta,
    verifiedInLastSave: Boolean(!row.hasProposalKey && verifiedInLastRepair),
    currentBaseline,
    activeProductId,
    isConfirmedCategoryIneligible: resolvedConfirmedCategoryIneligible,
    heldAiAlternative: row.heldAiAlternative,
    isApproved: Boolean(row.isApproved),
    isKeepOriginal: effectiveKeepOriginal,
    hasSaveErrorOrConflict: row.hasSaveErrorOrConflict === true,
    policyContext: effectivePolicyContext
  });
  const hasActionableUnresolvedScanCandidate = Boolean(
    !regMeta.isParkedExcluded &&
      !regMeta.isProtectedAppData &&
      !effectiveKeepOriginal &&
      rawActionableScanMeta
  );

  return resolveBenchV2ActiveInputReviewState({
    missingApplicableFactMeta: row.missingApplicableFactMeta ?? null,
    unresolvedApplicabilityMeta: row.unresolvedApplicabilityMeta ?? null,
    isWritableInContext: isWritableInCtx,
    isParkedExcluded: regMeta.isParkedExcluded,
    isProtectedAppData: regMeta.isProtectedAppData,
    isConfirmedCategoryIneligible: resolvedConfirmedCategoryIneligible,
    hasSaveErrorOrConflict: row.hasSaveErrorOrConflict === true,
    hasProposalKey: Boolean(row.hasProposalKey),
    isKeepOriginal: effectiveKeepOriginal,
    isApproved: Boolean(row.isApproved),
    hasActionableUnresolvedScanCandidate
  });
}

export function buildLiveBenchSnapshotSpec({
  benchSessionId,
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
  policyContext = null,
  allowClonePolicyHeldFields = undefined,
  // Optional pre-visibility review & hardware count inputs (safe backward-compatible defaults)
  showHardwareFields = true,
  overallNeedsReviewCount = undefined,
  hardwareNeedsReviewCount = undefined,
  missingApplicableCount = undefined,
  unresolvedApplicabilityCount = undefined,
  activeMissingApplicableCount = undefined,
  activeUnresolvedApplicabilityCount = undefined,
  hiddenHardwareRowCount = undefined,
  // Optional packet/session/context-bound JSON import observation inputs (safe defaults)
  currentJsonImportReport = null,
  currentBaselineContextSignature = null,
  currentImportPolicySignature = null
}) {
  if (!isExactProductGid(activeProductId)) {
    return null;
  }

  const effectiveShowHardwareFields = showHardwareFields !== false;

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

  const safeEvaluatedDrawerGroups = Array.isArray(evaluatedDrawerGroups)
    ? evaluatedDrawerGroups
    : [];
  const safeAllEvaluatedRows = Array.isArray(allEvaluatedRows)
    ? allEvaluatedRows
    : [];
  const safeStagedProposalRows = Array.isArray(stagedProposalRows)
    ? stagedProposalRows
    : [];
  const safeValidApprovedRows = Array.isArray(validApprovedRows)
    ? validApprovedRows
    : [];
  const safeKeepOriginalRows = Array.isArray(keepOriginalRows)
    ? keepOriginalRows
    : [];
  const safeMediaItems = Array.isArray(activeProductMediaItems)
    ? activeProductMediaItems
    : [];

  const fieldsByKey = {};
  const sectionOrder = [];
  // Invocation-local map keyed by owner-qualified canonical identity (`OWNER:destinationKey`)
  // so validated active-input classifications are reused for full-scope active fallback totals
  // without double-counting repeated drawer memberships or media descriptor expansion.
  const activeInputStateByCanonicalId = new Map();

  for (let dIdx = 0; dIdx < safeEvaluatedDrawerGroups.length; dIdx += 1) {
    const drawer = safeEvaluatedDrawerGroups[dIdx];
    const sectionTitle = plainDrawerTitles?.[drawer.drawerId] || drawer.heading;
    const drawerFieldKeys = [];
    const isDrawerAlignedWithPolicyContext =
      typeof drawer.isLockedInContext !== "boolean" ||
      drawer.isLockedInContext ===
        isDrawerLockedInContext(drawer.drawerId, effectivePolicyContext);

    const drawerRows = Array.isArray(drawer.evaluatedRows)
      ? drawer.evaluatedRows
      : [];

    for (let rIdx = 0; rIdx < drawerRows.length; rIdx += 1) {
      const row = drawerRows[rIdx];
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
        missingApplicableFactMeta,
        unresolvedApplicabilityMeta,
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
      const isWritableInCtx =
        isDestinationWritableForContext(contract, effectivePolicyContext) ===
        true;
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

      // Single shared-classifier call using strictly serializer-validated inputs
      // (never trusting cached row booleans across the serializer boundary).
      const activeInputReviewState = resolveBenchV2ActiveInputReviewState({
        missingApplicableFactMeta: missingApplicableFactMeta ?? null,
        unresolvedApplicabilityMeta: unresolvedApplicabilityMeta ?? null,
        isWritableInContext: isWritableInCtx === true,
        isParkedExcluded: regMeta.isParkedExcluded,
        isProtectedAppData: regMeta.isProtectedAppData,
        isConfirmedCategoryIneligible: resolvedConfirmedCategoryIneligible,
        hasSaveErrorOrConflict: hasSaveErrorOrConflict === true,
        hasProposalKey: Boolean(hasProposalKey),
        isKeepOriginal: Boolean(isKeepOriginal),
        isApproved: Boolean(isApproved),
        hasActionableUnresolvedScanCandidate
      });

      const isActiveMissingApplicable =
        activeInputReviewState.isActiveMissingApplicable;
      const isActiveUnresolvedApplicability =
        activeInputReviewState.isActiveUnresolvedApplicability;

      const canonicalId = `${contract.owner}:${destKey}`;
      if (!activeInputStateByCanonicalId.has(canonicalId)) {
        activeInputStateByCanonicalId.set(canonicalId, activeInputReviewState);
      }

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
      } else if (isActiveMissingApplicable) {
        mappedFieldStatus = "Missing applicable input";
      } else if (isActiveUnresolvedApplicability) {
        mappedFieldStatus = "Blank (applicability unconfirmed)";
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
            isActiveMissingApplicable ||
            isActiveUnresolvedApplicability ||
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
      if (isActiveMissingApplicable) {
        if (
          missingApplicableFactMeta.summaryText &&
          !reasonsList.some((r) => r.includes(missingApplicableFactMeta.reason))
        ) {
          reasonsList.push(missingApplicableFactMeta.summaryText);
        }
      }
      if (isActiveUnresolvedApplicability) {
        if (
          unresolvedApplicabilityMeta.summaryText &&
          !reasonsList.some((r) =>
            r.includes(
              unresolvedApplicabilityMeta.reason ||
                unresolvedApplicabilityMeta.summaryText
            )
          )
        ) {
          reasonsList.push(unresolvedApplicabilityMeta.summaryText);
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
          : {}),
        ...(isActiveMissingApplicable
          ? {
              missingApplicableFact: {
                isMissingApplicable: true,
                reason: missingApplicableFactMeta.reason,
                sourceState: missingApplicableFactMeta.sourceState,
                hasOverlappingVerifiedRemedyCandidate: Boolean(
                  missingApplicableFactMeta.hasOverlappingVerifiedRemedyCandidate
                ),
                overlappingRemedyLabel:
                  missingApplicableFactMeta.overlappingRemedyLabel ?? null,
                overlappingRemedyGid:
                  missingApplicableFactMeta.overlappingRemedyGid ?? null,
                reviewStatusLabel: missingApplicableFactMeta.reviewStatusLabel
              }
            }
          : {}),
        ...(isActiveUnresolvedApplicability
          ? {
              unresolvedApplicability: {
                isUnresolvedApplicability: true,
                reason: unresolvedApplicabilityMeta.reason,
                applicabilityRule:
                  unresolvedApplicabilityMeta.applicabilityRule ?? null,
                sourceState: unresolvedApplicabilityMeta.sourceState,
                reviewStatusLabel: unresolvedApplicabilityMeta.reviewStatusLabel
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

  const lastJsonImportObservation = buildLastJsonImportObservation({
    currentJsonImportReport,
    activeProductId,
    benchSessionId,
    currentBaselineContextSignature,
    currentImportPolicySignature,
    fieldsByKey
  });

  const manualEditedKeys = safeAllEvaluatedRows
    .filter((r) => r.hasProposalKey && r.proposalOrigin === "Manual")
    .map((r) => r.contract.destinationKey);

  const explicitlyApprovedKeys = safeValidApprovedRows.map(
    (r) => r.contract.destinationKey
  );

  const keepOriginalKeys = safeKeepOriginalRows.map(
    (r) => r.contract.destinationKey
  );

  // Deduplicated pre-visibility unique OWNER:destinationKey review union counts.
  // Legacy `missingApplicableCount` / `unresolvedApplicabilityCount` preserve their
  // existing fallback definitions, while explicit `activeMissingApplicableCount` /
  // `activeUnresolvedApplicabilityCount` reuse the serializer-validated shared-classifier
  // results across the full unique canonical scope.
  const uniqueEvaluatedRows = deduplicateRowsByCanonicalIdentity(safeAllEvaluatedRows);
  const derivedNeedsReviewCount = uniqueEvaluatedRows.filter((r) =>
    typeof r.needsReview === "boolean"
      ? r.needsReview
      : doesBenchV2RowNeedReview(r, effectivePolicyContext)
  ).length;
  const derivedMissingApplicableCount = uniqueEvaluatedRows.filter(
    (r) =>
      !r.hasProposalKey &&
      !r.isKeepOriginal &&
      !r.isApproved &&
      r.missingApplicableFactMeta?.isMissingApplicable === true
  ).length;
  const derivedUnresolvedApplicabilityCount = uniqueEvaluatedRows.filter(
    (r) =>
      !r.hasProposalKey &&
      !r.isKeepOriginal &&
      !r.isApproved &&
      r.missingApplicableFactMeta?.isMissingApplicable !== true &&
      r.unresolvedApplicabilityMeta?.isUnresolvedApplicability === true
  ).length;

  let derivedActiveMissingApplicableCount = 0;
  let derivedActiveUnresolvedApplicabilityCount = 0;
  for (let i = 0; i < uniqueEvaluatedRows.length; i += 1) {
    const r = uniqueEvaluatedRows[i];
    const canonicalId =
      typeof r.canonicalIdentity === "string" && r.canonicalIdentity !== ""
        ? r.canonicalIdentity
        : `${r.contract.owner}:${r.contract.destinationKey}`;
    let validatedActiveState = activeInputStateByCanonicalId.get(canonicalId);
    if (!validatedActiveState) {
      validatedActiveState = resolveValidatedActiveInputStateForStandaloneRow({
        row: r,
        activeProductId,
        currentBaseline,
        hasMatchedBaseline,
        effectivePolicyContext,
        activeSaveReportForCurrentProduct,
        currentKeepOriginalMap
      });
      activeInputStateByCanonicalId.set(canonicalId, validatedActiveState);
    }
    if (validatedActiveState.isActiveMissingApplicable) {
      derivedActiveMissingApplicableCount += 1;
    }
    if (validatedActiveState.isActiveUnresolvedApplicability) {
      derivedActiveUnresolvedApplicabilityCount += 1;
    }
  }

  const derivedHardwareNeedsReviewCount = uniqueEvaluatedRows.filter(
    (r) =>
      r.isHardwareField === true &&
      (typeof r.needsReview === "boolean"
        ? r.needsReview
        : doesBenchV2RowNeedReview(r, effectivePolicyContext))
  ).length;
  const derivedHiddenHardwareRowCount = uniqueEvaluatedRows.filter(
    (r) => r.isHardwareField === true && r.isHiddenByHardwareToggle === true
  ).length;

  const finalNeedsReviewCount = resolveFiniteNonNegativeCount(
    overallNeedsReviewCount,
    derivedNeedsReviewCount
  );
  const finalMissingApplicableCount = resolveFiniteNonNegativeCount(
    missingApplicableCount,
    derivedMissingApplicableCount
  );
  const finalUnresolvedApplicabilityCount = resolveFiniteNonNegativeCount(
    unresolvedApplicabilityCount,
    derivedUnresolvedApplicabilityCount
  );
  const finalActiveMissingApplicableCount = resolveFiniteNonNegativeCount(
    activeMissingApplicableCount,
    derivedActiveMissingApplicableCount
  );
  const finalActiveUnresolvedApplicabilityCount = resolveFiniteNonNegativeCount(
    activeUnresolvedApplicabilityCount,
    derivedActiveUnresolvedApplicabilityCount
  );
  const finalHardwareNeedsReviewCount = resolveFiniteNonNegativeCount(
    hardwareNeedsReviewCount,
    derivedHardwareNeedsReviewCount
  );
  const finalHiddenHardwareRowCount = resolveFiniteNonNegativeCount(
    hiddenHardwareRowCount,
    derivedHiddenHardwareRowCount
  );

  const drawer10Rows = safeAllEvaluatedRows.filter(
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
      showHardwareFields: effectiveShowHardwareFields,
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
      totalContractFields: safeAllEvaluatedRows.length,
      totalFieldsInSnapshotMap: Object.keys(fieldsByKey).length,
      visibleFilteredRowCount: totalVisibleFilteredRowCount,
      stagedDraftCount: safeStagedProposalRows.length,
      approvedToSaveCount: safeValidApprovedRows.length,
      keepOriginalCount: safeKeepOriginalRows.length,
      heldAiAlternativesCount,
      needsReviewCount: finalNeedsReviewCount,
      missingApplicableCount: finalMissingApplicableCount,
      unresolvedApplicabilityCount: finalUnresolvedApplicabilityCount,
      activeMissingApplicableCount: finalActiveMissingApplicableCount,
      activeUnresolvedApplicabilityCount: finalActiveUnresolvedApplicabilityCount,
      hardwareNeedsReviewCount: finalHardwareNeedsReviewCount,
      ...(finalHiddenHardwareRowCount > 0
        ? { hiddenHardwareRowCount: finalHiddenHardwareRowCount }
        : {}),
      mediaPhotoCount: safeMediaItems.length,
      ...(lastJsonImportObservation
        ? { lastJsonImportObservation }
        : {}),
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
    benchSessionId,
    selectionState: "selected",
    productId: activeProductId,
    clonePolicyContext: clonePolicyContextSnapshot,
    baselineLoadedAt,
    snapshotBodyWithoutRevision
  };

  const contentFingerprint = JSON.stringify(fingerprintObj);

  return {
    benchSessionId,
    selectionState: "selected",
    productId: activeProductId,
    productTitle: activeProductHeadline,
    baselineLoadedAt,
    runIdentity: orderedEvents.runIdentity,
    runTimestamp: orderedEvents.runTimestamp,
    snapshotBodyWithoutRevision,
    contentFingerprint
  };
}