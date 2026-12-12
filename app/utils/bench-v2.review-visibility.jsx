// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 REVIEW STATE & HARDWARE VISIBILITY OWNER
// File: app/utils/bench-v2.review-visibility.jsx
// Pure browser-safe module: zero React/DOM/hooks, zero state stores,
// zero server/DB/network imports, zero circular dependency with field-filters.
// ==========================================================================

import {
  isExactProductGid,
  isParkedOrProtectedDrawerId,
  isProtectedOnlyDrawerId,
  isDrawerLockedInContext,
  buildContractPolicyContext,
  isManualOnlyNoAiDestination,
  evaluateDestinationTypeAndCompleteness,
  isKeepOriginalRecordValid
} from "./bench-v2.contract.jsx";
import {
  inspectDestinationCategoryEligibility
} from "./meta-injector.standardized.jsx";
import {
  CHANNEL_FLOW_SOURCE_STATES,
  CHANNEL_FLOW_FACT_CONTRACTS
} from "./meta-injector.channel-flow-contract.jsx";

export const BENCH_V2_HARDWARE_VISIBILITY_CANONICAL_IDENTITIES = Object.freeze(
  new Set([
    "PRODUCT:custom.chain_cord_length_in",
    "PRODUCT:custom.accessory_dimensions_mm",
    "PRODUCT:custom.fitting_opening_mm",
    "PRODUCT:custom.secondary_medium",
    "PRODUCT:custom.jewelry_type",
    "PRODUCT:custom.setting_ready",
    "PRODUCT:custom.bail_included",
    "PRODUCT:custom.chain_material",
    "PRODUCT:custom.chain_link_type",
    "PRODUCT:custom.jewelry_finding_type",
    "PRODUCT:custom.wire_material",
    "PRODUCT:shopify.jewelry-type",
    "PRODUCT:shopify.jewelry-material",
    "PRODUCT:shopify.construction"
  ])
);

export function isHardwareVisibilityFieldContract(
  contractOrOwner,
  explicitDestinationKey = null
) {
  if (
    contractOrOwner &&
    typeof contractOrOwner === "object" &&
    !Array.isArray(contractOrOwner)
  ) {
    const owner =
      typeof contractOrOwner.owner === "string" ? contractOrOwner.owner.trim() : "";
    const destKey =
      typeof contractOrOwner.destinationKey === "string"
        ? contractOrOwner.destinationKey.trim()
        : "";
    if (!owner || !destKey) return false;
    return BENCH_V2_HARDWARE_VISIBILITY_CANONICAL_IDENTITIES.has(`${owner}:${destKey}`);
  }
  if (typeof contractOrOwner === "string") {
    const first = contractOrOwner.trim();
    if (!first) return false;
    if (typeof explicitDestinationKey === "string" && explicitDestinationKey.trim() !== "") {
      return BENCH_V2_HARDWARE_VISIBILITY_CANONICAL_IDENTITIES.has(
        `${first}:${explicitDestinationKey.trim()}`
      );
    }
    if (first.includes(":")) {
      return BENCH_V2_HARDWARE_VISIBILITY_CANONICAL_IDENTITIES.has(first);
    }
    return BENCH_V2_HARDWARE_VISIBILITY_CANONICAL_IDENTITIES.has(`PRODUCT:${first}`);
  }
  return false;
}

const CHANNEL_FLOW_CONTRACT_BY_CANONICAL_ID = Object.freeze(
  CHANNEL_FLOW_FACT_CONTRACTS.reduce((acc, item) => {
    if (item && typeof item.owner === "string" && typeof item.destinationKey === "string") {
      acc[`${item.owner}:${item.destinationKey}`] = item;
    }
    return acc;
  }, {})
);

export const UNRESOLVED_APPLICABILITY_MANUAL_OR_CONDITIONAL_RULES = Object.freeze(
  new Set([
    "manual_stone_measurement",
    "conditional_wearable_classification",
    "conditional_mounted_or_hardware",
    "conditional_wearable_or_cabochon",
    "conditional_bail_or_pendant",
    "conditional_bail_or_finding",
    "conditional_wire_wrap",
    "conditional_chain_or_cord",
    "conditional_confirmed_chain_present",
    "conditional_accessory_manual_measurement",
    "conditional_bail_opening_manual_measurement"
  ])
);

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

