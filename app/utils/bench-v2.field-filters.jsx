// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 FIELD FILTERING & DRAWER EVALUATION MODULE
// File: app/utils/bench-v2.field-filters.jsx
// ==========================================================================

import {
  BENCH_V2_DRAWER_GROUPS,
  isExactProductGid,
  isParkedOrProtectedDrawerId,
  isProtectedOnlyDrawerId,
  isDrawerLockedInContext,
  getEffectiveDrawerGroups,
  buildContractPolicyContext,
  isManualOnlyNoAiDestination,
  checkExistingWriterStringFidelity,
  evaluateDestinationTypeAndCompleteness,
  evaluateBenchV2FieldRow,
  isKeepOriginalRecordValid
} from "./bench-v2.contract.jsx";
import {
  CHANNEL_FLOW_SOURCE_STATES
} from "./meta-injector.channel-flow-contract.jsx";
import {
  evaluateProductChannelAndCategoryFlow
} from "./meta-injector.channel-flow-evaluator.jsx";
import {
  BENCH_V2_HARDWARE_VISIBILITY_CANONICAL_IDENTITIES,
  isHardwareVisibilityFieldContract,
  UNRESOLVED_APPLICABILITY_MANUAL_OR_CONDITIONAL_RULES,
  CATEGORY_OR_INCOMPLETE_REF_HELD_DISPOSITION,
  isContractRowLockedByParkedOrProtectedPolicy,
  isRowConfirmedCategoryIneligible,
  shouldSuppressConfirmedCategoryIneligibleNoOpScanHold,
  evaluateActionableScanProposalMeta,
  evaluateUnresolvedApplicabilityFactMeta,
  resolveBenchV2ActiveInputReviewState,
  doesBenchV2RowNeedReview,
  deduplicateRowsByCanonicalIdentity
} from "./bench-v2.review-visibility.jsx";

export {
  BENCH_V2_HARDWARE_VISIBILITY_CANONICAL_IDENTITIES,
  isHardwareVisibilityFieldContract,
  UNRESOLVED_APPLICABILITY_MANUAL_OR_CONDITIONAL_RULES,
  CATEGORY_OR_INCOMPLETE_REF_HELD_DISPOSITION,
  isRowConfirmedCategoryIneligible,
  shouldSuppressConfirmedCategoryIneligibleNoOpScanHold,
  evaluateActionableScanProposalMeta,
  evaluateUnresolvedApplicabilityFactMeta,
  resolveBenchV2ActiveInputReviewState,
  doesBenchV2RowNeedReview,
  deduplicateRowsByCanonicalIdentity
};

export const BENCH_V2_FILTER_OPTIONS = Object.freeze([
  { label: "All Fields (Default)", value: "All" },
  { label: "Ineligible only", value: "Ineligible only" },
  { label: "Needs Review", value: "Needs review" },
  { label: "Proposed Changes", value: "Proposed changes" },
  { label: "Conflicts & Held Alternatives", value: "Conflicts" },
  { label: "Blank / Not Set", value: "Blank" },
  { label: "Source: Shopify (Saved)", value: "Shopify" },
  { label: "Source: Gemini", value: "Gemini" },
  { label: "Source: Vision", value: "Vision" },
  { label: "Source: Geo Library", value: "Geo Library" },
  { label: "Source: Derived", value: "Derived" },
  { label: "Source: Manual", value: "Manual" }
]);

const PERMITTED_CATEGORY_CONSTRAINTS_SUFFIX_REGEX =
  /\s*\(permitted category constraints:[^)]*\)/gi;
