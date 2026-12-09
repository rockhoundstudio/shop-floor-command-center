// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 PURE FIELD & DRAWER CONTRACT
// File: app/utils/bench-v2.contract.jsx
// Pure browser-safe contract facade & evaluator module: zero React hooks/effects,
// zero storage, zero GraphQL/network calls, zero server-only imports.
// ==========================================================================

import {
  REMOVED_PARKED_CANONICAL_IDENTITY_LIST,
  REMOVED_PARKED_DESTINATION_LIST,
  REMOVED_PARKED_CUSTOM_INPUT_ALIAS_LIST,
  REMOVED_PARKED_CANONICAL_IDENTITIES,
  REMOVED_PARKED_DESTINATIONS,
  REMOVED_PARKED_CUSTOM_INPUT_ALIASES,
  RETIRED_ERA_DESTINATIONS,
  isRetiredParkedBenchDestination,
  BENCH_V2_CONTRACT_VERSION,
  BENCH_V2_REFERENCE_PRODUCTS,
  BENCH_V2_BATCH_STAGE,
  BENCH_V2_WRITE_CAPABILITY,
  CANCELLED_INERT_DESTINATIONS,
  TASK_RESTRICTED_READ_ONLY_DESTINATIONS,
  BENCH_V2_CONNECTED_VARIANT_DESTINATIONS,
  BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS,
  BENCH_V2_CONNECTED_NATIVE_PRODUCT_DESTINATIONS,
  BENCH_V2_WRITER_OPT_IN_FIELD,
  BENCH_V2_WRITER_OPT_IN_VALUE,
  BENCH_V2_OPT_IN_UNHELD_BARE_KEYS,
  BENCH_V2_OPT_IN_UNHELD_CUSTOM_DESTINATIONS,
  REVIEWED_EXACT_DESTINATION_TYPE_CONTRACTS,
  ENGINE_ALLOWED_PROVENANCE_BARE_KEYS,
  KNOWN_STUDIO_HARDWARE_LENGTH_IN,
  isLegacyGenericStudioCordLabel,
  resolveKnownStudioHardwareOptionLength,
  areHardwareOptionsCompatibleForKnownStudioLength,
  BENCH_V2_NON_RENDERED_HISTORICAL_RECORDS,
  BENCH_V2_PARKED_AND_PROTECTED_DRAWER_IDS,
  isParkedOrProtectedDrawerId,
  BENCH_V2_DRAWERS,
  BENCH_V2_OPTIONS_BY_KEY,
  BENCH_V2_FIELD_CONTRACTS,
  BENCH_V2_CONTRACTS_BY_DESTINATION,
  BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS,
  BENCH_V2_MANUAL_ONLY_NO_AI_DESTINATIONS,
  MANUAL_MEASUREMENT_DESTINATIONS,
  MANUAL_MEASUREMENT_AND_MANUAL_ONLY_DESTINATIONS,
  isManualMeasurementDestination,
  isManualOnlyNoAiDestination,
  BENCH_V2_DRAWER_GROUPS,
  getFieldContractByDestination,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
  BENCH_V2_PROTECTED_ONLY_DRAWER_IDS,
  BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATION_LIST,
  BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS,
  BENCH_V2_CLONE_POLICY_HELD_CUSTOM_TYPE_CONTRACTS,
  isProtectedOnlyDrawerId,
  isClonePolicyHeldUnlockableDestination,
  isClonePolicyHeldExceptionContextActive,
  isDrawerLockedInContext,
  resolveEffectiveFieldContract,
  isDestinationWritableForContext,
  getEffectiveDrawerGroups
} from "./bench-v2.registry.jsx";
import {
  isExactProductGid,
  isExactProductVariantGid,
  isExactMetaobjectDefinitionGid,
  isExactMediaImageGid,
  serializeVerifiedInventoryShippingWeightOunces,
  inspectAndSerializeBaselineMediaAltCollection,
  inspectStoredReferenceListRawValue,
  inspectVerifiedReferenceEvidenceForDestination,
  formatBenchV2ValueDisplay,
  formatOoakDisplayConvention,
  getContractOptionsForObservation,
  buildBaselineObservation,
  evaluateDestinationTypeAndCompleteness
} from "./bench-v2.observation.jsx";
import {
  COLLECTION_DATE_PLACEHOLDER_REGEX,
  CANONICAL_DECIMAL_NUMBER_REGEX,
  isBlankOrWhitespaceOnly,
  buildContractPolicyContext,
  isEffectiveContractWritableInContext,
  inspectAndValidateProposedMediaAltCollectionJson,
  getProposalValueString,
  hasExplicitReferenceReplacementFlag,
  evaluateAiHardwareLengthSupport,
  sanitizeWriterDescriptionHtml,
  checkExistingWriterStringFidelity,
  isPlainTextProposalRejectedForContract,
  validateAgainstLiveTextDefinitionValidations,
  validateBatch1ProposedValue,
  isKeepOriginalRecordValid,
  BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_CLONE_FIXTURE_REMNANT_LIST,
  BENCH_V2_CLONE_FIXTURE_REMNANT_DESTINATIONS,
  BENCH_V2_CLONE_LINKED_LIVE_PATHS,
  BENCH_V2_TEST_CONTEXT_FIELD,
  BENCH_V2_APPROVAL_PRECONDITIONS_FIELD,
  BENCH_V2_EXECUTION_MODE_FIELD,
  BENCH_V2_EXECUTION_MODES,
  BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
  BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
  BENCH_V2_OUTCOME_CLASSES,
  containsRecognizableCredentialPattern,
  canonicalizeSubmittedRepairKey,
  describeRepairCancellationBounds
} from "./bench-v2.contract-core.jsx";
import {
  isCloneFixtureRemnantDestination,
  collectSubmittedRepairDestinations,
  parseTestExecutionContext,
  evaluateBoundedCloneTestFence
} from "./bench-v2.clone-policy.jsx";
import {
  createExactValueApprovalRecord,
  isExactValueApprovalValid,
  createKeepOriginalRecord,
  buildApprovalPreconditionsPayload,
  buildServerBaselineSnapshotForPreconditions,
  validateServerApprovalPreconditions,
  buildRepairOutcomeReceiptSummary,
  reconcileWorkingStateAcrossBaselineRefresh
} from "./bench-v2.approval-contract.jsx";

