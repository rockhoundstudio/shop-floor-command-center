// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 DRAWERS & FIELD CARDS PRESENTATION MODULE
// File: app/utils/bench-v2.drawers-view.jsx
// ==========================================================================

import React, { useState, useCallback } from "react";
import {
  isExactProductGid,
  isParkedOrProtectedDrawerId,
  isProtectedOnlyDrawerId,
  isDrawerLockedInContext,
  getEffectiveDrawerGroups,
  resolveEffectiveFieldContract,
  isDestinationWritableForContext,
  buildContractPolicyContext,
  isManualOnlyNoAiDestination
} from "./bench-v2.contract.jsx";
import {
  isContractRowLockedByParkedOrProtectedPolicy,
  resolveBenchV2ActiveInputReviewState
} from "./bench-v2.review-visibility.jsx";
import {
  PLAIN_DRAWER_TITLES,
  getDrawerConnectionSubtitle,
  evaluateAndFilterBenchV2Drawers,
  doesBenchV2RowNeedReview,
  deduplicateRowsByCanonicalIdentity
} from "./bench-v2.field-filters.jsx";
import {
  splitReportIntoLosslessParts,
  copyCapturedTelemetryPart
} from "./meta-injector.telemetry.jsx";
import {
  SHORT_NOTICE_TONE_STYLES,
  getShortNoticeBoxStyle,
  DETAILS_PANEL_STYLE,
  BenchV2FieldCard
} from "./bench-v2.field-card-view.jsx";

export {
  SHORT_NOTICE_TONE_STYLES,
  getShortNoticeBoxStyle,
  DETAILS_PANEL_STYLE
};

const DRAWER_COPY_TARGET_CHARS = 5800;
const DRAWER_COPY_HARD_MAX_CHARS = 6000;