const DEFINITION_CONSTRAINTS_BRACKET_LIST_REGEX =
  /(\bCategory constraint mismatch on\s+[^\s:]+\s*:\s*product category\s+(?:"[^"]*"|\S+)\s+is not permitted)\s+by definition constraints\s*\[[^\]]*\]/gi;

/**
- Evaluates whether a Bench V2 row represents a canonical GENUINELY_MISSING_APPLICABLE
- input from `evaluateProductChannelAndCategoryFlow` that requires human attention
- under `Needs review` even when no AI proposal or unresolved scan candidate exists.
 *
- Strict boundaries:
- - Never guesses or turns every blank into an error: requires canonical
-   `factEvaluation.sourceState === CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE`
-   and `factEvaluation.readComplete === true` (excluding `DOCUMENTED_HOLD_OR_PARKED`,
-   `ABSENT_NOT_APPLICABLE_CONFIRMED`, `ABSENT_UNKNOWN_APPLICABILITY`, and
-   `UNREAD_OR_INCOMPLETE`).
- - Requires a writable contract in the effective policy context, complete live
-   baseline blank evidence, and `typeAndCompleteness.ready === true` (never flags
-   parked/protected rows, confirmed category-ineligible fields, or incomplete reads).
- - Excluded once verified saved in the last save report (`verifiedInLastSave === true`).
- - Does NOT auto-fill, auto-stage, or auto-approve any value; overlapping inert
-   verified reference remedy metadata is informational only.
 */
export function evaluateMissingApplicableFactMeta({
  contract,
  baselineObservation: obs,
  typeAndCompleteness = null,
  flowFactEvaluation = null,
  overlappingRemedyCandidate = null,
  verifiedInLastSave = false,
  isConfirmedCategoryIneligible = false,
  policyContext = null,
  allowClonePolicyHeldFields = undefined,
  activeProductId = null,
  currentBaseline = null
}) {
  if (
    !contract ||
    !obs ||
    !flowFactEvaluation ||
    typeof flowFactEvaluation !== "object"
  ) {
    return null;
  }

  if (
    flowFactEvaluation.sourceState !==
      CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE ||
    flowFactEvaluation.readComplete !== true
  ) {
    return null;
  }

  if (verifiedInLastSave || isConfirmedCategoryIneligible === true) {
    return null;
  }

  const resolvedProductIdForContext =
    typeof activeProductId === "string" && activeProductId.trim() !== ""
      ? activeProductId
      : typeof currentBaseline?.productId === "string"
        ? currentBaseline.productId
        : typeof policyContext?.productId === "string"
          ? policyContext.productId
          : null;
  const effectivePolicyContext = buildContractPolicyContext(
    resolvedProductIdForContext,
    policyContext,
    allowClonePolicyHeldFields
  );

  if (
    contract.isWritableInBatch1 !== true ||
    isContractRowLockedByParkedOrProtectedPolicy(contract, effectivePolicyContext)
  ) {
    return null;
  }

  if (obs.evidenceAvailable !== true) {
    return null;
  }

  const isConfirmedBlankInBench =
    obs.presence === "absent" ||
    obs.presence === "null" ||
    obs.presence === "empty_string" ||
    (contract.destinationKey === "native_image_alt" &&
      obs.allMediaAltsBlank === true) ||
    (contract.namespace === "shopify" &&
      typeof obs.rawValue === "string" &&
      obs.rawValue.trim() === "[]");

  if (!isConfirmedBlankInBench) {
    return null;
  }

  const resolvedTypeCheck =
    typeAndCompleteness ||
    evaluateDestinationTypeAndCompleteness({
      contract,
      baselineObs: obs
    });

  if (!resolvedTypeCheck || resolvedTypeCheck.ready !== true) {
    return null;
  }

  const rawReason =
    typeof flowFactEvaluation.sourceStateNote === "string" &&
    flowFactEvaluation.sourceStateNote.trim() !== ""
      ? flowFactEvaluation.sourceStateNote.trim()
      : "Applicable input is currently blank and has no staged proposal.";

  const hasOverlappingRemedy = Boolean(
    overlappingRemedyCandidate &&
      typeof overlappingRemedyCandidate === "object" &&
      overlappingRemedyCandidate.destinationKey === contract.destinationKey &&
      typeof overlappingRemedyCandidate.matchedCanonicalLabel === "string" &&
      overlappingRemedyCandidate.matchedCanonicalLabel.trim() !== ""
  );

  const remedyHint = hasOverlappingRemedy
    ? ` Verified reference candidate "${overlappingRemedyCandidate.matchedCanonicalLabel.trim()}" (${overlappingRemedyCandidate.matchedMetaobjectGid}) overlaps this missing fact (optional unapproved draft available in Channel Flow Inspector or select from verified choices above).`
    : contract.namespace === "shopify"
      ? " No AI proposal is staged; choose a verified Metaobject entry above if one matches, or leave unset until a valid entry exists."
      : "";

  const summaryText = `Missing applicable input: ${rawReason}${remedyHint}`;

  return Object.freeze({
    isMissingApplicable: true,
    destinationKey: contract.destinationKey,
    owner: contract.owner,
    sourceState: flowFactEvaluation.sourceState,
    reason: rawReason,
    hasOverlappingVerifiedRemedyCandidate: hasOverlappingRemedy,
    overlappingRemedyLabel: hasOverlappingRemedy
      ? overlappingRemedyCandidate.matchedCanonicalLabel.trim()
      : null,
    overlappingRemedyGid: hasOverlappingRemedy
      ? overlappingRemedyCandidate.matchedMetaobjectGid || null
      : null,
    reviewStatusLabel: "Missing Applicable Input (Needs Human Review)",
    tone: "warning",
    summaryText
  });
}

function buildCanonicalChannelFlowLookupForBench({
  activeProductId,
  currentBaseline,
  isCurrentRefChoicesBoundAndFresh = undefined
}) {
  if (
    !currentBaseline ||
    typeof currentBaseline !== "object" ||
    !isExactProductGid(currentBaseline.productId)
  ) {
    return null;
  }

  if (
    activeProductId !== null &&
    activeProductId !== undefined &&
    (!isExactProductGid(activeProductId) ||
      currentBaseline.productId !== activeProductId)
  ) {
    return null;
  }

  let snapshotForFlow = currentBaseline;
  if (isCurrentRefChoicesBoundAndFresh === false) {
    snapshotForFlow = { ...currentBaseline };
    delete snapshotForFlow.standardizedReferenceResolutions;
    delete snapshotForFlow.verifiedReferenceEntriesByDestination;
  }

  const flowEvaluation = evaluateProductChannelAndCategoryFlow({
    snapshot: snapshotForFlow,
    channelMappingSnapshots: null,
    customSimulationExpressions: null
  });

  const factEvaluationsByDestination = new Map();
  const factEvaluationsByCanonicalId = new Map();
  if (Array.isArray(flowEvaluation?.factEvaluations)) {
    for (let i = 0; i < flowEvaluation.factEvaluations.length; i += 1) {
      const fact = flowEvaluation.factEvaluations[i];
      if (fact && typeof fact.destinationKey === "string") {
        factEvaluationsByDestination.set(fact.destinationKey, fact);
        if (typeof fact.owner === "string" && fact.owner.trim() !== "") {
          factEvaluationsByCanonicalId.set(`${fact.owner}:${fact.destinationKey}`, fact);
        }
      }
    }
  }

  const remedyCandidatesByDestination = new Map();
  if (Array.isArray(flowEvaluation?.inertRemedyCandidates)) {
    for (let i = 0; i < flowEvaluation.inertRemedyCandidates.length; i += 1) {
      const rem = flowEvaluation.inertRemedyCandidates[i];
      if (rem && typeof rem.destinationKey === "string") {
        remedyCandidatesByDestination.set(rem.destinationKey, rem);
      }
    }
  }

  const summaryCounts = flowEvaluation?.summaryCounts || null;
  const otherStatusFactsCount = summaryCounts
    ? (summaryCounts.documentedHoldCount || 0) +
      (summaryCounts.absentConfirmedInapplicableCount || 0) +
      (summaryCounts.absentUnknownApplicabilityCount || 0) +
      (summaryCounts.unreadOrIncompleteCount || 0)
    : 0;

  return Object.freeze({
    flowEvaluation,
    factEvaluationsByDestination,
    factEvaluationsByCanonicalId,
    remedyCandidatesByDestination,
    summaryCounts: summaryCounts
      ? Object.freeze({
          ...summaryCounts,
          otherStatusFactsCount
        })
      : null
  });
}

export function formatRawBaselineValueForInspection(baselineObs) {
  if (!baselineObs) return "Unavailable";
  if (!baselineObs.evidenceAvailable) {
    if (baselineObs.presence === "unknown_incomplete_read") {
      return "[UNKNOWN — INCOMPLETE READ (Cannot Infer Absence)]";
    }
    if (baselineObs.presence === "multiple_variants_hold") {
      return "[HELD — MULTIPLE VARIANTS (Single-Variant Target Required)]";
    }
    if (baselineObs.presence === "zero_variants_hold") {
      return "[HELD — ZERO VARIANTS]";
    }
    if (
      baselineObs.presence === "unsupported_shipping_weight_unit" ||
      baselineObs.presence === "invalid_shipping_weight_baseline"
    ) {
      return `[UNAVAILABLE — ${
        baselineObs.presence === "unsupported_shipping_weight_unit"
          ? "UNSUPPORTED SHIPPING WEIGHT UNIT"
          : "INVALID SHIPPING WEIGHT BASELINE"
      }${
        baselineObs.destinationDefError ? ` (${baselineObs.destinationDefError})` : ""
      }]`;
    }
    return `[UNAVAILABLE — ${baselineObs.presence}]`;
  }
  if (baselineObs.presence === "absent") {
    if (baselineObs.isEmptyMediaCollection === true && baselineObs.mediaCount === 0) {
      return "[ABSENT — Verified 0 MediaImage Nodes on Product]";
    }
    return "[ABSENT — Verified Not Set on Owner]";
  }
  if (baselineObs.presence === "null") {
    return "[NULL]";
  }
  if (baselineObs.presence === "empty_string") {
    return '[EMPTY STRING ""]';
  }
  const raw = baselineObs.rawValue;
  if (typeof raw === "object" && raw !== null) {
    return JSON.stringify(raw);
  }
  return String(raw);
}

export function formatReadableSavedValue(baselineObs, usesMeaningDisplay, baselineDisplayValue) {
  if (!baselineObs) return "Not loaded";
  if (!baselineObs.evidenceAvailable) {
    if (baselineObs.presence === "unknown_incomplete_read") {
      return "Read incomplete (cannot confirm if empty)";
    }
    if (baselineObs.presence === "multiple_variants_hold") {
      return "Held (multiple variants on product)";
    }
    if (baselineObs.presence === "zero_variants_hold") {
      return "Held (zero variants on product)";
    }
    if (baselineObs.presence === "unsupported_shipping_weight_unit") {
      return "Unsupported shipping weight unit (OUNCES required)";
    }
    if (baselineObs.presence === "invalid_shipping_weight_baseline") {
      return "Invalid shipping weight baseline";
    }
    return "Not available";
  }
  if (baselineObs.presence === "absent") {
    if (baselineObs.isEmptyMediaCollection === true && baselineObs.mediaCount === 0) {
      return "0 photos on product";
    }
    return "Not set";
  }
  if (baselineObs.presence === "null" || baselineObs.presence === "empty_string") {
    return "Empty";
  }
  if (
    baselineObs.destinationKey === "native_shipping_weight" &&
    baselineObs.shippingWeightUnit === "OUNCES" &&
    typeof baselineObs.rawValue === "string"
  ) {
    return `${baselineObs.rawValue} oz (OUNCES)`;
  }
  if (
    baselineObs.destinationKey === "native_image_alt" &&
    Array.isArray(baselineObs.mediaAltEntries) &&
    baselineObs.mediaAltEntries.length > 0
  ) {
    const populatedCount = baselineObs.mediaAltEntries.filter(
      (entry) => typeof entry?.altText === "string" && entry.altText !== ""
    ).length;
    const totalCount = baselineObs.mediaAltEntries.length;
    return `${totalCount} verified photo${totalCount === 1 ? "" : "s"} (${populatedCount} with saved alt text, ${
      totalCount - populatedCount
    } blank) — ${String(baselineObs.rawValue ?? "")}`;
  }
  if (usesMeaningDisplay && typeof baselineDisplayValue === "string" && baselineDisplayValue !== "") {
    return baselineDisplayValue;
  }
  const raw = baselineObs.rawValue;
  if (typeof raw === "object" && raw !== null) {
    return JSON.stringify(raw);
  }
  return String(raw);
}

export const PLAIN_DRAWER_TITLES = Object.freeze({
  manual_stone_scale_price: "1. Manual Stone Measurements & Price Baseline",
  manual_fit_and_chain_measurements: "2. Manual Chain, Fit & Opening Measurements",
  manual_title_and_collection_date: "3. Manual Product Title & Collection Date",
  identity_and_classification: "4. Piece Identity, Material & OOAK",
  appearance_color_and_shape: "5. Appearance, Cut, Color & Finish",
  treatment_and_disclosure: "6. Treatment & Disclosure",
  origin_and_provenance: "7. Origin, Collection & Provenance",
  setting_and_hardware: "8. Setting, Chain & Hardware",
  seo_and_media_alts: "9. SEO Titles, Meta Description & Photo Alts",
  descriptions_and_narrative: "10. Product Descriptions (Substantive Text)",
  virtualDescriptionReview: "Product Descriptions (Substantive Text)",
  geology_physical_properties: "11. Geology: Physical & Optical Properties",
  geology_composition_and_time: "12. Geology: Class, Composition, Formation & Deep Time",
  channel_and_demographic: "13. Google Channel & Demographic Attributes",
  parked_story_and_bench_notes: "14. Parked Story, Character & Studio Notes (Read-Only)",
  parked_variant_and_protected_apps: "15. Protected Third-Party App Fields (Read-Only)"
});

export function cleanFieldHeading(rawLabel) {
  if (typeof rawLabel !== "string") return "";
  return rawLabel
    .replace(/\s*\(custom\.[^)]+\)/gi, "")
    .replace(/\s*\(mm-google-shopping\.[^)]+\)/gi, "")
    .replace(/\s*\(Saved Compatibility\s*—\s*Read-Only\)/gi, "")
    .replace(/\s*\(Legacy Variant Compatibility\s*—\s*Read-Only\)/gi, "")
    .replace(/\s*\(Read-Only in Batch 1\)/gi, "")
    .replace(/\s*\(Unverified Hold\)/gi, "")
    .replace(/\s*\(Variant-Owned Hold\)/gi, "")
    .replace(/\s*\(Read-Only Hold\)/gi, "")
    .replace(/\s*\(Custom Compatibility\s*—\s*Read-Only\)/gi, "")
    .replace(/\s*\(Task-Restricted Read-Only\)/gi, "")
    .replace(/\s*\(Parked\s*—\s*Read-Only\)/gi, "")
    .replace(/\s*\(Parked \/ Source Context\s*—\s*Read-Only\)/gi, "")
    .replace(/\s*\(Parked Variant[^)]*\)/gi, "")
    .replace(/\s*\(Excluded Variant[^)]*\)/gi, "")
    .replace(/\s*\(Protected\s*—\s*Read-Only\)/gi, "")
    .trim();
}

export function stripPermittedCategoryConstraintsFromNotice(reasonText) {
  if (typeof reasonText !== "string") return reasonText;
  return reasonText
    .replace(PERMITTED_CATEGORY_CONSTRAINTS_SUFFIX_REGEX, "")
    .replace(DEFINITION_CONSTRAINTS_BRACKET_LIST_REGEX, "$1");
}