export {
  REMOVED_PARKED_CANONICAL_IDENTITY_LIST,
  REMOVED_PARKED_DESTINATION_LIST,
  REMOVED_PARKED_CUSTOM_INPUT_ALIAS_LIST,
  REMOVED_PARKED_CANONICAL_IDENTITIES,
  REMOVED_PARKED_DESTINATIONS,
  REMOVED_PARKED_CUSTOM_INPUT_ALIASES,
  RETIRED_ERA_DESTINATIONS,
  isRetiredParkedBenchDestination,
  BENCH_V2_CONTRACT_VERSION,
  BENCH_V2_REFERENCE_PRODUCTS,
  BENCH_V2_BATCH_STAGE,
  BENCH_V2_WRITE_CAPABILITY,
  CANCELLED_INERT_DESTINATIONS,
  TASK_RESTRICTED_READ_ONLY_DESTINATIONS,
  BENCH_V2_CONNECTED_VARIANT_DESTINATIONS,
  BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS,
  BENCH_V2_CONNECTED_NATIVE_PRODUCT_DESTINATIONS,
  BENCH_V2_WRITER_OPT_IN_FIELD,
  BENCH_V2_WRITER_OPT_IN_VALUE,
  BENCH_V2_OPT_IN_UNHELD_BARE_KEYS,
  BENCH_V2_OPT_IN_UNHELD_CUSTOM_DESTINATIONS,
  REVIEWED_EXACT_DESTINATION_TYPE_CONTRACTS,
  ENGINE_ALLOWED_PROVENANCE_BARE_KEYS,
  KNOWN_STUDIO_HARDWARE_LENGTH_IN,
  isLegacyGenericStudioCordLabel,
  resolveKnownStudioHardwareOptionLength,
  areHardwareOptionsCompatibleForKnownStudioLength,
  BENCH_V2_NON_RENDERED_HISTORICAL_RECORDS,
  BENCH_V2_PARKED_AND_PROTECTED_DRAWER_IDS,
  isParkedOrProtectedDrawerId,
  BENCH_V2_DRAWERS,
  BENCH_V2_OPTIONS_BY_KEY,
  BENCH_V2_FIELD_CONTRACTS,
  BENCH_V2_CONTRACTS_BY_DESTINATION,
  BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS,
  BENCH_V2_MANUAL_ONLY_NO_AI_DESTINATIONS,
  MANUAL_MEASUREMENT_DESTINATIONS,
  MANUAL_MEASUREMENT_AND_MANUAL_ONLY_DESTINATIONS,
  isManualMeasurementDestination,
  isManualOnlyNoAiDestination,
  BENCH_V2_DRAWER_GROUPS,
  getFieldContractByDestination,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
  BENCH_V2_PROTECTED_ONLY_DRAWER_IDS,
  BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATION_LIST,
  BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS,
  BENCH_V2_CLONE_POLICY_HELD_CUSTOM_TYPE_CONTRACTS,
  isProtectedOnlyDrawerId,
  isClonePolicyHeldUnlockableDestination,
  isClonePolicyHeldExceptionContextActive,
  isDrawerLockedInContext,
  resolveEffectiveFieldContract,
  isDestinationWritableForContext,
  getEffectiveDrawerGroups,
  isExactProductGid,
  isExactProductVariantGid,
  isExactMetaobjectDefinitionGid,
  isExactMediaImageGid,
  serializeVerifiedInventoryShippingWeightOunces,
  inspectAndSerializeBaselineMediaAltCollection,
  inspectStoredReferenceListRawValue,
  inspectVerifiedReferenceEvidenceForDestination,
  formatBenchV2ValueDisplay,
  formatOoakDisplayConvention,
  getContractOptionsForObservation,
  buildBaselineObservation,
  evaluateDestinationTypeAndCompleteness,
  buildContractPolicyContext,
  inspectAndValidateProposedMediaAltCollectionJson,
  getProposalValueString,
  hasExplicitReferenceReplacementFlag,
  evaluateAiHardwareLengthSupport,
  checkExistingWriterStringFidelity,
  isPlainTextProposalRejectedForContract,
  validateAgainstLiveTextDefinitionValidations,
  validateBatch1ProposedValue,
  isKeepOriginalRecordValid,
  BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_CLONE_FIXTURE_REMNANT_LIST,
  BENCH_V2_CLONE_FIXTURE_REMNANT_DESTINATIONS,
  BENCH_V2_CLONE_LINKED_LIVE_PATHS,
  BENCH_V2_TEST_CONTEXT_FIELD,
  BENCH_V2_APPROVAL_PRECONDITIONS_FIELD,
  BENCH_V2_EXECUTION_MODE_FIELD,
  BENCH_V2_EXECUTION_MODES,
  BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
  BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
  BENCH_V2_OUTCOME_CLASSES,
  containsRecognizableCredentialPattern,
  canonicalizeSubmittedRepairKey,
  describeRepairCancellationBounds,
  isCloneFixtureRemnantDestination,
  collectSubmittedRepairDestinations,
  parseTestExecutionContext,
  evaluateBoundedCloneTestFence,
  createExactValueApprovalRecord,
  isExactValueApprovalValid,
  createKeepOriginalRecord,
  buildApprovalPreconditionsPayload,
  buildServerBaselineSnapshotForPreconditions,
  validateServerApprovalPreconditions,
  buildRepairOutcomeReceiptSummary,
  reconcileWorkingStateAcrossBaselineRefresh
};

// ==========================================================================
// RETAINED BENCH V2 OPT-IN WRITER & FIELD-ROW EVALUATORS
// ==========================================================================