export function isContractRowLockedByParkedOrProtectedPolicy(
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

export function evaluateUnresolvedApplicabilityFactMeta({
  contract,
  baselineObservation: obs,
  typeAndCompleteness = null,
  flowFactEvaluation = null,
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
      CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY ||
    flowFactEvaluation.readComplete !== true
  ) {
    return null;
  }

  if (
    typeof flowFactEvaluation.owner === "string" &&
    flowFactEvaluation.owner !== contract.owner
  ) {
    return null;
  }

  if (verifiedInLastSave || isConfirmedCategoryIneligible === true) {
    return null;
  }

  const canonicalId = `${contract.owner}:${contract.destinationKey}`;
  const flowContract = CHANNEL_FLOW_CONTRACT_BY_CANONICAL_ID[canonicalId] || null;
  const applicabilityRule =
    typeof flowContract?.applicabilityRule === "string"
      ? flowContract.applicabilityRule
      : "";

  if (
    !flowContract ||
    flowContract.isDocumentedHold === true ||
    flowContract.isRetiredEraInspectionOnly === true ||
    !UNRESOLVED_APPLICABILITY_MANUAL_OR_CONDITIONAL_RULES.has(applicabilityRule)
  ) {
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
      : "Field is blank and physical/component applicability is unconfirmed.";

  const summaryText = `Unresolved applicability: ${rawReason}`;

  return Object.freeze({
    isUnresolvedApplicability: true,
    destinationKey: contract.destinationKey,
    owner: contract.owner,
    applicabilityRule,
    sourceState: flowFactEvaluation.sourceState,
    reason: rawReason,
    reviewStatusLabel: "Applicability Unresolved (Needs Human Review)",
    tone: "muted",
    summaryText
  });
}

/**
- Shared pure classifier for ACTIVE primary missing-applicable and
- unresolved-applicability prompts on a pre-evaluated Bench V2 field.
 *
- - `isWritableInContext` must be positively `true`; never infers writability
-   or inapplicability from absent inputs.
- - Does NOT rerun row, Channel Flow, category, or policy evaluation, and
-   never mutates or erases underlying canonical metadata.
- - Save-error/conflict rows still require review via `doesBenchV2RowNeedReview`,
-   even though their primary missing/unresolved prompts are inactive here.
 */
export function resolveBenchV2ActiveInputReviewState({
  missingApplicableFactMeta = null,
  unresolvedApplicabilityMeta = null,
  isWritableInContext = false,
  isParkedExcluded = false,
  isProtectedAppData = false,
  isConfirmedCategoryIneligible = false,
  hasSaveErrorOrConflict = false,
  hasProposalKey = false,
  isKeepOriginal = false,
  isApproved = false,
  hasActionableUnresolvedScanCandidate = false
} = {}) {
  const passesSharedGate = Boolean(
    isWritableInContext === true &&
      !isParkedExcluded &&
      !isProtectedAppData &&
      !isConfirmedCategoryIneligible &&
      !hasSaveErrorOrConflict &&
      !hasProposalKey &&
      !isKeepOriginal &&
      !isApproved &&
      !hasActionableUnresolvedScanCandidate
  );

  const isActiveMissingApplicable = Boolean(
    passesSharedGate &&
      missingApplicableFactMeta &&
      typeof missingApplicableFactMeta === "object" &&
      missingApplicableFactMeta.isMissingApplicable === true
  );

  const isActiveUnresolvedApplicability = Boolean(
    passesSharedGate &&
      !isActiveMissingApplicable &&
      unresolvedApplicabilityMeta &&
      typeof unresolvedApplicabilityMeta === "object" &&
      unresolvedApplicabilityMeta.isUnresolvedApplicability === true
  );

  return Object.freeze({
    isActiveMissingApplicable,
    isActiveUnresolvedApplicability
  });
}

export function doesBenchV2RowNeedReview(
  row,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
) {
  if (!row || typeof row !== "object") return false;

  const {
    contract,
    baselineObservation: obs,
    typeAndCompleteness,
    hasProposalKey,
    proposedValue = "",
    proposalOrigin,
    heldAiAlternative,
    scanProposalMeta,
    actionableScanMeta,
    missingApplicableFactMeta,
    unresolvedApplicabilityMeta,
    canonicalFlowFactEvaluation,
    validation,
    isApproved,
    isKeepOriginal,
    fidelityCheck,
    hasSaveErrorOrConflict,
    isConfirmedCategoryIneligible
  } = row;

  if (!contract || !obs) return false;
  if (hasSaveErrorOrConflict) return true;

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

  // Exclude locked parked rows (ordinary products) and permanently protected Drawer 15 rows,
  // while allowing clone-unlocked Drawer 14 rows (`custom.origin_story`,
  // `custom.honest_flaws_and_character`) through ONLY when they genuinely have an actionable
  // review reason.
  if (isContractRowLockedByParkedOrProtectedPolicy(contract, effectivePolicyContext)) {
    return false;
  }

  if (Boolean(heldAiAlternative)) return true;
  if (isKeepOriginal) return false;

  const safeProposedStr = typeof proposedValue === "string" ? proposedValue : "";
  const isTemporarilyClearedManualEdit =
    hasProposalKey && proposalOrigin === "Manual" && safeProposedStr.trim() === "";

  const isBlockedOrInvalidProposal =
    hasProposalKey &&
    (!validation?.valid ||
      (fidelityCheck && fidelityCheck.faithful === false) ||
      obs.metafieldsCompleteState !== "complete" ||
      obs.defsCompleteState !== "complete" ||
      Boolean(obs.destinationDefError));

  if (isApproved && !isBlockedOrInvalidProposal) return false;
  if (isTemporarilyClearedManualEdit) return true;

  const hasChangedProposal =
    hasProposalKey &&
    safeProposedStr.trim() !== "" &&
    !validation?.isUnchangedFromStored;

  if (hasChangedProposal && (!isApproved || isBlockedOrInvalidProposal)) {
    return true;
  }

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

  const isRequiredMissing =
    isBlankBaseline &&
    (contract.destinationKey === "shopify_title" ||
      contract.destinationKey === "native_title" ||
      contract.destinationKey === "native_price");

  if (isRequiredMissing && !hasChangedProposal) return true;

  if (!hasProposalKey) {
    const resolvedActionableScanMeta =
      actionableScanMeta !== undefined
        ? actionableScanMeta
        : evaluateActionableScanProposalMeta({
            contract,
            baselineObservation: obs,
            hasProposalKey,
            proposedValue: safeProposedStr,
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
    if (Boolean(resolvedActionableScanMeta)) return true;

    if (Boolean(missingApplicableFactMeta)) return true;

    const resolvedUnresolvedApplicabilityMeta =
      unresolvedApplicabilityMeta !== undefined
        ? unresolvedApplicabilityMeta
        : canonicalFlowFactEvaluation
          ? evaluateUnresolvedApplicabilityFactMeta({
              contract,
              baselineObservation: obs,
              typeAndCompleteness,
              flowFactEvaluation: canonicalFlowFactEvaluation,
              verifiedInLastSave: false,
              isConfirmedCategoryIneligible: Boolean(isConfirmedCategoryIneligible),
              policyContext: effectivePolicyContext
            })
          : null;
    if (Boolean(resolvedUnresolvedApplicabilityMeta)) return true;
  }

  return false;
}

export function deduplicateRowsByCanonicalIdentity(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const seen = new Set();
  const unique = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (!r || !r.contract) continue;
    const id =
      typeof r.canonicalIdentity === "string" && r.canonicalIdentity !== ""
        ? r.canonicalIdentity
        : `${r.contract.owner}:${r.contract.destinationKey}`;
    if (!seen.has(id)) {
      seen.add(id);
      unique.push(r);
    }
  }
  return unique;
}