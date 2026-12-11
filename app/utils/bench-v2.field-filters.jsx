// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 FIELD FILTERING & DRAWER EVALUATION MODULE
// File: app/utils/bench-v2.field-filters.jsx
// ==========================================================================

import {
  BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS,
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
  inspectDestinationCategoryEligibility
} from "./meta-injector.standardized.jsx";
import {
  CHANNEL_FLOW_SOURCE_STATES
} from "./meta-injector.channel-flow-contract.jsx";
import {
  evaluateProductChannelAndCategoryFlow
} from "./meta-injector.channel-flow-evaluator.jsx";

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

export const CATEGORY_OR_INCOMPLETE_REF_HELD_DISPOSITION =
  "Held (category-ineligible or incomplete reference evidence)";

const ACTIONABLE_UNRESOLVED_SCAN_DISPOSITIONS = Object.freeze(
  new Set([
    "Rejected (invalid)",
    "Held (no unique/equivalent verified reference entry match)",
    CATEGORY_OR_INCOMPLETE_REF_HELD_DISPOSITION,
    "Pending verified reference choices (will resolve automatically when ready)"
  ])
);

const MULTILINE_SCOPED_DESTINATION_ERROR_REGEX = /^\[([^\]]+)\]\s*([\s\S]+)$/;
const PERMITTED_CATEGORY_CONSTRAINTS_SUFFIX_REGEX =
  /\s*\(permitted category constraints:[^)]*\)/gi;