/**
- Pure server-evidence evaluator for Bench V2 opt-in (`isBenchV2OptIn === true`)
- PRODUCT `custom.*` metafield writes in `executeRepairPlan`.
 *
- Scope & Non-Fallthrough Semantics:
- - Parses `fullKey` using the existing API namespace/key splitting rule:
-   if `fullKey` contains `.`, `ns = parts[0]` and `key = parts.slice(1).join(".")`;
-   otherwise `ns = "custom"` and `key = fullKey`.
-   `canonicalDestinationKey = "${ns}.${key}"`.
- - Returns `{ handled: false }` ONLY when `ns === "shopify"` (so the API's
-   existing standardized-reference path handles `shopify.*`).
-   Note: caller must already have routed native fields (`shopify_title`,
-   `native_*`, `price`) and `BENCH_V2_CONNECTED_VARIANT_DESTINATIONS` before
-   invoking this helper.
- - For ANY other entry in `isBenchV2OptIn` mode (`ns === "custom"`, or a non-custom
-   namespace where `custom.${key}` is a custom contract or unknown), returns
-   `{ handled: true, outcome, ... }` so a rejected Bench V2 custom destination
-   NEVER falls through to legacy `ALLOWED_TAB3_KEYS` or `RETIRED_KEYS`.
- - Clone-only policy exception: ONLY when `productId === "gid://shopify/Product/15455045550331"`
-   AND `allowClonePolicyHeldFields === true` (or `policyContext` passing both) are verified,
-   resolves the 8 allowlisted `custom.*` policy-held fields via `resolveEffectiveFieldContract`
-   and `BENCH_V2_CLONE_POLICY_HELD_CUSTOM_TYPE_CONTRACTS`. Protected app fields, `google.*`,
-   and `mm-google-shopping.custom_product` are never unlocked.
 */