export function hasCategoryIneligibleDisplayContext(row, candidateText) {
  if (
    row?.isConfirmedCategoryIneligible === true ||
    row?.baselineObservation?.categoryEligibility?.status === "category_ineligible"
  ) {
    return true;
  }
  if (typeof candidateText !== "string" || candidateText === "") {
    return false;
  }
  return (
    (/\bis not eligible for product category\b/i.test(candidateText) &&
      /\(permitted category constraints:[^)]*\)/i.test(candidateText)) ||
    (/\bCategory constraint mismatch on\s+[^\s:]+\s*:\s*product category\s+(?:"[^"]*"|\S+)\s+is not permitted\s+by definition constraints\s*\[[^\]]*\]/i.test(
      candidateText
    ))
  );
}

export function getShortPlainNotice(row, isRefChoicesBusy = false) {
  const {
    contract,
    baselineObservation: obs,
    typeAndCompleteness,
    referenceEvidence,
    hasProposalKey,
    proposedValue,
    heldAiAlternative,
    scanProposalMeta,
    actionableScanMeta,
    missingApplicableFactMeta,
    unresolvedApplicabilityMeta,
    validation,
    fidelityCheck,
    isApproved,
    isKeepOriginal,
    hasSaveErrorOrConflict,
    isConfirmedCategoryIneligible
  } = row;

  const isNativeShippingWeight =
    contract.owner === "INVENTORYITEM" &&
    contract.destinationKey === "native_shipping_weight";
  const isNativeImageAltCollection =
    contract.owner === "MEDIAIMAGE" &&
    contract.destinationKey === "native_image_alt";

  const resolvedActionableScanMeta =
    actionableScanMeta !== undefined
      ? actionableScanMeta
      : evaluateActionableScanProposalMeta({
          contract,
          baselineObservation: obs,
          hasProposalKey,
          proposedValue,
          scanProposalMeta,
          verifiedInLastSave: false,
          isConfirmedCategoryIneligible:
            typeof isConfirmedCategoryIneligible === "boolean"
              ? isConfirmedCategoryIneligible
              : null,
          heldAiAlternative,
          isApproved,
          isKeepOriginal,
          hasSaveErrorOrConflict
        });

  if (!obs.evidenceAvailable) {
    if (obs.presence === "unknown_incomplete_read") {
      return {
        tone: "error",
        text: isNativeShippingWeight
          ? "Shipping weight read incomplete — reload before editing."
          : isNativeImageAltCollection
            ? "Photo media read incomplete — reload before editing."
            : contract.owner === "PRODUCTVARIANT"
              ? "Variant read incomplete — reload before editing."
              : "Read incomplete — reload before editing."
      };
    }
    if (obs.presence === "multiple_variants_hold") {
      return {
        tone: "warning",
        text: "Held read-only: product has multiple variants (single-variant target required)."
      };
    }
    if (obs.presence === "zero_variants_hold") {
      return {
        tone: "error",
        text: "Held read-only: product has zero variants."
      };
    }
    if (
      obs.presence === "unsupported_shipping_weight_unit" ||
      obs.presence === "invalid_shipping_weight_baseline"
    ) {
      return {
        tone: "error",
        text:
          obs.destinationDefError ||
          "Inventory shipping weight baseline must be a verified non-negative OUNCES value."
      };
    }
    return {
      tone: "error",
      text: isNativeShippingWeight
        ? "Shipping weight baseline not loaded."
        : isNativeImageAltCollection
          ? "Photo media baseline not loaded."
          : contract.owner === "PRODUCTVARIANT"
            ? "Variant baseline not loaded."
            : "Baseline not loaded."
    };
  }

  if (!contract.isWritableInBatch1) {
    if (contract.writeCapability === "UNVERIFIED_CONTRACT_HOLD") {
      return {
        tone: "muted",
        text: "Held read-only pending supported Shopify definition and writer evidence."
      };
    }
    return {
      tone: "muted",
      text: "Read-only in this batch."
    };
  }

  const resolvedTypeCheck =
    typeAndCompleteness ||
    evaluateDestinationTypeAndCompleteness({
      contract,
      baselineObs: obs
    });

  if (!resolvedTypeCheck.ready) {
    if (
      resolvedTypeCheck.code === "metafields_read_not_complete" ||
      resolvedTypeCheck.code === "variant_metafields_read_not_complete" ||
      resolvedTypeCheck.code === "definitions_read_not_complete" ||
      resolvedTypeCheck.code === "variant_definitions_read_not_complete" ||
      resolvedTypeCheck.code === "product_category_read_not_complete" ||
      resolvedTypeCheck.code === "category_eligibility_incomplete" ||
      resolvedTypeCheck.code === "incomplete_native_shipping_weight_read" ||
      resolvedTypeCheck.code === "incomplete_media_alt_collection_read"
    ) {
      return {
        tone: "error",
        text: resolvedTypeCheck.reason || "Read incomplete — reload before saving."
      };
    }
    if (resolvedTypeCheck.code === "destination_definition_error") {
      if (contract.namespace === "shopify" && resolvedTypeCheck.reason) {
        const displayReason = hasCategoryIneligibleDisplayContext(
          row,
          resolvedTypeCheck.reason
        )
          ? stripPermittedCategoryConstraintsFromNotice(resolvedTypeCheck.reason)
          : resolvedTypeCheck.reason;
        return {
          tone: "error",
          text: displayReason
        };
      }
      return {
        tone: "error",
        text: "Definition or category error — see Details."
      };
    }
    if (resolvedTypeCheck.code === "missing_restricted_metaobject_definition") {
      return {
        tone: "error",
        text:
          resolvedTypeCheck.reason ||
          "Missing restricted MetaobjectDefinition on live PRODUCT definition."
      };
    }
    if (resolvedTypeCheck.code === "missing_type_evidence") {
      return {
        tone: "error",
        text: "Missing Shopify type evidence — cannot save yet."
      };
    }
    if (resolvedTypeCheck.code === "live_vs_stored_type_conflict") {
      return {
        tone: "error",
        text: "Shopify type conflict — see Details."
      };
    }
    if (resolvedTypeCheck.code === "contract_type_mismatch") {
      const observedType = obs.liveDefType || obs.storedType;
      const allowedTypes =
        Array.isArray(contract.allowedTypes) && contract.allowedTypes.length > 0
          ? contract.allowedTypes
          : [contract.expectedType];
      return {
        tone: "error",
        text: observedType
          ? `Shopify type mismatch (observed ${observedType}, expected ${allowedTypes.join(" or ")}) — see Details.`
          : "Shopify type mismatch — see Details."
      };
    }
    return {
      tone: "error",
      text: resolvedTypeCheck.reason || "Field not ready to save — see Details."
    };
  }

  // When a proposal is staged (`hasProposalKey`), keep the primary short notice
  // strictly faithful to the active proposal's own fidelity, validation, or
  // unchanged-from-baseline status. Never let `resolvedActionableScanMeta`,
  // `missingApplicableFactMeta`, or `unresolvedApplicabilityMeta` overwrite a valid
  // human/staged draft or unchanged selection notice.
  if (hasProposalKey) {
    if (!fidelityCheck.faithful) {
      return {
        tone: "error",
        text: "Remove leading/trailing spaces or warning icon before approving."
      };
    }
    if (validation && !validation.valid) {
      const displayValidationReason =
        contract.namespace === "shopify" &&
        hasCategoryIneligibleDisplayContext(row, validation.reason)
          ? stripPermittedCategoryConstraintsFromNotice(validation.reason)
          : validation.reason;
      return {
        tone: "error",
        text: displayValidationReason
      };
    }
    if (validation && validation.isUnchangedFromStored) {
      return {
        tone: "muted",
        text: "Already saved on product — no changed value to approve."
      };
    }
    if (isNativeImageAltCollection && contract.isClonePolicyExceptionActive === true) {
      return {
        tone: "warning",
        text: isApproved
          ? "Approved for no-write preflight only — actual photo alt write remains blocked until server-side media isolation is verified."
          : "Clone test draft only — actual photo alt write remains blocked until server-side media isolation is verified."
      };
    }
    return null;
  }

  if (isKeepOriginal && resolvedActionableScanMeta) {
    return {
      tone: "muted",
      text: `Keeping original saved value (unresolved AI candidate${
        resolvedActionableScanMeta.candidateValue
          ? ` "${resolvedActionableScanMeta.candidateValue}"`
          : ""
      } dismissed; raw diagnostic preserved in Details).`
    };
  }

  if (contract.namespace === "shopify") {
    if (!referenceEvidence || !referenceEvidence.evidenceLoaded) {
      if (resolvedActionableScanMeta) {
        const displayScanSummary = hasCategoryIneligibleDisplayContext(
          row,
          resolvedActionableScanMeta.summaryText
        )
          ? stripPermittedCategoryConstraintsFromNotice(
              resolvedActionableScanMeta.summaryText
            )
          : resolvedActionableScanMeta.summaryText;
        return {
          tone: resolvedActionableScanMeta.tone,
          text: displayScanSummary
        };
      }
      if (missingApplicableFactMeta && missingApplicableFactMeta.summaryText) {
        const loadingSuffix = isRefChoicesBusy
          ? ` (Loading verified Metaobject choices for ${obs.restrictedMetaobjectDefinitionId}...)`
          : ` (Verified Metaobject choices for ${obs.restrictedMetaobjectDefinitionId} load automatically when baseline is ready.)`;
        return {
          tone: missingApplicableFactMeta.tone || "warning",
          text: `${missingApplicableFactMeta.summaryText}${loadingSuffix}`
        };
      }
      return {
        tone: "muted",
        text: isRefChoicesBusy
          ? `Loading verified Metaobject reference choices for ${obs.restrictedMetaobjectDefinitionId}...`
          : `Eligible on this product (Def: ${obs.restrictedMetaobjectDefinitionId}) — reference choices load automatically when the product baseline is ready.`
      };
    }
    if (!referenceEvidence.isComplete) {
      const rawRefErr =
        referenceEvidence.error ||
        "Reference entry enumeration failed or is incomplete — use Retry Reference Choices if needed.";
      const displayRefErr = hasCategoryIneligibleDisplayContext(row, rawRefErr)
        ? stripPermittedCategoryConstraintsFromNotice(rawRefErr)
        : rawRefErr;
      return {
        tone: "error",
        text: displayRefErr
      };
    }
    if (referenceEvidence.entriesByGid.size === 0) {
      if (resolvedActionableScanMeta) {
        const displayScanSummary = hasCategoryIneligibleDisplayContext(
          row,
          resolvedActionableScanMeta.summaryText
        )
          ? stripPermittedCategoryConstraintsFromNotice(
              resolvedActionableScanMeta.summaryText
            )
          : resolvedActionableScanMeta.summaryText;
        return {
          tone: resolvedActionableScanMeta.tone,
          text: displayScanSummary
        };
      }
      if (missingApplicableFactMeta && missingApplicableFactMeta.summaryText) {
        return {
          tone: "warning",
          text: `${missingApplicableFactMeta.summaryText} (0 Metaobject entries currently exist in Shopify for ${obs.restrictedMetaobjectDefinitionId} — nothing can be approved until entries exist.)`
        };
      }
      return {
        tone: "warning",
        text: `0 Metaobject entries exist in Shopify for ${obs.restrictedMetaobjectDefinitionId} — nothing can be approved until entries exist.`
      };
    }
  }

  if (resolvedActionableScanMeta) {
    const displayScanSummary =
      contract.namespace === "shopify" &&
      hasCategoryIneligibleDisplayContext(
        row,
        resolvedActionableScanMeta.summaryText
      )
        ? stripPermittedCategoryConstraintsFromNotice(
            resolvedActionableScanMeta.summaryText
          )
        : resolvedActionableScanMeta.summaryText;
    return {
      tone: resolvedActionableScanMeta.tone,
      text: displayScanSummary
    };
  }

  if (missingApplicableFactMeta && missingApplicableFactMeta.summaryText) {
    return {
      tone: missingApplicableFactMeta.tone || "warning",
      text: missingApplicableFactMeta.summaryText
    };
  }

  if (unresolvedApplicabilityMeta && unresolvedApplicabilityMeta.summaryText) {
    return {
      tone: unresolvedApplicabilityMeta.tone || "muted",
      text: unresolvedApplicabilityMeta.summaryText
    };
  }

  if (isNativeImageAltCollection && contract.isClonePolicyExceptionActive === true) {
    return {
      tone: "warning",
      text: "Clone policy exception unlocked for JSON/manual draft & no-write preflight only — actual photo alt writes remain blocked until server media isolation is verified."
    };
  }

  return null;
}