function resolveValidatedDrawersViewPolicyContext({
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
      Object.prototype.hasOwnProperty.call(rawPolicyContext, "allowClonePolicyHeldFields") &&
      rawPolicyContext.allowClonePolicyHeldFields !== undefined &&
      typeof rawPolicyContext.allowClonePolicyHeldFields !== "boolean"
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

function isEvaluatedRowAlignedWithPolicyContext(row, effectivePolicyContext) {
  const destKey = row?.contract?.destinationKey;
  if (
    !row ||
    typeof row !== "object" ||
    typeof destKey !== "string" ||
    !row.baselineObservation ||
    typeof row.baselineObservation !== "object"
  ) {
    return false;
  }

  const expectedContract = resolveEffectiveFieldContract(
    destKey,
    effectivePolicyContext
  );
  if (!expectedContract) {
    return false;
  }

  return (
    row.contract.isWritableInBatch1 === expectedContract.isWritableInBatch1 &&
    Boolean(row.contract.isClonePolicyExceptionActive) ===
      Boolean(expectedContract.isClonePolicyExceptionActive)
  );
}

function areEvaluatedDrawerGroupsAlignedWithPolicyContext(
  drawerGroups,
  effectivePolicyContext
) {
  if (!Array.isArray(drawerGroups)) {
    return false;
  }

  for (let i = 0; i < drawerGroups.length; i += 1) {
    const drawer = drawerGroups[i];
    if (
      !drawer ||
      typeof drawer !== "object" ||
      typeof drawer.drawerId !== "string" ||
      !Array.isArray(drawer.evaluatedRows) ||
      !Array.isArray(drawer.visibleRows)
    ) {
      return false;
    }

    if (
      typeof drawer.isLockedInContext === "boolean" &&
      drawer.isLockedInContext !==
        isDrawerLockedInContext(drawer.drawerId, effectivePolicyContext)
    ) {
      return false;
    }

    for (let r = 0; r < drawer.evaluatedRows.length; r += 1) {
      if (
        !isEvaluatedRowAlignedWithPolicyContext(
          drawer.evaluatedRows[r],
          effectivePolicyContext
        )
      ) {
        return false;
      }
    }

    for (let v = 0; v < drawer.visibleRows.length; v += 1) {
      if (
        !isEvaluatedRowAlignedWithPolicyContext(
          drawer.visibleRows[v],
          effectivePolicyContext
        )
      ) {
        return false;
      }
    }
  }

  return true;
}

function getRowCanonicalKeyForDedupe(row) {
  if (!row || typeof row !== "object" || !row.contract) return "";
  if (typeof row.canonicalIdentity === "string" && row.canonicalIdentity.trim() !== "") {
    return row.canonicalIdentity.trim();
  }
  const owner = typeof row.contract.owner === "string" ? row.contract.owner.trim() : "";
  const destKey =
    typeof row.contract.destinationKey === "string"
      ? row.contract.destinationKey.trim()
      : "";
  return owner && destKey ? `${owner}:${destKey}` : destKey;
}

// Shared active-input classification for drawer summaries and Copy Drawer text:
// Reuses precomputed `row.isActiveMissingApplicable` / `row.isActiveUnresolvedApplicability`
// ONLY when both are booleans and the row is aligned with `effectivePolicyContext`.
// Otherwise invokes the shared pure `resolveBenchV2ActiveInputReviewState` classifier
// with fail-closed policy/writability checks and zero row mutation.
function resolveDrawerRowActiveInputReviewState(row, effectivePolicyContext = null) {
  if (!row || typeof row !== "object" || !row.contract) {
    return {
      isActiveMissingApplicable: false,
      isActiveUnresolvedApplicability: false
    };
  }

  const isRowAligned = isEvaluatedRowAlignedWithPolicyContext(
    row,
    effectivePolicyContext
  );
  if (
    isRowAligned &&
    typeof row.isActiveMissingApplicable === "boolean" &&
    typeof row.isActiveUnresolvedApplicability === "boolean"
  ) {
    return {
      isActiveMissingApplicable: row.isActiveMissingApplicable,
      isActiveUnresolvedApplicability: row.isActiveUnresolvedApplicability
    };
  }

  const destKey = row.contract.destinationKey;
  const effectiveContract =
    (typeof destKey === "string"
      ? resolveEffectiveFieldContract(destKey, effectivePolicyContext)
      : null) || row.contract;

  const isWritableInContext =
    isDestinationWritableForContext(effectiveContract, effectivePolicyContext) ===
    true;
  const isProtectedAppData = Boolean(
    effectiveContract.batchStage === "PROTECTED_READ_ONLY" ||
      effectiveContract.writeCapability === "PROTECTED_NO_WRITE"
  );
  const isParkedExcluded = Boolean(
    !isProtectedAppData &&
      isContractRowLockedByParkedOrProtectedPolicy(
        effectiveContract,
        effectivePolicyContext
      )
  );
  const obs = row.baselineObservation;
  const isConfirmedCategoryIneligible = Boolean(
    row.isConfirmedCategoryIneligible === true ||
      (effectiveContract.namespace === "shopify" &&
        isWritableInContext &&
        obs?.evidenceAvailable === true &&
        row.typeAndCompleteness?.ready !== true &&
        obs?.categoryEligibility?.status === "category_ineligible")
  );

  return resolveBenchV2ActiveInputReviewState({
    missingApplicableFactMeta: row.missingApplicableFactMeta ?? null,
    unresolvedApplicabilityMeta: row.unresolvedApplicabilityMeta ?? null,
    isWritableInContext,
    isParkedExcluded,
    isProtectedAppData,
    isConfirmedCategoryIneligible,
    hasSaveErrorOrConflict: row.hasSaveErrorOrConflict === true,
    hasProposalKey: Boolean(row.hasProposalKey),
    isKeepOriginal: Boolean(row.isKeepOriginal),
    isApproved: Boolean(row.isApproved),
    hasActionableUnresolvedScanCandidate: Boolean(row.actionableScanMeta)
  });
}

function isRowVerifiedApproved(row) {
  return Boolean(
    row &&
      row.isApproved === true &&
      row.fidelityCheck &&
      row.fidelityCheck.faithful === true
  );
}

function summarizeEvaluatedRowsForScope(
  rows,
  effectivePolicyContext = null,
  allowClonePolicyHeldFields = undefined
) {
  const uniqueRows = deduplicateRowsByCanonicalIdentity(
    Array.isArray(rows) ? rows : []
  );

  let stagedCount = 0;
  let approvedCount = 0;
  let keepOriginalCount = 0;
  let heldAltCount = 0;
  let activeMissingApplicableCount = 0;
  let activeUnresolvedApplicabilityCount = 0;
  let needsReviewCount = 0;
  let hardwareRowCount = 0;
  let hiddenHardwareRowCount = 0;
  let hardwareNeedsReviewCount = 0;
  let hiddenHardwareNeedsReviewCount = 0;

  for (let i = 0; i < uniqueRows.length; i += 1) {
    const r = uniqueRows[i];
    if (r.hasProposalKey) stagedCount += 1;
    if (isRowVerifiedApproved(r)) approvedCount += 1;
    if (r.isKeepOriginal) keepOriginalCount += 1;
    if (r.heldAiAlternative) heldAltCount += 1;

    const activeInputState = resolveDrawerRowActiveInputReviewState(
      r,
      effectivePolicyContext
    );
    if (activeInputState.isActiveMissingApplicable) {
      activeMissingApplicableCount += 1;
    }
    if (activeInputState.isActiveUnresolvedApplicability) {
      activeUnresolvedApplicabilityCount += 1;
    }

    const rowNeedsReview =
      typeof r.needsReview === "boolean"
        ? r.needsReview
        : doesBenchV2RowNeedReview(
            r,
            effectivePolicyContext,
            allowClonePolicyHeldFields
          );
    if (rowNeedsReview) needsReviewCount += 1;

    if (r.isHardwareField) {
      hardwareRowCount += 1;
      if (rowNeedsReview) hardwareNeedsReviewCount += 1;
      if (r.isHiddenByHardwareToggle) {
        hiddenHardwareRowCount += 1;
        if (rowNeedsReview) hiddenHardwareNeedsReviewCount += 1;
      }
    }
  }

  return {
    uniqueRows,
    totalUniqueCount: uniqueRows.length,
    stagedCount,
    approvedCount,
    keepOriginalCount,
    heldAltCount,
    missingApplicableCount: activeMissingApplicableCount,
    unresolvedApplicabilityCount: activeUnresolvedApplicabilityCount,
    activeMissingApplicableCount,
    activeUnresolvedApplicabilityCount,
    needsReviewCount,
    hardwareRowCount,
    hiddenHardwareRowCount,
    hardwareNeedsReviewCount,
    hiddenHardwareNeedsReviewCount
  };
}

function formatExactLoadedBaselineForDrawerCopy(row) {
  const obs = row?.baselineObservation;
  const contract = row?.contract;
  if (!obs) return "[BASELINE OBSERVATION UNAVAILABLE]";

  if (contract?.destinationKey === "native_image_alt") {
    return "[MEDIAIMAGE ALT COLLECTION DESCRIPTOR — Per-photo entries listed below; actual photo alt writes require verified clone/source media isolation]";
  }

  if (!obs.evidenceAvailable) {
    if (obs.presence === "unknown_incomplete_read") {
      return "[EVIDENCE UNAVAILABLE — INCOMPLETE READ (Cannot infer absence or blank value)]";
    }
    if (obs.presence === "multiple_variants_hold") {
      return "[EVIDENCE HELD — MULTIPLE VARIANTS (Single-variant target required)]";
    }
    if (obs.presence === "zero_variants_hold") {
      return "[EVIDENCE HELD — ZERO VARIANTS]";
    }
    if (obs.presence === "unsupported_shipping_weight_unit") {
      return `[EVIDENCE UNAVAILABLE — UNSUPPORTED SHIPPING WEIGHT UNIT (${
        obs.destinationDefError || "OUNCES required"
      })]`;
    }
    if (obs.presence === "invalid_shipping_weight_baseline") {
      return `[EVIDENCE UNAVAILABLE — INVALID SHIPPING WEIGHT BASELINE (${
        obs.destinationDefError || "canonical OUNCES decimal required"
      })]`;
    }
    return `[EVIDENCE UNAVAILABLE — ${obs.presence || "not_loaded"}]`;
  }

  if (obs.presence === "absent") {
    if (obs.isEmptyMediaCollection === true && obs.mediaCount === 0) {
      return "[ABSENT — Verified 0 MediaImage nodes on product]";
    }
    return "[ABSENT — Verified not set on owner]";
  }
  if (obs.presence === "null") {
    return "[NULL — Explicit null value]";
  }
  if (obs.presence === "empty_string") {
    return '[ACTUAL BLANK VALUE — Empty string ""]';
  }

  const rawText =
    typeof obs.rawValue === "object" && obs.rawValue !== null
      ? JSON.stringify(obs.rawValue)
      : String(obs.rawValue ?? "");

  const isShopifyReference = contract?.namespace === "shopify";
  const usesMeaningDisplay = Boolean(
    contract?.usesYesNoMeaningDisplay || isShopifyReference
  );
  const meaningText =
    usesMeaningDisplay &&
    typeof row.baselineDisplayValue === "string" &&
    row.baselineDisplayValue !== "" &&
    row.baselineDisplayValue !== rawText
      ? ` (Resolved Display: ${row.baselineDisplayValue})`
      : "";

  return `${rawText}${meaningText}`;
}

function formatDrawerFieldCopyBlock(row, indexNumber, effectivePolicyContext = null) {
  const {
    contract,
    baselineObservation: obs,
    typeAndCompleteness,
    referenceEvidence,
    hasProposalKey,
    proposedValue,
    proposedDisplayValue,
    proposalSource,
    proposalOrigin,
    heldAiAlternative,
    scanProposalMeta,
    actionableScanMeta,
    missingApplicableFactMeta,
    unresolvedApplicabilityMeta,
    validation,
    isApproved,
    isKeepOriginal,
    fidelityCheck,
    effectiveConnectionStatus,
    effectiveReviewStatus,
    effectiveStatusReason,
    plainLabel
  } = row;

  const isShopifyReference = contract.namespace === "shopify";
  const usesMeaningDisplay = Boolean(
    contract.usesYesNoMeaningDisplay || isShopifyReference
  );
  const isManualOnlyField = isManualOnlyNoAiDestination(
    contract.destinationKey,
    contract
  );
  const isProductChainCordLength =
    contract.owner === "PRODUCT" &&
    contract.namespace === "custom" &&
    contract.destinationKey === "custom.chain_cord_length_in";

  const hasSaveErrorOrConflict = row.hasSaveErrorOrConflict === true;
  const activeInputState = resolveDrawerRowActiveInputReviewState(
    row,
    effectivePolicyContext
  );
  const isActiveMissingApplicable = activeInputState.isActiveMissingApplicable;
  const isActiveUnresolvedApplicability =
    activeInputState.isActiveUnresolvedApplicability;
  const rowNeedsReview = Boolean(row.needsReview);

  const ownerLineParts = [
    `Owner: ${contract.owner}`,
    `Destination: ${contract.destinationKey}`
  ];
  if (row.isHardwareField === true) {
    ownerLineParts.push(
      `HardwareVisibility: ${row.isHiddenByHardwareToggle ? "HIDDEN_BY_PRESENTATION_TOGGLE" : "SHOWN"}`
    );
  }
  if (
    contract.owner === "PRODUCTVARIANT" ||
    (contract.owner === "INVENTORYITEM" &&
      contract.destinationKey === "native_shipping_weight")
  ) {
    ownerLineParts.push(
      `Variant GID: ${obs?.variantId || "unverified"} (${obs?.variantTargetStatus || "unverified"})`
    );
  }
  if (isShopifyReference) {
    ownerLineParts.push(
      `Restricted MetaobjectDef: ${obs?.restrictedMetaobjectDefinitionId || "none"}`
    );
    if (obs?.categoryEligibility?.status) {
      ownerLineParts.push(`Category Eligibility: ${obs.categoryEligibility.status}`);
    }
    if (referenceEvidence) {
      ownerLineParts.push(
        `Ref Choices: loaded=${String(Boolean(referenceEvidence.evidenceLoaded))}, complete=${String(Boolean(referenceEvidence.isComplete))}, count=${referenceEvidence.isComplete ? referenceEvidence.entriesByGid.size : 0}`
      );
    }
  }
  if (contract.isClonePolicyExceptionActive === true) {
    ownerLineParts.push(
      `Clone Policy Exception (${contract.clonePolicyExceptionProductId || "15455045550331"})`
    );
  }
  if (isManualOnlyField) {
    ownerLineParts.push(
      isProductChainCordLength
        ? "Manual / Known 18 in Studio Stock Only"
        : "Manual-Only (No AI Scan)"
    );
  }

  const loadedBaselineLine = `Loaded Baseline [presence=${obs?.presence || "unavailable"}, evidenceAvailable=${String(Boolean(obs?.evidenceAvailable))}]: ${formatExactLoadedBaselineForCopySafe(row)}`;

  let recommendationOrDraftLine = "Recommendation / Manual Draft: [NONE STAGED]";
  if (hasProposalKey) {
    if (proposedValue === "") {
      recommendationOrDraftLine = `Recommendation / Manual Draft [origin=${proposalOrigin || "Manual"}, source=${proposalSource || "Manual"}]: [EMPTY DRAFT INPUT "" — Not writable]`;
    } else {
      const meaningNote =
        usesMeaningDisplay &&
        typeof proposedDisplayValue === "string" &&
        proposedDisplayValue !== "" &&
        proposedDisplayValue !== proposedValue
          ? ` (Resolved Display: ${proposedDisplayValue})`
          : "";
      recommendationOrDraftLine = `Recommendation / Manual Draft [origin=${proposalOrigin || "Manual"}, source=${proposalSource || "None"}]: ${proposedValue}${meaningNote}`;
    }
  }

  const extraCandidateLines = [];
  if (heldAiAlternative && typeof heldAiAlternative.value === "string") {
    extraCandidateLines.push(
      `Held AI Alternative (Not overwriting draft): ${heldAiAlternative.value} (Source: ${heldAiAlternative.source || "Not reported"})`
    );
  }
  if (scanProposalMeta && typeof scanProposalMeta.value === "string") {
    extraCandidateLines.push(
      `Last AI Scan Outcome: [${scanProposalMeta.disposition || "Recorded"}] ${scanProposalMeta.value} (Source: ${scanProposalMeta.source || "Not reported"}${scanProposalMeta.reason ? ` | Reason: ${scanProposalMeta.reason}` : ""})`
    );
  }
  if (isActiveMissingApplicable) {
    const overlapNote =
      missingApplicableFactMeta.hasOverlappingVerifiedRemedyCandidate &&
      missingApplicableFactMeta.overlappingRemedyLabel
        ? ` | Overlapping Verified Reference Candidate: "${missingApplicableFactMeta.overlappingRemedyLabel}"${
            missingApplicableFactMeta.overlappingRemedyGid
              ? ` (${missingApplicableFactMeta.overlappingRemedyGid})`
              : ""
          }`
        : "";
    extraCandidateLines.push(
      `Missing Applicable Input: [ACTIVE — Not Set, Needs Human Input] ${missingApplicableFactMeta.reason}${overlapNote}`
    );
  }
  if (isActiveUnresolvedApplicability) {
    const ruleNote = unresolvedApplicabilityMeta.applicabilityRule
      ? ` | Rule: ${unresolvedApplicabilityMeta.applicabilityRule}`
      : "";
    extraCandidateLines.push(
      `Applicability Unresolved: [ACTIVE — Needs Human Review] ${unresolvedApplicabilityMeta.reason || unresolvedApplicabilityMeta.summaryText}${ruleNote}`
    );
  }

  const decisionState = hasSaveErrorOrConflict
    ? "SAVE_ERROR_OR_CONFLICT_NEEDS_REVIEW"
    : isApproved
      ? "APPROVED_EXACT_VALUE_UNSAVED"
      : isKeepOriginal
        ? "KEEP_ORIGINAL"
        : hasProposalKey
          ? "UNAPPROVED_DRAFT"
          : isActiveMissingApplicable
            ? "MISSING_APPLICABLE_UNADDRESSED"
            : isActiveUnresolvedApplicability
              ? "APPLICABILITY_UNRESOLVED_NEEDS_REVIEW"
              : "UNCHANGED_NO_DRAFT";

  const blockingReasons = [];
  if (effectiveStatusReason) {
    blockingReasons.push(effectiveStatusReason);
  }
  if (hasProposalKey && validation && !validation.valid && validation.reason) {
    if (!blockingReasons.includes(validation.reason)) {
      blockingReasons.push(validation.reason);
    }
  }
  if (hasProposalKey && fidelityCheck && !fidelityCheck.faithful && fidelityCheck.reason) {
    if (!blockingReasons.includes(fidelityCheck.reason)) {
      blockingReasons.push(fidelityCheck.reason);
    }
  }
  if (typeAndCompleteness && !typeAndCompleteness.ready && typeAndCompleteness.reason) {
    if (!blockingReasons.includes(typeAndCompleteness.reason)) {
      blockingReasons.push(typeAndCompleteness.reason);
    }
  }
  if (actionableScanMeta && actionableScanMeta.summaryText) {
    if (!blockingReasons.includes(actionableScanMeta.summaryText)) {
      blockingReasons.push(actionableScanMeta.summaryText);
    }
  }
  if (
    isActiveMissingApplicable &&
    missingApplicableFactMeta.summaryText &&
    !blockingReasons.some((entry) =>
      entry.includes(missingApplicableFactMeta.reason)
    )
  ) {
    blockingReasons.push(missingApplicableFactMeta.summaryText);
  }
  if (
    isActiveUnresolvedApplicability &&
    unresolvedApplicabilityMeta.summaryText &&
    !blockingReasons.some((entry) =>
      entry.includes(
        unresolvedApplicabilityMeta.reason ||
          unresolvedApplicabilityMeta.summaryText
      )
    )
  ) {
    blockingReasons.push(unresolvedApplicabilityMeta.summaryText);
  }

  const typeSummary = `AllowedType=${(contract.allowedTypes || [contract.expectedType]).join("|")} | LiveDefType=${obs?.liveDefType || "none"} | StoredType=${obs?.storedType || "none"}${typeAndCompleteness?.verifiedActualType ? ` | ResolvedWriteType=${typeAndCompleteness.verifiedActualType} (${typeAndCompleteness.typeEvidenceSource || "verified"})` : ""}`;

  const blockLines = [
    `[${indexNumber}] ${plainLabel || contract.label} (${contract.destinationKey})`,
    `  ${ownerLineParts.join(" | ")}`,
    `  ${typeSummary}`,
    `  Connection Status: ${effectiveConnectionStatus}`,
    `  Review Status: ${effectiveReviewStatus} | Decision: ${decisionState} | NeedsReview: ${rowNeedsReview ? "YES" : "NO"}`,
    `  ${loadedBaselineLine}`,
    `  ${recommendationOrDraftLine}`,
    ...extraCandidateLines.map((l) => `  ${l}`),
    `  Reasons / Notes: ${blockingReasons.length > 0 ? blockingReasons.join(" ; ") : "None"}`
  ];

  if (contract.unresolvedPolicyQuestion) {
    blockLines.push(`  Policy Note: ${contract.unresolvedPolicyQuestion}`);
  }

  return blockLines.join("\n");
}

function formatExactLoadedBaselineForCopySafe(row) {
  return formatExactLoadedBaselineForDrawerCopy(row);
}

function buildMediaAltCopySection(currentBaseline) {
  if (!currentBaseline) {
    return "[PER-PHOTO NATIVE MEDIA ALTS]\nBaseline not loaded; cannot inspect MediaImage alt text.";
  }

  const mediaTargets = currentBaseline.nativeTargets?.media;
  const mediaComplete =
    currentBaseline.mediaReadComplete !== false &&
    currentBaseline.nativeTargets?.isComplete === true &&
    !currentBaseline.nativeTargets?.loadError &&
    !(
      Array.isArray(currentBaseline.nativeTargets?.unverifiedFields) &&
      currentBaseline.nativeTargets.unverifiedFields.includes("media")
    );

  const edges = Array.isArray(mediaTargets?.edges) ? mediaTargets.edges : [];
  if (!mediaComplete) {
    return `[PER-PHOTO NATIVE MEDIA ALTS]\n[EVIDENCE UNAVAILABLE — Media read incomplete (${currentBaseline.nativeTargets?.loadError || "unverified media targets"}); cannot infer photo alt absence]`;
  }

  if (edges.length === 0) {
    return "[PER-PHOTO NATIVE MEDIA ALTS (0 photos)]\nVerified 0 MediaImage nodes on product.";
  }

  const lines = [
    `[PER-PHOTO NATIVE MEDIA ALTS (${edges.length} photos — Actual writes require verified clone/source media isolation)]`
  ];
  edges.forEach((edge, idx) => {
    const node = edge?.node || {};
    const mediaId = node.id || `unverified_media_${idx + 1}`;
    const rawAlt = typeof node.alt === "string" ? node.alt : null;
    const altState =
      rawAlt === null
        ? "[NULL]"
        : rawAlt === ""
          ? '[ACTUAL BLANK VALUE — Empty string ""]'
          : rawAlt;
    lines.push(
      `  Photo ${idx + 1} | Owner: MEDIAIMAGE | Destination: native_image_alts_${mediaId} | MediaImage GID: ${mediaId} | Saved Alt: ${altState}`
    );
  });

  return lines.join("\n");
}

function buildSingleDrawerCopyPacket({
  drawer,
  plainDrawerTitle,
  activeFilter,
  activeProductId,
  activeProductTitle,
  benchSessionId,
  telemetrySyncStatus,
  currentBaseline,
  effectivePolicyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
  const capturedAt = new Date().toISOString();
  const evaluatedRows = Array.isArray(drawer.evaluatedRows) ? drawer.evaluatedRows : [];
  const visibleRows = Array.isArray(drawer.visibleRows) ? drawer.visibleRows : [];

  const resolvedProductId =
    activeProductId ||
    currentBaseline?.productId ||
    telemetrySyncStatus?.productId ||
    "Not recorded";
  const resolvedProductTitle =
    activeProductTitle ||
    currentBaseline?.productTitle ||
    "Not recorded";
  const resolvedSessionId =
    benchSessionId ||
    telemetrySyncStatus?.benchSessionId ||
    "Not recorded";
  const resolvedRevision =
    typeof telemetrySyncStatus?.benchRevision === "number" &&
    telemetrySyncStatus.benchRevision > 0
      ? String(telemetrySyncStatus.benchRevision)
      : "Not synced";
  const baselineLoadedAt =
    currentBaseline &&
    (!activeProductId || currentBaseline.productId === activeProductId) &&
    typeof currentBaseline.loadedAt === "string" &&
    currentBaseline.loadedAt.trim() !== ""
      ? currentBaseline.loadedAt.trim()
      : "Not loaded";

  const runIdentity = `session:${resolvedSessionId}|rev:${resolvedRevision}|drawer:${drawer.drawerId}`;
  const runTimestamp = baselineLoadedAt;
  const sectionLabel = `DRAWER ${drawer.drawerNumber || ""} (${drawer.drawerId}): ${plainDrawerTitle}`.trim();

  const isFilteredView = Boolean(activeFilter && activeFilter !== "All");
  const visibleDestKeySet = new Set(
    visibleRows.map((r) => r.contract.destinationKey)
  );
  const suppressedOrFilteredOutRows = evaluatedRows.filter(
    (r) => !visibleDestKeySet.has(r.contract.destinationKey)
  );
  const suppressedOrFilteredOutDestKeys = suppressedOrFilteredOutRows.map(
    (r) => r.contract.destinationKey
  );

  const summary = summarizeEvaluatedRowsForScope(
    evaluatedRows,
    effectivePolicyContext,
    allowClonePolicyHeldFields
  );

  const drawerApprovedCount = summary.approvedCount;
  const drawerStagedCount = summary.stagedCount;
  const drawerKeepOriginalCount = summary.keepOriginalCount;
  const drawerHeldAltCount = summary.heldAltCount;
  const drawerMissingApplicableCount = summary.activeMissingApplicableCount;
  const drawerUnresolvedApplicabilityCount =
    summary.activeUnresolvedApplicabilityCount;
  const drawerPreVisibilityNeedsReviewCount = summary.needsReviewCount;
  const drawerHiddenHardwareCount = summary.hiddenHardwareRowCount;
  const drawerHiddenHardwareNeedsReviewCount =
    summary.hiddenHardwareNeedsReviewCount;

  const hasProductChainCordLengthInDrawer = evaluatedRows.some(
    (r) =>
      r.contract.owner === "PRODUCT" &&
      r.contract.namespace === "custom" &&
      r.contract.destinationKey === "custom.chain_cord_length_in"
  );
  const rawDrawerSubtitle = getDrawerConnectionSubtitle(
    drawer,
    effectivePolicyContext
  );
  const effectiveDrawerSubtitleForCopy =
    hasProductChainCordLengthInDrawer && typeof rawDrawerSubtitle === "string"
      ? rawDrawerSubtitle.replace(
          /^(\d+\/\d+)\s+manual-only\s+ready/,
          "$1 manual / known-18-in-stock ready"
        )
      : rawDrawerSubtitle;

  const presentationSuppressedNotes = [];
  if (drawerHiddenHardwareCount > 0) {
    presentationSuppressedNotes.push(
      `${drawerHiddenHardwareCount} hardware row(s) in this drawer are currently hidden in UI presentation (${drawerHiddenHardwareNeedsReviewCount} of those hidden hardware row(s) have pre-visibility review work), and all ${evaluatedRows.length} evaluated rows remain included in this copy snapshot.`
    );
  }
  if (isFilteredView) {
    presentationSuppressedNotes.push(
      `${suppressedOrFilteredOutDestKeys.length} row(s) are not currently displayed in the UI view due to presentation filtering/filter "${activeFilter}" (${suppressedOrFilteredOutDestKeys.length > 0 ? suppressedOrFilteredOutDestKeys.join(", ") : "none"}), NOT absent on product. All ${evaluatedRows.length} evaluated drawer rows are included below with their exact display status.`
    );
  }

  const drawerIdentityBlock = [
    `--- DRAWER & SESSION IDENTITY ---`,
    `Drawer ID: ${drawer.drawerId} | Drawer Number: ${drawer.drawerNumber ?? "Not recorded"} | Title: ${plainDrawerTitle}`,
    `Drawer Subtitle: ${effectiveDrawerSubtitleForCopy}`,
    `Product Title: ${resolvedProductTitle} | Product GID: ${resolvedProductId}`,
    `Bench Session ID: ${resolvedSessionId} | Bench Revision: ${resolvedRevision} | Baseline Loaded At: ${baselineLoadedAt}`,
    `Row Scope: Complete evaluated drawer dataset (${evaluatedRows.length} evaluated contract row${evaluatedRows.length === 1 ? "" : "s"} included below; active UI filter="${activeFilter || "All"}", displayed in UI=${visibleRows.length}/${evaluatedRows.length})`,
    ...presentationSuppressedNotes.map((note) => `Presentation / Filter Scope Note: ${note}`),
    `Drawer Summary Counts (Pre-Visibility Evaluated): ${summary.totalUniqueCount} total | ${drawerPreVisibilityNeedsReviewCount} needs review | ${drawerMissingApplicableCount} missing applicable | ${drawerUnresolvedApplicabilityCount} applicability unresolved | ${drawerStagedCount} staged | ${drawerApprovedCount} approved (unsaved) | ${drawerKeepOriginalCount} Keep Original | ${drawerHeldAltCount} held AI alternative`
  ].join("\n");

  const fieldBlocks = evaluatedRows.map((row, idx) => {
    const baseBlock = formatDrawerFieldCopyBlock(row, idx + 1, effectivePolicyContext);
    if (!isFilteredView && !row.isHiddenByHardwareToggle) return baseBlock;
    const displayedNow = visibleDestKeySet.has(row.contract.destinationKey);
    const reasonParts = [];
    if (row.isHiddenByHardwareToggle) {
      reasonParts.push("hardware presentation hidden");
    }
    if (isFilteredView) {
      reasonParts.push(`filter "${activeFilter}"`);
    }
    const filterNote = displayedNow
      ? `Displayed in UI (${isFilteredView ? `matches filter "${activeFilter}"` : "shown"}): YES`
      : `Displayed in UI: NO (Hidden in presentation only [${reasonParts.join(", ")}]; not absent)`;
    return `${baseBlock}\n  ${filterNote}`;
  });

  const hasMediaAltDescriptor = evaluatedRows.some(
    (r) => r.contract.destinationKey === "native_image_alt"
  );
  const mediaAltBlock = hasMediaAltDescriptor
    ? buildMediaAltCopySection(currentBaseline)
    : null;

  const bodySections = [
    drawerIdentityBlock,
    `--- DRAWER FIELDS (${evaluatedRows.length}) ---\n\n${fieldBlocks.join("\n\n")}`
  ];
  if (mediaAltBlock) {
    bodySections.push(mediaAltBlock);
  }

  const compiledBodyText = bodySections.join("\n\n");

  const parts = splitReportIntoLosslessParts({
    productTitle: resolvedProductTitle,
    productId: resolvedProductId,
    runIdentity,
    runTimestamp,
    capturedAt,
    sectionLabel,
    bodyText: compiledBodyText,
    targetMaxChars: DRAWER_COPY_TARGET_CHARS,
    hardMaxChars: DRAWER_COPY_HARD_MAX_CHARS
  });

  return {
    mode: `drawer:${drawer.drawerId}`,
    sectionKey: "drawer",
    sectionLabel,
    drawerId: drawer.drawerId,
    productId: resolvedProductId,
    productTitle: resolvedProductTitle,
    runIdentity,
    runTimestamp,
    capturedAt,
    limitUsed: DRAWER_COPY_HARD_MAX_CHARS,
    fullText: compiledBodyText,
    parts,
    activePartIndex: 0
  };
}

export function BenchV2DrawersView({
  activeFilter,
  setActiveFilter,
  totalVisibleFilteredRowCount,
  activeProductId,
  activeProductTitle,
  benchSessionId,
  telemetrySyncStatus,
  validApprovedRowsCount,
  keepOriginalRowsCount,
  visibleDrawerGroups,
  openDrawersById,
  canRetryRefChoicesForCurrentProduct,
  isAnyOperationBusy,
  isMutatingOrSwitchingBusy = undefined,
  currentBaseline,
  isRefChoicesBusy,
  isCurrentRefChoicesBoundAndFresh,
  currentRefChoicesRecord,
  handleToggleDrawer,
  handleLoadStandardizedReferenceChoices,
  handleFieldEditorFocus,
  handleFieldEditorBlur,
  handleSelectPresetOption,
  handleRemoveReferenceChoiceGid = null,
  handleManualProposalChange,
  handleClearDraftProposal,
  handleAcceptAiAlternative,
  handleDismissAiAlternative,
  handleToggleApproval,
  handleToggleKeepOriginal,
  // Optional policy context, working-state & pre-visibility count inputs (safe backward-compatible defaults)
  policyContext = null,
  allowClonePolicyHeldFields = undefined,
  currentProposedMap = undefined,
  currentAiAlternativesMap = undefined,
  currentApprovalsMap = undefined,
  currentKeepOriginalMap = undefined,
  currentScanProposalsMetaMap = undefined,
  retainedFieldEditorsByProduct = undefined,
  lastSaveReport = undefined,
  overallNeedsReviewCount: propOverallNeedsReviewCount = undefined,
  hardwareNeedsReviewCount: propHardwareNeedsReviewCount = undefined,
  hiddenHardwareRowCount: propHiddenHardwareRowCount = undefined,
  unresolvedApplicabilityRowsCount: propUnresolvedApplicabilityRowsCount = undefined,
  showHardwareFields: propShowHardwareFields = undefined
}) {
  const [capturedPacketsByDrawerId, setCapturedPacketsByDrawerId] = useState({});
  const [copyFeedbackByDrawerId, setCopyFeedbackByDrawerId] = useState({});

  const effectivePolicyContext = React.useMemo(
    () =>
      resolveValidatedDrawersViewPolicyContext({
        activeProductId,
        rawPolicyContext: policyContext,
        rawAllowClonePolicyHeldFields: allowClonePolicyHeldFields
      }),
    [activeProductId, policyContext, allowClonePolicyHeldFields]
  );

  const resolvedDrawerGroupsForView = React.useMemo(() => {
    const baseGroups = Array.isArray(visibleDrawerGroups) ? visibleDrawerGroups : [];

    // Primary path: caller already ran evaluateAndFilterBenchV2Drawers under the
    // matching effectivePolicyContext. Reuse the single authoritative evaluation
    // directly with zero redundant re-evaluation and zero contract-only remapping.
    if (
      areEvaluatedDrawerGroupsAlignedWithPolicyContext(
        baseGroups,
        effectivePolicyContext
      )
    ) {
      return baseGroups;
    }

    const hasWorkingStateInputs = Boolean(
      currentProposedMap &&
        typeof currentProposedMap === "object" &&
        !Array.isArray(currentProposedMap)
    );
    const hasRawUnevaluatedDrawers = baseGroups.some(
      (drawer) =>
        !drawer ||
        typeof drawer !== "object" ||
        !Array.isArray(drawer.evaluatedRows) ||
        !Array.isArray(drawer.visibleRows)
    );

    // Authoritative fallback path: when a caller supplies raw/unevaluated drawers
    // or drawers evaluated under a different policyContext, re-evaluate through
    // evaluateAndFilterBenchV2Drawers so contract, observation, validation,
    // approval, actionable scan, missing/unresolved applicability, and hardware
    // visibility presentation remain consistent.
    if (
      isExactProductGid(activeProductId) &&
      (hasWorkingStateInputs || hasRawUnevaluatedDrawers)
    ) {
      const targetGroupIds =
        activeFilter === "All"
          ? new Set(baseGroups.map((g) => g?.drawerId).filter(Boolean))
          : new Set();
      const sourceGroups = getEffectiveDrawerGroups(effectivePolicyContext).filter(
        (g) => targetGroupIds.size === 0 || targetGroupIds.has(g.drawerId)
      );

      const evaluated = evaluateAndFilterBenchV2Drawers({
        activeProductId,
        currentBaseline,
        currentProposedMap: hasWorkingStateInputs ? currentProposedMap : {},
        currentAiAlternativesMap:
          currentAiAlternativesMap && typeof currentAiAlternativesMap === "object"
            ? currentAiAlternativesMap
            : {},
        currentApprovalsMap:
          currentApprovalsMap && typeof currentApprovalsMap === "object"
            ? currentApprovalsMap
            : {},
        currentKeepOriginalMap:
          currentKeepOriginalMap && typeof currentKeepOriginalMap === "object"
            ? currentKeepOriginalMap
            : {},
        currentScanProposalsMetaMap:
          currentScanProposalsMetaMap && typeof currentScanProposalsMetaMap === "object"
            ? currentScanProposalsMetaMap
            : {},
        retainedFieldEditorsByProduct:
          retainedFieldEditorsByProduct && typeof retainedFieldEditorsByProduct === "object"
            ? retainedFieldEditorsByProduct
            : {},
        lastSaveReport: lastSaveReport ?? null,
        activeFilter,
        isRefChoicesBusy: Boolean(isRefChoicesBusy),
        isCurrentRefChoicesBoundAndFresh,
        drawerGroups: sourceGroups,
        policyContext: effectivePolicyContext,
        ...(typeof propShowHardwareFields === "boolean"
          ? { showHardwareFields: propShowHardwareFields }
          : {})
      });

      return evaluated.visibleDrawerGroups;
    }

    // Fail-closed: never perform a contract-only remap that decouples contract
    // writability from observation, validation, and approval metadata.
    if (hasRawUnevaluatedDrawers) {
      return [];
    }

    return baseGroups;
  }, [
    visibleDrawerGroups,
    currentProposedMap,
    activeProductId,
    currentBaseline,
    currentAiAlternativesMap,
    currentApprovalsMap,
    currentKeepOriginalMap,
    currentScanProposalsMetaMap,
    retainedFieldEditorsByProduct,
    lastSaveReport,
    activeFilter,
    isRefChoicesBusy,
    isCurrentRefChoicesBoundAndFresh,
    effectivePolicyContext,
    propShowHardwareFields
  ]);

  // Aggregate unique owner-qualified rows across all supplied evaluated drawers
  // (pre-visibility state; never derived from `visibleRows`).
  const viewPreVisibilitySummary = React.useMemo(() => {
    const combinedEvaluated = [];
    for (let i = 0; i < resolvedDrawerGroupsForView.length; i += 1) {
      const grp = resolvedDrawerGroupsForView[i];
      if (Array.isArray(grp?.evaluatedRows)) {
        combinedEvaluated.push(...grp.evaluatedRows);
      }
    }
    return summarizeEvaluatedRowsForScope(
      combinedEvaluated,
      effectivePolicyContext,
      allowClonePolicyHeldFields
    );
  }, [
    resolvedDrawerGroupsForView,
    effectivePolicyContext,
    allowClonePolicyHeldFields
  ]);

  const effectiveOverallNeedsReviewCount =
    typeof propOverallNeedsReviewCount === "number" &&
    Number.isFinite(propOverallNeedsReviewCount)
      ? propOverallNeedsReviewCount
      : viewPreVisibilitySummary.needsReviewCount;

  const effectiveHardwareNeedsReviewCount =
    typeof propHardwareNeedsReviewCount === "number" &&
    Number.isFinite(propHardwareNeedsReviewCount)
      ? propHardwareNeedsReviewCount
      : viewPreVisibilitySummary.hardwareNeedsReviewCount;

  const effectiveHiddenHardwareRowCount =
    typeof propHiddenHardwareRowCount === "number" &&
    Number.isFinite(propHiddenHardwareRowCount)
      ? propHiddenHardwareRowCount
      : viewPreVisibilitySummary.hiddenHardwareRowCount;

  const effectiveUnresolvedApplicabilityCount =
    typeof propUnresolvedApplicabilityRowsCount === "number" &&
    Number.isFinite(propUnresolvedApplicabilityRowsCount)
      ? propUnresolvedApplicabilityRowsCount
      : viewPreVisibilitySummary.activeUnresolvedApplicabilityCount;

  const isExclusiveOperationBusy =
    typeof isMutatingOrSwitchingBusy === "boolean"
      ? isMutatingOrSwitchingBusy
      : false;

  const isCurrentBaselineBoundToActiveProduct = Boolean(
    currentBaseline &&
      (!activeProductId || currentBaseline.productId === activeProductId)
  );

  const isDrawerRefChoicesRetryDisabled = Boolean(
    isExclusiveOperationBusy ||
      isRefChoicesBusy ||
      !canRetryRefChoicesForCurrentProduct ||
      !isCurrentBaselineBoundToActiveProduct
  );

  const safeValidApprovedCount =
    typeof validApprovedRowsCount === "number" && Number.isFinite(validApprovedRowsCount)
      ? validApprovedRowsCount
      : 0;
  const safeKeepOriginalCount =
    typeof keepOriginalRowsCount === "number" && Number.isFinite(keepOriginalRowsCount)
      ? keepOriginalRowsCount
      : 0;

  const activeRetainedEditorsCount = React.useMemo(() => {
    if (
      !retainedFieldEditorsByProduct ||
      typeof retainedFieldEditorsByProduct !== "object" ||
      !activeProductId
    ) {
      return 0;
    }
    const perProduct = retainedFieldEditorsByProduct[activeProductId];
    if (!perProduct || typeof perProduct !== "object") {
      return 0;
    }
    return Object.values(perProduct).filter((v) => v === true).length;
  }, [retainedFieldEditorsByProduct, activeProductId]);

  const setDrawerCopyError = useCallback((drawerId, errMessage) => {
    setCopyFeedbackByDrawerId((prev) => ({
      ...prev,
      [drawerId]: {
        tone: "error",
        text: errMessage,
        updatedAt: new Date().toISOString()
      }
    }));
  }, []);

  const setDrawerCopySuccess = useCallback((drawerId, okMessage) => {
    setCopyFeedbackByDrawerId((prev) => ({
      ...prev,
      [drawerId]: {
        tone: "success",
        text: okMessage,
        updatedAt: new Date().toISOString()
      }
    }));
  }, []);

  const handleCopyDrawerSnapshot = useCallback(
    (e, drawer, plainDrawerTitle) => {
      if (e && typeof e.stopPropagation === "function") {
        e.stopPropagation();
      }

      const packet = buildSingleDrawerCopyPacket({
        drawer,
        plainDrawerTitle,
        activeFilter,
        activeProductId,
        activeProductTitle,
        benchSessionId,
        telemetrySyncStatus,
        currentBaseline,
        effectivePolicyContext,
        allowClonePolicyHeldFields
      });

      const oversizePart = packet.parts.find(
        (p) => typeof p.text !== "string" || p.text.length >= 7000
      );
      if (oversizePart) {
        setDrawerCopyError(
          drawer.drawerId,
          `Copy aborted: Part ${oversizePart.partNumber} length (${oversizePart.text?.length || 0} chars) reached 7000-character limit.`
        );
        return;
      }

      setCapturedPacketsByDrawerId((prev) => ({
        ...prev,
        [drawer.drawerId]: packet
      }));

      setCopyFeedbackByDrawerId((prev) => ({
        ...prev,
        [drawer.drawerId]: {
          tone: "pending",
          text:
            packet.parts.length > 1
              ? `Copying Part 1 of ${packet.parts.length}...`
              : "Copying drawer to clipboard...",
          updatedAt: new Date().toISOString()
        }
      }));

      copyCapturedTelemetryPart({
        packet,
        partIndex: 0,
        setSafetyError: (errText) => setDrawerCopyError(drawer.drawerId, errText),
        setSafetyMessage: (msgText) => setDrawerCopySuccess(drawer.drawerId, msgText)
      });
    },
    [
      activeFilter,
      activeProductId,
      activeProductTitle,
      benchSessionId,
      telemetrySyncStatus,
      currentBaseline,
      effectivePolicyContext,
      allowClonePolicyHeldFields,
      setDrawerCopyError,
      setDrawerCopySuccess
    ]
  );

  const handleCopyDrawerPart = useCallback(
    (e, drawerId, partIdx) => {
      if (e && typeof e.stopPropagation === "function") {
        e.stopPropagation();
      }

      const existingPacket = capturedPacketsByDrawerId[drawerId];
      if (
        !existingPacket ||
        !Array.isArray(existingPacket.parts) ||
        !existingPacket.parts[partIdx]
      ) {
        setDrawerCopyError(
          drawerId,
          "No captured multi-part drawer snapshot found. Click Copy Drawer first."
        );
        return;
      }

      const targetPart = existingPacket.parts[partIdx];
      if (typeof targetPart.text !== "string" || targetPart.text.length >= 7000) {
        setDrawerCopyError(
          drawerId,
          `Copy aborted: Part ${targetPart.partNumber} length (${targetPart.text?.length || 0} chars) reached 7000-character limit.`
        );
        return;
      }

      setCopyFeedbackByDrawerId((prev) => ({
        ...prev,
        [drawerId]: {
          tone: "pending",
          text: `Copying Part ${targetPart.partNumber} of ${existingPacket.parts.length}...`,
          updatedAt: new Date().toISOString()
        }
      }));

      const updatedPacket = copyCapturedTelemetryPart({
        packet: existingPacket,
        partIndex: partIdx,
        setSafetyError: (errText) => setDrawerCopyError(drawerId, errText),
        setSafetyMessage: (msgText) => setDrawerCopySuccess(drawerId, msgText)
      });

      if (updatedPacket) {
        setCapturedPacketsByDrawerId((prev) => ({
          ...prev,
          [drawerId]: updatedPacket
        }));
      }
    },
    [capturedPacketsByDrawerId, setDrawerCopyError, setDrawerCopySuccess]
  );

  const hasHiddenUnfinishedReviewWork =
    effectiveHiddenHardwareRowCount > 0 && effectiveHardwareNeedsReviewCount > 0;

  return (
    <>
      {/* HONEST EMPTY-FILTER NOTICE WITH ONE-CLICK RETURN TO ALL */}
      {activeFilter !== "All" && totalVisibleFilteredRowCount === 0 && (
        <div
          role="status"
          style={{
            backgroundColor: "#ffffff",
            border:
              (activeFilter === "Needs review" && safeValidApprovedCount > 0) ||
              hasHiddenUnfinishedReviewWork
                ? "2px solid #d97706"
                : "2px solid #2563eb",
            borderRadius: "10px",
            padding: "20px 24px",
            marginBottom: "20px",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "16px"
          }}
        >
          <div style={{ flex: "1 1 520px" }}>
            <div style={{ fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>
              No displayed fields match the &quot;{activeFilter}&quot; filter on {activeProductTitle}
            </div>
            {activeFilter === "Needs review" ? (
              <>
                <div style={{ fontSize: "15px", color: "#334155", marginTop: "4px" }}>
                  0 displayed rows match &quot;Needs review&quot; in the current view ({safeValidApprovedCount} approved draft{safeValidApprovedCount === 1 ? "" : "s"} not yet saved, {safeKeepOriginalCount} Keep Original
                  {activeRetainedEditorsCount > 0
                    ? `, ${activeRetainedEditorsCount} editor${activeRetainedEditorsCount === 1 ? "" : "s"} kept open`
                    : ""}
                  ). Resolved review decisions do NOT mean changes are saved or that every product fact is saved on Shopify.
                </div>
                {hasHiddenUnfinishedReviewWork && (
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "8px 12px",
                      borderRadius: "6px",
                      backgroundColor: "#fff7ed",
                      border: "1px solid #fdba74",
                      color: "#9a3412",
                      fontSize: "14px",
                      fontWeight: 700
                    }}
                  >
                    Hidden Hardware Review Work Exists: {effectiveHiddenHardwareRowCount} hardware row{effectiveHiddenHardwareRowCount === 1 ? "" : "s"} hidden in presentation, including {effectiveHardwareNeedsReviewCount} hardware review item{effectiveHardwareNeedsReviewCount === 1 ? "" : "s"} ({effectiveOverallNeedsReviewCount} total pre-visibility review item{effectiveOverallNeedsReviewCount === 1 ? "" : "s"}). This view is not free of unfinished review work while hardware presentation is hidden.
                  </div>
                )}
                {safeValidApprovedCount > 0 && (
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "8px 12px",
                      borderRadius: "6px",
                      backgroundColor: "#fff7ed",
                      border: "1px solid #fdba74",
                      color: "#9a3412",
                      fontSize: "14px",
                      fontWeight: 700
                    }}
                  >
                    Unsaved Approved Changes Reminder: {safeValidApprovedCount} approved draft change{safeValidApprovedCount === 1 ? " is" : "s are"} staged locally and NOT yet saved to Shopify. Click &quot;Save Approved Changes&quot; above when ready to write them.
                  </div>
                )}
              </>
            ) : (
              <>
                <div style={{ fontSize: "15px", color: "#334155", marginTop: "4px" }}>
                  0 displayed rows match &quot;{activeFilter}&quot; in the current view
                  {effectiveHiddenHardwareRowCount > 0
                    ? ` (${effectiveHiddenHardwareRowCount} hardware row${effectiveHiddenHardwareRowCount === 1 ? "" : "s"} hidden in presentation)`
                    : ""}
                  {activeRetainedEditorsCount > 0
                    ? ` (${activeRetainedEditorsCount} editor${activeRetainedEditorsCount === 1 ? "" : "s"} kept open)`
                    : ""}
                  . All underlying fields, drafts, approvals, and Keep Original decisions remain intact.
                </div>
                {hasHiddenUnfinishedReviewWork && (
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "8px 12px",
                      borderRadius: "6px",
                      backgroundColor: "#fff7ed",
                      border: "1px solid #fdba74",
                      color: "#9a3412",
                      fontSize: "14px",
                      fontWeight: 700
                    }}
                  >
                    Hidden Hardware Review Work Exists: {effectiveHardwareNeedsReviewCount} hardware review item{effectiveHardwareNeedsReviewCount === 1 ? "" : "s"} remain across {effectiveHiddenHardwareRowCount} hidden hardware row{effectiveHiddenHardwareRowCount === 1 ? "" : "s"} ({effectiveOverallNeedsReviewCount} total pre-visibility review item{effectiveOverallNeedsReviewCount === 1 ? "" : "s"}).
                  </div>
                )}
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setActiveFilter("All")}
            style={{
              padding: "10px 18px",
              fontSize: "16px",
              fontWeight: 700,
              backgroundColor: "#1d4ed8",
              color: "#ffffff",
              border: "2px solid #1e3a8a",
              borderRadius: "8px",
              cursor: "pointer"
            }}
          >
            Show All Fields
          </button>
        </div>
      )}

      {/* ALL REORGANIZED DRAWERS — INITIALLY COLLAPSED, PLAIN NAMES, CLEAR EXPAND/COLLAPSE & COPY */}
      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        {resolvedDrawerGroupsForView.map((drawer) => {
          const isOpen = Boolean(openDrawersById[drawer.drawerId]);
          const plainDrawerTitle = PLAIN_DRAWER_TITLES[drawer.drawerId] || drawer.heading;

          const evaluatedRows = Array.isArray(drawer.evaluatedRows)
            ? drawer.evaluatedRows
            : [];
          const visibleRows = Array.isArray(drawer.visibleRows)
            ? drawer.visibleRows
            : [];

          const drawerSummary = summarizeEvaluatedRowsForScope(
            evaluatedRows,
            effectivePolicyContext,
            allowClonePolicyHeldFields
          );

          const drawerApprovedCount = drawerSummary.approvedCount;
          const drawerStagedCount = drawerSummary.stagedCount;
          const drawerHeldAltCount = drawerSummary.heldAltCount;
          const drawerMissingApplicableCount =
            drawerSummary.activeMissingApplicableCount;
          const drawerUnresolvedApplicabilityCount =
            drawerSummary.activeUnresolvedApplicabilityCount;
          const drawerNeedsReviewCount = drawerSummary.needsReviewCount;

          // Pre-visibility hardware metrics on the drawer: prefer supplied numeric
          // drawer values when valid, else evaluated pre-visibility drawer rows.
          const preVisHardwareRowCount =
            typeof drawer.hardwareRowCount === "number" &&
            Number.isFinite(drawer.hardwareRowCount)
              ? drawer.hardwareRowCount
              : drawerSummary.hardwareRowCount;
          const preVisHiddenHardwareRowCount =
            typeof drawer.hiddenHardwareRowCount === "number" &&
            Number.isFinite(drawer.hiddenHardwareRowCount)
              ? drawer.hiddenHardwareRowCount
              : drawerSummary.hiddenHardwareRowCount;
          const preVisHardwareNeedsReviewCount =
            typeof drawer.hardwareNeedsReviewCount === "number" &&
            Number.isFinite(drawer.hardwareNeedsReviewCount)
              ? drawer.hardwareNeedsReviewCount
              : drawerSummary.hardwareNeedsReviewCount;

          const isProtectedDrawer =
            isProtectedOnlyDrawerId(drawer.drawerId) ||
            drawer.drawerId === "parked_variant_and_protected_apps";
          const hasWritableRowInDrawer = evaluatedRows.some(
            (r) => r?.contract?.isWritableInBatch1 === true
          );
          const isLockedParkedOrProtectedDrawer =
            isProtectedDrawer ||
            (isParkedOrProtectedDrawerId(drawer.drawerId) &&
              (isDrawerLockedInContext(drawer.drawerId, effectivePolicyContext) ||
                !hasWritableRowInDrawer));

          const hasWritableShopifyRefInDrawer = evaluatedRows.some(
            (r) => r.contract.namespace === "shopify" && r.contract.isWritableInBatch1 === true
          );
          const hasMediaAltDescriptorInDrawer = evaluatedRows.some(
            (r) => r.contract.destinationKey === "native_image_alt"
          );

          const drawerSubtitleLabel = getDrawerConnectionSubtitle(
            drawer,
            effectivePolicyContext
          );

          const currentProductId =
            activeProductId ||
            currentBaseline?.productId ||
            telemetrySyncStatus?.productId ||
            null;
          const rawCachedPacket = capturedPacketsByDrawerId[drawer.drawerId] || null;
          const cachedPacket =
            rawCachedPacket &&
            (!currentProductId || rawCachedPacket.productId === currentProductId)
              ? rawCachedPacket
              : null;
          const copyFeedback = copyFeedbackByDrawerId[drawer.drawerId] || null;

          const hasPresentationSuppressionInDrawer =
            preVisHiddenHardwareRowCount > 0 ||
            (activeFilter && activeFilter !== "All" && visibleRows.length !== evaluatedRows.length);

          return (
            <section
              key={drawer.drawerId}
              aria-label={plainDrawerTitle}
              style={{
                backgroundColor: "#ffffff",
                border:
                  (drawer.isImplementedInBatch1 || hasWritableRowInDrawer) &&
                  !isLockedParkedOrProtectedDrawer
                    ? "2px solid #64748b"
                    : "1px solid #94a3b8",
                borderRadius: "10px",
                overflow: "hidden"
              }}
            >
              {/* DRAWER HEADER BAR */}
              <div
                style={{
                  padding: "16px 20px",
                  backgroundColor: isOpen ? "#e2e8f0" : "#ffffff",
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  borderBottom: isOpen ? "2px solid #94a3b8" : "none"
                }}
              >
                <div style={{ flex: "1 1 380px" }}>
                  <h2 style={{ margin: 0, fontSize: "19px", fontWeight: 700, color: "#0f172a" }}>
                    {plainDrawerTitle}
                  </h2>
                  <div style={{ fontSize: "14px", color: "#334155", marginTop: "2px" }}>
                    {drawerSubtitleLabel} &bull;{" "}
                    {!hasPresentationSuppressionInDrawer
                      ? `${drawerSummary.totalUniqueCount} fields`
                      : `${visibleRows.length} displayed of ${drawerSummary.totalUniqueCount} evaluated fields`}
                    {drawerNeedsReviewCount > 0 &&
                      ` • ${drawerNeedsReviewCount} needs review`}
                    {drawerMissingApplicableCount > 0 &&
                      ` • ${drawerMissingApplicableCount} missing applicable`}
                    {drawerUnresolvedApplicabilityCount > 0 &&
                      ` • ${drawerUnresolvedApplicabilityCount} applicability unresolved`}
                    {drawerStagedCount > 0 && ` • ${drawerStagedCount} staged`}
                    {drawerApprovedCount > 0 && ` • ${drawerApprovedCount} approved (unsaved)`}
                    {drawerHeldAltCount > 0 && ` • ${drawerHeldAltCount} AI alternative`}
                    {preVisHiddenHardwareRowCount > 0 &&
                      ` • ${preVisHiddenHardwareRowCount} hardware hidden in view`}
                    {preVisHiddenHardwareRowCount > 0 &&
                      preVisHardwareNeedsReviewCount > 0 &&
                      ` (hidden hardware: ${preVisHardwareNeedsReviewCount} needs review)`}
                    {preVisHardwareRowCount > 0 &&
                      preVisHiddenHardwareRowCount === 0 &&
                      preVisHardwareNeedsReviewCount > 0 &&
                      ` (hardware: ${preVisHardwareNeedsReviewCount} needs review)`}
                  </div>

                  {copyFeedback && (
                    <div
                      role="status"
                      style={{
                        marginTop: "6px",
                        fontSize: "13px",
                        fontWeight: 600,
                        color:
                          copyFeedback.tone === "error"
                            ? "#991b1b"
                            : copyFeedback.tone === "success"
                              ? "#166534"
                              : "#334155"
                      }}
                    >
                      {copyFeedback.text}
                    </div>
                  )}
                </div>

                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "8px",
                    alignItems: "center"
                  }}
                >
                  {hasWritableShopifyRefInDrawer &&
                    canRetryRefChoicesForCurrentProduct && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLoadStandardizedReferenceChoices();
                        }}
                        disabled={isDrawerRefChoicesRetryDisabled}
                        style={{
                          padding: "8px 14px",
                          fontSize: "15px",
                          fontWeight: 700,
                          backgroundColor: isDrawerRefChoicesRetryDisabled
                            ? "#cbd5e1"
                            : "#0f766e",
                          color: isDrawerRefChoicesRetryDisabled
                            ? "#334155"
                            : "#ffffff",
                          border: "2px solid #115e59",
                          borderRadius: "8px",
                          cursor: isDrawerRefChoicesRetryDisabled
                            ? "not-allowed"
                            : "pointer"
                        }}
                      >
                        Retry Reference Choices
                      </button>
                    )}

                  <button
                    type="button"
                    onClick={(e) => handleCopyDrawerSnapshot(e, drawer, plainDrawerTitle)}
                    style={{
                      padding: "8px 14px",
                      fontSize: "14px",
                      fontWeight: 700,
                      backgroundColor: "#eff6ff",
                      color: "#1e3a8a",
                      border: "2px solid #2563eb",
                      borderRadius: "8px",
                      cursor: "pointer"
                    }}
                  >
                    {cachedPacket && cachedPacket.parts.length > 1
                      ? `Copy Drawer (${cachedPacket.parts.length} Parts)`
                      : "Copy Drawer"}
                  </button>

                  {cachedPacket &&
                    Array.isArray(cachedPacket.parts) &&
                    cachedPacket.parts.length > 1 &&
                    cachedPacket.parts.map((part, pIdx) => {
                      const isActivePart = cachedPacket.activePartIndex === pIdx;
                      return (
                        <button
                          key={`${drawer.drawerId}_part_${part.partNumber}`}
                          type="button"
                          onClick={(e) => handleCopyDrawerPart(e, drawer.drawerId, pIdx)}
                          style={{
                            padding: "6px 10px",
                            fontSize: "13px",
                            fontWeight: 700,
                            backgroundColor: isActivePart ? "#1d4ed8" : "#ffffff",
                            color: isActivePart ? "#ffffff" : "#1e3a8a",
                            border: "1px solid #1d4ed8",
                            borderRadius: "6px",
                            cursor: "pointer"
                          }}
                        >
                          Copy Part {part.partNumber}/{cachedPacket.parts.length} ({part.charCount}c)
                        </button>
                      );
                    })}

                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleToggleDrawer(drawer.drawerId);
                    }}
                    style={{
                      padding: "8px 16px",
                      fontSize: "15px",
                      fontWeight: 700,
                      backgroundColor: isOpen ? "#0f172a" : "#f8fafc",
                      color: isOpen ? "#ffffff" : "#0f172a",
                      border: "2px solid #334155",
                      borderRadius: "8px",
                      cursor: "pointer"
                    }}
                  >
                    {isOpen ? "Close Drawer" : "Open Drawer"}
                  </button>
                </div>
              </div>

              {/* DRAWER BODY — VISIBLE FIELDS IN DRAWER */}
              {isOpen && (
                <div style={{ padding: "18px 20px", backgroundColor: "#f8fafc" }}>
                  {/* STANDARDIZED REFERENCE CHOICES STATUS BAR FOR ANY DRAWER WITH WRITABLE SHOPIFY.* FIELDS */}
                  {hasWritableShopifyRefInDrawer && (
                    <div
                      style={{
                        marginBottom: "16px",
                        padding: "14px 16px",
                        backgroundColor: "#ffffff",
                        border: "2px solid #0f766e",
                        borderRadius: "8px",
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "12px"
                      }}
                    >
                      <div style={{ flex: "1 1 480px" }}>
                        <div style={{ fontWeight: 700, fontSize: "16px", color: "#0f172a" }}>
                          Standardized Reference Verification ({plainDrawerTitle})
                        </div>
                        <div style={{ fontSize: "14px", color: "#334155", marginTop: "4px" }}>
                          {isRefChoicesBusy
                            ? "Loading and verifying Metaobject reference choices from Shopify..."
                            : isCurrentRefChoicesBoundAndFresh && currentRefChoicesRecord
                              ? currentRefChoicesRecord.summary
                              : "Reference choices load automatically when the product baseline is ready."}
                        </div>
                      </div>
                      {canRetryRefChoicesForCurrentProduct && (
                        <button
                          type="button"
                          onClick={handleLoadStandardizedReferenceChoices}
                          disabled={isDrawerRefChoicesRetryDisabled}
                          style={{
                            padding: "9px 16px",
                            fontSize: "15px",
                            fontWeight: 700,
                            backgroundColor: isDrawerRefChoicesRetryDisabled
                              ? "#cbd5e1"
                              : "#0f766e",
                            color: isDrawerRefChoicesRetryDisabled
                              ? "#334155"
                              : "#ffffff",
                            border: "2px solid #115e59",
                            borderRadius: "8px",
                            cursor: isDrawerRefChoicesRetryDisabled
                              ? "not-allowed"
                              : "pointer"
                          }}
                        >
                          Retry Reference Choices
                        </button>
                      )}
                    </div>
                  )}

                  {/* PER-IMAGE NATIVE MEDIA ALT BASELINE INSPECTION IN DRAWER WITH native_image_alt */}
                  {hasMediaAltDescriptorInDrawer &&
                    Array.isArray(currentBaseline?.nativeTargets?.media?.edges) && (
                      <div
                        style={{
                          marginBottom: "16px",
                          padding: "14px 16px",
                          backgroundColor: "#ffffff",
                          border: "1px solid #94a3b8",
                          borderRadius: "8px"
                        }}
                      >
                        <div style={{ fontWeight: 700, fontSize: "16px", marginBottom: "8px" }}>
                          Saved Photo Alt Text ({currentBaseline.nativeTargets.media.edges.length}{" "}
                          photos — Actual photo alt writes remain blocked until server media isolation is verified)
                        </div>
                        <div
                          style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
                            gap: "10px"
                          }}
                        >
                          {currentBaseline.nativeTargets.media.edges.map(({ node }, idx) => (
                            <div
                              key={node.id || idx}
                              style={{
                                padding: "10px 12px",
                                backgroundColor: "#f8fafc",
                                border: "1px solid #cbd5e1",
                                borderRadius: "6px",
                                fontSize: "15px"
                              }}
                            >
                              <div style={{ fontWeight: 600 }}>Photo {idx + 1}</div>
                              <div style={{ marginTop: "4px" }}>
                                {node.alt ? (
                                  <span>{node.alt}</span>
                                ) : (
                                  <span style={{ color: "#475569" }}>Not set</span>
                                )}
                              </div>
                              <details style={{ marginTop: "6px", fontSize: "13px" }}>
                                <summary style={{ cursor: "pointer", color: "#475569" }}>
                                  Photo ID
                                </summary>
                                <code>{node.id}</code>
                              </details>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                  {/* EMPTY DRAWER FILTER STATE */}
                  {visibleRows.length === 0 ? (
                    <div
                      style={{
                        padding: "14px 16px",
                        backgroundColor: "#ffffff",
                        border: "1px solid #cbd5e1",
                        borderRadius: "8px",
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "12px",
                        fontSize: "15px",
                        color: "#334155"
                      }}
                    >
                      <span>
                        0 displayed fields in {plainDrawerTitle} match the &quot;{activeFilter}&quot; filter
                        {preVisHiddenHardwareRowCount > 0
                          ? ` (${preVisHiddenHardwareRowCount} hardware row${preVisHiddenHardwareRowCount === 1 ? "" : "s"} hidden in presentation; ${preVisHardwareNeedsReviewCount} hidden hardware need${preVisHardwareNeedsReviewCount === 1 ? "s" : ""} review)`
                          : ""}
                        .
                      </span>
                      <button
                        type="button"
                        onClick={() => setActiveFilter("All")}
                        style={{
                          padding: "6px 12px",
                          fontSize: "14px",
                          fontWeight: 700,
                          backgroundColor: "#f1f5f9",
                          color: "#0f172a",
                          border: "1px solid #475569",
                          borderRadius: "6px",
                          cursor: "pointer"
                        }}
                      >
                        Show All Fields
                      </button>
                    </div>
                  ) : (
                    /* FIELD CARDS */
                    <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
                      {visibleRows.map((row) => (
                        <BenchV2FieldCard
                          key={getRowCanonicalKeyForDedupe(row) || row.contract.destinationKey}
                          row={row}
                          isAnyOperationBusy={isAnyOperationBusy}
                          isRefChoicesBusy={isRefChoicesBusy}
                          isCurrentRefChoicesBoundAndFresh={isCurrentRefChoicesBoundAndFresh}
                          currentRefChoicesRecord={currentRefChoicesRecord}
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
                          policyContext={effectivePolicyContext}
                          allowClonePolicyHeldFields={
                            effectivePolicyContext ? true : undefined
                          }
                          missingApplicableFactMeta={row.missingApplicableFactMeta}
                          unresolvedApplicabilityMeta={row.unresolvedApplicabilityMeta}
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}