export function evaluateBenchV2OptInCustomProductWrite({
  fullKey,
  rawVal,
  productLookupComplete,
  hasMetafieldsBaseline,
  defsReadComplete,
  currentMetafields,
  currentMetafieldsTypes,
  defs,
  defConstraintErrorsByDestination,
  evaluateCategoryEligibility,
  productId = null,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
  const safeFullKey = typeof fullKey === "string" ? fullKey : String(fullKey ?? "");
  let ns = "custom";
  let key = safeFullKey;
  if (safeFullKey.includes(".")) {
    const parts = safeFullKey.split(".");
    ns = parts[0];
    key = parts.slice(1).join(".");
  }
  const canonicalDestinationKey = `${ns}.${key}`;

  // Leave `shopify.*` to the existing standardized-reference branch in executeRepairPlan
  // unless `key === "construction"` was submitted under a non-shopify namespace.
  if (ns === "shopify") {
    return {
      handled: false,
      outcome: null,
      ns,
      key,
      canonicalDestinationKey,
      contract: null,
      resolvedType: null,
      resolvedValue: null,
      currentVal: null,
      reason: null
    };
  }

  // Reject any non-custom namespace submission (e.g. mm-google-shopping.custom_product,
  // app--3890849--eligibility.*, judgeme.*, google.*, or wrong namespace for construction)
  // without falling through to legacy allowlists.
  if (ns !== "custom") {
    return {
      handled: true,
      outcome: "unsupported",
      ns,
      key,
      canonicalDestinationKey,
      contract: null,
      resolvedType: null,
      resolvedValue: null,
      currentVal: null,
      reason: `Unsupported namespace "${ns}" for "${safeFullKey}"; Bench V2 custom product metafields require the "custom" namespace.`
    };
  }

  // Explicitly reject cancelled inert destinations.
  if (
    CANCELLED_INERT_DESTINATIONS.has(key) ||
    CANCELLED_INERT_DESTINATIONS.has(safeFullKey) ||
    CANCELLED_INERT_DESTINATIONS.has(canonicalDestinationKey)
  ) {
    return {
      handled: true,
      outcome: "unsupported",
      ns,
      key,
      canonicalDestinationKey,
      contract: null,
      resolvedType: null,
      resolvedValue: null,
      currentVal: null,
      reason: `Destination "${canonicalDestinationKey}" is cancelled and permanently inert.`
    };
  }

  // Explicitly reject removed parked custom product destinations and custom input aliases
  // after resolving owner ("PRODUCT") and namespace ("custom").
  const resolvedProductIdentity = `PRODUCT:${canonicalDestinationKey}`;
  if (
    REMOVED_PARKED_CANONICAL_IDENTITIES.has(resolvedProductIdentity) ||
    REMOVED_PARKED_DESTINATIONS.has(canonicalDestinationKey) ||
    REMOVED_PARKED_CUSTOM_INPUT_ALIASES.has(key) ||
    REMOVED_PARKED_CUSTOM_INPUT_ALIASES.has(canonicalDestinationKey)
  ) {
    return {
      handled: true,
      outcome: "unsupported",
      ns,
      key,
      canonicalDestinationKey,
      contract: null,
      resolvedType: null,
      resolvedValue: null,
      currentVal: null,
      reason: `Destination "${canonicalDestinationKey}" is retired and removed from the Bench V2 contract.`
    };
  }

  const resolvedProductIdForContext =
    typeof productId === "string" && productId.trim() !== ""
      ? productId
      : policyContext &&
          typeof policyContext === "object" &&
          !Array.isArray(policyContext) &&
          typeof policyContext.productId === "string"
        ? policyContext.productId
        : null;

  const effectivePolicyContext = buildContractPolicyContext(
    resolvedProductIdForContext,
    policyContext,
    allowClonePolicyHeldFields
  );

  const contract = effectivePolicyContext
    ? resolveEffectiveFieldContract(canonicalDestinationKey, effectivePolicyContext)
    : getFieldContractByDestination(canonicalDestinationKey);

  const isEligibleWritableCustomContract = Boolean(
    contract &&
      contract.owner === "PRODUCT" &&
      contract.namespace === "custom" &&
      contract.destinationKey === canonicalDestinationKey &&
      isEffectiveContractWritableInContext(contract, effectivePolicyContext)
  );

  if (!isEligibleWritableCustomContract) {
    return {
      handled: true,
      outcome: "unsupported",
      ns,
      key,
      canonicalDestinationKey,
      contract: contract || null,
      resolvedType: null,
      resolvedValue: null,
      currentVal: null,
      reason: `Destination "${canonicalDestinationKey}" is not an eligible Batch 1 writable PRODUCT custom metafield in the Bench V2 contract.`
    };
  }

  // Prerequisite server baseline & definition read completeness checks.
  if (!hasMetafieldsBaseline) {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal: null,
      reason: "Product metafields baseline could not be loaded from Shopify; reload product data before saving."
    };
  }

  if (!defsReadComplete) {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal: null,
      reason: `Live PRODUCT metafield definition read did not complete for ${canonicalDestinationKey}; reload product data before saving.`
    };
  }

  const currentVal =
    currentMetafields && currentMetafields[safeFullKey] !== undefined
      ? currentMetafields[safeFullKey]
      : (currentMetafields?.[canonicalDestinationKey] ?? null);

  const valStr = String(rawVal !== null && rawVal !== undefined ? rawVal : "").trim();

  // Preserve exact empty / collection_date placeholder skip/unchanged semantics.
  if (
    valStr === "" ||
    (key === "collection_date" && COLLECTION_DATE_PLACEHOLDER_REGEX.test(valStr))
  ) {
    return {
      handled: true,
      outcome: !currentVal ? "unchanged" : "skipped",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason: null
    };
  }

  const def = defs?.[safeFullKey] || defs?.[canonicalDestinationKey] || null;
  const storedType =
    currentMetafieldsTypes?.[safeFullKey] ||
    currentMetafieldsTypes?.[canonicalDestinationKey] ||
    null;
  const destinationDefErr =
    defConstraintErrorsByDestination?.[safeFullKey] ||
    defConstraintErrorsByDestination?.[canonicalDestinationKey] ||
    def?.constraints?.error ||
    def?.error ||
    null;

  if (destinationDefErr) {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason: `Definition or constraint error on ${canonicalDestinationKey}: ${destinationDefErr}`
    };
  }

  const allowedTypes =
    Array.isArray(contract.allowedTypes) && contract.allowedTypes.length > 0
      ? contract.allowedTypes
      : [contract.expectedType];

  const rawReviewedBaseContractType = Object.prototype.hasOwnProperty.call(
    REVIEWED_EXACT_DESTINATION_TYPE_CONTRACTS,
    canonicalDestinationKey
  )
    ? REVIEWED_EXACT_DESTINATION_TYPE_CONTRACTS[canonicalDestinationKey]
    : null;

  const rawReviewedCloneExceptionType =
    effectivePolicyContext &&
    contract.isClonePolicyExceptionActive === true &&
    Object.prototype.hasOwnProperty.call(
      BENCH_V2_CLONE_POLICY_HELD_CUSTOM_TYPE_CONTRACTS,
      canonicalDestinationKey
    )
      ? BENCH_V2_CLONE_POLICY_HELD_CUSTOM_TYPE_CONTRACTS[canonicalDestinationKey]
      : null;

  const rawReviewedContractType =
    rawReviewedBaseContractType || rawReviewedCloneExceptionType || null;

  const reviewedContractType =
    contract.reviewedExactContractType &&
    rawReviewedContractType &&
    contract.reviewedExactContractType === rawReviewedContractType
      ? contract.reviewedExactContractType
      : rawReviewedContractType;

  const benchV2ReviewedContractType =
    productLookupComplete === true &&
    hasMetafieldsBaseline === true &&
    defsReadComplete === true &&
    !destinationDefErr &&
    canonicalDestinationKey !== "custom.is_ooak" &&
    reviewedContractType &&
    contract.reviewedExactContractType === reviewedContractType &&
    allowedTypes.includes(reviewedContractType)
      ? reviewedContractType
      : null;

  // Fail closed on live definition vs. stored metafield type conflict.
  if (def?.type && storedType && def.type !== storedType) {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason: `Type conflict: Definition is ${def.type} but stored is ${storedType}`
    };
  }

  // Fail closed if live definition or stored type conflicts with reviewed exact contract type.
  if (reviewedContractType) {
    if (def?.type && def.type !== reviewedContractType) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Type conflict on ${canonicalDestinationKey}: Live definition is ${def.type}, which conflicts with reviewed destination contract ${reviewedContractType}.`
      };
    }
    if (storedType && storedType !== reviewedContractType) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Type conflict on ${canonicalDestinationKey}: Stored metafield type is ${storedType}, which conflicts with reviewed destination contract ${reviewedContractType}.`
      };
    }
  }

  const observedShopifyType = def?.type || storedType || null;
  const intendedContractWriteType = !observedShopifyType ? benchV2ReviewedContractType : null;
  const resolvedType = observedShopifyType || intendedContractWriteType || null;

  if (!resolvedType) {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason: "No exact live definition or stored type available; fallback mappings are strictly forbidden."
    };
  }

  // Verify resolvedType against the contract's allowedTypes (preserves custom.is_ooak
  // single_line_text_field | boolean and all single-type contracts).
  if (!allowedTypes.includes(resolvedType)) {
    const expectedDesc =
      allowedTypes.length === 1
        ? allowedTypes[0]
        : allowedTypes.join(" or ");
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason: `Type conflict on ${canonicalDestinationKey}: observed type is ${resolvedType}, expected ${expectedDesc}.`
    };
  }

  // If the live definition carries category/subtype constraints, verify eligibility.
  if (
    def?.constraints &&
    (def.constraints.hasConstraints || !def.constraints.isComplete) &&
    typeof evaluateCategoryEligibility === "function"
  ) {
    const catElig = evaluateCategoryEligibility(def);
    if (!catElig || !catElig.isComplete || !catElig.isEligible) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: catElig?.reason || `Category constraint check failed on ${canonicalDestinationKey}.`
      };
    }
  }

  // Exact string & fidelity requirement: never coerce non-strings or silently strip/trim
  // leading/trailing whitespace or warning prefixes in Bench V2 opt-in mode.
  if (typeof rawVal !== "string") {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason: `Rejected non-string proposal for ${canonicalDestinationKey} (no implicit coercion).`
    };
  }

  const normalizedValue = valStr.replace(/^⚠️\s*/, "");
  if (normalizedValue !== rawVal) {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason:
        key === "seo_title" && normalizedValue !== valStr
          ? "Rejected custom.seo_title proposal containing warning prefixes that alter approved content."
          : `Proposal for ${canonicalDestinationKey} contains leading/trailing whitespace or warning prefixes that would alter the exact approved value.`
    };
  }

  let resolvedValue = normalizedValue;

  // Destination-specific restrictions preserved verbatim.
  if (key === "generated_description") {
    const sanitizedDesc = sanitizeWriterDescriptionHtml(resolvedValue);
    if (sanitizedDesc !== resolvedValue) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: "Rejected custom.generated_description proposal containing disallowed links that alter approved content."
      };
    }
    resolvedValue = sanitizedDesc;
  }

  if (key === "seo_title" && resolvedValue.length > 70) {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason: "Value exceeds 70 characters limit for custom.seo_title."
    };
  }

  // Type-specific value validation.
  if (resolvedType === "number_decimal") {
    if (!CANONICAL_DECIMAL_NUMBER_REGEX.test(resolvedValue)) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Destination "${canonicalDestinationKey}" requires a non-negative decimal number without units, spaces, or leading zeros (e.g. "14.5" or "28"; received "${resolvedValue}").`
      };
    }
    const parsedExactDecimal = Number(resolvedValue);
    const writerSerializedDecimal = String(parseFloat(resolvedValue));
    if (!Number.isFinite(parsedExactDecimal) || parsedExactDecimal < 0) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Destination "${canonicalDestinationKey}" requires a finite non-negative decimal number (received "${resolvedValue}").`
      };
    }
    if (writerSerializedDecimal !== resolvedValue) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Existing writer serializes "${resolvedValue}" as "${writerSerializedDecimal}" on save. Enter "${writerSerializedDecimal}" so your exact approved value is stored without alteration.`
      };
    }
  } else if (resolvedType === "boolean") {
    if (resolvedValue !== "true" && resolvedValue !== "false") {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Invalid boolean value: ${resolvedValue}`
      };
    }
  } else if (resolvedType === "single_line_text_field") {
    if (isPlainTextProposalRejectedForContract(rawVal, resolvedValue)) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Rejected non-text or reference-shaped proposal for plain-text destination ${canonicalDestinationKey}.`
      };
    }
    const maxLen = typeof contract.maxLength === "number" ? contract.maxLength : 255;
    if (resolvedValue.length > maxLen) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Value exceeds ${maxLen} characters limit`
      };
    }
    if (def) {
      const liveTextValidation = validateAgainstLiveTextDefinitionValidations(
        def,
        resolvedValue,
        canonicalDestinationKey
      );
      if (!liveTextValidation.valid) {
        return {
          handled: true,
          outcome: "blocked",
          ns,
          key,
          canonicalDestinationKey,
          contract,
          resolvedType: null,
          resolvedValue: null,
          currentVal,
          reason: liveTextValidation.reason
        };
      }
    }
  } else if (resolvedType === "multi_line_text_field") {
    const maxLen = typeof contract.maxLength === "number" ? contract.maxLength : 10000;
    if (resolvedValue.length > maxLen) {
      return {
        handled: true,
        outcome: "blocked",
        ns,
        key,
        canonicalDestinationKey,
        contract,
        resolvedType: null,
        resolvedValue: null,
        currentVal,
        reason: `Value exceeds ${maxLen === 10000 ? "10,000" : maxLen} characters limit`
      };
    }
  } else {
    return {
      handled: true,
      outcome: "blocked",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType: null,
      resolvedValue: null,
      currentVal,
      reason: `Unsupported resolved type "${resolvedType}" on ${canonicalDestinationKey}.`
    };
  }

  if (currentVal === resolvedValue) {
    return {
      handled: true,
      outcome: "unchanged",
      ns,
      key,
      canonicalDestinationKey,
      contract,
      resolvedType,
      resolvedValue,
      currentVal,
      reason: null
    };
  }

  return {
    handled: true,
    outcome: "stage_write",
    ns,
    key,
    canonicalDestinationKey,
    contract,
    resolvedType,
    resolvedValue,
    currentVal,
    reason: null
  };
}