function matchesNonEvaluatorFilterBranch(row, activeFilter) {
  const {
    contract,
    baselineObservation: obs,
    hasProposalKey,
    proposedValue,
    proposalSource,
    proposalOrigin,
    heldAiAlternative,
    scanProposalMeta,
    validation,
    isApproved,
    isKeepOriginal,
    hasSaveErrorOrConflict
  } = row;

  const isBlankBaseline =
    obs.evidenceAvailable &&
    (obs.presence === "absent" ||
      obs.presence === "null" ||
      obs.presence === "empty_string" ||
      (contract.destinationKey === "native_image_alt" &&
        obs.allMediaAltsBlank === true) ||
      (contract.namespace === "shopify" &&
        typeof obs.rawValue === "string" &&
        obs.rawValue.trim() === "[]"));
  const isSavedPresent =
    obs.evidenceAvailable &&
    obs.presence === "present" &&
    !(
      contract.destinationKey === "native_image_alt" &&
      obs.allMediaAltsBlank === true
    ) &&
    !(
      contract.namespace === "shopify" &&
      typeof obs.rawValue === "string" &&
      obs.rawValue.trim() === "[]"
    );

  const safeProposedStr = typeof proposedValue === "string" ? proposedValue : "";
  const hasChangedProposal =
    hasProposalKey &&
    safeProposedStr.trim() !== "" &&
    !validation?.isUnchangedFromStored;

  const isTemporarilyClearedManualEdit =
    hasProposalKey && proposalOrigin === "Manual" && safeProposedStr.trim() === "";

  if (activeFilter === "Blank") {
    return isBlankBaseline;
  }

  if (activeFilter === "Proposed changes") {
    return (
      hasChangedProposal ||
      Boolean(isApproved) ||
      Boolean(isKeepOriginal) ||
      Boolean(heldAiAlternative)
    );
  }

  if (activeFilter === "Conflicts") {
    const DisagreesWithStored =
      isSavedPresent && hasChangedProposal && !isKeepOriginal;
    return (
      DisagreesWithStored ||
      Boolean(heldAiAlternative) ||
      Boolean(hasSaveErrorOrConflict)
    );
  }

  const activeSourceStr =
    hasProposalKey && typeof proposalSource === "string" && proposalSource !== "None"
      ? proposalSource
      : heldAiAlternative && typeof heldAiAlternative.source === "string"
        ? heldAiAlternative.source
        : scanProposalMeta && typeof scanProposalMeta.source === "string"
          ? scanProposalMeta.source
          : "";

  if (activeFilter === "Shopify") {
    return isSavedPresent && !hasChangedProposal;
  }

  if (activeFilter === "Manual") {
    return (
      (hasProposalKey && (proposalOrigin === "Manual" || activeSourceStr === "Manual")) ||
      isTemporarilyClearedManualEdit
    );
  }

  if (activeFilter === "Vision") {
    return /vision/i.test(activeSourceStr);
  }

  if (activeFilter === "Gemini") {
    return (
      /gemini/i.test(activeSourceStr) ||
      (hasProposalKey && proposalOrigin === "AI") ||
      Boolean(heldAiAlternative)
    );
  }

  if (activeFilter === "Derived") {
    return /title segment parse|store page directory|store collection directory|location mapping|derived/i.test(
      activeSourceStr
    );
  }

  if (activeFilter === "Geo Library") {
    return /geo\s*library|geodata|mindat/i.test(activeSourceStr);
  }

  return activeSourceStr === activeFilter;
}

// Pure projection-only filter matcher: reuses precomputed `row.needsReview` and
// `row.isConfirmedCategoryIneligible` directly without invoking any row, category,
// or Channel Flow evaluator.
function matchesPreEvaluatedBenchV2Filter(row, activeFilter) {
  if (!row || typeof row !== "object") return false;
  if (!activeFilter || activeFilter === "All") return true;

  if (activeFilter === "Ineligible only") {
    return row.isConfirmedCategoryIneligible === true;
  }

  if (activeFilter === "Needs review") {
    return row.needsReview === true;
  }

  return matchesNonEvaluatorFilterBranch(row, activeFilter);
}

export function matchesBenchV2Filter(
  row,
  activeFilter,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
) {
  if (!row || typeof row !== "object") return false;
  if (!activeFilter || activeFilter === "All") return true;

  if (activeFilter === "Ineligible only") {
    if (typeof row.isConfirmedCategoryIneligible === "boolean") {
      return row.isConfirmedCategoryIneligible;
    }
    return isRowConfirmedCategoryIneligible({
      contract: row.contract,
      baselineObservation: row.baselineObservation
    });
  }

  if (activeFilter === "Needs review") {
    return doesBenchV2RowNeedReview(
      row,
      policyContext,
      allowClonePolicyHeldFields
    );
  }

  return matchesNonEvaluatorFilterBranch(row, activeFilter);
}