const DEFINITION_CONSTRAINTS_BRACKET_LIST_REGEX =
  /(\bCategory constraint mismatch on\s+[^\s:]+\s*:\s*product category\s+(?:"[^"]*"|\S+)\s+is not permitted)\s+by definition constraints\s*\[[^\]]*\]/gi;

function isContractRowLockedByParkedOrProtectedPolicy(
  contract,
  effectivePolicyContext = null
) {
  if (!contract || typeof contract !== "object") return false;
  if (
    isProtectedOnlyDrawerId(contract.drawerId) ||
    contract.batchStage === "PROTECTED_READ_ONLY" ||
    contract.writeCapability === "PROTECTED_NO_WRITE"
  ) {
    return true;
  }
  if (!isParkedOrProtectedDrawerId(contract.drawerId)) {
    return false;
  }
  if (
    contract.isClonePolicyExceptionActive === true &&
    contract.isWritableInBatch1 === true
  ) {
    return false;
  }
  return isDrawerLockedInContext(contract.drawerId, effectivePolicyContext);
}

function normalizeCategoryIdOrNull(catObj) {
  if (!catObj || typeof catObj !== "object" || Array.isArray(catObj)) {
    return null;
  }
  return typeof catObj.id === "string" && catObj.id.trim() !== ""
    ? catObj.id.trim()
    : null;
}

function isDirectCategoryEligibilityConfirmedIneligible(rawElig) {
  if (!rawElig || typeof rawElig !== "object" || Array.isArray(rawElig)) {
    return false;
  }
  return (
    rawElig.isComplete === true &&
    rawElig.isEligible === false &&
    rawElig.status === "category_ineligible"
  );
}

function inspectBoundResolutionCategoryIneligibility(
  currentBaseline,
  activeProductId,
  destinationKey
) {
  if (!currentBaseline || typeof currentBaseline !== "object") {
    return { hasValidResolutionSource: false, confirmedIneligible: false };
  }

  const productGid = currentBaseline.productId;
  if (!isExactProductGid(productGid)) {
    return { hasValidResolutionSource: false, confirmedIneligible: false };
  }
  if (
    activeProductId !== null &&
    activeProductId !== undefined &&
    (!isExactProductGid(activeProductId) || productGid !== activeProductId)
  ) {
    return { hasValidResolutionSource: false, confirmedIneligible: false };
  }

  const baselineCatId = normalizeCategoryIdOrNull(currentBaseline.productCategory);

  const topResEnvelope =
    currentBaseline.standardizedReferenceResolutions &&
    typeof currentBaseline.standardizedReferenceResolutions === "object" &&
    !Array.isArray(currentBaseline.standardizedReferenceResolutions)
      ? currentBaseline.standardizedReferenceResolutions
      : null;

  if (topResEnvelope) {
    const topRawErrors = Array.isArray(topResEnvelope.errors)
      ? topResEnvelope.errors.filter((e) => typeof e === "string" && e.trim() !== "")
      : [];
    if (
      typeof topResEnvelope.error === "string" &&
      topResEnvelope.error.trim() !== "" &&
      !topRawErrors.includes(topResEnvelope.error.trim())
    ) {
      topRawErrors.unshift(topResEnvelope.error.trim());
    }

    const hasResolutionsMap = Boolean(
      topResEnvelope.resolutions &&
        typeof topResEnvelope.resolutions === "object" &&
        !Array.isArray(topResEnvelope.resolutions)
    );
    const hasCategoryEligibilityMap = Boolean(
      topResEnvelope.categoryEligibility &&
        typeof topResEnvelope.categoryEligibility === "object" &&
        !Array.isArray(topResEnvelope.categoryEligibility)
    );

    const hasUnscopedOrGlobalError = topRawErrors.some((errText) => {
      const bracketMatch = MULTILINE_SCOPED_DESTINATION_ERROR_REGEX.exec(
        errText.trim()
      );
      if (!bracketMatch) return true;
      const scopedDest = bracketMatch[1].trim();
      return !scopedDest.includes(".");
    });

    const responseCatId = normalizeCategoryIdOrNull(topResEnvelope.productCategory);
    const categoryMatchesBaseline =
      topResEnvelope.productCategory !== undefined &&
      baselineCatId === responseCatId;

    if (
      topResEnvelope.intent === "resolveStandardizedCandidates" &&
      topResEnvelope.pieceId === productGid &&
      topResEnvelope.readOnly === true &&
      topResEnvelope.defsReadComplete === true &&
      hasResolutionsMap &&
      hasCategoryEligibilityMap &&
      categoryMatchesBaseline &&
      !hasUnscopedOrGlobalError
    ) {
      const fieldResolution = topResEnvelope.resolutions[destinationKey] || null;
      const metaKey = destinationKey.startsWith("shopify.")
        ? destinationKey.slice(8)
        : destinationKey;
      const hasResolutionEvidenceForDest = Boolean(
        (fieldResolution && typeof fieldResolution === "object") ||
          Object.prototype.hasOwnProperty.call(
            topResEnvelope.categoryEligibility,
            destinationKey
          ) ||
          Object.prototype.hasOwnProperty.call(
            topResEnvelope.categoryEligibility,
            metaKey
          )
      );

      if (hasResolutionEvidenceForDest) {
        const catCheck = inspectDestinationCategoryEligibility(
          destinationKey,
          fieldResolution,
          topResEnvelope,
          currentBaseline
        );
        const eligCatObj = catCheck.categoryEligibility?.productCategory;
        const eligCatMatchesBaseline =
          eligCatObj === undefined ||
          normalizeCategoryIdOrNull(eligCatObj) === baselineCatId;

        if (
          catCheck.isComplete === true &&
          catCheck.isEligible === false &&
          eligCatMatchesBaseline &&
          (catCheck.status === "category_ineligible" ||
            (fieldResolution?.status === "category_ineligible" &&
              catCheck.status !== "missing_product_category" &&
              catCheck.status !== "missing_eligibility" &&
              catCheck.status !== "incomplete" &&
              catCheck.status !== "incomplete_constraints"))
        ) {
          return {
            hasValidResolutionSource: true,
            confirmedIneligible: true
          };
        }

        if (catCheck.isComplete === true && eligCatMatchesBaseline) {
          return {
            hasValidResolutionSource: true,
            confirmedIneligible: false
          };
        }
      }
    }
  }

  const directEntry =
    currentBaseline.verifiedReferenceEntriesByDestination &&
    typeof currentBaseline.verifiedReferenceEntriesByDestination === "object" &&
    !Array.isArray(currentBaseline.verifiedReferenceEntriesByDestination)
      ? currentBaseline.verifiedReferenceEntriesByDestination[destinationKey]
      : null;

  if (
    directEntry &&
    typeof directEntry === "object" &&
    !Array.isArray(directEntry) &&
    (directEntry.pieceId === undefined || directEntry.pieceId === productGid) &&
    directEntry.categoryEligibility &&
    typeof directEntry.categoryEligibility === "object" &&
    !Array.isArray(directEntry.categoryEligibility)
  ) {
    const entryCatId = normalizeCategoryIdOrNull(
      directEntry.categoryEligibility.productCategory
    );
    const directCatMatches =
      directEntry.categoryEligibility.productCategory !== undefined &&
      entryCatId === baselineCatId;

    if (directCatMatches) {
      const catCheck = inspectDestinationCategoryEligibility(
        destinationKey,
        directEntry,
        null,
        currentBaseline
      );
      if (
        catCheck.isComplete === true &&
        catCheck.isEligible === false &&
        (catCheck.status === "category_ineligible" ||
          (directEntry.status === "category_ineligible" &&
            catCheck.status !== "missing_product_category" &&
            catCheck.status !== "missing_eligibility" &&
            catCheck.status !== "incomplete" &&
            catCheck.status !== "incomplete_constraints"))
      ) {
        return {
          hasValidResolutionSource: true,
          confirmedIneligible: true
        };
      }

      if (catCheck.isComplete === true) {
        return {
          hasValidResolutionSource: true,
          confirmedIneligible: false
        };
      }
    }
  }

  return { hasValidResolutionSource: false, confirmedIneligible: false };
}

export function isRowConfirmedCategoryIneligible({
  contract,
  baselineObservation: obs,
  currentBaseline = null,
  activeProductId = null
}) {
  if (!contract || !obs) return false;
  if (contract.owner !== "PRODUCT" || contract.namespace === "native") {
    return false;
  }
  if (
    obs.evidenceAvailable !== true ||
    obs.presence === "baseline_not_loaded" ||
    obs.presence === "invalid_product_gid" ||
    obs.presence === "unknown_contract"
  ) {
    return false;
  }

  if (
    obs.defsCompleteState !== "complete" ||
    obs.productCategoryCompleteState !== "complete"
  ) {
    return false;
  }

  if (
    activeProductId !== null &&
    activeProductId !== undefined &&
    !isExactProductGid(activeProductId)
  ) {
    return false;
  }

  if (currentBaseline && typeof currentBaseline === "object") {
    if (!isExactProductGid(currentBaseline.productId)) {
      return false;
    }
    if (
      activeProductId &&
      currentBaseline.productId !== activeProductId
    ) {
      return false;
    }

    const boundResolutionCheck = inspectBoundResolutionCategoryIneligibility(
      currentBaseline,
      activeProductId,
      contract.destinationKey
    );
    if (boundResolutionCheck.hasValidResolutionSource) {
      return boundResolutionCheck.confirmedIneligible;
    }
  }

  if (!isDirectCategoryEligibilityConfirmedIneligible(obs.categoryEligibility)) {
    return false;
  }

  const eligCatObj = obs.categoryEligibility?.productCategory;
  if (eligCatObj && typeof eligCatObj === "object") {
    const eligCatId = normalizeCategoryIdOrNull(eligCatObj);
    if (eligCatId !== (obs.productCategoryId || null)) {
      return false;
    }
  }

  return true;
}

export function shouldSuppressConfirmedCategoryIneligibleNoOpScanHold({
  disposition,
  contract,
  baselineObservation,
  currentBaseline = null,
  activeProductId = null,
  isConfirmedCategoryIneligible = null,
  hasProposalKey = false,
  heldAiAlternative = null,
  isApproved = false,
  isKeepOriginal = false,
  hasSaveErrorOrConflict = false
}) {
  const normalizedDisposition =
    typeof disposition === "string" ? disposition.trim() : "";
  if (normalizedDisposition !== CATEGORY_OR_INCOMPLETE_REF_HELD_DISPOSITION) {
    return false;
  }

  if (
    Boolean(hasProposalKey) ||
    Boolean(heldAiAlternative) ||
    Boolean(isApproved) ||
    Boolean(isKeepOriginal) ||
    Boolean(hasSaveErrorOrConflict)
  ) {
    return false;
  }

  const confirmedIneligible =
    typeof isConfirmedCategoryIneligible === "boolean"
      ? isConfirmedCategoryIneligible
      : isRowConfirmedCategoryIneligible({
          contract,
          baselineObservation,
          currentBaseline,
          activeProductId
        });

  return confirmedIneligible === true;
}

export function evaluateActionableScanProposalMeta({
  contract,
  baselineObservation,
  hasProposalKey = false,
  proposedValue = "",
  scanProposalMeta,
  verifiedInLastSave = false,
  currentBaseline = null,
  activeProductId = null,
  isConfirmedCategoryIneligible = null,
  heldAiAlternative = null,
  isApproved = false,
  isKeepOriginal = false,
  hasSaveErrorOrConflict = false,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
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
    !contract ||
    isContractRowLockedByParkedOrProtectedPolicy(contract, effectivePolicyContext)
  ) {
    return null;
  }
  if (isManualOnlyNoAiDestination(contract.destinationKey, contract)) {
    return null;
  }
  if (!scanProposalMeta || typeof scanProposalMeta !== "object" || Array.isArray(scanProposalMeta)) {
    return null;
  }

  const disposition =
    typeof scanProposalMeta.disposition === "string"
      ? scanProposalMeta.disposition.trim()
      : "";
  if (!ACTIONABLE_UNRESOLVED_SCAN_DISPOSITIONS.has(disposition)) {
    return null;
  }

  if (verifiedInLastSave) {
    return null;
  }

  if (
    shouldSuppressConfirmedCategoryIneligibleNoOpScanHold({
      disposition,
      contract,
      baselineObservation,
      currentBaseline,
      activeProductId,
      isConfirmedCategoryIneligible,
      hasProposalKey,
      heldAiAlternative,
      isApproved,
      isKeepOriginal,
      hasSaveErrorOrConflict
    })
  ) {
    return null;
  }

  const candidateValue =
    typeof scanProposalMeta.value === "string" ? scanProposalMeta.value.trim() : "";
  const source =
    typeof scanProposalMeta.source === "string" && scanProposalMeta.source.trim() !== ""
      ? scanProposalMeta.source.trim()
      : "Source not reported";
  const reason =
    typeof scanProposalMeta.reason === "string" && scanProposalMeta.reason.trim() !== ""
      ? scanProposalMeta.reason.trim()
      : disposition;

  // Exclude if the candidate value already matches the saved baseline value
  if (
    baselineObservation?.evidenceAvailable &&
    baselineObservation.presence === "present" &&
    typeof baselineObservation.rawValue === "string" &&
    candidateValue !== "" &&
    baselineObservation.rawValue.trim() === candidateValue
  ) {
    return null;
  }

  // Exclude if the current staged draft is the exact same value (already represented as a staged proposal)
  if (
    hasProposalKey &&
    typeof proposedValue === "string" &&
    candidateValue !== "" &&
    proposedValue.trim() === candidateValue
  ) {
    return null;
  }

  const isPendingRefChoices =
    disposition ===
    "Pending verified reference choices (will resolve automatically when ready)";
  const isRejectedInvalid = disposition === "Rejected (invalid)";

  const reviewStatusLabel = isPendingRefChoices
    ? "AI Candidate Pending Reference Choices"
    : isRejectedInvalid
      ? "Rejected AI Suggestion (Not Staged)"
      : "Held AI Reference Candidate (Not Staged)";

  const tone = isPendingRefChoices
    ? "muted"
    : isRejectedInvalid
      ? "error"
      : "warning";

  const candidateQuote = candidateValue ? ` "${candidateValue}"` : "";
  const summaryText = isPendingRefChoices
    ? `AI candidate${candidateQuote} (${source}) pending verified reference choices: ${reason}`
    : isRejectedInvalid
      ? `AI suggestion${candidateQuote} (${source}) rejected and not staged: ${reason}`
      : `AI reference candidate${candidateQuote} (${source}) held and not staged: ${reason}`;

  return Object.freeze({
    isActionable: true,
    disposition,
    candidateValue,
    source,
    reason,
    reviewStatusLabel,
    tone,
    summaryText
  });
}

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
  if (Array.isArray(flowEvaluation?.factEvaluations)) {
    for (let i = 0; i < flowEvaluation.factEvaluations.length; i += 1) {
      const fact = flowEvaluation.factEvaluations[i];
      if (fact && typeof fact.destinationKey === "string") {
        factEvaluationsByDestination.set(fact.destinationKey, fact);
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
    if (baselineObs.presence === "unsupported_shipping_weight_unit") {
      return `[UNAVAILABLE — UNSUPPORTED SHIPPING WEIGHT UNIT${
        baselineObs.destinationDefError ? ` (${baselineObs.destinationDefError})` : ""
      }]`;
    }
    if (baselineObs.presence === "invalid_shipping_weight_baseline") {
      return `[UNAVAILABLE — INVALID SHIPPING WEIGHT BASELINE${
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
  geology_physical_properties: "11. Geology: Physical & Optical Properties",
  geology_composition_and_time: "12. Geology: Class, Composition, Formation & Deep Time",
  channel_and_demographic: "13. Google Channel & Demographic Attributes",
  parked_story_and_bench_notes: "14. Parked Story, Character & Studio Notes (Read-Only)",
  parked_legacy_product_exclusions: "15. Parked Legacy Product & Taxonomy Exclusions (Read-Only)",
  parked_variant_and_protected_apps: "16. Parked Variant Customs/MPN & Protected App Fields (Read-Only)"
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
  // unchanged-from-baseline status. Never let `resolvedActionableScanMeta` or
  // `missingApplicableFactMeta` overwrite a valid human/staged draft or
  // unchanged selection notice.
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

  if (isNativeImageAltCollection && contract.isClonePolicyExceptionActive === true) {
    return {
      tone: "warning",
      text: "Clone policy exception unlocked for JSON/manual draft & no-write preflight only — actual photo alt writes remain blocked until server media isolation is verified."
    };
  }

  return null;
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

  const {
    contract,
    baselineObservation: obs,
    typeAndCompleteness,
    hasProposalKey,
    proposedValue,
    proposalSource,
    proposalOrigin,
    heldAiAlternative,
    scanProposalMeta,
    actionableScanMeta,
    missingApplicableFactMeta,
    canonicalFlowFactEvaluation,
    validation,
    isApproved,
    isKeepOriginal,
    fidelityCheck,
    hasSaveErrorOrConflict,
    isConfirmedCategoryIneligible
  } = row;

  const candidateProductId =
    typeof policyContext?.productId === "string" && policyContext.productId.trim() !== ""
      ? policyContext.productId
      : typeof contract?.clonePolicyExceptionProductId === "string" &&
          contract.isClonePolicyExceptionActive === true
        ? contract.clonePolicyExceptionProductId
        : null;
  const effectivePolicyContext = buildContractPolicyContext(
    candidateProductId,
    policyContext,
    allowClonePolicyHeldFields
  );

  const isLockedParkedOrProtectedRow = isContractRowLockedByParkedOrProtectedPolicy(
    contract,
    effectivePolicyContext
  );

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
  const isRequiredMissing =
    isBlankBaseline &&
    (contract.destinationKey === "shopify_title" ||
      contract.destinationKey === "native_title" ||
      contract.destinationKey === "native_price");

  const hasChangedProposal =
    hasProposalKey &&
    proposedValue.trim() !== "" &&
    !validation?.isUnchangedFromStored;

  const isTemporarilyClearedManualEdit =
    hasProposalKey && proposalOrigin === "Manual" && proposedValue.trim() === "";

  const isBlockedOrInvalidProposal =
    hasProposalKey &&
    (!validation?.valid ||
      !fidelityCheck.faithful ||
      obs.metafieldsCompleteState !== "complete" ||
      obs.defsCompleteState !== "complete" ||
      Boolean(obs.destinationDefError));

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
          hasSaveErrorOrConflict,
          policyContext: effectivePolicyContext
        });

  const resolvedMissingApplicableFactMeta =
    missingApplicableFactMeta !== undefined
      ? missingApplicableFactMeta
      : canonicalFlowFactEvaluation
        ? evaluateMissingApplicableFactMeta({
            contract,
            baselineObservation: obs,
            typeAndCompleteness,
            flowFactEvaluation: canonicalFlowFactEvaluation,
            verifiedInLastSave: false,
            isConfirmedCategoryIneligible: Boolean(isConfirmedCategoryIneligible),
            policyContext: effectivePolicyContext
          })
        : null;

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

  if (activeFilter === "Needs review") {
    if (hasSaveErrorOrConflict) return true;
    // Exclude locked parked rows (ordinary products) and permanently protected Drawer 15 rows,
    // while allowing clone-unlocked Drawer 14 rows (`custom.origin_story`,
    // `custom.honest_flaws_and_character`) through ONLY when they genuinely have an unapproved
    // changed proposal, cleared manual edit, held alternative, unresolved scan candidate, or
    // canonical missing applicable fact.
    if (isLockedParkedOrProtectedRow) return false;
    if (Boolean(heldAiAlternative)) return true;
    if (isKeepOriginal) return false;
    if (isApproved && !isBlockedOrInvalidProposal) return false;
    if (isTemporarilyClearedManualEdit) return true;
    if (hasChangedProposal && (!isApproved || isBlockedOrInvalidProposal)) {
      return true;
    }
    if (isRequiredMissing && !hasChangedProposal) return true;
    if (!hasProposalKey && Boolean(resolvedActionableScanMeta)) return true;
    if (!hasProposalKey && Boolean(resolvedMissingApplicableFactMeta)) {
      return true;
    }
    return false;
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
  allowClonePolicyHeldFields = undefined
}) {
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

  const activeRetainedEditorsMap = retainedFieldEditorsByProduct[activeProductId] || {};
  const activeSaveReportForCurrentProduct =
    lastSaveReport && lastSaveReport.productId === activeProductId ? lastSaveReport : null;

  // Evaluate canonical multi-consumer Channel Flow missing-fact classification once
  // per render pass for the bound product baseline (zero network calls, zero mutations).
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
        proposedMapForProduct: currentProposedMap,
        approvalsMapForProduct: currentApprovalsMap,
        keepOriginalMapForProduct: currentKeepOriginalMap,
        policyContext: effectivePolicyContext
      });

      const fieldContract = baseEval.contract;
      const obs = baseEval.baselineObservation;
      const rawPropEntry = currentProposedMap[destKey];
      const proposalOrigin =
        rawPropEntry && typeof rawPropEntry === "object" && rawPropEntry.origin === "AI"
          ? "AI"
          : baseEval.hasProposalKey
            ? "Manual"
            : "None";

      const heldAiAlternative = currentAiAlternativesMap[destKey] || null;
      const scanProposalMeta = currentScanProposalsMetaMap[destKey] || null;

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

      const keepOrigRec = currentKeepOriginalMap?.[destKey] || null;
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
        canonicalFlowLookup?.factEvaluationsByDestination.get(destKey) || null;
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
      // or unchanged baseline. Only promote `actionableScanMeta` or
      // `missingApplicableFactMeta` when NO draft is staged (`!baseEval.hasProposalKey`)
      // and Keep Original is not active.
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
        isKeepOriginal: effectiveIsKeepOriginal,
        proposalOrigin,
        heldAiAlternative,
        scanProposalMeta,
        actionableScanMeta,
        missingApplicableFactMeta,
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

      const isEditorRetained = activeRetainedEditorsMap[destKey] === true;
      const matchesCurrentFilter =
        activeFilter === "All" ||
        isEditorRetained ||
        matchesBenchV2Filter(enrichedRow, activeFilter, effectivePolicyContext);

      return {
        ...enrichedRow,
        isEditorRetained,
        matchesCurrentFilter
      };
    });

    const visibleRows =
      activeFilter === "All"
        ? evaluatedRows
        : evaluatedRows.filter((r) => r.matchesCurrentFilter);

    return {
      ...drawer,
      isLockedInContext: isDrawerLockedInContext(
        drawer.drawerId,
        effectivePolicyContext
      ),
      evaluatedRows,
      visibleRows
    };
  });

  const visibleDrawerGroups =
    activeFilter === "All"
      ? evaluatedDrawerGroups
      : evaluatedDrawerGroups.filter((d) => d.visibleRows.length > 0);

  const allEvaluatedRows = evaluatedDrawerGroups.flatMap((d) => d.evaluatedRows);
  const totalVisibleFilteredRowCount = evaluatedDrawerGroups.reduce(
    (acc, d) => acc + d.visibleRows.length,
    0
  );
  const stagedProposalRows = allEvaluatedRows.filter((r) => r.hasProposalKey);
  const validApprovedRows = allEvaluatedRows.filter(
    (r) => r.isApproved && r.fidelityCheck.faithful
  );
  const keepOriginalRows = allEvaluatedRows.filter((r) => r.isKeepOriginal);
  const missingApplicableRows = allEvaluatedRows.filter((r) =>
    Boolean(r.missingApplicableFactMeta)
  );
  const heldAiAlternativesCount = Object.keys(currentAiAlternativesMap).length;

  return {
    activeRetainedEditorsMap,
    activeSaveReportForCurrentProduct,
    evaluatedDrawerGroups,
    visibleDrawerGroups,
    allEvaluatedRows,
    totalVisibleFilteredRowCount,
    stagedProposalRows,
    validApprovedRows,
    keepOriginalRows,
    missingApplicableRows,
    canonicalFlowSummaryCounts: canonicalFlowLookup?.summaryCounts || null,
    heldAiAlternativesCount
  };
}