export function evaluateBenchV2FieldRow({
  productId,
  destinationKey,
  baselineSnapshot,
  proposedMapForProduct,
  approvalsMapForProduct,
  keepOriginalMapForProduct,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
  const effectivePolicyContext = buildContractPolicyContext(
    productId,
    policyContext,
    allowClonePolicyHeldFields
  );
  const contract = effectivePolicyContext
    ? resolveEffectiveFieldContract(destinationKey, effectivePolicyContext)
    : getFieldContractByDestination(destinationKey);
  if (!contract) {
    return null;
  }

  const baselineObs = buildBaselineObservation(
    baselineSnapshot,
    contract.destinationKey,
    effectivePolicyContext
  );
  const typeAndCompleteness = contract.isWritableInBatch1
    ? evaluateDestinationTypeAndCompleteness({ contract, baselineObs })
    : null;

  const observedType = baselineObs.liveDefType || baselineObs.storedType || null;
  const isShopifyReference = contract.namespace === "shopify";
  const isNativeVariantPrice =
    contract.owner === "PRODUCTVARIANT" &&
    contract.namespace === "native" &&
    contract.destinationKey === "native_price";
  const isNativeShippingWeight =
    contract.owner === "INVENTORYITEM" &&
    contract.namespace === "native" &&
    contract.destinationKey === "native_shipping_weight";
  const isNativeImageAltCollection =
    contract.owner === "MEDIAIMAGE" &&
    contract.namespace === "native" &&
    contract.destinationKey === "native_image_alt";
  const isClonePolicyExceptionRow = Boolean(
    effectivePolicyContext && contract.isClonePolicyExceptionActive === true
  );
  const usesMeaningDisplay = Boolean(contract.usesYesNoMeaningDisplay || isShopifyReference);

  const refEvidence = isShopifyReference
    ? inspectVerifiedReferenceEvidenceForDestination(
        baselineSnapshot,
        contract.destinationKey,
        baselineObs.restrictedMetaobjectDefinitionId
      )
    : null;

  const verifiedEntriesMap =
    refEvidence && refEvidence.isComplete ? refEvidence.entriesByGid : null;

  const hasProposalKey = Boolean(
    proposedMapForProduct &&
    typeof proposedMapForProduct === "object" &&
    Object.prototype.hasOwnProperty.call(proposedMapForProduct, contract.destinationKey)
  );
  const rawPropEntry = hasProposalKey ? proposedMapForProduct[contract.destinationKey] : undefined;
  const proposedValue =
    rawPropEntry && typeof rawPropEntry === "object" && typeof rawPropEntry.value === "string"
      ? rawPropEntry.value
      : typeof rawPropEntry === "string"
        ? rawPropEntry
        : "";
  const proposalSource =
    rawPropEntry && typeof rawPropEntry === "object" && typeof rawPropEntry.source === "string"
      ? rawPropEntry.source
      : hasProposalKey
        ? "Manual"
        : "None";

  const allowExplicitReferenceListReplacement = Boolean(
    isShopifyReference &&
      contract.expectedType === "list.metaobject_reference" &&
      contract.isWritableInBatch1 === true &&
      hasProposalKey &&
      !isBlankOrWhitespaceOnly(proposedValue) &&
      rawPropEntry &&
      typeof rawPropEntry === "object" &&
      !Array.isArray(rawPropEntry) &&
      (rawPropEntry.origin === "Manual" || rawPropEntry.origin === "AI") &&
      typeof rawPropEntry.value === "string" &&
      rawPropEntry.value === proposedValue &&
      rawPropEntry.allowExplicitReferenceListReplacement === true &&
      typeof rawPropEntry.explicitReplacementValue === "string" &&
      rawPropEntry.explicitReplacementValue === proposedValue
  );

  const hasNonEmptyProposal = hasProposalKey && !isBlankOrWhitespaceOnly(proposedValue);

  const approvalRec = approvalsMapForProduct?.[contract.destinationKey] || null;
  const keepOrigRec = keepOriginalMapForProduct?.[contract.destinationKey] || null;

  const isKeepOriginal =
    hasNonEmptyProposal &&
    isKeepOriginalRecordValid({
      keepOriginalRecord: keepOrigRec,
      productId,
      destinationKey: contract.destinationKey,
      currentProposedValue: proposedValue,
      baselineSnapshot,
      policyContext: effectivePolicyContext
    });

  const baseValidation = hasNonEmptyProposal
    ? validateBatch1ProposedValue({
        productId,
        destinationKey: contract.destinationKey,
        proposedValue,
        baselineSnapshot,
        allowExplicitReferenceListReplacement,
        policyContext: effectivePolicyContext
      })
    : null;

  const aiHardwareLengthSupport =
    contract.owner === "PRODUCT" &&
    contract.destinationKey === "custom.chain_cord_length_in" &&
    hasNonEmptyProposal &&
    rawPropEntry &&
    typeof rawPropEntry === "object" &&
    !Array.isArray(rawPropEntry) &&
    rawPropEntry.origin === "AI"
      ? evaluateAiHardwareLengthSupport({
          productId,
          rawLengthPropEntry: rawPropEntry,
          baselineSnapshot,
          proposedMapForProduct,
          keepOriginalMapForProduct
        })
      : null;

  const isAiHardwareLengthInvalidated = Boolean(
    aiHardwareLengthSupport &&
      aiHardwareLengthSupport.isAiHardwareDerived === true &&
      aiHardwareLengthSupport.supported === false
  );

  const validation =
    isAiHardwareLengthInvalidated && baseValidation && baseValidation.valid === true
      ? Object.freeze({
          valid: false,
          code: "ai_hardware_basis_invalidated",
          reason:
            aiHardwareLengthSupport.reason ||
            "AI studio-stock length proposal is no longer supported by the current hardware state.",
          isUnchangedFromStored: false,
          baselineObservation: baselineObs
        })
      : baseValidation;

  const isApproved =
    !isKeepOriginal &&
    !isAiHardwareLengthInvalidated &&
    hasNonEmptyProposal &&
    Boolean(validation?.valid && !validation?.isUnchangedFromStored) &&
    isExactValueApprovalValid({
      approvalRecord: approvalRec,
      productId,
      destinationKey: contract.destinationKey,
      currentProposedValue: proposedValue,
      baselineSnapshot,
      allowExplicitReferenceListReplacement,
      rawProposalEntry: rawPropEntry,
      proposedMapForProduct,
      keepOriginalMapForProduct,
      policyContext: effectivePolicyContext
    });

  let connectionStatus = "Read-Only";
  if (contract.isWritableInBatch1) {
    if (!baselineObs.evidenceAvailable) {
      if (baselineObs.presence === "multiple_variants_hold") {
        connectionStatus = "Held (Multiple Variants — Single-Variant Target Required)";
      } else if (baselineObs.presence === "zero_variants_hold") {
        connectionStatus = "Blocked (Product Has Zero Variants)";
      } else if (baselineObs.presence === "invalid_variant_gid") {
        connectionStatus = "Blocked (Missing or Invalid Variant GID)";
      } else if (baselineObs.presence === "unsupported_shipping_weight_unit") {
        connectionStatus = "Blocked (Inventory Shipping Weight Unit Is Not OUNCES)";
      } else if (baselineObs.presence === "invalid_shipping_weight_baseline") {
        connectionStatus = "Blocked (Invalid Inventory Shipping Weight Baseline)";
      } else if (baselineObs.presence === "unknown_incomplete_read") {
        connectionStatus = isNativeShippingWeight
          ? "Blocked (Single-Variant Shipping Weight Baseline Read Incomplete)"
          : isNativeImageAltCollection
            ? "Blocked (Per-Photo MediaImage Baseline Read Incomplete)"
            : isNativeVariantPrice
              ? "Blocked (Single-Variant Price Baseline Read Incomplete)"
              : contract.owner === "PRODUCTVARIANT"
                ? `Blocked (Variant Metafield Read Incomplete: ${baselineObs.metafieldsCompleteState})`
                : contract.namespace === "native"
                  ? "Blocked (Native Field Baseline Read Incomplete)"
                  : `Blocked (Metafield Read Incomplete: ${baselineObs.metafieldsCompleteState})`;
      } else {
        connectionStatus =
          contract.owner === "PRODUCTVARIANT" || isNativeShippingWeight
            ? "Blocked (Variant Baseline Not Loaded)"
            : isNativeImageAltCollection
              ? "Blocked (Media Baseline Not Loaded)"
              : "Blocked (Baseline Not Loaded)";
      }
    } else if (!typeAndCompleteness?.ready) {
      if (
        typeAndCompleteness?.code === "metafields_read_not_complete" ||
        typeAndCompleteness?.code === "variant_metafields_read_not_complete"
      ) {
        connectionStatus = `Blocked (Metafield Read Incomplete: ${baselineObs.metafieldsCompleteState})`;
      } else if (
        typeAndCompleteness?.code === "definitions_read_not_complete" ||
        typeAndCompleteness?.code === "variant_definitions_read_not_complete"
      ) {
        connectionStatus = `Blocked (Definitions Read Incomplete: ${baselineObs.defsCompleteState})`;
      } else if (typeAndCompleteness?.code === "empty_media_image_collection") {
        connectionStatus = "Blocked (Product Has 0 Verified MediaImage Nodes)";
      } else if (
        typeAndCompleteness?.code === "destination_definition_error" ||
        typeAndCompleteness?.code === "category_eligibility_incomplete" ||
        typeAndCompleteness?.code === "product_category_read_not_complete" ||
        typeAndCompleteness?.code === "missing_restricted_metaobject_definition"
      ) {
        connectionStatus = isShopifyReference
          ? `Blocked (${baselineObs.categoryEligibility?.status === "category_ineligible" ? "Category Constraint Ineligible" : "Definition / Category Constraint Error"})`
          : "Blocked (Definition / Constraint Error)";
      } else if (typeAndCompleteness?.code === "missing_type_evidence") {
        connectionStatus = "Blocked (Missing Live Definition / Stored Type Evidence)";
      } else if (
        typeAndCompleteness?.code === "live_vs_stored_type_conflict" ||
        typeAndCompleteness?.code === "contract_type_mismatch"
      ) {
        connectionStatus = "Blocked (Type Conflict)";
      } else {
        connectionStatus = "Blocked (Eligibility Check Failed)";
      }
    } else if (isShopifyReference) {
      if (refEvidence && refEvidence.isComplete) {
        connectionStatus = `Connected (Standardized Reference Writable — Verified Def: ${baselineObs.restrictedMetaobjectDefinitionId}; ${refEvidence.entriesByGid.size} Verified Choice${refEvidence.entriesByGid.size === 1 ? "" : "s"})`;
      } else {
        connectionStatus = `Connected (Standardized Reference Eligible — Load Reference Choices to Verify ${baselineObs.restrictedMetaobjectDefinitionId} Entries)`;
      }
    } else if (isNativeShippingWeight && isClonePolicyExceptionRow) {
      connectionStatus = `Connected (Clone Policy Exception — Single-Variant Inventory Shipping Weight OUNCES; Variant: ${baselineObs.variantId})`;
    } else if (isNativeImageAltCollection && isClonePolicyExceptionRow) {
      connectionStatus = `Connected (Clone Policy Exception — MediaImage Alt Collection [${baselineObs.mediaCount} Photo${baselineObs.mediaCount === 1 ? "" : "s"}]; Write Held Pending Server Media Isolation)`;
    } else if (isClonePolicyExceptionRow && typeAndCompleteness.typeEvidenceSource === "reviewed_exact_contract") {
      connectionStatus = `Connected (Clone Policy Exception Writable — Reviewed Contract Type: ${typeAndCompleteness.verifiedActualType}; No Live Definition / Stored Type on Product)`;
    } else if (isClonePolicyExceptionRow) {
      connectionStatus = `Connected (Clone Policy Exception Writable — Verified Type: ${typeAndCompleteness.verifiedActualType})`;
    } else if (typeAndCompleteness.typeEvidenceSource === "reviewed_exact_contract") {
      connectionStatus = `Connected (Batch 1 Writable — Reviewed Contract Type: ${typeAndCompleteness.verifiedActualType}; No Live Definition / Stored Type on Product)`;
    } else if (isNativeVariantPrice) {
      connectionStatus = `Connected (Single-Variant Native Price Writable — Variant: ${baselineObs.variantId})`;
    } else {
      connectionStatus =
        contract.owner === "PRODUCTVARIANT"
          ? `Connected (Single-Variant Writable — Verified Type: ${typeAndCompleteness.verifiedActualType})`
          : contract.namespace === "native"
            ? `Connected (Native Product Field Writable — ${contract.expectedType})`
            : `Connected (Batch 1 Writable — Verified Type: ${typeAndCompleteness.verifiedActualType})`;
    }
  } else if (
    contract.batchStage === BENCH_V2_BATCH_STAGE.FUTURE_BATCH_2_DESCRIPTOR ||
    contract.batchStage === BENCH_V2_BATCH_STAGE.FUTURE_BATCH_3_DESCRIPTOR
  ) {
    connectionStatus = `Read-Only Descriptor (${contract.batchStage})`;
  } else if (contract.batchStage === BENCH_V2_BATCH_STAGE.TASK_RESTRICTED_READ_ONLY) {
    connectionStatus = "Read-Only (Task-Restricted: No Shipping Writes)";
  } else if (contract.batchStage === BENCH_V2_BATCH_STAGE.READ_ONLY_COMPATIBILITY) {
    connectionStatus = contract.canonicalTarget
      ? `Read-Only Compatibility (Canonical: ${contract.canonicalTarget})`
      : "Read-Only in Batch 1 (Distinct Fact)";
  } else if (contract.batchStage === BENCH_V2_BATCH_STAGE.READ_ONLY_HOLD) {
    connectionStatus = `Read-Only Hold (${contract.writeCapability})`;
  } else if (contract.batchStage === BENCH_V2_BATCH_STAGE.PROTECTED_READ_ONLY) {
    connectionStatus = "Protected App Data (Read-Only)";
  } else {
    connectionStatus = "Parked / Excluded (Read-Only)";
  }

  let reviewStatus = "Unchanged";
  let statusReason = contract.purposeNote || null;

  if (!baselineObs.evidenceAvailable) {
    if (baselineObs.presence === "unknown_incomplete_read") {
      reviewStatus = "Incomplete Baseline Read (Cannot Infer Absence)";
      statusReason = isNativeShippingWeight
        ? baselineObs.destinationDefError ||
          `Single-variant shipping weight baseline "${contract.destinationKey}" was not verified during product load; reload product data before editing.`
        : isNativeImageAltCollection
          ? baselineObs.destinationDefError ||
            `Per-photo MediaImage baseline "${contract.destinationKey}" was not verified during product load; reload product data before editing.`
          : isNativeVariantPrice
            ? `Single-variant price baseline "${contract.destinationKey}" was not verified during product load; reload product data before editing.`
            : contract.owner === "PRODUCTVARIANT"
              ? `Variant metafield read completeness is "${baselineObs.metafieldsCompleteState}"; absence is never inferred from partial or unflagged reads.`
              : contract.namespace === "native"
                ? `Native baseline field "${contract.destinationKey}" was not verified during product load; reload product data before editing.`
                : `Metafield read completeness is "${baselineObs.metafieldsCompleteState}"; absence is never inferred from partial or unflagged reads.`;
    } else if (baselineObs.presence === "multiple_variants_hold") {
      reviewStatus = "Held (Multiple Variants)";
      statusReason = `Product has multiple variants; "${contract.destinationKey}" is held read-only unless a single unambiguous variant is present.`;
    } else if (baselineObs.presence === "zero_variants_hold") {
      reviewStatus = "Held (Zero Variants)";
      statusReason = `Product has zero variants; "${contract.destinationKey}" cannot target a variant.`;
    } else if (
      baselineObs.presence === "unsupported_shipping_weight_unit" ||
      baselineObs.presence === "invalid_shipping_weight_baseline"
    ) {
      reviewStatus = "Blocked (Shipping Weight Baseline)";
      statusReason = baselineObs.destinationDefError || `Baseline state: ${baselineObs.presence}`;
    } else {
      reviewStatus = "Baseline Unavailable";
      statusReason = `Baseline state: ${baselineObs.presence}`;
    }
  } else if (isKeepOriginal) {
    reviewStatus = "Keep Original (Proposal Rejected)";
    statusReason = "Bound to current baseline signature; omitted from save payload.";
  } else if (isApproved) {
    reviewStatus = "Approved for Save (Exact Value Bound)";
    statusReason =
      isNativeShippingWeight && baselineObs.variantId
        ? `Approved exact OUNCES shipping weight bound to single variant ${baselineObs.variantId} (clone policy exception).`
        : isNativeImageAltCollection
          ? `Approved exact MediaImage alt collection JSON (${validation.mediaAltEntries?.length || 0} photo${validation.mediaAltEntries?.length === 1 ? "" : "s"}) bound to baseline signature (actual write remains blocked until server media isolation is verified).`
          : contract.owner === "PRODUCTVARIANT" && baselineObs.variantId
            ? `Approved exact value (${isNativeVariantPrice ? "USD money" : validation.verifiedActualType}) bound to variant ${baselineObs.variantId}.`
            : isShopifyReference
              ? validation.allowExplicitReferenceListReplacement
                ? `Approved exact Metaobject GID list replacement (${validation.verifiedActualType}; ${validation.removedStoredReferenceGids.length} saved entry removed) bound to definition ${baselineObs.restrictedMetaobjectDefinitionId}.`
                : `Approved exact Metaobject GID list (${validation.verifiedActualType}) bound to definition ${baselineObs.restrictedMetaobjectDefinitionId}.`
              : validation.typeEvidenceSource === "reviewed_exact_contract"
                ? `Approved exact value (${validation.verifiedActualType} via reviewed exact contract${isClonePolicyExceptionRow ? "; clone policy exception" : ""}).`
                : `Approved exact value (${validation.verifiedActualType}${isClonePolicyExceptionRow ? "; clone policy exception" : ""}).`;
  } else if (hasNonEmptyProposal) {
    if (!validation.valid) {
      reviewStatus =
        validation.code === "ai_hardware_basis_invalidated"
          ? "Held Proposal (Hardware Basis Changed)"
          : "Blocked Proposal";
      statusReason = validation.reason;
    } else if (validation.isUnchangedFromStored) {
      reviewStatus = "Unchanged (Matches Stored Value)";
      statusReason = validation.reason;
    } else {
      reviewStatus = "Proposed (Requires Exact Approval)";
      statusReason = "Unapproved change; check Approve to include in explicit Save.";
    }
  } else if (hasProposalKey && isBlankOrWhitespaceOnly(proposedValue)) {
    reviewStatus = "Empty Draft Input (Not Writable)";
    statusReason = "Blank input cannot be approved or written; clear draft edit or enter a valid value.";
  } else if (contract.isWritableInBatch1 && typeAndCompleteness && !typeAndCompleteness.ready) {
    statusReason = typeAndCompleteness.reason;
  } else if (isShopifyReference && typeAndCompleteness?.ready && (!refEvidence || !refEvidence.isComplete)) {
    statusReason =
      refEvidence?.error ||
      `Click "Retry Reference Choices" in this drawer to verify allowed Metaobject entries for ${baselineObs.restrictedMetaobjectDefinitionId}.`;
  }

  const baselineDisplayValue = usesMeaningDisplay
    ? formatBenchV2ValueDisplay(
        contract.destinationKey,
        baselineObs.rawValue,
        observedType,
        verifiedEntriesMap
      )
    : (baselineObs.rawValue ?? "");

  const proposedDisplayValue = usesMeaningDisplay && hasNonEmptyProposal
    ? formatBenchV2ValueDisplay(
        contract.destinationKey,
        proposedValue,
        observedType,
        verifiedEntriesMap
      )
    : proposedValue;

  const activeDraftRawValueForOptions =
    isShopifyReference && hasProposalKey ? proposedValue : undefined;

  return Object.freeze({
    contract,
    baselineObservation: baselineObs,
    typeAndCompleteness,
    referenceEvidence: refEvidence,
    baselineDisplayValue,
    options: getContractOptionsForObservation(
      contract,
      baselineObs,
      baselineSnapshot,
      activeDraftRawValueForOptions
    ),
    hasProposalKey,
    proposedValue,
    proposedDisplayValue,
    proposalSource,
    allowExplicitReferenceListReplacement,
    validation,
    isApproved,
    isKeepOriginal,
    connectionStatus,
    reviewStatus,
    statusReason
  });
}