export function getDrawerConnectionSubtitle(
  drawer,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
) {
  if (!drawer) return "Read-only in Batch 1";

  const rows = Array.isArray(drawer.evaluatedRows) ? drawer.evaluatedRows : [];

  const inferredCloneProductIdFromRows =
    rows.find(
      (r) =>
        r?.contract?.isClonePolicyExceptionActive === true &&
        typeof r.contract.clonePolicyExceptionProductId === "string"
    )?.contract.clonePolicyExceptionProductId || null;

  const candidateProductId =
    typeof policyContext?.productId === "string" && policyContext.productId.trim() !== ""
      ? policyContext.productId
      : inferredCloneProductIdFromRows;

  const effectivePolicyContext = buildContractPolicyContext(
    candidateProductId,
    policyContext,
    allowClonePolicyHeldFields !== undefined
      ? allowClonePolicyHeldFields
      : inferredCloneProductIdFromRows !== null
        ? true
        : undefined
  );

  const hasWritableRowsInDrawer = rows.some(
    (r) => r?.contract?.isWritableInBatch1 === true
  );
  const isDrawerCurrentlyLocked =
    isProtectedOnlyDrawerId(drawer.drawerId) ||
    (isParkedOrProtectedDrawerId(drawer.drawerId) &&
      !hasWritableRowsInDrawer &&
      isDrawerLockedInContext(drawer.drawerId, effectivePolicyContext));

  if (isDrawerCurrentlyLocked) {
    const parkedCount = rows.filter(
      (r) =>
        r.contract.batchStage === "PARKED_EXCLUDED_READ_ONLY" ||
        r.contract.writeCapability === "PARKED_EXCLUDED_NO_WRITE"
    ).length;
    const protectedCount = rows.filter(
      (r) =>
        r.contract.batchStage === "PROTECTED_READ_ONLY" ||
        r.contract.writeCapability === "PROTECTED_NO_WRITE"
    ).length;

    if (parkedCount > 0 && protectedCount > 0) {
      return `Read-only parked (${parkedCount}) and protected app (${protectedCount}) fields — zero writes`;
    }
    if (protectedCount > 0) {
      return `Read-only protected third-party app fields (${protectedCount}) — zero writes`;
    }
    return `Read-only parked and excluded fields (${parkedCount || rows.length}) — zero writes`;
  }

  const writableRows = rows.filter((r) => r.contract.isWritableInBatch1 === true);
  const readOnlyRows = rows.filter((r) => r.contract.isWritableInBatch1 !== true);

  const nonRefWritableRows = writableRows.filter((r) => r.contract.namespace !== "shopify");
  const refWritableRows = writableRows.filter((r) => r.contract.namespace === "shopify");

  const nonRefReadyCount = nonRefWritableRows.filter(
    (r) => r.typeAndCompleteness?.ready === true
  ).length;
  const nonRefManualOnlyCount = nonRefWritableRows.filter((r) =>
    isManualOnlyNoAiDestination(r.contract.destinationKey, r.contract)
  ).length;
  const variantWritableCount = nonRefWritableRows.filter(
    (r) => r.contract.owner === "PRODUCTVARIANT"
  ).length;
  const inventoryShippingWritableCount = nonRefWritableRows.filter(
    (r) =>
      r.contract.owner === "INVENTORYITEM" &&
      r.contract.destinationKey === "native_shipping_weight"
  ).length;
  const mediaAltCollectionWritableCount = nonRefWritableRows.filter(
    (r) =>
      r.contract.owner === "MEDIAIMAGE" &&
      r.contract.destinationKey === "native_image_alt"
  ).length;
  const clonePolicyExceptionWritableCount = nonRefWritableRows.filter(
    (r) => r.contract.isClonePolicyExceptionActive === true
  ).length;

  const refEligibleRows = refWritableRows.filter(
    (r) => r.typeAndCompleteness?.ready === true
  );
  const refVerifiedChoiceRows = refEligibleRows.filter(
    (r) =>
      r.referenceEvidence?.isComplete === true &&
      r.referenceEvidence.entriesByGid.size > 0
  );
  const refEmptyChoiceRows = refEligibleRows.filter(
    (r) =>
      r.referenceEvidence?.isComplete === true &&
      r.referenceEvidence.entriesByGid.size === 0
  );
  const refBlockedByCategoryCount = refWritableRows.length - refEligibleRows.length;

  const taskRestrictedRows = readOnlyRows.filter(
    (r) =>
      r.contract.batchStage === "TASK_RESTRICTED_READ_ONLY" ||
      r.contract.writeCapability === "TASK_RESTRICTED_NO_WRITE"
  );
  const compatRows = readOnlyRows.filter(
    (r) =>
      r.contract.batchStage === "READ_ONLY_COMPATIBILITY" ||
      r.contract.writeCapability === "COMPATIBILITY_INSPECTION_ONLY"
  );
  const holdRows = readOnlyRows.filter(
    (r) =>
      r.contract.batchStage === "READ_ONLY_HOLD" ||
      r.contract.writeCapability === "UNVERIFIED_CONTRACT_HOLD"
  );
  const futureDescriptorRows = readOnlyRows.filter(
    (r) =>
      r.contract.batchStage === "FUTURE_BATCH_2_DESCRIPTOR" ||
      r.contract.batchStage === "FUTURE_BATCH_3_DESCRIPTOR"
  );
  const parkedReadOnlyRows = readOnlyRows.filter(
    (r) =>
      r.contract.batchStage === "PARKED_EXCLUDED_READ_ONLY" ||
      r.contract.writeCapability === "PARKED_EXCLUDED_NO_WRITE"
  );
  const protectedReadOnlyRows = readOnlyRows.filter(
    (r) =>
      r.contract.batchStage === "PROTECTED_READ_ONLY" ||
      r.contract.writeCapability === "PROTECTED_NO_WRITE"
  );

  const segments = [];

  if (nonRefWritableRows.length > 0) {
    const allNonRefManual = nonRefManualOnlyCount === nonRefWritableRows.length;
    const modeLabel = allNonRefManual
      ? "manual-only"
      : nonRefManualOnlyCount > 0
        ? `direct (${nonRefManualOnlyCount} manual-only)`
        : "direct";
    const ownerAndPolicyNotes = [];
    if (variantWritableCount > 0) {
      ownerAndPolicyNotes.push(`${variantWritableCount} single-variant`);
    }
    if (inventoryShippingWritableCount > 0) {
      ownerAndPolicyNotes.push(`${inventoryShippingWritableCount} inventory-shipping oz`);
    }
    if (mediaAltCollectionWritableCount > 0) {
      ownerAndPolicyNotes.push(
        `${mediaAltCollectionWritableCount} media-alt preflight-only (write held pending media isolation)`
      );
    }
    if (clonePolicyExceptionWritableCount > 0) {
      ownerAndPolicyNotes.push(
        `${clonePolicyExceptionWritableCount} clone policy exception`
      );
    }
    const extraNote =
      ownerAndPolicyNotes.length > 0 ? `, ${ownerAndPolicyNotes.join(", ")}` : "";
    segments.push(
      `${nonRefReadyCount}/${nonRefWritableRows.length} ${modeLabel} ready${extraNote}`
    );
  }

  if (refWritableRows.length > 0) {
    const emptyNote =
      refEmptyChoiceRows.length > 0 ? `, ${refEmptyChoiceRows.length} with 0 entries` : "";
    segments.push(
      `${refWritableRows.length} shopify.* ref (${refEligibleRows.length} eligible, ${refVerifiedChoiceRows.length} verified choices${emptyNote}, ${refBlockedByCategoryCount} blocked)`
    );
  }

  const roNotes = [];
  if (taskRestrictedRows.length > 0) {
    roNotes.push(`${taskRestrictedRows.length} price/shipping task-restricted read-only`);
  }
  if (compatRows.length > 0) {
    roNotes.push(`${compatRows.length} compat read-only`);
  }
  if (holdRows.length > 0) {
    roNotes.push(`${holdRows.length} on hold`);
  }
  if (futureDescriptorRows.length > 0) {
    roNotes.push(`${futureDescriptorRows.length} photo-alt descriptor read-only`);
  }
  if (parkedReadOnlyRows.length > 0) {
    roNotes.push(`${parkedReadOnlyRows.length} parked read-only`);
  }
  if (protectedReadOnlyRows.length > 0) {
    roNotes.push(`${protectedReadOnlyRows.length} protected read-only`);
  }

  if (roNotes.length > 0) {
    segments.push(roNotes.join(", "));
  }

  if (segments.length > 0) {
    return segments.join(" • ");
  }

  if (drawer.isImplementedInBatch1) {
    return "Connected in Batch 1";
  }
  return "Read-only in Batch 1";
}

function hasMediaAltSubkeyMatchInMap(mapObj, destKey) {
  if (
    destKey !== "native_image_alt" ||
    !mapObj ||
    typeof mapObj !== "object" ||
    Array.isArray(mapObj)
  ) {
    return false;
  }
  return Object.keys(mapObj).some((k) => k.startsWith("native_image_alts_"));
}

function hasMediaAltSubkeyMatchInList(listArr, destKey) {
  if (destKey !== "native_image_alt" || !Array.isArray(listArr)) {
    return false;
  }
  return listArr.some(
    (k) => typeof k === "string" && k.startsWith("native_image_alts_")
  );
}

/**
- Pure semantic evaluation of all Bench V2 drawers and rows for a product.
- Independent of `activeFilter`, `showHardwareFields`, `retainedFieldEditorsByProduct`,
- and `openDrawersById`. Callers can memoize this result on semantic inputs and pass it
- into `projectBenchV2DrawerVisibility` for both active render projection and next-filter
- drawer-opening projection without re-running row or Channel Flow evaluation.
 */
export function evaluateBenchV2Drawers({
  activeProductId,
  currentBaseline,
  currentProposedMap,
  currentAiAlternativesMap,
  currentApprovalsMap,
  currentKeepOriginalMap,
  currentScanProposalsMetaMap,
  lastSaveReport,
  isRefChoicesBusy,
  isCurrentRefChoicesBoundAndFresh = undefined,
  drawerGroups = undefined,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
  const safeProposedMap =
    currentProposedMap && typeof currentProposedMap === "object"
      ? currentProposedMap
      : {};
  const safeAiAlternativesMap =
    currentAiAlternativesMap && typeof currentAiAlternativesMap === "object"
      ? currentAiAlternativesMap
      : {};
  const safeApprovalsMap =
    currentApprovalsMap && typeof currentApprovalsMap === "object"
      ? currentApprovalsMap
      : {};
  const safeKeepOriginalMap =
    currentKeepOriginalMap && typeof currentKeepOriginalMap === "object"
      ? currentKeepOriginalMap
      : {};
  const safeScanProposalsMetaMap =
    currentScanProposalsMetaMap && typeof currentScanProposalsMetaMap === "object"
      ? currentScanProposalsMetaMap
      : {};

  const effectivePolicyContext = buildContractPolicyContext(
    activeProductId,
    policyContext,
    allowClonePolicyHeldFields
  );

  // When callers omit `drawerGroups` or pass the default `BENCH_V2_DRAWER_GROUPS`
  // alongside an active clone policy exception context, resolve through
  // `getEffectiveDrawerGroups(effectivePolicyContext)` so the 10 authorized
  // clone fields use their effective projections while ordinary products use
  // the immutable `BENCH_V2_DRAWER_GROUPS`.
  const resolvedDrawerGroups =
    drawerGroups === undefined ||
    (effectivePolicyContext && drawerGroups === BENCH_V2_DRAWER_GROUPS)
      ? getEffectiveDrawerGroups(effectivePolicyContext)
      : drawerGroups;

  const activeSaveReportForCurrentProduct =
    lastSaveReport && lastSaveReport.productId === activeProductId ? lastSaveReport : null;

  // Evaluate canonical multi-consumer Channel Flow missing/unresolved-fact classification once
  // per semantic evaluation for the bound product baseline (zero network calls, zero mutations).
  const canonicalFlowLookup = buildCanonicalChannelFlowLookupForBench({
    activeProductId,
    currentBaseline,
    isCurrentRefChoicesBoundAndFresh
  });

  const evaluatedDrawerGroups = resolvedDrawerGroups.map((drawer) => {
    const evaluatedRows = drawer.fields.map((rawFieldContract) => {
      const destKey = rawFieldContract.destinationKey;
      const baseEval = evaluateBenchV2FieldRow({
        productId: activeProductId,
        destinationKey: destKey,
        baselineSnapshot: currentBaseline,
        proposedMapForProduct: safeProposedMap,
        approvalsMapForProduct: safeApprovalsMap,
        keepOriginalMapForProduct: safeKeepOriginalMap,
        policyContext: effectivePolicyContext
      });

      const fieldContract = baseEval.contract;
      const canonicalIdentity = `${fieldContract.owner}:${fieldContract.destinationKey}`;
      const isHardwareField = isHardwareVisibilityFieldContract(fieldContract);

      const obs = baseEval.baselineObservation;
      const rawPropEntry = safeProposedMap[destKey];
      const proposalOrigin =
        rawPropEntry && typeof rawPropEntry === "object" && rawPropEntry.origin === "AI"
          ? "AI"
          : baseEval.hasProposalKey
            ? "Manual"
            : "None";

      const heldAiAlternative = safeAiAlternativesMap[destKey] || null;
      const scanProposalMeta = safeScanProposalsMetaMap[destKey] || null;

      const fidelityCheck =
        baseEval?.hasProposalKey && baseEval.proposedValue !== ""
          ? checkExistingWriterStringFidelity(baseEval.proposedValue)
          : { faithful: true, reason: null };

      const hasSaveErrorOrConflict = Boolean(
        activeSaveReportForCurrentProduct &&
          (Object.prototype.hasOwnProperty.call(
            activeSaveReportForCurrentProduct.blockedFields || {},
            destKey
          ) ||
            hasMediaAltSubkeyMatchInMap(
              activeSaveReportForCurrentProduct.blockedFields,
              destKey
            ) ||
            Object.prototype.hasOwnProperty.call(
              activeSaveReportForCurrentProduct.unresolvedChanges || {},
              destKey
            ) ||
            hasMediaAltSubkeyMatchInMap(
              activeSaveReportForCurrentProduct.unresolvedChanges,
              destKey
            ) ||
            Object.prototype.hasOwnProperty.call(
              activeSaveReportForCurrentProduct.conflicts || {},
              destKey
            ) ||
            hasMediaAltSubkeyMatchInMap(
              activeSaveReportForCurrentProduct.conflicts,
              destKey
            ) ||
            (Array.isArray(activeSaveReportForCurrentProduct.unconfirmedDestinations) &&
              (activeSaveReportForCurrentProduct.unconfirmedDestinations.includes(destKey) ||
                hasMediaAltSubkeyMatchInList(
                  activeSaveReportForCurrentProduct.unconfirmedDestinations,
                  destKey
                ))))
      );

      // Never label `native_image_alt` as verified-saved if any blocked/unresolved/unconfirmed
      // media outcome exists on the report.
      const verifiedInLastSave = Boolean(
        !baseEval.hasProposalKey &&
          !hasSaveErrorOrConflict &&
          activeSaveReportForCurrentProduct &&
          activeSaveReportForCurrentProduct.writesExecuted !== false &&
          Array.isArray(activeSaveReportForCurrentProduct.verifiedDestinations) &&
          activeSaveReportForCurrentProduct.verifiedDestinations.includes(destKey)
      );

      const isConfirmedCategoryIneligible = isRowConfirmedCategoryIneligible({
        contract: fieldContract,
        baselineObservation: obs,
        currentBaseline,
        activeProductId
      });

      const keepOrigRec = safeKeepOriginalMap[destKey] || null;
      const rawUnstagedScanCandidateValue =
        !baseEval.hasProposalKey &&
        scanProposalMeta &&
        typeof scanProposalMeta === "object" &&
        !Array.isArray(scanProposalMeta) &&
        typeof scanProposalMeta.value === "string"
          ? scanProposalMeta.value.trim()
          : "";

      const hasValidKeepOriginalForScanCandidate = Boolean(
        !baseEval.hasProposalKey &&
          rawUnstagedScanCandidateValue !== "" &&
          isKeepOriginalRecordValid({
            keepOriginalRecord: keepOrigRec,
            productId: activeProductId,
            destinationKey: destKey,
            currentProposedValue: rawUnstagedScanCandidateValue,
            baselineSnapshot: currentBaseline,
            policyContext: effectivePolicyContext
          })
      );

      const hasAnyKeepOriginalDecision = Boolean(
        baseEval.isKeepOriginal || hasValidKeepOriginalForScanCandidate
      );

      const rawActionableScanMeta = evaluateActionableScanProposalMeta({
        contract: fieldContract,
        baselineObservation: obs,
        hasProposalKey: baseEval.hasProposalKey,
        proposedValue: baseEval.proposedValue,
        scanProposalMeta,
        verifiedInLastSave,
        currentBaseline,
        activeProductId,
        isConfirmedCategoryIneligible,
        heldAiAlternative,
        isApproved: baseEval.isApproved,
        isKeepOriginal: hasAnyKeepOriginalDecision,
        hasSaveErrorOrConflict,
        policyContext: effectivePolicyContext
      });

      const unstagedCandidateValue =
        !baseEval.hasProposalKey &&
        rawActionableScanMeta &&
        typeof rawActionableScanMeta.candidateValue === "string"
          ? rawActionableScanMeta.candidateValue.trim()
          : "";

      const isKeepOriginalForUnstagedCandidate = Boolean(
        !baseEval.hasProposalKey &&
          unstagedCandidateValue !== "" &&
          hasValidKeepOriginalForScanCandidate
      );

      const effectiveIsKeepOriginal = Boolean(
        baseEval.isKeepOriginal || isKeepOriginalForUnstagedCandidate
      );

      const hasValidStagedProposal = Boolean(
        baseEval.hasProposalKey &&
          baseEval.validation?.valid === true &&
          !baseEval.validation?.isUnchangedFromStored &&
          fidelityCheck.faithful
      );

      // Suppress active unresolved scan hold from the card header / primary review
      // banner when addressed by a valid Keep Original decision or superseded by an
      // independently valid staged proposal, while preserving `scanProposalMeta`
      // on the row so Details and drawer copy retain the full raw AI diagnostic.
      const actionableScanMeta =
        effectiveIsKeepOriginal || hasValidStagedProposal ? null : rawActionableScanMeta;

      const canonicalFlowFactEvaluation =
        canonicalFlowLookup?.factEvaluationsByCanonicalId.get(canonicalIdentity) ||
        canonicalFlowLookup?.factEvaluationsByDestination.get(destKey) ||
        null;
      const overlappingRemedyCandidate =
        canonicalFlowLookup?.remedyCandidatesByDestination.get(destKey) || null;

      const rawMissingApplicableFactMeta = evaluateMissingApplicableFactMeta({
        contract: fieldContract,
        baselineObservation: obs,
        typeAndCompleteness: baseEval.typeAndCompleteness,
        flowFactEvaluation: canonicalFlowFactEvaluation,
        overlappingRemedyCandidate,
        verifiedInLastSave,
        isConfirmedCategoryIneligible,
        policyContext: effectivePolicyContext,
        activeProductId,
        currentBaseline
      });

      // Suppress primary missing-applicable prompt once an independently valid
      // replacement draft is staged or Keep Original is bound, while keeping
      // `canonicalFlowFactEvaluation` available for baseline fact accounting.
      const missingApplicableFactMeta =
        effectiveIsKeepOriginal || hasValidStagedProposal
          ? null
          : rawMissingApplicableFactMeta;

      const rawUnresolvedApplicabilityMeta = missingApplicableFactMeta
        ? null
        : evaluateUnresolvedApplicabilityFactMeta({
            contract: fieldContract,
            baselineObservation: obs,
            typeAndCompleteness: baseEval.typeAndCompleteness,
            flowFactEvaluation: canonicalFlowFactEvaluation,
            verifiedInLastSave,
            isConfirmedCategoryIneligible,
            policyContext: effectivePolicyContext,
            activeProductId,
            currentBaseline
          });

      const unresolvedApplicabilityMeta =
        effectiveIsKeepOriginal || hasValidStagedProposal
          ? null
          : rawUnresolvedApplicabilityMeta;

      // Delegate active missing/unresolved primary-prompt classification to the
      // shared pure classifier in bench-v2.review-visibility.jsx.
      const isProtectedAppData = Boolean(
        fieldContract.batchStage === "PROTECTED_READ_ONLY" ||
          fieldContract.writeCapability === "PROTECTED_NO_WRITE"
      );
      const isParkedExcluded = Boolean(
        !isProtectedAppData &&
          isContractRowLockedByParkedOrProtectedPolicy(
            fieldContract,
            effectivePolicyContext
          )
      );
      const activeInputReviewState = resolveBenchV2ActiveInputReviewState({
        missingApplicableFactMeta: missingApplicableFactMeta ?? null,
        unresolvedApplicabilityMeta: unresolvedApplicabilityMeta ?? null,
        isWritableInContext: fieldContract.isWritableInBatch1 === true,
        isParkedExcluded,
        isProtectedAppData,
        isConfirmedCategoryIneligible: isConfirmedCategoryIneligible === true,
        hasSaveErrorOrConflict: hasSaveErrorOrConflict === true,
        hasProposalKey: Boolean(baseEval.hasProposalKey),
        isKeepOriginal: Boolean(effectiveIsKeepOriginal),
        isApproved: Boolean(baseEval.isApproved),
        hasActionableUnresolvedScanCandidate: Boolean(actionableScanMeta)
      });
      const isActiveMissingApplicable =
        activeInputReviewState.isActiveMissingApplicable;
      const isActiveUnresolvedApplicability =
        activeInputReviewState.isActiveUnresolvedApplicability;

      let effectiveConnectionStatus = baseEval.connectionStatus;
      let effectiveReviewStatus = baseEval.reviewStatus;
      let effectiveStatusReason = baseEval.statusReason;

      if (isKeepOriginalForUnstagedCandidate && !baseEval.hasProposalKey) {
        effectiveReviewStatus = "Keep Original (Unresolved AI Candidate Dismissed)";
        effectiveStatusReason = `Bound to current baseline signature; unresolved AI candidate "${unstagedCandidateValue}" dismissed while retaining saved value.`;
      }

      const isShopifyReference = fieldContract.namespace === "shopify";
      const isCategoryIneligibleBlocked = Boolean(
        isShopifyReference &&
          fieldContract.isWritableInBatch1 &&
          obs.evidenceAvailable &&
          baseEval.typeAndCompleteness?.ready !== true &&
          obs.categoryEligibility?.status === "category_ineligible"
      );

      if (
        isCategoryIneligibleBlocked &&
        !baseEval.hasProposalKey &&
        !effectiveIsKeepOriginal
      ) {
        effectiveReviewStatus = "Ineligible for Product Category (Read-Only)";
      }

      if (
        fieldContract.namespace === "shopify" &&
        fieldContract.isWritableInBatch1 &&
        baseEval.typeAndCompleteness?.ready === true &&
        (!baseEval.referenceEvidence || !baseEval.referenceEvidence.evidenceLoaded)
      ) {
        effectiveConnectionStatus = isRefChoicesBusy
          ? `Connected (Standardized Reference Eligible — Loading Verified ${baseEval.baselineObservation.restrictedMetaobjectDefinitionId} Choices...)`
          : `Connected (Standardized Reference Eligible — Reference Choices Load Automatically for ${baseEval.baselineObservation.restrictedMetaobjectDefinitionId})`;
        if (!baseEval.hasProposalKey && !effectiveIsKeepOriginal) {
          effectiveStatusReason = isRefChoicesBusy
            ? `Loading verified Metaobject entries for ${baseEval.baselineObservation.restrictedMetaobjectDefinitionId}...`
            : `Verified Metaobject entries for ${baseEval.baselineObservation.restrictedMetaobjectDefinitionId} load automatically when the product baseline is ready.`;
        }
      }

      if (
        fieldContract.isWritableInBatch1 &&
        baseEval.hasProposalKey &&
        baseEval.validation?.valid &&
        !fidelityCheck.faithful
      ) {
        effectiveReviewStatus = "Blocked Proposal (Writer Trim/Prefix Fidelity)";
        effectiveStatusReason = fidelityCheck.reason;
      }

      // Keep `effectiveReviewStatus` and `effectiveStatusReason` faithful to the
      // active valid human/staged draft, exact approval, Keep Original decision,
      // or unchanged baseline. Only promote `actionableScanMeta`,
      // `missingApplicableFactMeta`, or `unresolvedApplicabilityMeta` when NO draft
      // is staged (`!baseEval.hasProposalKey`) and Keep Original is not active.
      if (actionableScanMeta && !baseEval.hasProposalKey && !effectiveIsKeepOriginal) {
        if (!isCategoryIneligibleBlocked) {
          effectiveReviewStatus = actionableScanMeta.reviewStatusLabel;
        }
        if (
          effectiveStatusReason &&
          !effectiveStatusReason.includes(actionableScanMeta.reason)
        ) {
          effectiveStatusReason = `${effectiveStatusReason} | ${actionableScanMeta.summaryText}`;
        } else if (!effectiveStatusReason) {
          effectiveStatusReason = actionableScanMeta.summaryText;
        }
      } else if (
        missingApplicableFactMeta &&
        !baseEval.hasProposalKey &&
        !effectiveIsKeepOriginal &&
        !isCategoryIneligibleBlocked
      ) {
        effectiveReviewStatus = missingApplicableFactMeta.reviewStatusLabel;
        if (
          effectiveStatusReason &&
          !effectiveStatusReason.includes(missingApplicableFactMeta.reason)
        ) {
          effectiveStatusReason = `${missingApplicableFactMeta.summaryText} | ${effectiveStatusReason}`;
        } else if (!effectiveStatusReason) {
          effectiveStatusReason = missingApplicableFactMeta.summaryText;
        }
      } else if (
        unresolvedApplicabilityMeta &&
        !baseEval.hasProposalKey &&
        !effectiveIsKeepOriginal &&
        !isCategoryIneligibleBlocked
      ) {
        effectiveReviewStatus = unresolvedApplicabilityMeta.reviewStatusLabel;
        if (
          effectiveStatusReason &&
          !effectiveStatusReason.includes(unresolvedApplicabilityMeta.reason)
        ) {
          effectiveStatusReason = `${unresolvedApplicabilityMeta.summaryText} | ${effectiveStatusReason}`;
        } else if (!effectiveStatusReason) {
          effectiveStatusReason = unresolvedApplicabilityMeta.summaryText;
        }
      }

      const usesMeaningDisplay = Boolean(
        fieldContract.usesYesNoMeaningDisplay || isShopifyReference
      );
      const plainLabel = cleanFieldHeading(fieldContract.label);
      const readableSaved = formatReadableSavedValue(
        obs,
        usesMeaningDisplay,
        baseEval.baselineDisplayValue
      );

      const isAlreadyIdenticalToStored = Boolean(
        obs.evidenceAvailable &&
          obs.presence === "present" &&
          (obs.rawValue === baseEval.proposedValue ||
            baseEval.validation?.isUnchangedFromStored === true)
      );

      const canSelectKeepOriginalForStagedDraft = Boolean(
        fieldContract.isWritableInBatch1 &&
          baseEval.hasProposalKey &&
          obs.evidenceAvailable &&
          baseEval.proposedValue.trim() !== "" &&
          !isAlreadyIdenticalToStored
      );

      const canSelectKeepOriginalForUnstagedCandidate = Boolean(
        fieldContract.isWritableInBatch1 &&
          !baseEval.hasProposalKey &&
          obs.evidenceAvailable &&
          unstagedCandidateValue !== "" &&
          !(obs.presence === "present" && obs.rawValue === unstagedCandidateValue)
      );

      const canSelectKeepOriginal = Boolean(
        canSelectKeepOriginalForStagedDraft || canSelectKeepOriginalForUnstagedCandidate
      );

      const enrichedRow = {
        ...baseEval,
        canonicalIdentity,
        isHardwareField,
        isKeepOriginal: effectiveIsKeepOriginal,
        proposalOrigin,
        heldAiAlternative,
        scanProposalMeta,
        actionableScanMeta,
        missingApplicableFactMeta,
        unresolvedApplicabilityMeta,
        isActiveMissingApplicable,
        isActiveUnresolvedApplicability,
        canonicalFlowFactEvaluation,
        hasSaveErrorOrConflict,
        fidelityCheck,
        effectiveConnectionStatus,
        effectiveReviewStatus,
        effectiveStatusReason,
        plainLabel,
        readableSaved,
        canSelectKeepOriginal,
        isConfirmedCategoryIneligible
      };

      const needsReview = doesBenchV2RowNeedReview(
        enrichedRow,
        effectivePolicyContext
      );
      enrichedRow.needsReview = needsReview;

      return enrichedRow;
    });

    const drawerUniqueHardwareRows = deduplicateRowsByCanonicalIdentity(
      evaluatedRows.filter((r) => r.isHardwareField)
    );
    const drawerHardwareNeedsReviewCount = drawerUniqueHardwareRows.filter(
      (r) => r.needsReview
    ).length;

    return {
      ...drawer,
      isLockedInContext: isDrawerLockedInContext(
        drawer.drawerId,
        effectivePolicyContext
      ),
      hardwareRowCount: drawerUniqueHardwareRows.length,
      hardwareNeedsReviewCount: drawerHardwareNeedsReviewCount,
      evaluatedRows
    };
  });

  // Full pre-visibility evaluated row source — never truncated by `showHardwareFields`.
  const allEvaluatedRows = evaluatedDrawerGroups.flatMap((d) => d.evaluatedRows);
  const uniqueEvaluatedRows = deduplicateRowsByCanonicalIdentity(allEvaluatedRows);

  const stagedProposalRows = uniqueEvaluatedRows.filter((r) => r.hasProposalKey);
  const validApprovedRows = uniqueEvaluatedRows.filter(
    (r) => r.isApproved && r.fidelityCheck.faithful
  );
  const keepOriginalRows = uniqueEvaluatedRows.filter((r) => r.isKeepOriginal);

  const missingApplicableRows = uniqueEvaluatedRows.filter((r) =>
    Boolean(r.missingApplicableFactMeta)
  );
  const unresolvedApplicabilityRows = uniqueEvaluatedRows.filter((r) =>
    Boolean(r.unresolvedApplicabilityMeta)
  );

  // Explicit active-input counts over full owner-qualified deduplicated scope
  // using the shared classifier results (preserving finite 0).
  const activeMissingApplicableCount = uniqueEvaluatedRows.filter(
    (r) => r.isActiveMissingApplicable === true
  ).length;
  const activeUnresolvedApplicabilityCount = uniqueEvaluatedRows.filter(
    (r) => r.isActiveUnresolvedApplicability === true
  ).length;

  // Pre-visibility review union counts across unique owner-qualified destinations
  // (overlapping reason buckets on a single row count once, never added together).
  const needsReviewRows = uniqueEvaluatedRows.filter((r) => r.needsReview);
  const hardwareEvaluatedRows = uniqueEvaluatedRows.filter((r) => r.isHardwareField);
  const hardwareNeedsReviewRows = hardwareEvaluatedRows.filter((r) => r.needsReview);
  const heldAiAlternativesCount = Object.keys(safeAiAlternativesMap).length;

  return {
    activeProductId,
    effectivePolicyContext,
    activeSaveReportForCurrentProduct,
    evaluatedDrawerGroups,
    allEvaluatedRows,
    stagedProposalRows,
    validApprovedRows,
    keepOriginalRows,
    missingApplicableRows,
    missingApplicableCount: missingApplicableRows.length,
    unresolvedApplicabilityRows,
    unresolvedApplicabilityCount: unresolvedApplicabilityRows.length,
    activeMissingApplicableCount,
    activeUnresolvedApplicabilityCount,
    needsReviewRows,
    overallNeedsReviewCount: needsReviewRows.length,
    hardwareEvaluatedRows,
    hardwareNeedsReviewRows,
    hardwareNeedsReviewCount: hardwareNeedsReviewRows.length,
    canonicalFlowSummaryCounts: canonicalFlowLookup?.summaryCounts || null,
    heldAiAlternativesCount
  };
}

/**
- Pure presentation projection over an already-evaluated `evaluateBenchV2Drawers` result.
- Applies `activeFilter`, `showHardwareFields`, and `retainedFieldEditorsByProduct`
- without mutating `evaluation` or re-running any row, category, or Channel Flow evaluator.
 */
export function projectBenchV2DrawerVisibility({
  evaluation,
  activeFilter = "All",
  showHardwareFields = true,
  retainedFieldEditorsByProduct = null
}) {
  const effectiveShowHardwareFields = showHardwareFields !== false;
  const normalizedFilter =
    typeof activeFilter === "string" && activeFilter !== "" ? activeFilter : "All";

  const activeProductId = evaluation?.activeProductId ?? null;
  const activeRetainedEditorsMap =
    activeProductId &&
    retainedFieldEditorsByProduct &&
    typeof retainedFieldEditorsByProduct === "object" &&
    !Array.isArray(retainedFieldEditorsByProduct) &&
    retainedFieldEditorsByProduct[activeProductId] &&
    typeof retainedFieldEditorsByProduct[activeProductId] === "object"
      ? retainedFieldEditorsByProduct[activeProductId]
      : {};

  const sourceDrawerGroups = Array.isArray(evaluation?.evaluatedDrawerGroups)
    ? evaluation.evaluatedDrawerGroups
    : [];

  const projectedDrawerGroups = sourceDrawerGroups.map((drawer) => {
    const sourceRows = Array.isArray(drawer.evaluatedRows)
      ? drawer.evaluatedRows
      : [];

    const projectedEvaluatedRows = sourceRows.map((row) => {
      const destKey = row.contract.destinationKey;
      const isHiddenByHardwareToggle = Boolean(
        row.isHardwareField && !effectiveShowHardwareFields
      );
      const isEditorRetained = activeRetainedEditorsMap[destKey] === true;
      const matchesCurrentFilter =
        normalizedFilter === "All" ||
        isEditorRetained ||
        matchesPreEvaluatedBenchV2Filter(row, normalizedFilter);

      return {
        ...row,
        isHiddenByHardwareToggle,
        isEditorRetained,
        matchesCurrentFilter
      };
    });

    const drawerHiddenHardwareRowCount = effectiveShowHardwareFields
      ? 0
      : typeof drawer.hardwareRowCount === "number"
        ? drawer.hardwareRowCount
        : deduplicateRowsByCanonicalIdentity(
            projectedEvaluatedRows.filter(
              (r) => r.isHardwareField && r.isHiddenByHardwareToggle
            )
          ).length;

    // Hardware toggle ONLY suppresses presentation in `visibleRows` when OFF;
    // `evaluatedRows` retains every row for review counts, telemetry, preflight, and Save.
    const visibleRows = projectedEvaluatedRows.filter(
      (r) =>
        !r.isHiddenByHardwareToggle &&
        (normalizedFilter === "All" || r.matchesCurrentFilter)
    );

    return {
      ...drawer,
      hiddenHardwareRowCount: drawerHiddenHardwareRowCount,
      evaluatedRows: projectedEvaluatedRows,
      visibleRows
    };
  });

  const visibleDrawerGroups = projectedDrawerGroups.filter((d) =>
    normalizedFilter === "All" && effectiveShowHardwareFields
      ? true
      : d.visibleRows.length > 0
  );

  const allEvaluatedRows = projectedDrawerGroups.flatMap((d) => d.evaluatedRows);
  const totalVisibleFilteredRowCount = projectedDrawerGroups.reduce(
    (acc, d) => acc + d.visibleRows.length,
    0
  );

  const hardwareEvaluatedRows = Array.isArray(evaluation?.hardwareEvaluatedRows)
    ? evaluation.hardwareEvaluatedRows
    : [];
  const hiddenHardwareRowCount = effectiveShowHardwareFields
    ? 0
    : hardwareEvaluatedRows.length;

  return {
    showHardwareFields: effectiveShowHardwareFields,
    activeRetainedEditorsMap,
    activeSaveReportForCurrentProduct:
      evaluation?.activeSaveReportForCurrentProduct ?? null,
    evaluatedDrawerGroups: projectedDrawerGroups,
    visibleDrawerGroups,
    allEvaluatedRows,
    totalVisibleFilteredRowCount,
    stagedProposalRows: Array.isArray(evaluation?.stagedProposalRows)
      ? evaluation.stagedProposalRows
      : [],
    validApprovedRows: Array.isArray(evaluation?.validApprovedRows)
      ? evaluation.validApprovedRows
      : [],
    keepOriginalRows: Array.isArray(evaluation?.keepOriginalRows)
      ? evaluation.keepOriginalRows
      : [],
    missingApplicableRows: Array.isArray(evaluation?.missingApplicableRows)
      ? evaluation.missingApplicableRows
      : [],
    missingApplicableCount:
      typeof evaluation?.missingApplicableCount === "number"
        ? evaluation.missingApplicableCount
        : 0,
    unresolvedApplicabilityRows: Array.isArray(evaluation?.unresolvedApplicabilityRows)
      ? evaluation.unresolvedApplicabilityRows
      : [],
    unresolvedApplicabilityCount:
      typeof evaluation?.unresolvedApplicabilityCount === "number"
        ? evaluation.unresolvedApplicabilityCount
        : 0,
    activeMissingApplicableCount:
      typeof evaluation?.activeMissingApplicableCount === "number" &&
      Number.isFinite(evaluation.activeMissingApplicableCount)
        ? evaluation.activeMissingApplicableCount
        : 0,
    activeUnresolvedApplicabilityCount:
      typeof evaluation?.activeUnresolvedApplicabilityCount === "number" &&
      Number.isFinite(evaluation.activeUnresolvedApplicabilityCount)
        ? evaluation.activeUnresolvedApplicabilityCount
        : 0,
    needsReviewRows: Array.isArray(evaluation?.needsReviewRows)
      ? evaluation.needsReviewRows
      : [],
    overallNeedsReviewCount:
      typeof evaluation?.overallNeedsReviewCount === "number"
        ? evaluation.overallNeedsReviewCount
        : 0,
    hardwareEvaluatedRows,
    hardwareNeedsReviewRows: Array.isArray(evaluation?.hardwareNeedsReviewRows)
      ? evaluation.hardwareNeedsReviewRows
      : [],
    hardwareNeedsReviewCount:
      typeof evaluation?.hardwareNeedsReviewCount === "number"
        ? evaluation.hardwareNeedsReviewCount
        : 0,
    hiddenHardwareRowCount,
    canonicalFlowSummaryCounts: evaluation?.canonicalFlowSummaryCounts ?? null,
    heldAiAlternativesCount:
      typeof evaluation?.heldAiAlternativesCount === "number"
        ? evaluation.heldAiAlternativesCount
        : 0
  };
}

export function evaluateAndFilterBenchV2Drawers({
  activeProductId,
  currentBaseline,
  currentProposedMap,
  currentAiAlternativesMap,
  currentApprovalsMap,
  currentKeepOriginalMap,
  currentScanProposalsMetaMap,
  retainedFieldEditorsByProduct,
  lastSaveReport,
  activeFilter,
  isRefChoicesBusy,
  isCurrentRefChoicesBoundAndFresh = undefined,
  drawerGroups = undefined,
  policyContext = null,
  allowClonePolicyHeldFields = undefined,
  showHardwareFields = true
}) {
  const evaluation = evaluateBenchV2Drawers({
    activeProductId,
    currentBaseline,
    currentProposedMap,
    currentAiAlternativesMap,
    currentApprovalsMap,
    currentKeepOriginalMap,
    currentScanProposalsMetaMap,
    lastSaveReport,
    isRefChoicesBusy,
    isCurrentRefChoicesBoundAndFresh,
    drawerGroups,
    policyContext,
    allowClonePolicyHeldFields
  });

  return projectBenchV2DrawerVisibility({
    evaluation,
    activeFilter,
    showHardwareFields,
    retainedFieldEditorsByProduct
  });
}
