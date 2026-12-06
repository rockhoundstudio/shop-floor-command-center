// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 PURE FIELD & DRAWER CONTRACT
// File: app/utils/bench-v2.contract.jsx
// Pure browser-safe contract module: zero React hooks/effects, zero storage,
// zero GraphQL/network calls, zero server-only imports.
// ==========================================================================

import {
  isExactMetaobjectGid,
  areReferenceGidSetsSemanticallyEquivalent
} from "./meta-injector.standardized.jsx";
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
  evaluateDestinationTypeAndCompleteness
};

// ==========================================================================
// PURE VALIDATION, BASELINE, APPROVAL & KEEP-ORIGINAL HELPERS
// ==========================================================================

const COLLECTION_DATE_PLACEHOLDER_REGEX = /^(n\/a|none|unknown)$/i;
const CANONICAL_DECIMAL_NUMBER_REGEX = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const CANONICAL_USD_TWO_DECIMAL_MONEY_REGEX = /^(?:0|[1-9]\d*)\.\d{2}$/;
const STORED_SHOPIFY_MONEY_DECIMAL_REGEX = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;
const PLAIN_TEXT_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NATIVE_IMAGE_ALT_MAX_LENGTH = 512;

const isBlankOrWhitespaceOnly = (str) =>
  typeof str !== "string" || str.trim() === "";

const isConfirmedBlankBaselinePresence = (presence) =>
  presence === "absent" || presence === "null" || presence === "empty_string";

/**
- Fail-closed policy/observation context builder bound to an explicit `productId`.
- - Returns `{ productId, allowClonePolicyHeldFields: true }` ONLY when:
-     1. `productId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID` (exact untrimmed GID), AND
-     2. either `allowClonePolicyHeldFields === true` OR `rawContext` is a plain object
-        with `allowClonePolicyHeldFields === true` and no conflicting `rawContext.productId`.
- - Returns `null` for all ordinary products, omitted contexts, truthy non-booleans,
-   or mismatched `rawContext.productId` values so base contracts and observations
-   remain 100% unchanged.
 */
export function buildContractPolicyContext(
  productId,
  rawContext = null,
  allowClonePolicyHeldFields = undefined
) {
  if (
    typeof productId !== "string" ||
    productId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
  ) {
    return null;
  }

  let explicitAllow = false;
  if (allowClonePolicyHeldFields !== undefined) {
    if (allowClonePolicyHeldFields !== true) {
      return null;
    }
    explicitAllow = true;
  }

  if (rawContext !== null && rawContext !== undefined) {
    if (typeof rawContext !== "object" || Array.isArray(rawContext)) {
      return null;
    }
    if (
      Object.prototype.hasOwnProperty.call(rawContext, "productId") &&
      rawContext.productId !== undefined &&
      rawContext.productId !== null &&
      rawContext.productId !== productId
    ) {
      return null;
    }
    if (allowClonePolicyHeldFields === undefined) {
      if (rawContext.allowClonePolicyHeldFields !== true) {
        return null;
      }
      explicitAllow = true;
    } else if (
      Object.prototype.hasOwnProperty.call(rawContext, "allowClonePolicyHeldFields") &&
      rawContext.allowClonePolicyHeldFields !== true
    ) {
      return null;
    }
  }

  if (!explicitAllow) {
    return null;
  }

  const candidateCtx = Object.freeze({
    productId,
    allowClonePolicyHeldFields: true
  });

  return isClonePolicyHeldExceptionContextActive(candidateCtx) ? candidateCtx : null;
}

function isEffectiveContractWritableInContext(contract, effectivePolicyContext = null) {
  if (!contract || contract.isWritableInBatch1 !== true) {
    return false;
  }
  if (BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS.has(contract.destinationKey)) {
    return true;
  }
  return Boolean(
    effectivePolicyContext &&
      isClonePolicyHeldExceptionContextActive(effectivePolicyContext) &&
      contract.isClonePolicyExceptionActive === true &&
      BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS.has(contract.destinationKey)
  );
}

function requiresSingleVariantTargetBinding(contract) {
  if (!contract) return false;
  return (
    contract.owner === "PRODUCTVARIANT" ||
    (contract.owner === "INVENTORYITEM" &&
      contract.destinationKey === "native_shipping_weight")
  );
}

/**
- Deterministic validator & canonicalizer for `native_image_alt` (`MEDIAIMAGE` collection JSON)
- proposals against a verified `baselineObs` from `buildBaselineObservation(..., "native_image_alt", ctx)`.
 *
- Rules:
- - Proposal MUST be a canonical JSON array string (`JSON.stringify(normalizedEntries) === exactValue`).
- - Every item MUST be a plain object with ONLY `imageId` and `altText` keys in exact `[{ imageId, altText }, ...]` shape.
- - `imageId` MUST be an exact `gid://shopify/MediaImage/<digits>` belonging to `baselineObs.mediaImageGids`
-   for this exact product, with no duplicates and no unknown/foreign MediaImage GIDs.
- - `altText` MUST be a non-empty, untrimmed-faithful string (`altText.trim() !== ""`,
-   `altText.trim() === altText`, no leading `'⚠️'` prefix, `altText.length <= 512`) so
-   silent clearing, alteration, or writer truncation/rejection never occurs.
- - Unchanged comparison checks exact per-photo `altText` equality against `baselineObs.mediaAltEntries`
-   for every submitted `imageId`.
 */
export function inspectAndValidateProposedMediaAltCollectionJson(exactValue, baselineObs) {
  if (typeof exactValue !== "string" || isBlankOrWhitespaceOnly(exactValue)) {
    return {
      valid: false,
      code: "blank_clear_forbidden",
      normalizedValue: null,
      entries: Object.freeze([]),
      isUnchangedFromStored: false,
      reason:
        'Blank or whitespace-only proposals are rejected for "native_image_alt" (silent clearing/deletion is forbidden).'
    };
  }

  if (
    !baselineObs ||
    baselineObs.evidenceAvailable !== true ||
    baselineObs.mediaReadCompleteState !== "complete"
  ) {
    return {
      valid: false,
      code: "incomplete_media_alt_collection_read",
      normalizedValue: null,
      entries: Object.freeze([]),
      isUnchangedFromStored: false,
      reason:
        'Complete per-photo MediaImage baseline evidence is required before validating "native_image_alt".'
    };
  }

  if (
    baselineObs.isEmptyMediaCollection === true ||
    baselineObs.mediaCount === 0 ||
    !Array.isArray(baselineObs.mediaAltEntries) ||
    baselineObs.mediaAltEntries.length === 0
  ) {
    return {
      valid: false,
      code: "empty_media_image_collection",
      normalizedValue: null,
      entries: Object.freeze([]),
      isUnchangedFromStored: false,
      reason:
        'Product has 0 verified MediaImage nodes; "native_image_alt" cannot stage or write per-photo alt text.'
    };
  }

  let parsed;
  try {
    parsed = JSON.parse(exactValue);
  } catch {
    return {
      valid: false,
      code: "invalid_media_alt_collection_json",
      normalizedValue: null,
      entries: Object.freeze([]),
      isUnchangedFromStored: false,
      reason:
        'Destination "native_image_alt" requires a canonical JSON array of { "imageId": "gid://shopify/MediaImage/<id>", "altText": "..." } objects.'
    };
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    return {
      valid: false,
      code: "empty_or_non_array_media_alt_collection",
      normalizedValue: null,
      entries: Object.freeze([]),
      isUnchangedFromStored: false,
      reason:
        'Destination "native_image_alt" requires a non-empty JSON array of verified MediaImage alt entries.'
    };
  }

  const baselineByImageId = new Map();
  for (let i = 0; i < baselineObs.mediaAltEntries.length; i += 1) {
    const bEntry = baselineObs.mediaAltEntries[i];
    if (bEntry && isExactMediaImageGid(bEntry.imageId)) {
      baselineByImageId.set(
        bEntry.imageId,
        typeof bEntry.altText === "string" ? bEntry.altText : ""
      );
    }
  }

  if (parsed.length > baselineByImageId.size) {
    return {
      valid: false,
      code: "media_alt_entry_count_exceeds_baseline",
      normalizedValue: null,
      entries: Object.freeze([]),
      isUnchangedFromStored: false,
      reason: `Proposal for "native_image_alt" contains ${parsed.length} entries, exceeding the ${baselineByImageId.size} verified MediaImage node(s) on this product.`
    };
  }

  const seenImageIds = new Set();
  const normalizedEntries = [];
  let allEntriesMatchBaseline = true;

  for (let i = 0; i < parsed.length; i += 1) {
    const item = parsed[i];
    if (!isPlainRecordObject(item)) {
      return {
        valid: false,
        code: "invalid_media_alt_entry_object",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `Entry [${i}] in "native_image_alt" must be a plain JSON object with "imageId" and "altText".`
      };
    }

    const itemKeys = Object.keys(item);
    if (
      itemKeys.length !== 2 ||
      !Object.prototype.hasOwnProperty.call(item, "imageId") ||
      !Object.prototype.hasOwnProperty.call(item, "altText")
    ) {
      return {
        valid: false,
        code: "unexpected_media_alt_entry_keys",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `Entry [${i}] in "native_image_alt" must contain only exact keys "imageId" and "altText".`
      };
    }

    const rawImageId = item.imageId;
    if (
      typeof rawImageId !== "string" ||
      rawImageId.trim() !== rawImageId ||
      !isExactMediaImageGid(rawImageId)
    ) {
      return {
        valid: false,
        code: "invalid_media_image_gid_element",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `Entry [${i}] in "native_image_alt" has invalid MediaImage GID "${String(rawImageId ?? "")}".`
      };
    }

    if (seenImageIds.has(rawImageId)) {
      return {
        valid: false,
        code: "duplicate_media_image_gid_element",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `Duplicate MediaImage GID "${rawImageId}" in proposal for "native_image_alt".`
      };
    }

    if (!baselineByImageId.has(rawImageId)) {
      return {
        valid: false,
        code: "unowned_or_unknown_media_image_gid",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `MediaImage "${rawImageId}" is not a verified MediaImage node on this product baseline.`
      };
    }

    const rawAltText = item.altText;
    if (typeof rawAltText !== "string") {
      return {
        valid: false,
        code: "non_string_media_alt_text",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `altText for MediaImage "${rawImageId}" in "native_image_alt" must be a string (no implicit coercion).`
      };
    }

    if (isBlankOrWhitespaceOnly(rawAltText)) {
      return {
        valid: false,
        code: "blank_media_alt_clear_forbidden",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `Blank or whitespace-only altText is forbidden for MediaImage "${rawImageId}" in "native_image_alt" (silent clearing is forbidden; omit unchanged blank photos or provide non-empty alt text).`
      };
    }

    if (rawAltText.trim() !== rawAltText) {
      return {
        valid: false,
        code: "untrimmed_media_alt_text",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `altText for MediaImage "${rawImageId}" contains leading or trailing whitespace that existing writer staging trims on save. Remove leading/trailing whitespace before approving.`
      };
    }

    if (/^⚠️\s*/.test(rawAltText)) {
      return {
        valid: false,
        code: "warning_prefix_media_alt_text",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `altText for MediaImage "${rawImageId}" starts with a '⚠️' prefix. Remove the prefix before approving.`
      };
    }

    if (rawAltText.length > NATIVE_IMAGE_ALT_MAX_LENGTH) {
      return {
        valid: false,
        code: "exceeds_max_length",
        normalizedValue: null,
        entries: Object.freeze([]),
        isUnchangedFromStored: false,
        reason: `altText for MediaImage "${rawImageId}" (${rawAltText.length} chars) exceeds the ${NATIVE_IMAGE_ALT_MAX_LENGTH}-character limit.`
      };
    }

    const storedAltForImage = baselineByImageId.get(rawImageId);
    if (storedAltForImage !== rawAltText) {
      allEntriesMatchBaseline = false;
    }

    seenImageIds.add(rawImageId);
    normalizedEntries.push(
      Object.freeze({
        imageId: rawImageId,
        altText: rawAltText
      })
    );
  }

  const canonicalSerialized = JSON.stringify(normalizedEntries);
  if (canonicalSerialized !== exactValue) {
    return {
      valid: false,
      code: "non_canonical_media_alt_json_serialization",
      normalizedValue: null,
      entries: Object.freeze([]),
      isUnchangedFromStored: false,
      reason: `Proposal for "native_image_alt" must use canonical JSON serialization ${canonicalSerialized} so your exact approved value matches writer staging without alteration.`
    };
  }

  const isExactFullUnchanged = allEntriesMatchBaseline;

  return {
    valid: true,
    code: isExactFullUnchanged ? "unchanged_from_baseline" : "valid_change",
    normalizedValue: exactValue,
    entries: Object.freeze(normalizedEntries),
    isUnchangedFromStored: isExactFullUnchanged,
    reason: isExactFullUnchanged
      ? "Every submitted MediaImage altText entry matches the current stored baseline."
      : `Valid clone-scoped MediaImage alt collection proposal (${normalizedEntries.length} photo${normalizedEntries.length === 1 ? "" : "s"}).`
  };
}

export function getProposalValueString(rawEntry) {
  return rawEntry && typeof rawEntry === "object" && typeof rawEntry.value === "string"
    ? rawEntry.value
    : typeof rawEntry === "string"
      ? rawEntry
      : "";
}

export function hasExplicitReferenceReplacementFlag(rawEntry, destinationKey, exactProposedValue) {
  const contract = getFieldContractByDestination(destinationKey);
  if (
    !contract ||
    contract.namespace !== "shopify" ||
    contract.expectedType !== "list.metaobject_reference" ||
    !contract.isWritableInBatch1
  ) {
    return false;
  }
  if (typeof exactProposedValue !== "string" || exactProposedValue.trim() === "") {
    return false;
  }
  return Boolean(
    rawEntry &&
      typeof rawEntry === "object" &&
      !Array.isArray(rawEntry) &&
      (rawEntry.origin === "Manual" || rawEntry.origin === "AI") &&
      typeof rawEntry.value === "string" &&
      rawEntry.value === exactProposedValue &&
      rawEntry.allowExplicitReferenceListReplacement === true &&
      typeof rawEntry.explicitReplacementValue === "string" &&
      rawEntry.explicitReplacementValue === exactProposedValue
  );
}

/**
- Pure live-state support & hardware-basis signature evaluator restricted to
- AI-derived known-studio-stock `"18"` proposals on PRODUCT `custom.chain_cord_length_in`.
 *
- - Complete no-op for Manual proposals (`origin !== "AI"`): returns
-   `{ isAiHardwareDerived: false, supported: true, effectiveHardwareSignature: null, reason: null }`.
- - Never calls `validateBatch1ProposedValue`, `createExactValueApprovalRecord`,
-   `isExactValueApprovalValid`, or `evaluateBenchV2FieldRow` (zero recursion).
- - Requires complete known-blank baseline evidence on `custom.chain_cord_length_in`
-   (`evidenceAvailable === true` and `presence` in `{"absent", "null", "empty_string"}`);
-   unknown/incomplete reads are NOT treated as blank, and a populated saved length
-   is strictly preserved.
- - Requires explicit `proposedMapForProduct` context to verify active sibling
-   `custom.chain_material` support; missing sibling context is never silently
-   treated as verified support for an AI-derived length proposal or approval.
 */
export function evaluateAiHardwareLengthSupport({
  productId,
  rawLengthPropEntry,
  baselineSnapshot,
  proposedMapForProduct,
  keepOriginalMapForProduct
} = {}) {
  if (
    !rawLengthPropEntry ||
    typeof rawLengthPropEntry !== "object" ||
    Array.isArray(rawLengthPropEntry) ||
    rawLengthPropEntry.origin !== "AI"
  ) {
    return Object.freeze({
      isAiHardwareDerived: false,
      supported: true,
      effectiveHardwareSignature: null,
      reason: null
    });
  }

  if (!isExactProductGid(productId)) {
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason: "Exact Shopify Product GID is required to verify AI studio hardware length support."
    });
  }

  const basis = rawLengthPropEntry.aiKnownStudioHardwareBasis;
  const rawBasisMatchedOption =
    basis && typeof basis === "object" && !Array.isArray(basis) && typeof basis.matchedHardwareOption === "string"
      ? basis.matchedHardwareOption.trim()
      : "";
  const resolvedBasisHw = resolveKnownStudioHardwareOptionLength(rawBasisMatchedOption);

  if (
    !basis ||
    typeof basis !== "object" ||
    Array.isArray(basis) ||
    rawLengthPropEntry.value !== KNOWN_STUDIO_HARDWARE_LENGTH_IN ||
    basis.emittedValue !== KNOWN_STUDIO_HARDWARE_LENGTH_IN ||
    !resolvedBasisHw.matched ||
    resolvedBasisHw.canonicalOption !== rawBasisMatchedOption ||
    (typeof basis.hardwareCategory === "string" && basis.hardwareCategory !== resolvedBasisHw.category)
  ) {
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason: "Unverified AI chain/cord length draft lacks confirmed studio hardware stock provenance."
    });
  }

  const lengthBaselineObs = buildBaselineObservation(
    baselineSnapshot,
    "custom.chain_cord_length_in"
  );
  if (
    !lengthBaselineObs.evidenceAvailable ||
    lengthBaselineObs.metafieldsCompleteState !== "complete"
  ) {
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason:
        "Saved baseline for custom.chain_cord_length_in is incomplete or unavailable; cannot confirm blank length for AI studio-stock proposal."
    });
  }

  if (lengthBaselineObs.presence === "present") {
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason:
        "A saved chain/cord length now exists on this product; AI studio-stock draft is held so saved measurement is preserved."
    });
  }

  if (!isConfirmedBlankBaselinePresence(lengthBaselineObs.presence)) {
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason:
        "Saved baseline state for custom.chain_cord_length_in could not be confirmed blank; AI studio-stock draft is held."
    });
  }

  if (
    !proposedMapForProduct ||
    typeof proposedMapForProduct !== "object" ||
    Array.isArray(proposedMapForProduct)
  ) {
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason:
        "Live hardware proposal context is required to verify AI 18 in studio-stock length support."
    });
  }

  const chainMatBaselineObs = buildBaselineObservation(
    baselineSnapshot,
    "custom.chain_material"
  );
  if (
    !chainMatBaselineObs.evidenceAvailable ||
    chainMatBaselineObs.metafieldsCompleteState !== "complete"
  ) {
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason:
        "Saved baseline for custom.chain_material is incomplete or unavailable; cannot verify studio hardware compatibility for AI 18 in length."
    });
  }

  const savedChainMat =
    chainMatBaselineObs.presence === "present" && typeof chainMatBaselineObs.rawValue === "string"
      ? chainMatBaselineObs.rawValue.trim()
      : "";

  const hasChainMatDraft = Object.prototype.hasOwnProperty.call(
    proposedMapForProduct,
    "custom.chain_material"
  );
  const chainMatProp = hasChainMatDraft ? proposedMapForProduct["custom.chain_material"] : undefined;
  const chainMatVal = hasChainMatDraft ? getProposalValueString(chainMatProp) : "";

  const safeKeepOriginalMap =
    keepOriginalMapForProduct &&
    typeof keepOriginalMapForProduct === "object" &&
    !Array.isArray(keepOriginalMapForProduct)
      ? keepOriginalMapForProduct
      : null;
  const chainMatKeepOrigRec = safeKeepOriginalMap?.["custom.chain_material"] || null;

  const isChainMatKeepOriginal = Boolean(
    hasChainMatDraft &&
      !isBlankOrWhitespaceOnly(chainMatVal) &&
      isKeepOriginalRecordValid({
        keepOriginalRecord: chainMatKeepOrigRec,
        productId,
        destinationKey: "custom.chain_material",
        currentProposedValue: chainMatVal,
        baselineSnapshot
      })
  );

  // Branch 1: Operator explicitly bound Keep Original on custom.chain_material
  if (isChainMatKeepOriginal) {
    if (savedChainMat === "") {
      return Object.freeze({
        isAiHardwareDerived: true,
        supported: false,
        effectiveHardwareSignature: null,
        reason:
          "Held AI 18 in studio length: custom.chain_material was marked Keep Original (Not set), removing the hardware basis for 18 in. Edit manually if needed or Reset to Saved."
      });
    }

    const isCompatibleSavedWithBasis = areHardwareOptionsCompatibleForKnownStudioLength({
      matchedOption: resolvedBasisHw.canonicalOption,
      candidateOrSavedChainMaterial: savedChainMat,
      allowLegacyGenericCord: true
    });

    if (isCompatibleSavedWithBasis) {
      return Object.freeze({
        isAiHardwareDerived: true,
        supported: true,
        effectiveHardwareSignature: `ai_hw_basis::keep_orig::saved:${savedChainMat}`,
        reason: null
      });
    }

    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason: `Held AI 18 in studio length: custom.chain_material is marked Keep Original ("${savedChainMat}"), which is not compatible with confirmed 18 in studio option "${resolvedBasisHw.canonicalOption}". Enter a manual measurement or Reset to Saved.`
    });
  }

  // Branch 2: Active staged AI or Manual draft on custom.chain_material
  if (hasChainMatDraft) {
    const trimmedDraftMat = chainMatVal.trim();
    if (trimmedDraftMat === "") {
      return Object.freeze({
        isAiHardwareDerived: true,
        supported: false,
        effectiveHardwareSignature: null,
        reason: "Held AI 18 in studio length: custom.chain_material draft is currently blank."
      });
    }

    const draftKnown = resolveKnownStudioHardwareOptionLength(trimmedDraftMat);
    if (draftKnown.matched) {
      return Object.freeze({
        isAiHardwareDerived: true,
        supported: true,
        effectiveHardwareSignature: `ai_hw_basis::draft:${draftKnown.canonicalOption}::saved:${savedChainMat}`,
        reason: null
      });
    }

    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason: `AI 18 in studio-stock proposal is no longer supported because custom.chain_material was changed to "${trimmedDraftMat}", which is not a confirmed 18 in studio stock option. Enter a manual measurement or Reset to Saved.`
    });
  }

  // Branch 3: No draft on custom.chain_material (e.g. Reset to Saved or saved in an earlier partial save)
  if (savedChainMat === "") {
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: false,
      effectiveHardwareSignature: null,
      reason:
        "Held AI 18 in studio length: custom.chain_material draft was cleared while saved Chain Material is Not set. Select a studio chain/cord option or enter a manual length."
    });
  }

  const savedKnown = resolveKnownStudioHardwareOptionLength(savedChainMat);
  const isSavedLegacyCompatible = areHardwareOptionsCompatibleForKnownStudioLength({
    matchedOption: resolvedBasisHw.canonicalOption,
    candidateOrSavedChainMaterial: savedChainMat,
    allowLegacyGenericCord: true
  });

  if (savedKnown.matched || isSavedLegacyCompatible) {
    const canonicalOrLegacySaved = savedKnown.matched
      ? savedKnown.canonicalOption
      : savedChainMat;
    return Object.freeze({
      isAiHardwareDerived: true,
      supported: true,
      effectiveHardwareSignature: `ai_hw_basis::saved_only:${canonicalOrLegacySaved}`,
      reason: null
    });
  }

  return Object.freeze({
    isAiHardwareDerived: true,
    supported: false,
    effectiveHardwareSignature: null,
    reason: `Held AI 18 in studio length: saved custom.chain_material ("${savedChainMat}") is not a confirmed 18 in studio stock option. Enter a manual measurement or Reset to Saved.`
  });
}

function parseExactMoneyStringToCentsBigInt(moneyStr) {
  if (typeof moneyStr !== "string" || !STORED_SHOPIFY_MONEY_DECIMAL_REGEX.test(moneyStr)) {
    return null;
  }
  const parts = moneyStr.split(".");
  const dollars = parts[0];
  const cents = (parts[1] || "00").padEnd(2, "0").slice(0, 2);
  try {
    return BigInt(dollars + cents);
  } catch {
    return null;
  }
}

// Exact pure string replica of writer `sanitizeDescription` in app/routes/app.meta-injector-api.jsx
// so proposals that the writer would alter or block are rejected before approval.
function sanitizeWriterDescriptionHtml(html) {
  if (!html || typeof html !== "string") return html;
  let safeHtml = html;
  const targets = [
    "/pages/the-shopped-rock",
    "/collections/the-shopped-rock",
    "/pages/the-shocked-rock",
    "/collections/the-shocked-rock"
  ];
  for (const target of targets) {
    const regexNormal = new RegExp(
      `<a[^>]*href=["']?[^"'>]*${target.replace(/\//g, "\\/")}["']?[^>]*>.*?<\\/a>`,
      "gi"
    );
    safeHtml = safeHtml.replace(regexNormal, "");
    const regexEscaped = new RegExp(
      `&lt;a[^&]*href=[&quot;']?[^&quot;'>]*${target.replace(/\//g, "\\/")}[&quot;']?[^&]*&gt;.*?&lt;\\/a&gt;`,
      "gi"
    );
    safeHtml = safeHtml.replace(regexEscaped, "");
  }
  return safeHtml;
}

export function checkExistingWriterStringFidelity(exactProposedValue) {
  if (typeof exactProposedValue !== "string") {
    return {
      faithful: false,
      reason: "Proposed value must be a string."
    };
  }
  if (exactProposedValue.trim() !== exactProposedValue) {
    return {
      faithful: false,
      reason:
        "Existing writer (executeRepairPlan) trims leading/trailing whitespace on save, which would alter your exact untrimmed value. Remove leading/trailing whitespace before approving for save."
    };
  }
  if (/^⚠️\s*/.test(exactProposedValue)) {
    return {
      faithful: false,
      reason:
        "Existing writer (normalizeMetafieldValue) strips leading '⚠️' prefixes, which would alter your exact approved value. Remove the prefix before approving for save."
    };
  }
  return {
    faithful: true,
    reason: null
  };
}

/**
- Pure shape rejection check for `single_line_text_field` proposals.
- Rejects non-strings, empty/whitespace strings, `[object Object]`, GIDs,
- `shopify://metaobject`, `metaobject:`/`metaobject/`, UUIDs, and strings
- enclosed in `[...]` or `{...}`.
 */
export function isPlainTextProposalRejectedForContract(rawVal, normalizedStr) {
  if (typeof rawVal !== "string") return true;
  const trimmed = String(normalizedStr ?? "").trim();
  if (!trimmed) return true;
  if (rawVal === "[object Object]" || trimmed === "[object Object]") return true;
  if (/^gid:\/\//i.test(trimmed) || /gid:\/\/shopify\//i.test(rawVal) || /gid:\/\/shopify\//i.test(trimmed)) return true;
  if (/^shopify:\/\/metaobject/i.test(trimmed)) return true;
  if (/^metaobject[:/]/i.test(trimmed)) return true;
  if (PLAIN_TEXT_UUID_REGEX.test(trimmed)) return true;
  if ((trimmed.startsWith("[") && trimmed.endsWith("]")) || (trimmed.startsWith("{") && trimmed.endsWith("}"))) {
    return true;
  }
  return false;
}

/**
- Evaluates explicit live definition validations on a plain-text proposal
- (such as choices, max, min, regex) when present on the live definition.
 */
export function validateAgainstLiveTextDefinitionValidations(liveDef, exactValue, destinationKey) {
  if (!liveDef || !Array.isArray(liveDef.validations) || liveDef.validations.length === 0) {
    return { valid: true, reason: null };
  }
  for (const v of liveDef.validations) {
    if (!v || typeof v.name !== "string") continue;
    const vName = v.name.trim().toLowerCase();
    const vRaw = v.value !== undefined && v.value !== null ? String(v.value) : "";

    if (vName === "choices" && vRaw.trim() !== "") {
      try {
        const parsedChoices = JSON.parse(vRaw);
        if (Array.isArray(parsedChoices) && parsedChoices.length > 0) {
          const strChoices = parsedChoices.map((c) => String(c));
          if (!strChoices.includes(exactValue)) {
            return {
              valid: false,
              reason: `Value "${exactValue}" is not in allowed definition choices [${strChoices.join(", ")}] for ${destinationKey}.`
            };
          }
        }
      } catch {
        // Ignore non-JSON choice representation
      }
    } else if (vName === "max" && vRaw.trim() !== "") {
      const maxLen = Number.parseInt(vRaw.trim(), 10);
      if (Number.isInteger(maxLen) && maxLen > 0 && exactValue.length > maxLen) {
        return {
          valid: false,
          reason: `Value for ${destinationKey} (${exactValue.length} chars) exceeds live definition max length (${maxLen}).`
        };
      }
    } else if (vName === "min" && vRaw.trim() !== "") {
      const minLen = Number.parseInt(vRaw.trim(), 10);
      if (Number.isInteger(minLen) && minLen > 0 && exactValue.length < minLen) {
        return {
          valid: false,
          reason: `Value for ${destinationKey} (${exactValue.length} chars) is shorter than live definition min length (${minLen}).`
        };
      }
    } else if (vName === "regex" && vRaw !== "") {
      try {
        const re = new RegExp(vRaw);
        if (!re.test(exactValue)) {
          return {
            valid: false,
            reason: `Value for ${destinationKey} does not match live definition regex validation.`
          };
        }
      } catch {
        // Ignore invalid regex syntax
      }
    }
  }
  return { valid: true, reason: null };
}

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

function areStringArraysExactEqual(arrA, arrB) {
  if (!Array.isArray(arrA) || !Array.isArray(arrB)) return false;
  if (arrA.length !== arrB.length) return false;
  for (let i = 0; i < arrA.length; i++) {
    if (arrA[i] !== arrB[i]) return false;
  }
  return true;
}

export function validateBatch1ProposedValue({
  productId,
  destinationKey,
  proposedValue,
  baselineSnapshot,
  allowExplicitReferenceListReplacement = false,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
  if (!isExactProductGid(productId)) {
    return { valid: false, code: "invalid_product_gid", reason: "Exact Shopify Product GID is required." };
  }

  if (CANCELLED_INERT_DESTINATIONS.has(destinationKey)) {
    return { valid: false, code: "cancelled_destination", reason: "custom.overall_solid_length_in is cancelled and permanently inert." };
  }

  const safeDestKey = typeof destinationKey === "string" ? destinationKey.trim() : "";
  if (
    REMOVED_PARKED_DESTINATIONS.has(safeDestKey) ||
    REMOVED_PARKED_CANONICAL_IDENTITIES.has(`PRODUCT:${safeDestKey}`) ||
    REMOVED_PARKED_CANONICAL_IDENTITIES.has(`PRODUCTVARIANT:${safeDestKey}`) ||
    (!safeDestKey.includes(".") && REMOVED_PARKED_CUSTOM_INPUT_ALIASES.has(safeDestKey)) ||
    REMOVED_PARKED_CUSTOM_INPUT_ALIASES.has(safeDestKey)
  ) {
    return {
      valid: false,
      code: "retired_destination",
      reason: `Destination "${safeDestKey || String(destinationKey ?? "")}" is retired and removed from the Bench V2 contract.`
    };
  }

  const effectivePolicyContext = buildContractPolicyContext(
    productId,
    policyContext,
    allowClonePolicyHeldFields
  );

  const contract = effectivePolicyContext
    ? resolveEffectiveFieldContract(destinationKey, effectivePolicyContext)
    : getFieldContractByDestination(destinationKey);

  if (!contract) {
    return { valid: false, code: "unknown_destination", reason: `Destination "${destinationKey}" is not in the Bench V2 contract.` };
  }

  if (
    REMOVED_PARKED_CANONICAL_IDENTITIES.has(`${contract.owner}:${contract.destinationKey}`) ||
    REMOVED_PARKED_DESTINATIONS.has(contract.destinationKey)
  ) {
    return {
      valid: false,
      code: "retired_destination",
      reason: `Destination "${contract.destinationKey}" is retired and removed from the Bench V2 contract.`
    };
  }

  if (!isEffectiveContractWritableInContext(contract, effectivePolicyContext)) {
    return {
      valid: false,
      code: "not_writable_in_batch_1",
      reason: `Destination "${contract.destinationKey}" has capability "${contract.writeCapability}" (${contract.batchStage}) and is not writable in Batch 1.`
    };
  }

  const baselineObs = buildBaselineObservation(
    baselineSnapshot,
    contract.destinationKey,
    effectivePolicyContext
  );
  const typeAndCompleteness = evaluateDestinationTypeAndCompleteness({
    contract,
    baselineObs
  });

  if (!typeAndCompleteness.ready) {
    return {
      valid: false,
      code: typeAndCompleteness.code,
      reason: typeAndCompleteness.reason
    };
  }

  const verifiedActualType = typeAndCompleteness.verifiedActualType;

  if (typeof proposedValue !== "string") {
    return {
      valid: false,
      code: "non_string_proposal",
      reason: `Proposed value for "${contract.destinationKey}" must be a string (no implicit coercion).`
    };
  }

  if (isBlankOrWhitespaceOnly(proposedValue)) {
    return {
      valid: false,
      code: "blank_clear_forbidden",
      reason: `Blank or whitespace-only proposals are rejected for "${contract.destinationKey}" (silent clearing/deletion is forbidden).`
    };
  }

  const exactValue = proposedValue;

  if (verifiedActualType === "list.metaobject_reference") {
    let parsedArray;
    try {
      parsedArray = JSON.parse(exactValue);
    } catch {
      return {
        valid: false,
        code: "invalid_reference_json_array",
        reason: `Destination "${contract.destinationKey}" requires a canonical JSON array of Metaobject GIDs (e.g. ["gid://shopify/Metaobject/123"]).`
      };
    }

    if (!Array.isArray(parsedArray) || parsedArray.length === 0) {
      return {
        valid: false,
        code: "empty_or_non_array_reference_list",
        reason: Array.isArray(parsedArray) && parsedArray.length === 0
          ? `Clearing the last reference entry to an empty list is not supported by the current app validation and writer for "${contract.destinationKey}"; at least one verified Metaobject GID must remain.`
          : `Destination "${contract.destinationKey}" requires a non-empty JSON array of Metaobject GIDs.`
      };
    }

    const seenGids = new Set();
    for (const item of parsedArray) {
      if (typeof item !== "string" || item.trim() !== item || !isExactMetaobjectGid(item)) {
        return {
          valid: false,
          code: "invalid_metaobject_gid_element",
          reason: `Invalid reference element "${String(item)}" for "${contract.destinationKey}": every item must be an exact "gid://shopify/Metaobject/<id>" string.`
        };
      }
      if (seenGids.has(item)) {
        return {
          valid: false,
          code: "duplicate_metaobject_gid_element",
          reason: `Duplicate Metaobject GID "${item}" in proposal for "${contract.destinationKey}".`
        };
      }
      seenGids.add(item);
    }

    const canonicalSerialized = JSON.stringify(parsedArray);
    if (canonicalSerialized !== exactValue) {
      return {
        valid: false,
        code: "non_canonical_reference_json_serialization",
        reason: `Existing writer serializes this reference list as ${canonicalSerialized}. Use ${canonicalSerialized} so your exact approved value is stored without alteration.`
      };
    }

    const storedCheck = inspectStoredReferenceListRawValue(baselineObs.rawValue);
    if (!storedCheck.valid) {
      return {
        valid: false,
        code: "invalid_stored_reference_list",
        reason: `Existing stored reference list on "${contract.destinationKey}" could not be parsed safely: ${storedCheck.error}`
      };
    }

    const removedStoredReferenceGids = [];
    for (const existingGid of storedCheck.gids) {
      if (!seenGids.has(existingGid)) {
        removedStoredReferenceGids.push(existingGid);
      }
    }

    const isExplicitReplacementAllowed = Boolean(allowExplicitReferenceListReplacement === true);

    const isUnchangedRefList =
      baselineObs.presence === "present" &&
      storedCheck.gids.length === parsedArray.length &&
      storedCheck.gids.every((g, idx) => g === parsedArray[idx]) &&
      typeof baselineObs.rawValue === "string" &&
      baselineObs.rawValue === exactValue;

    if (isUnchangedRefList) {
      return {
        valid: true,
        code: "unchanged_from_baseline",
        normalizedValue: exactValue,
        isUnchangedFromStored: true,
        allowExplicitReferenceListReplacement: false,
        removedStoredReferenceGids: Object.freeze([]),
        verifiedActualType,
        observedShopifyType: typeAndCompleteness.observedShopifyType,
        typeEvidenceSource: typeAndCompleteness.typeEvidenceSource,
        baselineObservation: baselineObs,
        reason: "Proposed value is identical to the current stored baseline."
      };
    }

    const refEvidence = inspectVerifiedReferenceEvidenceForDestination(
      baselineSnapshot,
      contract.destinationKey,
      baselineObs.restrictedMetaobjectDefinitionId
    );

    if (removedStoredReferenceGids.length > 0 && !isExplicitReplacementAllowed) {
      if (
        baselineObs.presence === "present" &&
        storedCheck.gids.length > 0 &&
        refEvidence.evidenceLoaded &&
        refEvidence.isComplete &&
        areReferenceGidSetsSemanticallyEquivalent(
          parsedArray,
          storedCheck.gids,
          refEvidence.entriesByGid,
          baselineObs.restrictedMetaobjectDefinitionId
        )
      ) {
        const preservedBaselineRaw =
          typeof baselineObs.rawValue === "string" && baselineObs.rawValue.trim() !== ""
            ? baselineObs.rawValue.trim()
            : JSON.stringify(storedCheck.gids);
        return {
          valid: true,
          code: "unchanged_from_baseline",
          normalizedValue: preservedBaselineRaw,
          isUnchangedFromStored: true,
          allowExplicitReferenceListReplacement: false,
          removedStoredReferenceGids: Object.freeze([]),
          verifiedActualType,
          observedShopifyType: typeAndCompleteness.observedShopifyType,
          typeEvidenceSource: typeAndCompleteness.typeEvidenceSource,
          baselineObservation: baselineObs,
          reason: "Proposed reference list is canonically equivalent to the current stored baseline."
        };
      }

      const firstDroppedGid = removedStoredReferenceGids[0];
      return {
        valid: false,
        code: "existing_reference_assignment_dropped",
        reason: `Proposal for "${contract.destinationKey}" is missing existing assigned Metaobject ${firstDroppedGid}. Existing reference assignments are preserved and never silently removed.`
      };
    }

    if (!refEvidence.evidenceLoaded || !refEvidence.isComplete) {
      return {
        valid: false,
        code: "reference_entries_not_verified",
        reason:
          refEvidence.error ||
          `Verified Metaobject entries for "${contract.destinationKey}" have not been loaded. Click "Retry Reference Choices" in this drawer before approving.`
      };
    }

    for (const proposedGid of parsedArray) {
      const verifiedEntry = refEvidence.entriesByGid.get(proposedGid);
      if (!verifiedEntry) {
        return {
          valid: false,
          code: "unverified_metaobject_entry_membership",
          reason: `Metaobject "${proposedGid}" is not a verified entry of required definition "${baselineObs.restrictedMetaobjectDefinitionId}" for "${contract.destinationKey}".`
        };
      }
      if (verifiedEntry.definitionId !== baselineObs.restrictedMetaobjectDefinitionId) {
        return {
          valid: false,
          code: "metaobject_definition_mismatch",
          reason: `Metaobject "${proposedGid}" belongs to definition "${verifiedEntry.definitionId}", but "${contract.destinationKey}" requires "${baselineObs.restrictedMetaobjectDefinitionId}".`
        };
      }
    }

    if (
      !isExplicitReplacementAllowed &&
      baselineObs.presence === "present" &&
      storedCheck.gids.length > 0 &&
      areReferenceGidSetsSemanticallyEquivalent(
        parsedArray,
        storedCheck.gids,
        refEvidence.entriesByGid,
        baselineObs.restrictedMetaobjectDefinitionId
      )
    ) {
      const preservedBaselineRaw =
        typeof baselineObs.rawValue === "string" && baselineObs.rawValue.trim() !== ""
          ? baselineObs.rawValue.trim()
          : JSON.stringify(storedCheck.gids);
      return {
        valid: true,
        code: "unchanged_from_baseline",
        normalizedValue: preservedBaselineRaw,
        isUnchangedFromStored: true,
        allowExplicitReferenceListReplacement: false,
        removedStoredReferenceGids: Object.freeze([]),
        verifiedActualType,
        observedShopifyType: typeAndCompleteness.observedShopifyType,
        typeEvidenceSource: typeAndCompleteness.typeEvidenceSource,
        baselineObservation: baselineObs,
        reason: "Proposed reference list is canonically equivalent to the current stored baseline."
      };
    }

    const hasRemovedSavedMembers = removedStoredReferenceGids.length > 0;

    return {
      valid: true,
      code: "valid_change",
      normalizedValue: exactValue,
      isUnchangedFromStored: false,
      allowExplicitReferenceListReplacement: Boolean(
        isExplicitReplacementAllowed && hasRemovedSavedMembers
      ),
      removedStoredReferenceGids: Object.freeze([...removedStoredReferenceGids]),
      verifiedActualType,
      observedShopifyType: typeAndCompleteness.observedShopifyType,
      typeEvidenceSource: typeAndCompleteness.typeEvidenceSource,
      baselineObservation: baselineObs,
      reason: hasRemovedSavedMembers
        ? `Valid Batch 1 explicit standardized reference list replacement (${removedStoredReferenceGids.length} saved entry removed).`
        : "Valid Batch 1 standardized reference proposed change."
    };
  } else if (verifiedActualType === "boolean") {
    if (exactValue !== "true" && exactValue !== "false") {
      return {
        valid: false,
        code: "invalid_boolean_literal",
        reason: `Destination "${contract.destinationKey}" has observed Shopify type "boolean" on this product and requires exact "true" or "false" (received "${exactValue}").`
      };
    }
  } else if (verifiedActualType === "number_decimal") {
    if (!CANONICAL_DECIMAL_NUMBER_REGEX.test(exactValue)) {
      return {
        valid: false,
        code: "invalid_decimal_number",
        reason: `Destination "${contract.destinationKey}" requires a non-negative decimal number without units, spaces, or leading zeros (e.g. "14.5" or "28"; received "${exactValue}").`
      };
    }
    const parsedNum = Number(exactValue);
    const writerSerialized = String(parseFloat(exactValue));
    if (!Number.isFinite(parsedNum) || parsedNum < 0) {
      return {
        valid: false,
        code: "non_finite_or_negative_decimal",
        reason: `Destination "${contract.destinationKey}" requires a finite non-negative decimal number (received "${exactValue}").`
      };
    }
    if (writerSerialized !== exactValue) {
      return {
        valid: false,
        code: "non_canonical_decimal_representation",
        reason: `Existing writer serializes "${exactValue}" as "${writerSerialized}" on save. Enter "${writerSerialized}" so your exact approved value is stored without alteration.`
      };
    }
  } else if (verifiedActualType === "single_line_text_field") {
    if (contract.maxLength !== null && exactValue.length > contract.maxLength) {
      return {
        valid: false,
        code: "exceeds_max_length",
        reason: `Value for "${contract.destinationKey}" (${exactValue.length} chars) exceeds the ${contract.maxLength}-character limit.`
      };
    }

    if (isPlainTextProposalRejectedForContract(exactValue, exactValue)) {
      return {
        valid: false,
        code: "invalid_plain_text_shape",
        reason: `Rejected reference, GID, UUID, or JSON-container shape for plain-text destination "${contract.destinationKey}".`
      };
    }
  } else if (verifiedActualType === "multi_line_text_field") {
    if (contract.maxLength !== null && exactValue.length > contract.maxLength) {
      return {
        valid: false,
        code: "exceeds_max_length",
        reason: `Value for "${contract.destinationKey}" (${exactValue.length} chars) exceeds the ${contract.maxLength}-character limit.`
      };
    }

    if (contract.destinationKey === "custom.generated_description") {
      if (sanitizeWriterDescriptionHtml(exactValue) !== exactValue) {
        return {
          valid: false,
          code: "disallowed_description_anchor_links",
          reason:
            "Rejected custom.generated_description proposal containing disallowed anchor links (/pages/the-shopped-rock, /collections/the-shopped-rock, /pages/the-shocked-rock, or /collections/the-shocked-rock) that the writer blocks on save."
        };
      }
    }
  } else if (verifiedActualType === "native") {
    if (
      contract.owner === "PRODUCTVARIANT" &&
      contract.namespace === "native" &&
      contract.destinationKey === "native_price"
    ) {
      if (
        baselineObs.variantTargetStatus !== "single_variant_verified" ||
        !isExactProductVariantGid(baselineObs.variantId)
      ) {
        return {
          valid: false,
          code: "unverified_single_variant_target",
          reason: `Single-variant target GID is not verified for "${contract.destinationKey}" (status: ${baselineObs.variantTargetStatus || "unknown"}).`
        };
      }

      if (!CANONICAL_USD_TWO_DECIMAL_MONEY_REGEX.test(exactValue)) {
        return {
          valid: false,
          code: "invalid_usd_money_format",
          reason: `Destination "${contract.destinationKey}" requires a canonical non-negative USD two-decimal price without currency symbols, commas, spaces, signs, exponent notation, or leading zeros (e.g. "45.00" or "0.00"; received "${exactValue}").`
        };
      }

      const proposedCents = parseExactMoneyStringToCentsBigInt(exactValue);
      if (proposedCents === null || proposedCents < 0n) {
        return {
          valid: false,
          code: "invalid_usd_money_format",
          reason: `Destination "${contract.destinationKey}" requires a valid non-negative USD two-decimal price (e.g. "45.00"; received "${exactValue}").`
        };
      }

      const storedPriceStr =
        baselineObs.presence === "present" && typeof baselineObs.rawValue === "string"
          ? baselineObs.rawValue.trim()
          : null;
      const storedCents =
        storedPriceStr !== null
          ? parseExactMoneyStringToCentsBigInt(storedPriceStr)
          : null;

      const isUnchangedPrice =
        baselineObs.presence === "present" &&
        typeof baselineObs.rawValue === "string" &&
        (baselineObs.rawValue === exactValue ||
          (storedCents !== null && storedCents === proposedCents));

      return {
        valid: true,
        code: isUnchangedPrice ? "unchanged_from_baseline" : "valid_change",
        normalizedValue: exactValue,
        isUnchangedFromStored: isUnchangedPrice,
        verifiedActualType,
        observedShopifyType: typeAndCompleteness.observedShopifyType,
        typeEvidenceSource: typeAndCompleteness.typeEvidenceSource,
        baselineObservation: baselineObs,
        reason: isUnchangedPrice
          ? "Proposed price matches the current stored single-variant price in cents."
          : "Valid Batch 1 single-variant price proposed change."
      };
    }

    // Clone-only INVENTORYITEM native_shipping_weight (canonical OUNCES decimal string)
    if (
      contract.owner === "INVENTORYITEM" &&
      contract.namespace === "native" &&
      contract.destinationKey === "native_shipping_weight"
    ) {
      if (!effectivePolicyContext || contract.isClonePolicyExceptionActive !== true) {
        return {
          valid: false,
          code: "task_restricted_shipping_weight_hold",
          reason: `Destination "${contract.destinationKey}" is task-restricted read-only unless the Stage Test clone policy exception is explicitly active.`
        };
      }

      if (
        baselineObs.variantTargetStatus !== "single_variant_verified" ||
        !isExactProductVariantGid(baselineObs.variantId)
      ) {
        return {
          valid: false,
          code: "unverified_single_variant_target",
          reason: `Single-variant target GID is not verified for "${contract.destinationKey}" (status: ${baselineObs.variantTargetStatus || "unknown"}).`
        };
      }

      if (!CANONICAL_DECIMAL_NUMBER_REGEX.test(exactValue)) {
        return {
          valid: false,
          code: "invalid_shipping_weight_ounces_decimal",
          reason: `Destination "${contract.destinationKey}" requires a canonical non-negative OUNCES decimal string without units, spaces, signs, exponent notation, or leading zeros (e.g. "1" or "1.5"; received "${exactValue}").`
        };
      }

      const parsedWeightNum = Number(exactValue);
      const serializedWeightCheck = serializeVerifiedInventoryShippingWeightOunces({
        value: parsedWeightNum,
        unit: "OUNCES"
      });
      if (!serializedWeightCheck.valid) {
        return {
          valid: false,
          code: serializedWeightCheck.code || "invalid_shipping_weight_ounces_decimal",
          reason: serializedWeightCheck.error
        };
      }

      if (serializedWeightCheck.canonicalOuncesString !== exactValue) {
        return {
          valid: false,
          code: "non_canonical_shipping_weight_decimal",
          reason: `Existing writer serializes "${exactValue}" oz as "${serializedWeightCheck.canonicalOuncesString}" on save. Enter "${serializedWeightCheck.canonicalOuncesString}" so your exact approved value matches readback without alteration.`
        };
      }

      const isUnchangedShippingWeight =
        baselineObs.presence === "present" &&
        baselineObs.shippingWeightUnit === "OUNCES" &&
        typeof baselineObs.rawValue === "string" &&
        baselineObs.rawValue === exactValue;

      return {
        valid: true,
        code: isUnchangedShippingWeight ? "unchanged_from_baseline" : "valid_change",
        normalizedValue: exactValue,
        isUnchangedFromStored: isUnchangedShippingWeight,
        verifiedActualType,
        observedShopifyType: typeAndCompleteness.observedShopifyType,
        typeEvidenceSource: typeAndCompleteness.typeEvidenceSource,
        baselineObservation: baselineObs,
        reason: isUnchangedShippingWeight
          ? "Proposed shipping weight matches the current stored single-variant OUNCES baseline."
          : "Valid clone-scoped single-variant OUNCES shipping weight proposed change."
      };
    }

    // Clone-only MEDIAIMAGE native_image_alt collection JSON
    if (
      contract.owner === "MEDIAIMAGE" &&
      contract.namespace === "native" &&
      contract.destinationKey === "native_image_alt"
    ) {
      if (!effectivePolicyContext || contract.isClonePolicyExceptionActive !== true) {
        return {
          valid: false,
          code: "future_batch_media_alt_descriptor_hold",
          reason: `Destination "${contract.destinationKey}" is a read-only media alt descriptor unless the Stage Test clone policy exception is explicitly active.`
        };
      }

      const mediaAltCheck = inspectAndValidateProposedMediaAltCollectionJson(
        exactValue,
        baselineObs
      );
      if (!mediaAltCheck.valid) {
        return {
          valid: false,
          code: mediaAltCheck.code,
          reason: mediaAltCheck.reason
        };
      }

      return {
        valid: true,
        code: mediaAltCheck.code,
        normalizedValue: mediaAltCheck.normalizedValue,
        isUnchangedFromStored: mediaAltCheck.isUnchangedFromStored,
        mediaAltEntries: mediaAltCheck.entries,
        verifiedActualType,
        observedShopifyType: typeAndCompleteness.observedShopifyType,
        typeEvidenceSource: typeAndCompleteness.typeEvidenceSource,
        baselineObservation: baselineObs,
        reason: mediaAltCheck.reason
      };
    }

    if (
      contract.owner !== "PRODUCT" ||
      contract.namespace !== "native" ||
      !BENCH_V2_CONNECTED_NATIVE_PRODUCT_DESTINATIONS.has(contract.destinationKey)
    ) {
      return {
        valid: false,
        code: "unsupported_native_destination",
        reason: `Native destination "${contract.destinationKey}" is not in the connected product native allowlist.`
      };
    }

    if (contract.maxLength !== null && exactValue.length > contract.maxLength) {
      return {
        valid: false,
        code: "exceeds_max_length",
        reason: `Value for "${contract.destinationKey}" (${exactValue.length} chars) exceeds the ${contract.maxLength}-character limit.`
      };
    }

    if (contract.destinationKey === "native_description") {
      if (sanitizeWriterDescriptionHtml(exactValue) !== exactValue) {
        return {
          valid: false,
          code: "disallowed_description_anchor_links",
          reason:
            "Native product description contains disallowed anchor links (/pages/the-shopped-rock, /collections/the-shopped-rock, /pages/the-shocked-rock, or /collections/the-shocked-rock) that alter approved content; remove disallowed links before approving."
        };
      }
    }
  } else {
    return {
      valid: false,
      code: "unsupported_verified_type",
      reason: `Unsupported verified type "${String(verifiedActualType)}" for "${contract.destinationKey}".`
    };
  }

  if (
    contract.destinationKey === "custom.collection_date" &&
    (COLLECTION_DATE_PLACEHOLDER_REGEX.test(exactValue) || COLLECTION_DATE_PLACEHOLDER_REGEX.test(exactValue.trim()))
  ) {
    return {
      valid: false,
      code: "placeholder_date_rejected",
      reason: `Placeholder value "${exactValue}" is not a valid collection_date and cannot be written to Shopify.`
    };
  }

  const storedRaw = baselineObs.rawValue;
  const isUnchangedFromStored =
    baselineObs.presence === "present" &&
    typeof storedRaw === "string" &&
    storedRaw === exactValue;

  return {
    valid: true,
    code: isUnchangedFromStored ? "unchanged_from_baseline" : "valid_change",
    normalizedValue: exactValue,
    isUnchangedFromStored,
    verifiedActualType,
    observedShopifyType: typeAndCompleteness.observedShopifyType,
    typeEvidenceSource: typeAndCompleteness.typeEvidenceSource,
    baselineObservation: baselineObs,
    reason: isUnchangedFromStored
      ? "Proposed value is identical to the current stored baseline."
      : "Valid Batch 1 proposed change."
  };
}

export function createExactValueApprovalRecord({
  productId,
  destinationKey,
  proposedValue,
  baselineSnapshot,
  allowExplicitReferenceListReplacement = false,
  rawProposalEntry = undefined,
  proposedMapForProduct = undefined,
  keepOriginalMapForProduct = undefined,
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

  const validation = validateBatch1ProposedValue({
    productId,
    destinationKey,
    proposedValue,
    baselineSnapshot,
    allowExplicitReferenceListReplacement,
    policyContext: effectivePolicyContext
  });

  if (!validation.valid || !contract) {
    return {
      ok: false,
      error: validation.reason || "Invalid destination contract.",
      code: validation.code || "unknown_destination",
      record: null
    };
  }

  if (validation.isUnchangedFromStored) {
    return {
      ok: false,
      error: `Cannot approve "${destinationKey}": proposed value is identical to the stored Shopify value.`,
      code: "unchanged_from_baseline",
      record: null
    };
  }

  let aiHardwareBasisSignature = null;
  if (contract.owner === "PRODUCT" && contract.destinationKey === "custom.chain_cord_length_in") {
    const resolvedLengthPropEntry =
      rawProposalEntry !== undefined
        ? rawProposalEntry
        : proposedMapForProduct &&
            typeof proposedMapForProduct === "object" &&
            !Array.isArray(proposedMapForProduct)
          ? proposedMapForProduct["custom.chain_cord_length_in"]
          : undefined;

    if (
      resolvedLengthPropEntry &&
      typeof resolvedLengthPropEntry === "object" &&
      !Array.isArray(resolvedLengthPropEntry) &&
      resolvedLengthPropEntry.origin === "AI"
    ) {
      const hwSupport = evaluateAiHardwareLengthSupport({
        productId,
        rawLengthPropEntry: resolvedLengthPropEntry,
        baselineSnapshot,
        proposedMapForProduct,
        keepOriginalMapForProduct
      });

      if (
        !hwSupport.isAiHardwareDerived ||
        !hwSupport.supported ||
        typeof hwSupport.effectiveHardwareSignature !== "string" ||
        hwSupport.effectiveHardwareSignature === ""
      ) {
        return {
          ok: false,
          error:
            hwSupport.reason ||
            "Cannot approve AI-derived chain/cord length: hardware stock basis is not verified or is no longer supported.",
          code: "ai_hardware_basis_invalidated",
          record: null
        };
      }

      aiHardwareBasisSignature = hwSupport.effectiveHardwareSignature;
    }
  }

  const obs = validation.baselineObservation;
  const needsVariantBinding = requiresSingleVariantTargetBinding(contract);
  if (needsVariantBinding && !isExactProductVariantGid(obs.variantId)) {
    return {
      ok: false,
      error: `Cannot approve "${destinationKey}": exact Shopify ProductVariant GID is not verified.`,
      code: "invalid_variant_gid",
      record: null
    };
  }

  const isShopifyReference = contract.namespace === "shopify";
  if (
    isShopifyReference &&
    !isExactMetaobjectDefinitionGid(obs.restrictedMetaobjectDefinitionId)
  ) {
    return {
      ok: false,
      error: `Cannot approve "${destinationKey}": restricted MetaobjectDefinition GID is not verified.`,
      code: "missing_restricted_metaobject_definition",
      record: null
    };
  }

  const removedStoredGids = isShopifyReference && Array.isArray(validation.removedStoredReferenceGids)
    ? Object.freeze([...validation.removedStoredReferenceGids])
    : Object.freeze([]);
  const effectiveAllowExplicitReplacement = Boolean(
    isShopifyReference &&
      allowExplicitReferenceListReplacement === true &&
      validation.allowExplicitReferenceListReplacement === true &&
      removedStoredGids.length > 0
  );

  const isClonePolicyExceptionBound = Boolean(
    effectivePolicyContext && contract.isClonePolicyExceptionActive === true
  );

  const record = Object.freeze({
    kind: "exact_value_approval",
    productId,
    owner: contract.owner,
    variantId: needsVariantBinding ? obs.variantId : null,
    restrictedMetaobjectDefinitionId: isShopifyReference
      ? obs.restrictedMetaobjectDefinitionId
      : null,
    productCategoryId: isShopifyReference ? (obs.productCategoryId || null) : null,
    categoryEligibilityStatus: isShopifyReference
      ? (obs.categoryEligibility?.status || null)
      : null,
    allowExplicitReferenceListReplacement: effectiveAllowExplicitReplacement,
    removedStoredReferenceGids: removedStoredGids,
    aiHardwareBasisSignature,
    ...(isClonePolicyExceptionBound ? { clonePolicyExceptionRequired: true } : {}),
    destinationKey: obs.destinationKey,
    approvedValue: validation.normalizedValue,
    verifiedType: validation.verifiedActualType,
    typeEvidenceSource: validation.typeEvidenceSource || null,
    baselineSignature: obs.signature,
    approvedAt: new Date().toISOString()
  });

  return { ok: true, error: null, code: "approved", record };
}

export function isExactValueApprovalValid({
  approvalRecord,
  productId,
  destinationKey,
  currentProposedValue,
  baselineSnapshot,
  allowExplicitReferenceListReplacement = undefined,
  rawProposalEntry = undefined,
  proposedMapForProduct = undefined,
  keepOriginalMapForProduct = undefined,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
  if (!approvalRecord || typeof approvalRecord !== "object") return false;
  if (approvalRecord.kind !== "exact_value_approval") return false;
  if (!isExactProductGid(productId) || approvalRecord.productId !== productId) return false;
  if (typeof destinationKey !== "string" || approvalRecord.destinationKey !== destinationKey) return false;
  if (typeof currentProposedValue !== "string") return false;

  if (isBlankOrWhitespaceOnly(currentProposedValue) || approvalRecord.approvedValue !== currentProposedValue) {
    return false;
  }

  const effectivePolicyContext = buildContractPolicyContext(
    productId,
    policyContext,
    allowClonePolicyHeldFields
  );
  const contract = effectivePolicyContext
    ? resolveEffectiveFieldContract(destinationKey, effectivePolicyContext)
    : getFieldContractByDestination(destinationKey);
  if (!contract) return false;

  if (
    approvalRecord.clonePolicyExceptionRequired === true &&
    (!effectivePolicyContext || contract.isClonePolicyExceptionActive !== true)
  ) {
    return false;
  }

  const isShopifyReference = contract.namespace === "shopify";
  const recordAllowsReplacement = Boolean(
    isShopifyReference && approvalRecord.allowExplicitReferenceListReplacement === true
  );
  const effectiveReplacementIntent =
    allowExplicitReferenceListReplacement !== undefined
      ? Boolean(isShopifyReference && allowExplicitReferenceListReplacement === true)
      : recordAllowsReplacement;

  if (isShopifyReference && recordAllowsReplacement !== effectiveReplacementIntent) {
    return false;
  }

  const validation = validateBatch1ProposedValue({
    productId,
    destinationKey,
    proposedValue: currentProposedValue,
    baselineSnapshot,
    allowExplicitReferenceListReplacement: effectiveReplacementIntent,
    policyContext: effectivePolicyContext
  });
  if (!validation.valid || validation.isUnchangedFromStored) return false;
  if (approvalRecord.verifiedType !== validation.verifiedActualType) return false;
  if (approvalRecord.baselineSignature !== validation.baselineObservation.signature) return false;

  if (requiresSingleVariantTargetBinding(contract)) {
    if (approvalRecord.owner !== contract.owner) return false;
    if (
      !isExactProductVariantGid(approvalRecord.variantId) ||
      approvalRecord.variantId !== validation.baselineObservation.variantId
    ) {
      return false;
    }
  } else {
    if (approvalRecord.owner !== undefined && approvalRecord.owner !== contract.owner) {
      return false;
    }
    if (approvalRecord.variantId !== undefined && approvalRecord.variantId !== null) {
      return false;
    }
  }

  if (isShopifyReference) {
    const obs = validation.baselineObservation;
    if (
      !isExactMetaobjectDefinitionGid(approvalRecord.restrictedMetaobjectDefinitionId) ||
      approvalRecord.restrictedMetaobjectDefinitionId !== obs.restrictedMetaobjectDefinitionId
    ) {
      return false;
    }
    if ((approvalRecord.productCategoryId || null) !== (obs.productCategoryId || null)) {
      return false;
    }
    if (
      (approvalRecord.categoryEligibilityStatus || null) !==
      (obs.categoryEligibility?.status || null)
    ) {
      return false;
    }

    const expectedRemovedGids = Array.isArray(validation.removedStoredReferenceGids)
      ? validation.removedStoredReferenceGids
      : [];
    const recordedRemovedGids = Array.isArray(approvalRecord.removedStoredReferenceGids)
      ? approvalRecord.removedStoredReferenceGids
      : [];
    const expectedReplacementFlag = Boolean(
      validation.allowExplicitReferenceListReplacement === true &&
        expectedRemovedGids.length > 0
    );

    if (recordAllowsReplacement !== expectedReplacementFlag) {
      return false;
    }
    if (!areStringArraysExactEqual(recordedRemovedGids, expectedRemovedGids)) {
      return false;
    }
  }

  if (contract.owner === "PRODUCT" && contract.destinationKey === "custom.chain_cord_length_in") {
    const resolvedLengthPropEntry =
      rawProposalEntry !== undefined
        ? rawProposalEntry
        : proposedMapForProduct &&
            typeof proposedMapForProduct === "object" &&
            !Array.isArray(proposedMapForProduct)
          ? proposedMapForProduct["custom.chain_cord_length_in"]
          : undefined;

    const isAiProposal = Boolean(
      resolvedLengthPropEntry &&
        typeof resolvedLengthPropEntry === "object" &&
        !Array.isArray(resolvedLengthPropEntry) &&
        resolvedLengthPropEntry.origin === "AI"
    );
    const hasRecordedAiBasisSignature = Boolean(
      approvalRecord.aiHardwareBasisSignature !== undefined &&
        approvalRecord.aiHardwareBasisSignature !== null
    );

    if (isAiProposal || hasRecordedAiBasisSignature) {
      if (!isAiProposal || typeof approvalRecord.aiHardwareBasisSignature !== "string" || approvalRecord.aiHardwareBasisSignature === "") {
        return false;
      }

      const hwSupport = evaluateAiHardwareLengthSupport({
        productId,
        rawLengthPropEntry: resolvedLengthPropEntry,
        baselineSnapshot,
        proposedMapForProduct,
        keepOriginalMapForProduct
      });

      if (
        !hwSupport.isAiHardwareDerived ||
        !hwSupport.supported ||
        hwSupport.effectiveHardwareSignature !== approvalRecord.aiHardwareBasisSignature
      ) {
        return false;
      }
    }
  }

  return true;
}

export function createKeepOriginalRecord({
  productId,
  destinationKey,
  rejectedProposedValue,
  baselineSnapshot,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
  if (!isExactProductGid(productId)) {
    return { ok: false, error: "Exact Shopify Product GID is required.", record: null };
  }
  const effectivePolicyContext = buildContractPolicyContext(
    productId,
    policyContext,
    allowClonePolicyHeldFields
  );
  const contract = effectivePolicyContext
    ? resolveEffectiveFieldContract(destinationKey, effectivePolicyContext)
    : getFieldContractByDestination(destinationKey);
  if (!contract) {
    return { ok: false, error: `Unknown destination "${destinationKey}".`, record: null };
  }
  if (isBlankOrWhitespaceOnly(rejectedProposedValue)) {
    return { ok: false, error: "Keep Original requires a non-empty staged proposal to reject.", record: null };
  }

  const baselineObs = buildBaselineObservation(
    baselineSnapshot,
    contract.destinationKey,
    effectivePolicyContext
  );
  const isVariantOwner = contract.owner === "PRODUCTVARIANT";
  const isNativeVariantPrice =
    isVariantOwner && contract.namespace === "native" && contract.destinationKey === "native_price";
  const isNativeShippingWeight =
    contract.owner === "INVENTORYITEM" &&
    contract.namespace === "native" &&
    contract.destinationKey === "native_shipping_weight";
  const isNativeImageAltCollection =
    contract.owner === "MEDIAIMAGE" &&
    contract.namespace === "native" &&
    contract.destinationKey === "native_image_alt";
  const needsVariantBinding = requiresSingleVariantTargetBinding(contract);

  if (!baselineObs.evidenceAvailable) {
    let errText = `Baseline evidence is not loaded for "${contract.destinationKey}".`;
    if (baselineObs.presence === "unknown_incomplete_read") {
      errText = isNativeShippingWeight
        ? `Single-variant shipping weight baseline read is incomplete for "${contract.destinationKey}"; reload product data before binding Keep Original.`
        : isNativeImageAltCollection
          ? `Per-photo MediaImage baseline read is incomplete for "${contract.destinationKey}"; reload product data before binding Keep Original.`
          : isNativeVariantPrice
            ? `Single-variant price baseline read is incomplete for "${contract.destinationKey}"; reload product data before binding Keep Original.`
            : isVariantOwner
              ? `Variant baseline read is incomplete for "${contract.destinationKey}"; cannot bind Keep Original until variantMetafieldsReadComplete === true.`
              : `Baseline read is incomplete for "${contract.destinationKey}"; cannot bind Keep Original until metafieldsReadComplete === true.`;
    } else if (baselineObs.presence === "multiple_variants_hold") {
      errText = `Product has multiple variants; "${contract.destinationKey}" is held read-only.`;
    } else if (baselineObs.presence === "zero_variants_hold") {
      errText = `Product has zero variants; "${contract.destinationKey}" is held read-only.`;
    }
    return {
      ok: false,
      error: errText,
      record: null
    };
  }

  if (needsVariantBinding && !isExactProductVariantGid(baselineObs.variantId)) {
    return {
      ok: false,
      error: `Exact Shopify ProductVariant GID is required to bind Keep Original on "${contract.destinationKey}".`,
      record: null
    };
  }

  const exactRejectedProposal = rejectedProposedValue;
  if (baselineObs.presence === "present") {
    if (baselineObs.rawValue === exactRejectedProposal) {
      return { ok: false, error: "Proposal already matches the stored value.", record: null };
    }
    if (isNativeVariantPrice && typeof baselineObs.rawValue === "string") {
      const storedCents = parseExactMoneyStringToCentsBigInt(baselineObs.rawValue.trim());
      const rejectedCents = parseExactMoneyStringToCentsBigInt(exactRejectedProposal.trim());
      if (storedCents !== null && rejectedCents !== null && storedCents === rejectedCents) {
        return { ok: false, error: "Proposal already matches the stored price in cents.", record: null };
      }
    }
    if (isNativeImageAltCollection) {
      const mediaCheck = inspectAndValidateProposedMediaAltCollectionJson(
        exactRejectedProposal,
        baselineObs
      );
      if (mediaCheck.valid && mediaCheck.isUnchangedFromStored) {
        return { ok: false, error: "Proposal already matches the stored photo alt text.", record: null };
      }
    }
  }

  const isClonePolicyExceptionBound = Boolean(
    effectivePolicyContext && contract.isClonePolicyExceptionActive === true
  );

  const record = Object.freeze({
    kind: "keep_original_decision",
    productId,
    owner: contract.owner,
    variantId: needsVariantBinding ? baselineObs.variantId : null,
    ...(isClonePolicyExceptionBound ? { clonePolicyExceptionRequired: true } : {}),
    destinationKey: contract.destinationKey,
    rejectedProposalValue: exactRejectedProposal,
    baselinePresence: baselineObs.presence,
    baselineRawValue: baselineObs.rawValue,
    baselineSignature: baselineObs.signature,
    decidedAt: new Date().toISOString()
  });

  return { ok: true, error: null, record };
}

export function isKeepOriginalRecordValid({
  keepOriginalRecord,
  productId,
  destinationKey,
  currentProposedValue,
  baselineSnapshot,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
}) {
  if (!keepOriginalRecord || typeof keepOriginalRecord !== "object") return false;
  if (keepOriginalRecord.kind !== "keep_original_decision") return false;
  if (!isExactProductGid(productId) || keepOriginalRecord.productId !== productId) return false;
  if (typeof destinationKey !== "string" || keepOriginalRecord.destinationKey !== destinationKey) return false;
  if (typeof currentProposedValue !== "string") return false;

  if (isBlankOrWhitespaceOnly(currentProposedValue) || keepOriginalRecord.rejectedProposalValue !== currentProposedValue) {
    return false;
  }

  const effectivePolicyContext = buildContractPolicyContext(
    productId,
    policyContext,
    allowClonePolicyHeldFields
  );
  const contract = effectivePolicyContext
    ? resolveEffectiveFieldContract(destinationKey, effectivePolicyContext)
    : getFieldContractByDestination(destinationKey);
  if (!contract) return false;

  if (
    keepOriginalRecord.clonePolicyExceptionRequired === true &&
    (!effectivePolicyContext || contract.isClonePolicyExceptionActive !== true)
  ) {
    return false;
  }

  const baselineObs = buildBaselineObservation(
    baselineSnapshot,
    contract.destinationKey,
    effectivePolicyContext
  );
  if (!baselineObs.evidenceAvailable) return false;
  if (keepOriginalRecord.baselineSignature !== baselineObs.signature) return false;

  if (requiresSingleVariantTargetBinding(contract)) {
    if (keepOriginalRecord.owner !== contract.owner) return false;
    if (
      !isExactProductVariantGid(keepOriginalRecord.variantId) ||
      keepOriginalRecord.variantId !== baselineObs.variantId
    ) {
      return false;
    }
  } else {
    if (keepOriginalRecord.owner !== undefined && keepOriginalRecord.owner !== contract.owner) {
      return false;
    }
    if (keepOriginalRecord.variantId !== undefined && approvalOrKeepHasVariantId(keepOriginalRecord)) {
      return false;
    }
  }

  return true;
}

function approvalOrKeepHasVariantId(rec) {
  return rec.variantId !== undefined && rec.variantId !== null;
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

// ==========================================================================
// MULTI TOOL STEP 1 ADDITIVE CONTRACTS (PURE DETERMINISTIC POLICY ONLY)
// Note: Pure helpers below define deterministic validation, precondition,
// dirty-draft reconciliation, and outcome/cancellation classification rules.
// ==========================================================================

export const BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID =
  "gid://shopify/Product/9226849616123";

export const BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID =
  "gid://shopify/Product/15455045550331";

export const BENCH_V2_CLONE_FIXTURE_REMNANT_LIST = Object.freeze([
  "custom.whole_product_weight_grams",
  "custom.accessory_dimensions_mm",
  "custom.fitting_opening_mm",
  "custom.wire_material",
  "shopify.condition"
]);

export const BENCH_V2_CLONE_FIXTURE_REMNANT_DESTINATIONS = Object.freeze(
  new Set(BENCH_V2_CLONE_FIXTURE_REMNANT_LIST)
);

export const BENCH_V2_CLONE_LINKED_LIVE_PATHS = Object.freeze([
  "/pages/the-shop-lore-chert-road-detour-yakima-river-jasper",
  "/collections/yakima-canyon",
  "/pages/rockhound-logbook-hub",
  "/collections/all"
]);

export const BENCH_V2_TEST_CONTEXT_FIELD = "testExecutionContext";
export const BENCH_V2_APPROVAL_PRECONDITIONS_FIELD = "approvalPreconditions";
export const BENCH_V2_EXECUTION_MODE_FIELD = "executionMode";

export const BENCH_V2_EXECUTION_MODES = Object.freeze({
  EXECUTE_WRITE: "execute_write",
  NO_WRITE_PREFLIGHT: "no_write_preflight"
});

export const BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE = "bench_v2_repair_receipt";
export const BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE = "channel_flow_inspection";

export const BENCH_V2_OUTCOME_CLASSES = Object.freeze({
  SAVED: "SAVED",
  NO_CHANGES_REQUIRED: "NO_CHANGES_REQUIRED",
  NO_WRITE_PREFLIGHT_PASSED: "NO_WRITE_PREFLIGHT_PASSED",
  FENCE_REJECTED_NO_WRITE: "FENCE_REJECTED_NO_WRITE",
  PRECONDITION_BLOCKED_NO_WRITE: "PRECONDITION_BLOCKED_NO_WRITE",
  FAILED: "FAILED",
  PARTIAL: "PARTIAL",
  UNCONFIRMED: "UNCONFIRMED"
});

const CONTRACT_CREDENTIAL_PATTERNS = Object.freeze([
  /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/i,
  /\bshpat_[a-fA-F0-9]{32,}\b/,
  /\bshpca_[a-fA-F0-9]{32,}\b/,
  /\bshpss_[a-fA-F0-9]{32,}\b/,
  /\bshpua_[a-fA-F0-9]{32,}\b/,
  /\bshprt_[a-fA-F0-9]{32,}\b/,
  /\bgh[pousr]_[A-Za-z0-9_]{36,}\b/,
  /\bsk-[A-Za-z0-9_-]{20,}\b/,
  /\bAIza[0-9A-Za-z_-]{35}\b/,
  /\bAKIA[0-9A-Z]{16,}\b/,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{20,}/i
]);

const ALLOWED_NATIVE_CHANGES_KEYS = Object.freeze(
  new Set([
    "title",
    "description",
    "seoTitle",
    "seoDescription",
    "shippingWeight",
    "imageAlts"
  ])
);

const FORBIDDEN_ISOLATION_OR_CHANNEL_KEYS = Object.freeze(
  new Set([
    "status",
    "productStatus",
    "handle",
    "productHandle",
    "published",
    "publishedAt",
    "publications",
    "publish",
    "unpublish",
    "templateSuffix",
    "collections",
    "collectionsToJoin",
    "collectionsToLeave",
    "redirectNewHandle",
    "inventory",
    "inventoryQuantity",
    "tracksInventory"
  ])
);

const NON_PRODUCT_SHOPIFY_GID_REGEX =
  /^gid:\/\/shopify\/(?!Product\/\d+$)[A-Za-z0-9_]+\/.+$/i;

function isPlainRecordObject(val) {
  if (val === null || typeof val !== "object" || Array.isArray(val)) {
    return false;
  }
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

export function isCloneFixtureRemnantDestination(destinationKey) {
  if (typeof destinationKey !== "string") return false;
  return BENCH_V2_CLONE_FIXTURE_REMNANT_DESTINATIONS.has(destinationKey.trim());
}

export function containsRecognizableCredentialPattern(rawValue) {
  if (rawValue === null || rawValue === undefined) return false;
  const text =
    typeof rawValue === "string"
      ? rawValue
      : (() => {
          try {
            return JSON.stringify(rawValue);
          } catch {
            return String(rawValue);
          }
        })();
  if (!text) return false;
  for (let i = 0; i < CONTRACT_CREDENTIAL_PATTERNS.length; i += 1) {
    if (CONTRACT_CREDENTIAL_PATTERNS[i].test(text)) {
      return true;
    }
  }
  return false;
}

export function canonicalizeSubmittedRepairKey(rawKey) {
  if (typeof rawKey !== "string") return "";
  const trimmed = rawKey.trim();
  if (!trimmed) return "";
  if (trimmed === "shopify_title") return "native_title";
  if (
    trimmed === "native_title" ||
    trimmed === "native_description" ||
    trimmed === "native_seo_title" ||
    trimmed === "native_seo_description" ||
    trimmed === "native_price" ||
    trimmed === "price" ||
    trimmed === "native_shipping_weight" ||
    trimmed === "native_image_alt" ||
    trimmed.startsWith("native_image_alts_")
  ) {
    return trimmed;
  }
  if (trimmed.includes(".")) {
    return trimmed;
  }
  return `custom.${trimmed}`;
}

function normalizeSubmittedNativeShippingWeightCandidate(nativeWeightVal) {
  if (typeof nativeWeightVal === "string") {
    return {
      ok: true,
      canonicalString: nativeWeightVal,
      error: null
    };
  }
  if (!isPlainRecordObject(nativeWeightVal)) {
    return {
      ok: false,
      canonicalString: JSON.stringify(nativeWeightVal),
      error: "nativeChanges.shippingWeight must be an OUNCES { value, unit: \"OUNCES\" } object or canonical decimal string."
    };
  }

  const rawUnit = typeof nativeWeightVal.unit === "string" ? nativeWeightVal.unit.trim() : "";
  if (rawUnit !== "OUNCES") {
    return {
      ok: false,
      canonicalString: JSON.stringify(nativeWeightVal),
      error: `nativeChanges.shippingWeight unit "${rawUnit || "missing"}" is unsupported; only exact "OUNCES" is permitted.`
    };
  }

  if (typeof nativeWeightVal.value === "number") {
    const serialized = serializeVerifiedInventoryShippingWeightOunces({
      value: nativeWeightVal.value,
      unit: "OUNCES"
    });
    if (!serialized.valid) {
      return {
        ok: false,
        canonicalString: JSON.stringify(nativeWeightVal),
        error: serialized.error
      };
    }
    return {
      ok: true,
      canonicalString: serialized.canonicalOuncesString,
      error: null
    };
  }

  if (typeof nativeWeightVal.value === "string") {
    const rawStr = nativeWeightVal.value;
    if (!CANONICAL_DECIMAL_NUMBER_REGEX.test(rawStr)) {
      return {
        ok: false,
        canonicalString: rawStr,
        error: `nativeChanges.shippingWeight.value ("${rawStr}") is not a canonical non-negative OUNCES decimal string.`
      };
    }
    const serialized = serializeVerifiedInventoryShippingWeightOunces({
      value: Number(rawStr),
      unit: "OUNCES"
    });
    if (!serialized.valid || serialized.canonicalOuncesString !== rawStr) {
      return {
        ok: false,
        canonicalString: rawStr,
        error:
          serialized.error ||
          `nativeChanges.shippingWeight.value ("${rawStr}") is not in canonical OUNCES decimal form.`
      };
    }
    return {
      ok: true,
      canonicalString: rawStr,
      error: null
    };
  }

  return {
    ok: false,
    canonicalString: JSON.stringify(nativeWeightVal),
    error: "nativeChanges.shippingWeight.value must be a finite non-negative number or canonical decimal string."
  };
}

/**
- Normalizes and inspects all destinations submitted across `repairPlan`,
- `nativeChanges`, and `legacyKeysToRemove` so neither fence checks nor
- server approval-precondition checks can be bypassed via `nativeChanges`.
 */
export function collectSubmittedRepairDestinations({
  repairPlan = null,
  nativeChanges = null,
  legacyKeysToRemove = null
} = {}) {
  const submittedValuesByDestination = {};
  const rawPlanKeysByDestination = {};
  const conflictingNativeEntries = {};
  const unsupportedNativeChangeKeys = [];
  const shippingWeightDestinations = [];
  const isolationOrChannelMutationKeys = [];
  const mediaAltDestinations = [];
  const normalizedDeleteDestinations = [];

  if (isPlainRecordObject(repairPlan)) {
    for (const [rawKey, rawVal] of Object.entries(repairPlan)) {
      const trimmedRawKey = typeof rawKey === "string" ? rawKey.trim() : "";
      if (!trimmedRawKey) continue;
      if (FORBIDDEN_ISOLATION_OR_CHANNEL_KEYS.has(trimmedRawKey)) {
        isolationOrChannelMutationKeys.push(trimmedRawKey);
      }
      const canonicalKey = canonicalizeSubmittedRepairKey(trimmedRawKey);
      if (!canonicalKey) continue;

      if (
        canonicalKey === "native_shipping_weight" ||
        canonicalKey === "custom.shipping_weight_oz"
      ) {
        shippingWeightDestinations.push(canonicalKey);
      }
      if (
        canonicalKey === "native_image_alt" ||
        canonicalKey.startsWith("native_image_alts_")
      ) {
        mediaAltDestinations.push(canonicalKey);
      }

      if (
        Object.prototype.hasOwnProperty.call(submittedValuesByDestination, canonicalKey) &&
        submittedValuesByDestination[canonicalKey] !== rawVal
      ) {
        conflictingNativeEntries[canonicalKey] =
          `Conflicting values submitted for "${canonicalKey}" across duplicate keys.`;
      } else {
        submittedValuesByDestination[canonicalKey] = rawVal;
        rawPlanKeysByDestination[canonicalKey] = trimmedRawKey;
      }
    }
  }

  if (isPlainRecordObject(nativeChanges)) {
    for (const [nativeKey, nativeVal] of Object.entries(nativeChanges)) {
      if (nativeVal === undefined) continue;
      if (!ALLOWED_NATIVE_CHANGES_KEYS.has(nativeKey)) {
        unsupportedNativeChangeKeys.push(nativeKey);
        if (FORBIDDEN_ISOLATION_OR_CHANNEL_KEYS.has(nativeKey)) {
          isolationOrChannelMutationKeys.push(nativeKey);
        }
        continue;
      }

      if (nativeKey === "shippingWeight" && nativeVal !== null) {
        shippingWeightDestinations.push("native_shipping_weight");
        const normWeight = normalizeSubmittedNativeShippingWeightCandidate(nativeVal);
        if (!normWeight.ok) {
          conflictingNativeEntries["native_shipping_weight"] = normWeight.error;
          if (
            !Object.prototype.hasOwnProperty.call(
              submittedValuesByDestination,
              "native_shipping_weight"
            )
          ) {
            submittedValuesByDestination["native_shipping_weight"] =
              normWeight.canonicalString;
          }
        } else if (
          Object.prototype.hasOwnProperty.call(
            submittedValuesByDestination,
            "native_shipping_weight"
          ) &&
          submittedValuesByDestination["native_shipping_weight"] !==
            normWeight.canonicalString
        ) {
          conflictingNativeEntries["native_shipping_weight"] =
            `Conflicting values submitted between repairPlan["${rawPlanKeysByDestination["native_shipping_weight"] || "native_shipping_weight"}"] ("${String(submittedValuesByDestination["native_shipping_weight"])}") and nativeChanges.shippingWeight ("${normWeight.canonicalString}").`;
        } else {
          submittedValuesByDestination["native_shipping_weight"] =
            normWeight.canonicalString;
        }
        continue;
      }

      if (nativeKey === "imageAlts" && nativeVal !== null) {
        if (!Array.isArray(nativeVal)) {
          conflictingNativeEntries["native_image_alt"] =
            "nativeChanges.imageAlts must be an array when provided.";
          mediaAltDestinations.push("native_image_alt");
          if (
            !Object.prototype.hasOwnProperty.call(
              submittedValuesByDestination,
              "native_image_alt"
            )
          ) {
            submittedValuesByDestination["native_image_alt"] = JSON.stringify(nativeVal);
          }
          continue;
        }

        if (nativeVal.length > 0) {
          const hasCollectionKeyInPlan = Object.prototype.hasOwnProperty.call(
            submittedValuesByDestination,
            "native_image_alt"
          );

          if (hasCollectionKeyInPlan) {
            mediaAltDestinations.push("native_image_alt");
            let canonicalFromNativeChanges = null;
            let shapeValid = true;
            const normalizedItems = [];
            for (let i = 0; i < nativeVal.length; i += 1) {
              const imgItem = nativeVal[i];
              if (
                !isPlainRecordObject(imgItem) ||
                typeof imgItem.imageId !== "string" ||
                typeof imgItem.altText !== "string"
              ) {
                shapeValid = false;
                break;
              }
              normalizedItems.push({
                imageId: imgItem.imageId,
                altText: imgItem.altText
              });
            }
            if (shapeValid) {
              canonicalFromNativeChanges = JSON.stringify(normalizedItems);
            }
            if (
              !shapeValid ||
              submittedValuesByDestination["native_image_alt"] !==
                canonicalFromNativeChanges
            ) {
              conflictingNativeEntries["native_image_alt"] =
                'Conflicting or malformed values submitted between repairPlan["native_image_alt"] and nativeChanges.imageAlts.';
            }
          } else {
            for (let i = 0; i < nativeVal.length; i += 1) {
              const imgItem = nativeVal[i];
              const imgId =
                imgItem && typeof imgItem.imageId === "string"
                  ? imgItem.imageId.trim()
                  : `index_${i}`;
              const mediaKey = `native_image_alts_${imgId}`;
              mediaAltDestinations.push(mediaKey);
              submittedValuesByDestination[mediaKey] =
                imgItem && typeof imgItem.altText === "string" ? imgItem.altText : "";
            }
          }
        }
        continue;
      }

      const mappedNativeDest =
        nativeKey === "title"
          ? "native_title"
          : nativeKey === "description"
            ? "native_description"
            : nativeKey === "seoTitle"
              ? "native_seo_title"
              : nativeKey === "seoDescription"
                ? "native_seo_description"
                : null;

      if (mappedNativeDest && nativeVal !== null) {
        if (
          Object.prototype.hasOwnProperty.call(
            submittedValuesByDestination,
            mappedNativeDest
          ) &&
          submittedValuesByDestination[mappedNativeDest] !== nativeVal
        ) {
          conflictingNativeEntries[mappedNativeDest] =
            `Conflicting values submitted between repairPlan["${rawPlanKeysByDestination[mappedNativeDest] || mappedNativeDest}"] and nativeChanges.${nativeKey}.`;
        } else {
          submittedValuesByDestination[mappedNativeDest] = nativeVal;
        }
      }
    }
  }

  if (Array.isArray(legacyKeysToRemove)) {
    for (let i = 0; i < legacyKeysToRemove.length; i += 1) {
      const rawDelKey = legacyKeysToRemove[i];
      if (typeof rawDelKey !== "string" || !rawDelKey.trim()) continue;
      const canonDel = canonicalizeSubmittedRepairKey(rawDelKey);
      if (canonDel && !normalizedDeleteDestinations.includes(canonDel)) {
        normalizedDeleteDestinations.push(canonDel);
      }
    }
  }

  return Object.freeze({
    submittedValuesByDestination,
    submittedDestinations: Object.freeze(Object.keys(submittedValuesByDestination)),
    rawPlanKeysByDestination,
    conflictingNativeEntries,
    unsupportedNativeChangeKeys: Object.freeze(unsupportedNativeChangeKeys),
    shippingWeightDestinations: Object.freeze(
      Array.from(new Set(shippingWeightDestinations))
    ),
    isolationOrChannelMutationKeys: Object.freeze(
      Array.from(new Set(isolationOrChannelMutationKeys))
    ),
    mediaAltDestinations: Object.freeze(Array.from(new Set(mediaAltDestinations))),
    normalizedDeleteDestinations: Object.freeze(normalizedDeleteDestinations)
  });
}

/**
- Parses `testExecutionContext` and `executionMode` fail-closed.
- - Omitted / false `testExecutionContext` returns `isTestContextActive: false`
-   so ordinary Bench2 catalog operations remain completely unrestricted.
- - Any non-empty malformed `testExecutionContext`, unrecognized `executionMode`,
-   or supplied non-boolean `allowClonePolicyHeldFields` returns `contextValid: false`
-   (and `isTestContextActive: true` when test input was supplied) so callers fail closed
-   instead of falling through unfenced or silently unlocking policy-held fields.
 */
export function parseTestExecutionContext(
  rawTestExecutionContext,
  rawExecutionMode = null
) {
  let executionMode = BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE;
  if (rawExecutionMode !== null && rawExecutionMode !== undefined) {
    const trimmedMode = String(rawExecutionMode).trim();
    if (trimmedMode !== "") {
      if (
        trimmedMode === BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE ||
        trimmedMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT
      ) {
        executionMode = trimmedMode;
      } else {
        return Object.freeze({
          isTestContextActive: Boolean(
            rawTestExecutionContext !== null &&
              rawTestExecutionContext !== undefined &&
              rawTestExecutionContext !== false &&
              String(rawTestExecutionContext).trim() !== "" &&
              String(rawTestExecutionContext).trim().toLowerCase() !== "false"
          ),
          contextValid: false,
          executionMode: trimmedMode,
          errorCode: "invalid_execution_mode",
          errorMessage: `Unsupported executionMode "${trimmedMode}". Expected "${BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE}" or "${BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT}".`,
          context: null
        });
      }
    }
  }

  if (
    rawTestExecutionContext === undefined ||
    rawTestExecutionContext === null ||
    rawTestExecutionContext === false
  ) {
    return Object.freeze({
      isTestContextActive: false,
      contextValid: true,
      executionMode,
      errorCode: null,
      errorMessage: null,
      context: null
    });
  }

  if (typeof rawTestExecutionContext === "string") {
    const trimmed = rawTestExecutionContext.trim();
    if (trimmed === "" || trimmed.toLowerCase() === "false") {
      return Object.freeze({
        isTestContextActive: false,
        contextValid: true,
        executionMode,
        errorCode: null,
        errorMessage: null,
        context: null
      });
    }
    if (trimmed.toLowerCase() === "true") {
      return Object.freeze({
        isTestContextActive: true,
        contextValid: true,
        executionMode,
        errorCode: null,
        errorMessage: null,
        context: Object.freeze({
          enabled: true,
          mode: "clone_stage_test",
          allowedProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
          allowedDestinations: null,
          allowCloneTitleUpdate: false,
          allowClonePolicyHeldFields: false,
          allowExplicitFixtureRemnantRemoval: false,
          approvedFixtureRemnantRemovals: Object.freeze([]),
          jobId: null
        })
      });
    }
    try {
      const parsed = JSON.parse(trimmed);
      return parseTestExecutionContext(parsed, executionMode);
    } catch (err) {
      return Object.freeze({
        isTestContextActive: true,
        contextValid: false,
        executionMode,
        errorCode: "malformed_test_execution_context",
        errorMessage: `Malformed testExecutionContext JSON: ${err.message}`,
        context: null
      });
    }
  }

  if (rawTestExecutionContext === true) {
    return Object.freeze({
      isTestContextActive: true,
      contextValid: true,
      executionMode,
      errorCode: null,
      errorMessage: null,
      context: Object.freeze({
        enabled: true,
        mode: "clone_stage_test",
        allowedProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
        allowedDestinations: null,
        allowCloneTitleUpdate: false,
        allowClonePolicyHeldFields: false,
        allowExplicitFixtureRemnantRemoval: false,
        approvedFixtureRemnantRemovals: Object.freeze([]),
        jobId: null
      })
    });
  }

  if (!isPlainRecordObject(rawTestExecutionContext)) {
    return Object.freeze({
      isTestContextActive: true,
      contextValid: false,
      executionMode,
      errorCode: "invalid_test_execution_context_type",
      errorMessage: "testExecutionContext must be a plain JSON object or boolean.",
      context: null
    });
  }

  if (containsRecognizableCredentialPattern(rawTestExecutionContext)) {
    return Object.freeze({
      isTestContextActive: true,
      contextValid: false,
      executionMode,
      errorCode: "credential_material_forbidden",
      errorMessage: "testExecutionContext contains recognizable credential material.",
      context: null
    });
  }

  if (
    rawTestExecutionContext.executionMode !== undefined &&
    rawTestExecutionContext.executionMode !== null &&
    String(rawTestExecutionContext.executionMode).trim() !== ""
  ) {
    const nestedMode = String(rawTestExecutionContext.executionMode).trim();
    if (
      nestedMode !== BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE &&
      nestedMode !== BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT
    ) {
      return Object.freeze({
        isTestContextActive: true,
        contextValid: false,
        executionMode: nestedMode,
        errorCode: "invalid_execution_mode",
        errorMessage: `Unsupported testExecutionContext.executionMode "${nestedMode}".`,
        context: null
      });
    }
    if (
      rawExecutionMode !== null &&
      rawExecutionMode !== undefined &&
      String(rawExecutionMode).trim() !== "" &&
      String(rawExecutionMode).trim() !== nestedMode
    ) {
      return Object.freeze({
        isTestContextActive: true,
        contextValid: false,
        executionMode,
        errorCode: "conflicting_execution_mode",
        errorMessage:
          "Top-level executionMode conflicts with testExecutionContext.executionMode.",
        context: null
      });
    }
    executionMode = nestedMode;
  }

  // Validate explicit boolean `allowClonePolicyHeldFields` BEFORE `enabled === false`
  // so malformed non-boolean values never slip past validation.
  let allowClonePolicyHeldFields = false;
  if (
    Object.prototype.hasOwnProperty.call(
      rawTestExecutionContext,
      BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD
    ) &&
    rawTestExecutionContext[BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD] !== undefined
  ) {
    const rawPolicyFlag =
      rawTestExecutionContext[BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD];
    if (typeof rawPolicyFlag !== "boolean") {
      return Object.freeze({
        isTestContextActive: true,
        contextValid: false,
        executionMode,
        errorCode: "invalid_clone_policy_held_fields_flag",
        errorMessage:
          "testExecutionContext.allowClonePolicyHeldFields must be an explicit boolean (true or false) when provided.",
        context: null
      });
    }
    allowClonePolicyHeldFields = rawPolicyFlag;
  }

  if (rawTestExecutionContext.enabled === false) {
    return Object.freeze({
      isTestContextActive: false,
      contextValid: true,
      executionMode,
      errorCode: null,
      errorMessage: null,
      context: null
    });
  }

  const requestedAllowedProductId =
    typeof rawTestExecutionContext.allowedProductId === "string" &&
    rawTestExecutionContext.allowedProductId.trim() !== ""
      ? rawTestExecutionContext.allowedProductId.trim()
      : BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID;

  if (requestedAllowedProductId !== BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID) {
    return Object.freeze({
      isTestContextActive: true,
      contextValid: false,
      executionMode,
      errorCode: "unauthorized_test_allowlist_override",
      errorMessage: `testExecutionContext.allowedProductId ("${requestedAllowedProductId}") cannot override the authorized Stage Test clone (${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}).`,
      context: null
    });
  }

  let allowedDestinations = null;
  if (rawTestExecutionContext.allowedDestinations !== undefined && rawTestExecutionContext.allowedDestinations !== null) {
    if (!Array.isArray(rawTestExecutionContext.allowedDestinations) || rawTestExecutionContext.allowedDestinations.length === 0) {
      return Object.freeze({
        isTestContextActive: true,
        contextValid: false,
        executionMode,
        errorCode: "invalid_test_allowed_destinations",
        errorMessage:
          "testExecutionContext.allowedDestinations must be a non-empty array of canonical destination keys when provided.",
        context: null
      });
    }
    const cleanAllowed = [];
    for (let i = 0; i < rawTestExecutionContext.allowedDestinations.length; i += 1) {
      const item = rawTestExecutionContext.allowedDestinations[i];
      if (typeof item !== "string" || !item.trim()) {
        return Object.freeze({
          isTestContextActive: true,
          contextValid: false,
          executionMode,
          errorCode: "invalid_test_allowed_destinations",
          errorMessage:
            "Every entry in testExecutionContext.allowedDestinations must be a non-empty string.",
          context: null
        });
      }
      const canon = canonicalizeSubmittedRepairKey(item);
      if (!cleanAllowed.includes(canon)) {
        cleanAllowed.push(canon);
      }
    }
    allowedDestinations = Object.freeze(cleanAllowed);
  }

  const approvedFixtureRemnantRemovals = Array.isArray(
    rawTestExecutionContext.approvedFixtureRemnantRemovals
  )
    ? Object.freeze(
        rawTestExecutionContext.approvedFixtureRemnantRemovals
          .filter((k) => typeof k === "string" && k.trim() !== "")
          .map((k) => canonicalizeSubmittedRepairKey(k))
      )
    : Object.freeze([]);

  return Object.freeze({
    isTestContextActive: true,
    contextValid: true,
    executionMode,
    errorCode: null,
    errorMessage: null,
    context: Object.freeze({
      enabled: true,
      mode:
        typeof rawTestExecutionContext.mode === "string" &&
        rawTestExecutionContext.mode.trim() !== ""
          ? rawTestExecutionContext.mode.trim()
          : "clone_stage_test",
      allowedProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
      allowedDestinations,
      allowCloneTitleUpdate: rawTestExecutionContext.allowCloneTitleUpdate === true,
      allowClonePolicyHeldFields,
      allowExplicitFixtureRemnantRemoval:
        rawTestExecutionContext.allowExplicitFixtureRemnantRemoval === true,
      approvedFixtureRemnantRemovals,
      jobId:
        typeof rawTestExecutionContext.jobId === "string" &&
        rawTestExecutionContext.jobId.trim() !== ""
          ? rawTestExecutionContext.jobId.trim().slice(0, 120)
          : null
    })
  });
}

function resolveComparableProductGidCandidate(rawId) {
  if (typeof rawId !== "string") return "";
  const trimmed = rawId.trim();
  if (!trimmed) return "";
  if (isExactProductGid(trimmed)) return trimmed;
  if (/^\d+$/.test(trimmed)) return `gid://shopify/Product/${trimmed}`;
  return trimmed;
}

function hasRequiredCloneTestTitleMarkers(candidateTitle) {
  if (typeof candidateTitle !== "string") return false;
  const trimmed = candidateTitle.trim();
  if (!trimmed) return false;
  return (
    /\btest\b/i.test(trimmed) &&
    /not\s+for\s+sale/i.test(trimmed) &&
    /\[stage\s+test\]/i.test(trimmed)
  );
}

/**
- Pure context-scoped protective fence around the Stage Test clone
- (`gid://shopify/Product/15455045550331`).
 *
- - Inactive when `testExecutionContext` is omitted/false, preserving normal
-   merchant Bench2 writes on Canyon Red (`9226849616123`) and all catalog products.
- - Unlocks the 10 authorized policy-held destinations ONLY when target is exact
-   `gid://shopify/Product/15455045550331` AND `allowClonePolicyHeldFields === true`.
- - Actual write execution (`executionMode === "execute_write"`) on `native_image_alt`
-   or `native_image_alts_*` fails closed UNLESS `serverVerifiedCloneMediaIsolation === true`
-   is supplied from actual server-side clone/source media isolation verification
-   (never from a client payload field).
 */
export function evaluateBoundedCloneTestFence({
  rawTestExecutionContext = null,
  rawExecutionMode = null,
  intent = "executeRepairPlan",
  isBenchV2OptIn = false,
  targetOwnerType = "PRODUCT",
  rawPieceId = null,
  resolvedProductGid = null,
  productLookupComplete = false,
  resolvedServerProductId = null,
  liveProductStatus = null,
  repairPlan = null,
  nativeChanges = null,
  legacyKeysToRemove = null,
  rawApprovalPreconditions = null,
  requireLiveServerProductRead = true,
  serverVerifiedCloneMediaIsolation = false
} = {}) {
  const parsed = parseTestExecutionContext(rawTestExecutionContext, rawExecutionMode);
  const isNoWritePreflight =
    parsed.executionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT;

  const candidateTarget =
    typeof rawPieceId === "string" && rawPieceId.trim() !== ""
      ? rawPieceId.trim()
      : typeof resolvedProductGid === "string" && resolvedProductGid.trim() !== ""
        ? resolvedProductGid.trim()
        : "";
  const comparableProductGid = resolveComparableProductGidCandidate(candidateTarget);

  if (!parsed.isTestContextActive) {
    if (!parsed.contextValid) {
      return Object.freeze({
        isTestContextActive: false,
        executionMode: parsed.executionMode,
        isNoWritePreflight: false,
        allowClonePolicyHeldFields: false,
        allowed: false,
        status: "INVALID_EXECUTION_MODE",
        code: parsed.errorCode,
        reason: parsed.errorMessage,
        targetProductId: isExactProductGid(comparableProductGid)
          ? comparableProductGid
          : null,
        allowlistedCloneProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
        protectedSourceProductId: BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
        requireApprovalPreconditions: false,
        violations: Object.freeze([
          Object.freeze({ code: parsed.errorCode, message: parsed.errorMessage })
        ])
      });
    }

    return Object.freeze({
      isTestContextActive: false,
      executionMode: parsed.executionMode,
      isNoWritePreflight,
      allowClonePolicyHeldFields: false,
      allowed: true,
      status: isNoWritePreflight
        ? "ORDINARY_NO_WRITE_PREFLIGHT"
        : "ORDINARY_BENCH_CONTEXT",
      code: null,
      reason: null,
      targetProductId: isExactProductGid(comparableProductGid)
        ? comparableProductGid
        : null,
      allowlistedCloneProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
      protectedSourceProductId: BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
      requireApprovalPreconditions: false,
      violations: Object.freeze([])
    });
  }

  const violations = [];
  const pushViolation = (code, message) => {
    violations.push(Object.freeze({ code, message }));
  };

  if (!parsed.contextValid || !parsed.context) {
    pushViolation(
      parsed.errorCode || "invalid_test_execution_context",
      parsed.errorMessage || "Invalid testExecutionContext payload."
    );
    return Object.freeze({
      isTestContextActive: true,
      executionMode: parsed.executionMode,
      isNoWritePreflight,
      allowClonePolicyHeldFields: false,
      allowed: false,
      status: "FENCE_REJECTED",
      code: violations[0].code,
      reason: violations[0].message,
      targetProductId: null,
      allowlistedCloneProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
      protectedSourceProductId: BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
      requireApprovalPreconditions: true,
      violations: Object.freeze(violations)
    });
  }

  const testCtx = parsed.context;

  // 1. Reject credentials anywhere in submitted payloads
  if (
    containsRecognizableCredentialPattern(repairPlan) ||
    containsRecognizableCredentialPattern(nativeChanges) ||
    containsRecognizableCredentialPattern(rawApprovalPreconditions)
  ) {
    pushViolation(
      "credential_material_forbidden",
      "Blocked by Clone Test Fence: submitted payload contains recognizable credential or secret material."
    );
  }

  // 2. Reject non-repair or paid-provider / asset-mutation intents under a test label
  if (intent !== "executeRepairPlan") {
    pushViolation(
      "test_intent_forbidden",
      `Blocked by Clone Test Fence: intent "${String(intent ?? "")}" is not permitted in bounded clone test context (only "executeRepairPlan" is allowed; paid AI/provider runs, publishing, and theme/page mutations are forbidden).`
    );
  }

  if (isBenchV2OptIn !== true) {
    pushViolation(
      "bench_v2_opt_in_required_for_test",
      'Blocked by Clone Test Fence: bounded clone test execution requires explicit Bench V2 contract opt-in (benchV2OptIn="true").'
    );
  }

  // 3. Reject non-product owners, linked live pages, collections, themes, or channel paths
  const normalizedOwnerType =
    typeof targetOwnerType === "string" && targetOwnerType.trim() !== ""
      ? targetOwnerType.trim().toUpperCase()
      : "PRODUCT";

  const isLinkedLivePathTarget =
    candidateTarget.startsWith("/") ||
    BENCH_V2_CLONE_LINKED_LIVE_PATHS.includes(candidateTarget);

  if (
    normalizedOwnerType !== "PRODUCT" ||
    isLinkedLivePathTarget ||
    NON_PRODUCT_SHOPIFY_GID_REGEX.test(candidateTarget)
  ) {
    pushViolation(
      "non_product_or_shared_resource_forbidden",
      `Blocked by Clone Test Fence: target "${candidateTarget || normalizedOwnerType}" is outside product test scope. Linked live story/origin pages, collections, themes, and channel settings are read-only context and never writable test objects.`
    );
  } else if (comparableProductGid === BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID) {
    // 4. Explicitly reject the protected original Canyon Red sale product
    pushViolation(
      "protected_original_sale_product_rejected",
      `Blocked by Clone Test Fence: target "${BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID}" is the protected original Canyon Red sale product and cannot be modified in test execution context.`
    );
  } else if (!isExactProductGid(candidateTarget)) {
    pushViolation(
      "invalid_test_target_gid_format",
      `Blocked by Clone Test Fence: exact Shopify Product GID "${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}" is required (received "${candidateTarget || "empty"}").`
    );
  } else if (candidateTarget !== BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID) {
    pushViolation(
      "target_outside_clone_allowlist",
      `Blocked by Clone Test Fence: target product "${candidateTarget}" is not in the clone test allowlist (only "${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}" is permitted).`
    );
  }

  // 5. Verify live server lookup & Draft isolation status when live read is required or supplied
  if (
    candidateTarget === BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID &&
    requireLiveServerProductRead === true
  ) {
    if (
      productLookupComplete !== true ||
      resolvedServerProductId !== BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID
    ) {
      pushViolation(
        "clone_server_lookup_incomplete",
        `Blocked by Clone Test Fence: live Shopify lookup for "${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}" did not complete cleanly; refusing to stage writes.`
      );
    } else if (typeof liveProductStatus !== "string" || liveProductStatus.trim() === "") {
      pushViolation(
        "clone_draft_status_unverified",
        `Blocked by Clone Test Fence: live Shopify status for "${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}" was not read; Draft status isolation must be verified before writing.`
      );
    } else if (liveProductStatus.trim().toUpperCase() !== "DRAFT") {
      pushViolation(
        "clone_not_in_draft_status",
        `Blocked by Clone Test Fence: test product "${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}" has live status "${liveProductStatus}" instead of required "DRAFT" isolation.`
      );
    }
  } else if (
    typeof liveProductStatus === "string" &&
    liveProductStatus.trim() !== "" &&
    liveProductStatus.trim().toUpperCase() !== "DRAFT"
  ) {
    pushViolation(
      "clone_not_in_draft_status",
      `Blocked by Clone Test Fence: test product has status "${liveProductStatus}" instead of required "DRAFT" isolation.`
    );
  }

  // Effective clone policy-held exception context: active ONLY when exact target GID
  // is `gid://shopify/Product/15455045550331` AND `testCtx.allowClonePolicyHeldFields === true`.
  const effectivePolicyContext =
    normalizedOwnerType === "PRODUCT" &&
    candidateTarget === BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID &&
    testCtx.allowClonePolicyHeldFields === true
      ? buildContractPolicyContext(candidateTarget, null, true)
      : null;

  // 6. Inspect submitted repairPlan, nativeChanges, and deletions
  const collected = collectSubmittedRepairDestinations({
    repairPlan,
    nativeChanges,
    legacyKeysToRemove
  });

  if (
    collected.unsupportedNativeChangeKeys.length > 0 ||
    collected.isolationOrChannelMutationKeys.length > 0
  ) {
    const badKeys = Array.from(
      new Set([
        ...collected.unsupportedNativeChangeKeys,
        ...collected.isolationOrChannelMutationKeys
      ])
    );
    pushViolation(
      "clone_isolation_or_publication_mutation_forbidden",
      `Blocked by Clone Test Fence: handle, status, publication, template, collection, or unsupported native keys [${badKeys.join(", ")}] cannot be modified in test context.`
    );
  }

  for (const [conflictDest, conflictMsg] of Object.entries(
    collected.conflictingNativeEntries
  )) {
    pushViolation("conflicting_native_submission", `[${conflictDest}] ${conflictMsg}`);
  }

  if (collected.shippingWeightDestinations.length > 0 && !effectivePolicyContext) {
    pushViolation(
      "clone_shipping_weight_write_forbidden",
      `Blocked by Clone Test Fence: shipping weight destinations [${collected.shippingWeightDestinations.join(", ")}] are task-restricted read-only unless allowClonePolicyHeldFields=true is explicitly enabled on ${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}.`
    );
  }

  if (collected.mediaAltDestinations.length > 0) {
    if (!effectivePolicyContext) {
      pushViolation(
        "clone_media_alt_batch_hold",
        `Blocked by Clone Test Fence: per-image media alt writes [${collected.mediaAltDestinations.join(", ")}] are held outside Batch 1 writable clone scope unless allowClonePolicyHeldFields=true is explicitly enabled on ${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}.`
      );
    } else {
      const legacyPerImageSubkeys = collected.mediaAltDestinations.filter((k) =>
        k.startsWith("native_image_alts_")
      );
      if (legacyPerImageSubkeys.length > 0) {
        pushViolation(
          "clone_media_alt_requires_collection_contract",
          `Blocked by Clone Test Fence: direct per-image keys [${legacyPerImageSubkeys.join(", ")}] are forbidden; submit canonical collection destination "native_image_alt" with precondition-bound verification.`
        );
      }
      if (!isNoWritePreflight && serverVerifiedCloneMediaIsolation !== true) {
        pushViolation(
          "clone_media_alt_isolation_unverified",
          `Blocked by Clone Test Fence: actual write execution on [${collected.mediaAltDestinations.join(", ")}] is fail-closed because server-side clone/source MediaImage isolation from ${BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID} is not verified.`
        );
      }
    }
  }

  // 7. Protect clone's "[Stage Test]" / "Not for Sale" title identity
  if (
    Object.prototype.hasOwnProperty.call(
      collected.submittedValuesByDestination,
      "native_title"
    )
  ) {
    const proposedTitle = collected.submittedValuesByDestination["native_title"];
    if (!testCtx.allowCloneTitleUpdate) {
      pushViolation(
        "clone_test_title_identity_protected",
        'Blocked by Clone Test Fence: native_title on "TEST — Bench2 Harness — Not for Sale [Stage Test]" is protected unless allowCloneTitleUpdate=true is explicitly authorized.'
      );
    } else if (!hasRequiredCloneTestTitleMarkers(proposedTitle)) {
      pushViolation(
        "clone_test_title_markers_missing",
        'Blocked by Clone Test Fence: proposed native_title must preserve "TEST", "Not for Sale", and "[Stage Test]" harness markers and may never copy a live sale title.'
      );
    }
  }

  // 8. Protect against deletions & unapproved fixture-remnant removal
  if (collected.normalizedDeleteDestinations.length > 0) {
    if (!testCtx.allowExplicitFixtureRemnantRemoval) {
      pushViolation(
        "clone_deletion_forbidden",
        `Blocked by Clone Test Fence: metafield deletions [${collected.normalizedDeleteDestinations.join(", ")}] are forbidden without explicit owner removal authorization.`
      );
    } else {
      const approvedSet = new Set(testCtx.approvedFixtureRemnantRemovals);
      const unauthorizedDeletes = collected.normalizedDeleteDestinations.filter(
        (dKey) =>
          !BENCH_V2_CLONE_FIXTURE_REMNANT_DESTINATIONS.has(dKey) ||
          !approvedSet.has(dKey)
      );
      if (unauthorizedDeletes.length > 0) {
        pushViolation(
          "unapproved_fixture_remnant_deletion_forbidden",
          `Blocked by Clone Test Fence: deletion of [${unauthorizedDeletes.join(", ")}] is outside the explicitly approved 5-field fixture-remnant removal list.`
        );
      }
    }
  }

  // 9. Enforce effective writable contract membership and optional per-job destination allowlist
  const scopedDestSet = Array.isArray(testCtx.allowedDestinations)
    ? new Set(testCtx.allowedDestinations)
    : null;

  for (let i = 0; i < collected.submittedDestinations.length; i += 1) {
    const destKey = collected.submittedDestinations[i];
    if (
      !effectivePolicyContext &&
      (destKey === "native_shipping_weight" ||
        destKey === "custom.shipping_weight_oz" ||
        destKey === "native_image_alt" ||
        destKey.startsWith("native_image_alts_"))
    ) {
      continue;
    }
    if (destKey.startsWith("native_image_alts_")) {
      continue;
    }

    const contract = effectivePolicyContext
      ? resolveEffectiveFieldContract(destKey, effectivePolicyContext)
      : getFieldContractByDestination(destKey);

    if (
      !contract ||
      !isEffectiveContractWritableInContext(contract, effectivePolicyContext)
    ) {
      pushViolation(
        "destination_not_writable_in_clone_contract",
        `Blocked by Clone Test Fence: destination "${destKey}" is not an eligible writable Bench V2 contract field in this execution context.`
      );
      continue;
    }

    if (scopedDestSet && !scopedDestSet.has(destKey)) {
      pushViolation(
        "destination_outside_scoped_job_allowlist",
        `Blocked by Clone Test Fence: destination "${destKey}" is outside testExecutionContext.allowedDestinations.`
      );
    }
  }

  // 10. Require non-empty approvalPreconditions whenever test destinations are submitted
  const hasAnySubmittedWrite =
    collected.submittedDestinations.length > 0 ||
    collected.normalizedDeleteDestinations.length > 0;
  const hasSuppliedPreconditions =
    rawApprovalPreconditions !== undefined &&
    rawApprovalPreconditions !== null &&
    !(
      typeof rawApprovalPreconditions === "string" &&
      rawApprovalPreconditions.trim() === ""
    );

  if (hasAnySubmittedWrite && collected.submittedDestinations.length > 0 && !hasSuppliedPreconditions) {
    pushViolation(
      "missing_required_approval_preconditions",
      "Blocked by Clone Test Fence: precondition-bound approval records (approvalPreconditions) are required for every submitted destination in test context."
    );
  }

  const allowed = violations.length === 0;
  return Object.freeze({
    isTestContextActive: true,
    executionMode: parsed.executionMode,
    isNoWritePreflight,
    allowClonePolicyHeldFields: Boolean(effectivePolicyContext),
    allowed,
    status: allowed
      ? isNoWritePreflight
        ? "FENCE_PASSED_NO_WRITE_PREFLIGHT"
        : "FENCE_PASSED"
      : "FENCE_REJECTED",
    code: allowed ? null : violations[0].code,
    reason: allowed ? null : violations[0].message,
    jobId: testCtx.jobId,
    targetProductId:
      candidateTarget === BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID
        ? BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID
        : null,
    allowlistedCloneProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
    protectedSourceProductId: BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
    requireApprovalPreconditions: true,
    submittedDestinations: collected.submittedDestinations,
    normalizedDeleteDestinations: collected.normalizedDeleteDestinations,
    violations: Object.freeze(violations)
  });
}

/**
- Builds the serializable `approvalPreconditions` map from verified client
- `approvalsMapForProduct` records for every destination in `submittedValuesByDestination`.
 */
export function buildApprovalPreconditionsPayload({
  productId,
  submittedValuesByDestination = {},
  approvalsMapForProduct = {}
} = {}) {
  if (
    !isExactProductGid(productId) ||
    !isPlainRecordObject(submittedValuesByDestination) ||
    !isPlainRecordObject(approvalsMapForProduct)
  ) {
    return Object.freeze({});
  }

  const payload = {};
  for (const [rawDestKey, submittedVal] of Object.entries(
    submittedValuesByDestination
  )) {
    const destKey = canonicalizeSubmittedRepairKey(rawDestKey);
    const approvalRec = approvalsMapForProduct[destKey];
    if (!approvalRec || typeof approvalRec !== "object") continue;

    payload[destKey] = Object.freeze({
      kind: "exact_value_approval",
      productId: approvalRec.productId,
      destinationKey: approvalRec.destinationKey || destKey,
      owner: approvalRec.owner || null,
      variantId: approvalRec.variantId || null,
      approvedValue:
        typeof submittedVal === "string"
          ? submittedVal
          : approvalRec.approvedValue,
      verifiedType: approvalRec.verifiedType || null,
      baselineSignature: approvalRec.baselineSignature || null,
      restrictedMetaobjectDefinitionId:
        approvalRec.restrictedMetaobjectDefinitionId || null,
      productCategoryId: approvalRec.productCategoryId || null,
      categoryEligibilityStatus: approvalRec.categoryEligibilityStatus || null,
      allowExplicitReferenceListReplacement: Boolean(
        approvalRec.allowExplicitReferenceListReplacement
      ),
      removedStoredReferenceGids: Array.isArray(
        approvalRec.removedStoredReferenceGids
      )
        ? Object.freeze([...approvalRec.removedStoredReferenceGids])
        : Object.freeze([]),
      aiHardwareBasisSignature: approvalRec.aiHardwareBasisSignature || null,
      ...(approvalRec.clonePolicyExceptionRequired === true
        ? { clonePolicyExceptionRequired: true }
        : {}),
      approvedAt: approvalRec.approvedAt || null
    });
  }

  return Object.freeze(payload);
}

/**
- Assembles a canonical baseline snapshot object on the server matching the
- exact property and null-vs-empty-string semantics of `loadSingleProductBaselineSnapshot`
- so `buildBaselineObservation` produces byte-identical `obs.signature` strings
- across PRODUCT `custom.*`, `shopify.*`, `native_*`, PRODUCTVARIANT, INVENTORYITEM
- (`native_shipping_weight`), and MEDIAIMAGE (`native_image_alt`) targets.
 */
export function buildServerBaselineSnapshotForPreconditions({
  productId,
  productLookupComplete = false,
  hasNativeTitleBaseline = false,
  rawNativeTitle = undefined,
  hasNativeBodyBaseline = false,
  rawNativeDescriptionHtml = undefined,
  hasNativeSeoTitleBaseline = false,
  rawNativeSeoTitle = undefined,
  hasNativeSeoDescriptionBaseline = false,
  rawNativeSeoDescription = undefined,
  productCategory = null,
  productCategoryReadComplete = false,
  hasMetafieldsBaseline = false,
  currentMetafields = null,
  currentMetafieldTypes = {},
  defsReadComplete = false,
  defs = null,
  defReadErrors = [],
  defConstraintErrorsByDestination = {},
  categoryEligibilityByDestination = {},
  variantsEnumerationComplete = false,
  variantCount = null,
  variantTargetStatus = "unknown",
  verifiedSingleVariantGid = null,
  rawPrimaryVariantPrice = undefined,
  hasPrimaryVariantInventoryItemBaseline = undefined,
  rawPrimaryVariantShippingWeight = undefined,
  mediaEnumerationComplete = undefined,
  mediaEdges = undefined,
  variantMetafieldsReadComplete = false,
  variantMetafieldsReadError = null,
  currentVariantMetafields = null,
  currentVariantMetafieldTypes = {},
  variantDefsReadComplete = false,
  variantDefs = null,
  variantDefReadErrors = [],
  variantConstraintErrorsByDestination = {}
} = {}) {
  const coreUnverifiedNativeFields = [];
  if (!hasNativeTitleBaseline) coreUnverifiedNativeFields.push("productTitle");
  if (!hasNativeBodyBaseline) coreUnverifiedNativeFields.push("descriptionHtml");
  if (!(hasNativeSeoTitleBaseline && hasNativeSeoDescriptionBaseline)) {
    coreUnverifiedNativeFields.push("seo");
  }
  if (!variantsEnumerationComplete) {
    coreUnverifiedNativeFields.push("variants");
  } else if (variantCount === 1) {
    if (!isExactProductVariantGid(verifiedSingleVariantGid)) {
      coreUnverifiedNativeFields.push("variants");
    }
    if (typeof rawPrimaryVariantPrice !== "string") {
      coreUnverifiedNativeFields.push("price");
    }
  }

  const unverifiedNativeFields = [...coreUnverifiedNativeFields];

  if (hasPrimaryVariantInventoryItemBaseline === false) {
    unverifiedNativeFields.push("shippingWeight");
  }

  const resolvedMediaCompleteFlag =
    typeof mediaEnumerationComplete === "boolean"
      ? mediaEnumerationComplete
      : undefined;
  const hasExplicitMediaEdges = Array.isArray(mediaEdges);
  if (
    resolvedMediaCompleteFlag === false ||
    (hasExplicitMediaEdges && resolvedMediaCompleteFlag !== true)
  ) {
    unverifiedNativeFields.push("media");
  }

  // Core native completeness reflects verified product/title/description/SEO/
  // variant/price baseline evidence without letting unrelated shippingWeight or
  // media flags poison ordinary-product native_price preconditions. Destination-
  // specific `unverifiedNativeFields` ("shippingWeight", "media") and
  // `mediaReadComplete` remain explicitly tracked so neither `native_shipping_weight`
  // nor `native_image_alt` can pass when its own baseline read is unverified.
  const nativeIsComplete =
    Boolean(productLookupComplete) && coreUnverifiedNativeFields.length === 0;

  const resolvedPrimaryShippingWeight =
    variantsEnumerationComplete &&
    variantCount === 1 &&
    rawPrimaryVariantShippingWeight &&
    typeof rawPrimaryVariantShippingWeight === "object" &&
    !Array.isArray(rawPrimaryVariantShippingWeight) &&
    typeof rawPrimaryVariantShippingWeight.value === "number" &&
    typeof rawPrimaryVariantShippingWeight.unit === "string"
      ? Object.freeze({
          value: rawPrimaryVariantShippingWeight.value,
          unit: rawPrimaryVariantShippingWeight.unit
        })
      : undefined;

  const shouldIncludeInventoryItemNode = Boolean(
    hasPrimaryVariantInventoryItemBaseline === true ||
      resolvedPrimaryShippingWeight !== undefined
  );

  const variantEdges =
    variantsEnumerationComplete &&
    variantCount === 1 &&
    isExactProductVariantGid(verifiedSingleVariantGid)
      ? [
          {
            node: {
              id: verifiedSingleVariantGid,
              price: rawPrimaryVariantPrice,
              ...(shouldIncludeInventoryItemNode
                ? {
                    inventoryItem: {
                      measurement: {
                        weight:
                          resolvedPrimaryShippingWeight !== undefined
                            ? resolvedPrimaryShippingWeight
                            : rawPrimaryVariantShippingWeight === null
                              ? null
                              : undefined
                      }
                    }
                  }
                : {})
            }
          }
        ]
      : [];

  const mediaConnectionObj = hasExplicitMediaEdges
    ? Object.freeze({
        edges: Object.freeze([...mediaEdges]),
        pageInfo: Object.freeze({
          hasNextPage: resolvedMediaCompleteFlag !== true
        })
      })
    : undefined;

  return Object.freeze({
    productId: typeof productId === "string" ? productId.trim() : null,
    productTitle: hasNativeTitleBaseline ? rawNativeTitle : "",
    productCategory: productCategory || null,
    productCategoryReadComplete: Boolean(productCategoryReadComplete),
    nativeTargets: Object.freeze({
      productId: typeof productId === "string" ? productId.trim() : null,
      productTitle: hasNativeTitleBaseline ? rawNativeTitle : undefined,
      descriptionHtml: hasNativeBodyBaseline ? rawNativeDescriptionHtml : undefined,
      seo:
        hasNativeSeoTitleBaseline && hasNativeSeoDescriptionBaseline
          ? Object.freeze({
              title: rawNativeSeoTitle,
              description: rawNativeSeoDescription
            })
          : undefined,
      price:
        variantsEnumerationComplete &&
        variantCount === 1 &&
        typeof rawPrimaryVariantPrice === "string"
          ? rawPrimaryVariantPrice
          : undefined,
      ...(resolvedPrimaryShippingWeight !== undefined
        ? { shippingWeight: resolvedPrimaryShippingWeight }
        : {}),
      category: productCategory || null,
      isComplete: nativeIsComplete,
      loadError: null,
      unverifiedFields: Object.freeze(unverifiedNativeFields),
      variants: Object.freeze({
        edges: Object.freeze(variantEdges),
        pageInfo: Object.freeze({ hasNextPage: !variantsEnumerationComplete })
      }),
      ...(mediaConnectionObj !== undefined ? { media: mediaConnectionObj } : {})
    }),
    currentMetafields:
      currentMetafields && typeof currentMetafields === "object"
        ? currentMetafields
        : null,
    currentMetafieldTypes:
      currentMetafieldTypes && typeof currentMetafieldTypes === "object"
        ? currentMetafieldTypes
        : {},
    metafieldsReadComplete: Boolean(hasMetafieldsBaseline),
    variantsReadComplete: Boolean(variantsEnumerationComplete),
    ...(resolvedMediaCompleteFlag !== undefined
      ? { mediaReadComplete: resolvedMediaCompleteFlag }
      : {}),
    primaryVariantId: isExactProductVariantGid(verifiedSingleVariantGid)
      ? verifiedSingleVariantGid
      : null,
    variantCount: typeof variantCount === "number" ? variantCount : null,
    variantTargetStatus: variantTargetStatus || "unknown",
    currentVariantMetafields:
      currentVariantMetafields && typeof currentVariantMetafields === "object"
        ? currentVariantMetafields
        : null,
    currentVariantMetafieldTypes:
      currentVariantMetafieldTypes &&
      typeof currentVariantMetafieldTypes === "object"
        ? currentVariantMetafieldTypes
        : {},
    variantMetafieldsReadComplete: Boolean(variantMetafieldsReadComplete),
    variantMetafieldsReadError: variantMetafieldsReadError || null,
    liveDefinitions: defs && typeof defs === "object" ? defs : null,
    defsReadComplete: Boolean(defsReadComplete),
    defReadErrors: Array.isArray(defReadErrors) ? defReadErrors : [],
    constraintErrorsByDestination:
      defConstraintErrorsByDestination &&
      typeof defConstraintErrorsByDestination === "object"
        ? defConstraintErrorsByDestination
        : {},
    categoryEligibilityByDestination:
      categoryEligibilityByDestination &&
      typeof categoryEligibilityByDestination === "object"
        ? categoryEligibilityByDestination
        : {},
    liveVariantDefinitions:
      variantDefs && typeof variantDefs === "object" ? variantDefs : null,
    variantDefsReadComplete: Boolean(variantDefsReadComplete),
    variantDefReadErrors: Array.isArray(variantDefReadErrors)
      ? variantDefReadErrors
      : [],
    variantConstraintErrorsByDestination:
      variantConstraintErrorsByDestination &&
      typeof variantConstraintErrorsByDestination === "object"
        ? variantConstraintErrorsByDestination
        : {}
  });
}

function extractSavedChainMaterialFromAiHardwareSignature(sigStr) {
  if (typeof sigStr !== "string" || !sigStr.startsWith("ai_hw_basis::")) {
    return null;
  }
  const savedIdx = sigStr.indexOf("::saved:");
  if (savedIdx !== -1) {
    return sigStr.slice(savedIdx + "::saved:".length);
  }
  if (sigStr.startsWith("ai_hw_basis::saved_only:")) {
    return sigStr.slice("ai_hw_basis::saved_only:".length);
  }
  return null;
}

/**
- Caller-safe server approval-precondition validator.
 *
- Compatibility Rules:
- - Legacy non-opt-in callers (`isBenchV2OptIn === false`, `requirePreconditions === false`,
-   no `rawApprovalPreconditions`) pass through (`enforced: false`) with zero breakage.
- - Unupgraded `benchV2OptIn` callers outside test mode (`requirePreconditions === false`,
-   no `rawApprovalPreconditions`) pass through (`enforced: false`) with zero breakage.
- - Whenever `requirePreconditions === true` (Clone Test Mode) OR `rawApprovalPreconditions`
-   is supplied, every submitted destination MUST carry a valid precondition record whose
-   `approvedValue`, `verifiedType`, `variantId` (when variant/inventory-owned), `shopify.*`
-   definition/category metadata, and `baselineSignature` match live server state.
 */
export function validateServerApprovalPreconditions({
  isBenchV2OptIn = false,
  requirePreconditions = false,
  productId,
  submittedValuesByDestination = {},
  rawApprovalPreconditions = null,
  serverBaselineSnapshot = null,
  policyContext = null,
  allowClonePolicyHeldFields = undefined
} = {}) {
  const safeSubmittedMap = isPlainRecordObject(submittedValuesByDestination)
    ? submittedValuesByDestination
    : {};
  const submittedDestKeys = Object.keys(safeSubmittedMap);

  const hasSuppliedPreconditions =
    rawApprovalPreconditions !== undefined &&
    rawApprovalPreconditions !== null &&
    !(
      typeof rawApprovalPreconditions === "string" &&
      rawApprovalPreconditions.trim() === ""
    );

  if (!hasSuppliedPreconditions && !requirePreconditions) {
    return Object.freeze({
      ok: true,
      enforced: false,
      mode: isBenchV2OptIn
        ? "opt_in_without_preconditions_compat"
        : "legacy_non_opt_in_passthrough",
      verifiedDestinations: Object.freeze([]),
      blockedByDestination: Object.freeze({}),
      categoryBypassDestinations: Object.freeze([]),
      globalErrorCode: null,
      globalErrorMessage: null
    });
  }

  const blockedByDestination = {};
  const verifiedDestinations = [];
  const categoryBypassDestinations = [];

  const blockAllSubmitted = (code, message) => {
    for (let i = 0; i < submittedDestKeys.length; i += 1) {
      blockedByDestination[submittedDestKeys[i]] = message;
    }
    return Object.freeze({
      ok: false,
      enforced: true,
      mode: code,
      verifiedDestinations: Object.freeze([]),
      blockedByDestination: Object.freeze({ ...blockedByDestination }),
      categoryBypassDestinations: Object.freeze([]),
      globalErrorCode: code,
      globalErrorMessage: message
    });
  };

  if (submittedDestKeys.length === 0) {
    return Object.freeze({
      ok: true,
      enforced: true,
      mode: "verified_empty_submission",
      verifiedDestinations: Object.freeze([]),
      blockedByDestination: Object.freeze({}),
      categoryBypassDestinations: Object.freeze([]),
      globalErrorCode: null,
      globalErrorMessage: null
    });
  }

  if (!hasSuppliedPreconditions && requirePreconditions) {
    return blockAllSubmitted(
      "missing_required_approval_preconditions",
      "Approval preconditions are required for every submitted destination in this execution context, but none were supplied."
    );
  }

  let parsedPreconditions = rawApprovalPreconditions;
  if (typeof rawApprovalPreconditions === "string") {
    try {
      parsedPreconditions = JSON.parse(rawApprovalPreconditions);
    } catch (err) {
      return blockAllSubmitted(
        "malformed_approval_preconditions",
        `Malformed approvalPreconditions JSON: ${err.message}`
      );
    }
  }

  if (!isPlainRecordObject(parsedPreconditions)) {
    return blockAllSubmitted(
      "invalid_approval_preconditions_object",
      "approvalPreconditions must be a plain JSON object keyed by canonical destination."
    );
  }

  if (!isExactProductGid(productId)) {
    return blockAllSubmitted(
      "invalid_product_gid",
      "Exact Shopify Product GID is required to verify server approval preconditions."
    );
  }

  if (!serverBaselineSnapshot || serverBaselineSnapshot.productId !== productId) {
    return blockAllSubmitted(
      "missing_server_baseline_snapshot",
      `Server baseline snapshot is unavailable or mismatched for ${productId}; cannot verify approval preconditions.`
    );
  }

  const effectivePolicyContext = buildContractPolicyContext(
    productId,
    policyContext,
    allowClonePolicyHeldFields
  );

  for (let i = 0; i < submittedDestKeys.length; i += 1) {
    const rawDestKey = submittedDestKeys[i];
    const destKey = canonicalizeSubmittedRepairKey(rawDestKey);
    const submittedVal = safeSubmittedMap[rawDestKey];

    const precond =
      parsedPreconditions[destKey] ?? parsedPreconditions[rawDestKey] ?? null;

    if (!isPlainRecordObject(precond)) {
      blockedByDestination[rawDestKey] =
        `Missing approval precondition record for "${destKey}". Review and check Approve before saving.`;
      continue;
    }

    if (precond.productId !== productId) {
      blockedByDestination[rawDestKey] =
        `Approval precondition for "${destKey}" is bound to product "${String(precond.productId ?? "")}", not "${productId}".`;
      continue;
    }

    const precondDestKey = canonicalizeSubmittedRepairKey(
      precond.destinationKey || ""
    );
    if (precondDestKey !== destKey) {
      blockedByDestination[rawDestKey] =
        `Approval precondition destination mismatch for "${destKey}" (received "${String(precond.destinationKey ?? "")}").`;
      continue;
    }

    if (typeof submittedVal !== "string" || precond.approvedValue !== submittedVal) {
      blockedByDestination[rawDestKey] =
        `Submitted value for "${destKey}" does not match the exact approved value bound in approvalPreconditions.`;
      continue;
    }

    const contract = effectivePolicyContext
      ? resolveEffectiveFieldContract(destKey, effectivePolicyContext)
      : getFieldContractByDestination(destKey);
    if (
      !contract ||
      !isEffectiveContractWritableInContext(contract, effectivePolicyContext)
    ) {
      blockedByDestination[rawDestKey] =
        `Destination "${destKey}" is not an eligible Batch 1 writable Bench V2 field in this execution context.`;
      continue;
    }

    if (
      precond.clonePolicyExceptionRequired === true &&
      (!effectivePolicyContext || contract.isClonePolicyExceptionActive !== true)
    ) {
      blockedByDestination[rawDestKey] =
        `Approval precondition for "${destKey}" requires an active Stage Test clone policy-held exception context.`;
      continue;
    }

    const serverObs = buildBaselineObservation(
      serverBaselineSnapshot,
      contract.destinationKey,
      effectivePolicyContext
    );
    const serverTypeCheck = evaluateDestinationTypeAndCompleteness({
      contract,
      baselineObs: serverObs
    });

    if (!serverObs.evidenceAvailable || !serverTypeCheck.ready) {
      blockedByDestination[rawDestKey] =
        serverTypeCheck.reason ||
        `Live Shopify baseline evidence is incomplete for "${destKey}"; reload product data and re-approve.`;
      continue;
    }

    if (
      typeof precond.baselineSignature !== "string" ||
      precond.baselineSignature.trim() === ""
    ) {
      blockedByDestination[rawDestKey] =
        `Approval precondition for "${destKey}" is missing a baselineSignature.`;
      continue;
    }

    if (precond.baselineSignature !== serverObs.signature) {
      blockedByDestination[rawDestKey] =
        `Precondition drift on "${destKey}": live Shopify value or definition changed since approval. Reload product data, review the current saved value, and check Approve again.`;
      continue;
    }

    if (precond.verifiedType !== serverTypeCheck.verifiedActualType) {
      blockedByDestination[rawDestKey] =
        `Verified type mismatch on "${destKey}": approval bound "${String(precond.verifiedType ?? "none")}" but live Shopify reports "${serverTypeCheck.verifiedActualType}".`;
      continue;
    }

    if (precond.owner !== undefined && precond.owner !== null && precond.owner !== contract.owner) {
      blockedByDestination[rawDestKey] =
        `Owner mismatch on "${destKey}": approval bound "${String(precond.owner)}" vs. contract owner "${contract.owner}".`;
      continue;
    }

    if (requiresSingleVariantTargetBinding(contract)) {
      if (
        !isExactProductVariantGid(precond.variantId) ||
        precond.variantId !== serverObs.variantId
      ) {
        blockedByDestination[rawDestKey] =
          `Variant target mismatch on "${destKey}": approval bound "${String(precond.variantId ?? "none")}" vs. live single variant "${String(serverObs.variantId ?? "none")}".`;
        continue;
      }
    }

    if (contract.destinationKey === "native_shipping_weight") {
      if (!CANONICAL_DECIMAL_NUMBER_REGEX.test(submittedVal)) {
        blockedByDestination[rawDestKey] =
          `Submitted value for "native_shipping_weight" ("${submittedVal}") is not a canonical non-negative OUNCES decimal string.`;
        continue;
      }
      const weightCheck = serializeVerifiedInventoryShippingWeightOunces({
        value: Number(submittedVal),
        unit: "OUNCES"
      });
      if (!weightCheck.valid || weightCheck.canonicalOuncesString !== submittedVal) {
        blockedByDestination[rawDestKey] =
          weightCheck.error ||
          `Submitted value for "native_shipping_weight" ("${submittedVal}") is not in canonical OUNCES decimal form.`;
        continue;
      }
    }

    if (contract.destinationKey === "native_image_alt") {
      const mediaAltCheck = inspectAndValidateProposedMediaAltCollectionJson(
        submittedVal,
        serverObs
      );
      if (!mediaAltCheck.valid) {
        blockedByDestination[rawDestKey] = mediaAltCheck.reason;
        continue;
      }
    }

    if (contract.namespace === "shopify") {
      if (
        !isExactMetaobjectDefinitionGid(precond.restrictedMetaobjectDefinitionId) ||
        precond.restrictedMetaobjectDefinitionId !==
          serverObs.restrictedMetaobjectDefinitionId
      ) {
        blockedByDestination[rawDestKey] =
          `Restricted MetaobjectDefinition mismatch on "${destKey}" between approval precondition and live Shopify definition.`;
        continue;
      }
      if ((precond.productCategoryId || null) !== (serverObs.productCategoryId || null)) {
        blockedByDestination[rawDestKey] =
          `Product taxonomy category changed since "${destKey}" was approved; reload and re-approve.`;
        continue;
      }
      if (
        (precond.categoryEligibilityStatus || null) !==
        (serverObs.categoryEligibility?.status || null)
      ) {
        blockedByDestination[rawDestKey] =
          `Category constraint eligibility status changed on "${destKey}" since approval; reload and re-approve.`;
        continue;
      }
    }

    if (
      contract.destinationKey === "custom.chain_cord_length_in" &&
      precond.aiHardwareBasisSignature !== null &&
      precond.aiHardwareBasisSignature !== undefined &&
      String(precond.aiHardwareBasisSignature).trim() !== ""
    ) {
      const expectedSavedChainMat = extractSavedChainMaterialFromAiHardwareSignature(
        precond.aiHardwareBasisSignature
      );
      const chainMatObs = buildBaselineObservation(
        serverBaselineSnapshot,
        "custom.chain_material"
      );
      const liveSavedChainMat =
        chainMatObs.evidenceAvailable &&
        chainMatObs.presence === "present" &&
        typeof chainMatObs.rawValue === "string"
          ? chainMatObs.rawValue.trim()
          : "";

      if (!chainMatObs.evidenceAvailable) {
        blockedByDestination[rawDestKey] =
          "Cannot verify AI 18 in hardware basis on server because custom.chain_material baseline is incomplete.";
        continue;
      }
      if (expectedSavedChainMat !== null && liveSavedChainMat !== expectedSavedChainMat) {
        blockedByDestination[rawDestKey] =
          "Saved custom.chain_material changed on Shopify since AI 18 in chain/cord length was approved; reload and re-approve.";
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(safeSubmittedMap, "custom.chain_material")) {
        const submittedHw = resolveKnownStudioHardwareOptionLength(
          String(safeSubmittedMap["custom.chain_material"] ?? "")
        );
        if (!submittedHw.matched) {
          blockedByDestination[rawDestKey] =
            "Submitted custom.chain_material is not a confirmed 18 in studio hardware stock option for AI-derived custom.chain_cord_length_in.";
          continue;
        }
      }
    }

    const catEligForDest =
      serverBaselineSnapshot.categoryEligibilityByDestination?.[destKey] ||
      serverObs.categoryEligibility ||
      null;
    if (
      catEligForDest?.status === "category_mismatch_test_bypass" ||
      precond.categoryEligibilityStatus === "category_mismatch_test_bypass"
    ) {
      if (!categoryBypassDestinations.includes(destKey)) {
        categoryBypassDestinations.push(destKey);
      }
    }

    verifiedDestinations.push(destKey);
  }

  const blockedKeys = Object.keys(blockedByDestination);
  return Object.freeze({
    ok: blockedKeys.length === 0,
    enforced: true,
    mode: "verified_preconditions",
    verifiedDestinations: Object.freeze(verifiedDestinations),
    blockedByDestination: Object.freeze({ ...blockedByDestination }),
    categoryBypassDestinations: Object.freeze(categoryBypassDestinations),
    globalErrorCode:
      blockedKeys.length > 0 ? "approval_precondition_mismatch" : null,
    globalErrorMessage:
      blockedKeys.length > 0
        ? `${blockedKeys.length} submitted destination${blockedKeys.length === 1 ? " failed" : "s failed"} server approval-precondition verification (${blockedKeys.join(", ")}).`
        : null
  });
}

/**
- Honest stage-aware cancellation descriptor.
- Never promises universal Undo or rollback of already-dispatched/committed writes.
 */
export function describeRepairCancellationBounds(stage = "pre_submit") {
  const normalizedStage =
    typeof stage === "string" && stage.trim() !== ""
      ? stage.trim()
      : "pre_submit";

  if (normalizedStage === "pre_submit" || normalizedStage === "draft_or_pre_approval") {
    return Object.freeze({
      stage: normalizedStage,
      canStopStoreWrites: true,
      universalUndoAvailable: false,
      canStop: Object.freeze([
        "Unsaved local Bench2 draft edits and approvals before Save is dispatched",
        "Pending client prevalidation before HTTP POST leaves the browser"
      ]),
      cannotStop: Object.freeze([
        "Changes already saved to Shopify in an earlier completed submission"
      ]),
      summary:
        "Before Save is sent, Reset to Saved or unchecking Approve stops any store write. Previously saved Shopify changes are unaffected."
    });
  }

  if (normalizedStage === "request_in_flight") {
    return Object.freeze({
      stage: normalizedStage,
      canStopStoreWrites: false,
      universalUndoAvailable: false,
      canStop: Object.freeze([
        "Subsequent unsubmitted follow-up edits or queued client actions"
      ]),
      cannotStop: Object.freeze([
        "An HTTP POST already sent to /app/meta-injector-api",
        "Any Shopify Admin mutation already executing or committed on Shopify servers"
      ]),
      summary:
        "Once Save is in flight, closing or cancelling in the browser cannot roll back mutations already received by the server or Shopify (no universal Undo). Reload the product baseline to confirm what was saved."
    });
  }

  return Object.freeze({
    stage: normalizedStage,
    canStopStoreWrites: false,
    universalUndoAvailable: false,
    canStop: Object.freeze([
      "Remaining unapproved or blocked local drafts that were not written"
    ]),
    cannotStop: Object.freeze([
      "Destinations already committed to Shopify during this execution (restoring a prior value requires a separate reviewed and approved save)"
    ]),
    summary:
      "Committed Shopify writes are permanent until explicitly edited and saved again; universal Undo is not supported."
  });
}

function formatBoundedReceiptValuePreview(rawVal, maxChars = 96) {
  if (rawVal === undefined) {
    return Object.freeze({ presence: "unknown", preview: null, length: null });
  }
  if (rawVal === null) {
    return Object.freeze({ presence: "null", preview: null, length: 0 });
  }
  const str = typeof rawVal === "string" ? rawVal : JSON.stringify(rawVal);
  if (str === "") {
    return Object.freeze({ presence: "empty_string", preview: "", length: 0 });
  }
  const preview =
    str.length > maxChars ? `${str.slice(0, maxChars)}...` : str;
  return Object.freeze({
    presence: "present",
    preview,
    length: str.length
  });
}

/**
- Honest before/after outcome & receipt classifier shared by server write receipts
- and client save reports. Explicitly separates SAVED, FAILED, PARTIAL, UNCONFIRMED,
- NO_CHANGES_REQUIRED, NO_WRITE_PREFLIGHT_PASSED, FENCE_REJECTED_NO_WRITE, and
- PRECONDITION_BLOCKED_NO_WRITE, and surfaces `15455045550331` category-bypass
- and fixture-remnant metadata instead of masking them.
 */
export function buildRepairOutcomeReceiptSummary({
  productId = null,
  variantTargetId = null,
  executionMode = BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE,
  isTestContextActive = false,
  fenceEvaluation = null,
  preconditionEvaluation = null,
  submittedDestinations = [],
  beforeValuesByDestination = {},
  afterValuesByDestination = {},
  submittedValuesByDestination = {},
  verifiedDestinations = [],
  unchangedDestinations = [],
  blockedFields = {},
  skippedKeys = [],
  unsupportedKeys = [],
  unresolvedChanges = {},
  conflicts = {},
  unconfirmedDestinations = [],
  readBackVerified = false,
  networkOrResponseMissing = false,
  categoryBypassDestinations = [],
  completedAt = null
} = {}) {
  const ts =
    typeof completedAt === "string" && completedAt.trim() !== ""
      ? completedAt.trim()
      : new Date().toISOString();

  const isFenceRejected = Boolean(fenceEvaluation && fenceEvaluation.allowed === false);
  const isPreconditionRejectedBeforeWrite = Boolean(
    !isFenceRejected &&
      preconditionEvaluation &&
      preconditionEvaluation.enforced === true &&
      preconditionEvaluation.ok === false &&
      (!Array.isArray(verifiedDestinations) || verifiedDestinations.length === 0)
  );
  const isNoWritePreflight =
    executionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT;

  const verifiedSet = new Set(
    Array.isArray(verifiedDestinations) ? verifiedDestinations : []
  );
  const unchangedSet = new Set(
    Array.isArray(unchangedDestinations) ? unchangedDestinations : []
  );
  const skippedSet = new Set(Array.isArray(skippedKeys) ? skippedKeys : []);
  const unsupportedSet = new Set(
    Array.isArray(unsupportedKeys) ? unsupportedKeys : []
  );
  const safeBlocked = isPlainRecordObject(blockedFields) ? blockedFields : {};
  const safeUnresolved = isPlainRecordObject(unresolvedChanges)
    ? unresolvedChanges
    : {};
  const safeConflicts = isPlainRecordObject(conflicts) ? conflicts : {};

  const explicitUnconfirmedList = Array.isArray(unconfirmedDestinations)
    ? unconfirmedDestinations
    : [];
  const computedUnconfirmed = new Set(explicitUnconfirmedList);

  const allTrackedDestSet = new Set([
    ...(Array.isArray(submittedDestinations) ? submittedDestinations : []),
    ...Object.keys(isPlainRecordObject(submittedValuesByDestination) ? submittedValuesByDestination : {}),
    ...verifiedSet,
    ...unchangedSet,
    ...skippedSet,
    ...unsupportedSet,
    ...Object.keys(safeBlocked),
    ...Object.keys(safeUnresolved),
    ...Object.keys(safeConflicts),
    ...computedUnconfirmed
  ]);

  if (
    !isFenceRejected &&
    !isPreconditionRejectedBeforeWrite &&
    !isNoWritePreflight &&
    networkOrResponseMissing
  ) {
    for (const dKey of allTrackedDestSet) {
      if (!verifiedSet.has(dKey) && !Object.prototype.hasOwnProperty.call(safeBlocked, dKey)) {
        computedUnconfirmed.add(dKey);
      }
    }
  }

  const bypassSet = new Set([
    ...(Array.isArray(categoryBypassDestinations) ? categoryBypassDestinations : []),
    ...(Array.isArray(preconditionEvaluation?.categoryBypassDestinations)
      ? preconditionEvaluation.categoryBypassDestinations
      : [])
  ]);

  const fieldReceipts = [];
  let savedCount = 0;
  let unchangedCount = 0;
  let blockedOrFailedCount = 0;
  let unconfirmedCount = 0;
  let preflightValidCount = 0;

  for (const rawKey of allTrackedDestSet) {
    const destKey = canonicalizeSubmittedRepairKey(rawKey);
    const beforePreview = formatBoundedReceiptValuePreview(
      beforeValuesByDestination?.[destKey] ?? beforeValuesByDestination?.[rawKey]
    );
    const proposedPreview = formatBoundedReceiptValuePreview(
      submittedValuesByDestination?.[destKey] ?? submittedValuesByDestination?.[rawKey]
    );
    const afterRaw =
      afterValuesByDestination?.[destKey] ?? afterValuesByDestination?.[rawKey];

    let disposition = "unconfirmed";
    let detail = null;

    if (isFenceRejected) {
      disposition = "fence_rejected_no_write";
      detail = fenceEvaluation.reason || "Rejected by Clone Test Fence; not written.";
      blockedOrFailedCount += 1;
    } else if (
      Object.prototype.hasOwnProperty.call(safeBlocked, rawKey) ||
      Object.prototype.hasOwnProperty.call(safeBlocked, destKey)
    ) {
      disposition = "blocked";
      detail = String(safeBlocked[destKey] ?? safeBlocked[rawKey]);
      blockedOrFailedCount += 1;
    } else if (unsupportedSet.has(rawKey) || unsupportedSet.has(destKey)) {
      disposition = "failed";
      detail = "Unsupported destination.";
      blockedOrFailedCount += 1;
    } else if (isNoWritePreflight) {
      disposition = "preflight_valid_no_write";
      detail = "Validated in no-write preflight; zero store mutations executed.";
      preflightValidCount += 1;
    } else if (verifiedSet.has(rawKey) || verifiedSet.has(destKey)) {
      disposition = "saved";
      detail = "Saved and verified on Shopify readback.";
      savedCount += 1;
    } else if (unchangedSet.has(rawKey) || unchangedSet.has(destKey)) {
      disposition = "unchanged";
      detail = "Already matched saved Shopify value; no write needed.";
      unchangedCount += 1;
    } else if (
      computedUnconfirmed.has(rawKey) ||
      computedUnconfirmed.has(destKey) ||
      networkOrResponseMissing
    ) {
      disposition = "unconfirmed";
      detail =
        "Write completion or post-write readback could not be confirmed; reload baseline to verify.";
      unconfirmedCount += 1;
    } else if (
      Object.prototype.hasOwnProperty.call(safeConflicts, rawKey) ||
      Object.prototype.hasOwnProperty.call(safeConflicts, destKey) ||
      Object.prototype.hasOwnProperty.call(safeUnresolved, rawKey) ||
      Object.prototype.hasOwnProperty.call(safeUnresolved, destKey)
    ) {
      const unresEntry =
        safeUnresolved[destKey] ??
        safeUnresolved[rawKey] ??
        safeConflicts[destKey] ??
        safeConflicts[rawKey];
      const unresReason =
        unresEntry && typeof unresEntry === "object" && typeof unresEntry.reason === "string"
          ? unresEntry.reason
          : JSON.stringify(unresEntry);
      if (/unverified|missing from read-back|unknown|transport error/i.test(unresReason)) {
        disposition = "unconfirmed";
        detail = unresReason;
        unconfirmedCount += 1;
      } else {
        disposition = "failed";
        detail = unresReason;
        blockedOrFailedCount += 1;
      }
    } else if (skippedSet.has(rawKey) || skippedSet.has(destKey)) {
      disposition = "failed";
      detail = "Skipped without writing.";
      blockedOrFailedCount += 1;
    } else {
      disposition = "unconfirmed";
      detail = "Outcome not confirmed in response.";
      unconfirmedCount += 1;
    }

    const afterPreview =
      disposition === "saved" || disposition === "unchanged"
        ? formatBoundedReceiptValuePreview(
            afterRaw !== undefined
              ? afterRaw
              : submittedValuesByDestination?.[destKey] ??
                  submittedValuesByDestination?.[rawKey]
          )
        : disposition === "unconfirmed"
          ? Object.freeze({ presence: "unconfirmed", preview: null, length: null })
          : beforePreview;

    fieldReceipts.push(
      Object.freeze({
        destinationKey: destKey,
        disposition,
        before: beforePreview,
        proposed: proposedPreview,
        after: afterPreview,
        categoryBypassActive: bypassSet.has(destKey),
        isCloneFixtureRemnant:
          productId === BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID &&
          isCloneFixtureRemnantDestination(destKey),
        detail
      })
    );
  }

  let outcomeClass = BENCH_V2_OUTCOME_CLASSES.FAILED;
  let primaryBucket = "failed";

  if (isFenceRejected) {
    outcomeClass = BENCH_V2_OUTCOME_CLASSES.FENCE_REJECTED_NO_WRITE;
    primaryBucket = "no_write";
  } else if (isPreconditionRejectedBeforeWrite) {
    outcomeClass = BENCH_V2_OUTCOME_CLASSES.PRECONDITION_BLOCKED_NO_WRITE;
    primaryBucket = "no_write";
  } else if (isNoWritePreflight) {
    if (blockedOrFailedCount > 0) {
      outcomeClass = BENCH_V2_OUTCOME_CLASSES.FAILED;
      primaryBucket = "no_write";
    } else {
      outcomeClass = BENCH_V2_OUTCOME_CLASSES.NO_WRITE_PREFLIGHT_PASSED;
      primaryBucket = "no_write";
    }
  } else if (savedCount > 0 && blockedOrFailedCount === 0 && unconfirmedCount === 0 && readBackVerified === true) {
    outcomeClass = BENCH_V2_OUTCOME_CLASSES.SAVED;
    primaryBucket = "saved";
  } else if (savedCount === 0 && unchangedCount > 0 && blockedOrFailedCount === 0 && unconfirmedCount === 0) {
    outcomeClass = BENCH_V2_OUTCOME_CLASSES.NO_CHANGES_REQUIRED;
    primaryBucket = "no_write";
  } else if (savedCount > 0 && (blockedOrFailedCount > 0 || unconfirmedCount > 0 || !readBackVerified)) {
    outcomeClass = BENCH_V2_OUTCOME_CLASSES.PARTIAL;
    primaryBucket = "partial";
  } else if (unconfirmedCount > 0 || networkOrResponseMissing) {
    outcomeClass = BENCH_V2_OUTCOME_CLASSES.UNCONFIRMED;
    primaryBucket = "unconfirmed";
  } else {
    outcomeClass = BENCH_V2_OUTCOME_CLASSES.FAILED;
    primaryBucket = "failed";
  }

  const cancellationStage =
    primaryBucket === "no_write"
      ? "pre_submit"
      : primaryBucket === "unconfirmed"
        ? "request_in_flight"
        : "post_save_completed";

  return Object.freeze({
    schemaVersion: 1,
    completedAt: ts,
    productId: typeof productId === "string" ? productId : null,
    variantTargetId: typeof variantTargetId === "string" ? variantTargetId : null,
    isTestContextActive: Boolean(isTestContextActive),
    executionMode,
    outcomeClass,
    primaryBucket,
    readBackVerified: Boolean(readBackVerified && unconfirmedCount === 0 && !isNoWritePreflight),
    counts: Object.freeze({
      totalTracked: fieldReceipts.length,
      saved: savedCount,
      unchanged: unchangedCount,
      blockedOrFailed: blockedOrFailedCount,
      unconfirmed: unconfirmedCount,
      preflightValidatedNoWrite: preflightValidCount
    }),
    categoryBypassDisclosure:
      bypassSet.size > 0
        ? Object.freeze({
            active: true,
            destinations: Object.freeze(Array.from(bypassSet)),
            note: `Test-fixture category-mismatch bypass was active on ${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}; this does not prove category eligibility on live catalog stones.`
          })
        : Object.freeze({
            active: false,
            destinations: Object.freeze([]),
            note: null
          }),
    cancellationBounds: describeRepairCancellationBounds(cancellationStage),
    fieldReceipts: Object.freeze(fieldReceipts)
  });
}

/**
- Pure dirty-draft-preserving working-state reconciler for external baseline reloads.
- - NEVER deletes or overwrites non-empty dirty drafts in `proposedMapForProduct`.
- - Re-validates existing `approvalsMapForProduct` and `keepOriginalMapForProduct`
-   entries against `nextBaselineSnapshot` so only stale approvals/decisions whose
-   underlying Shopify field signature drifted are retired for re-review.
 */
export function reconcileWorkingStateAcrossBaselineRefresh({
  productId,
  previousBaselineSnapshot = null,
  nextBaselineSnapshot,
  proposedMapForProduct = {},
  approvalsMapForProduct = {},
  keepOriginalMapForProduct = {},
  policyContext = null,
  allowClonePolicyHeldFields = undefined
} = {}) {
  const safeProposed = isPlainRecordObject(proposedMapForProduct)
    ? { ...proposedMapForProduct }
    : {};
  const safeApprovals = isPlainRecordObject(approvalsMapForProduct)
    ? approvalsMapForProduct
    : {};
  const safeKeepOrig = isPlainRecordObject(keepOriginalMapForProduct)
    ? keepOriginalMapForProduct
    : {};

  if (!isExactProductGid(productId) || !isPlainRecordObject(nextBaselineSnapshot)) {
    return Object.freeze({
      preservedProposedMap: safeProposed,
      nextApprovalsMap: { ...safeApprovals },
      nextKeepOriginalMap: { ...safeKeepOrig },
      invalidatedApprovalDestinations: Object.freeze([]),
      invalidatedKeepOriginalDestinations: Object.freeze([]),
      externallyChangedDestinations: Object.freeze([]),
      draftsNowMatchingSavedDestinations: Object.freeze([])
    });
  }

  const effectivePolicyContext = buildContractPolicyContext(
    productId,
    policyContext,
    allowClonePolicyHeldFields
  );

  const externallyChangedDestinations = [];
  if (isPlainRecordObject(previousBaselineSnapshot)) {
    for (let i = 0; i < BENCH_V2_FIELD_CONTRACTS.length; i += 1) {
      const destKey = BENCH_V2_FIELD_CONTRACTS[i].destinationKey;
      const prevObs = buildBaselineObservation(
        previousBaselineSnapshot,
        destKey,
        effectivePolicyContext
      );
      const nextObs = buildBaselineObservation(
        nextBaselineSnapshot,
        destKey,
        effectivePolicyContext
      );
      if (prevObs.signature !== nextObs.signature) {
        externallyChangedDestinations.push(destKey);
      }
    }
  }

  const nextKeepOriginalMap = {};
  const invalidatedKeepOriginalDestinations = [];
  for (const [destKey, keepRec] of Object.entries(safeKeepOrig)) {
    const currentPropVal = getProposalValueString(safeProposed[destKey]);
    if (
      isKeepOriginalRecordValid({
        keepOriginalRecord: keepRec,
        productId,
        destinationKey: destKey,
        currentProposedValue: currentPropVal,
        baselineSnapshot: nextBaselineSnapshot,
        policyContext: effectivePolicyContext
      })
    ) {
      nextKeepOriginalMap[destKey] = keepRec;
    } else {
      invalidatedKeepOriginalDestinations.push(destKey);
    }
  }

  const nextApprovalsMap = {};
  const invalidatedApprovalDestinations = [];
  for (const [destKey, approvalRec] of Object.entries(safeApprovals)) {
    const rawPropEntry = safeProposed[destKey];
    const currentPropVal = getProposalValueString(rawPropEntry);
    const allowExplicitReplacement = hasExplicitReferenceReplacementFlag(
      rawPropEntry,
      destKey,
      currentPropVal
    );
    if (
      isExactValueApprovalValid({
        approvalRecord: approvalRec,
        productId,
        destinationKey: destKey,
        currentProposedValue: currentPropVal,
        baselineSnapshot: nextBaselineSnapshot,
        allowExplicitReferenceListReplacement: allowExplicitReplacement,
        rawProposalEntry: rawPropEntry,
        proposedMapForProduct: safeProposed,
        keepOriginalMapForProduct: nextKeepOriginalMap,
        policyContext: effectivePolicyContext
      })
    ) {
      nextApprovalsMap[destKey] = approvalRec;
    } else {
      invalidatedApprovalDestinations.push(destKey);
    }
  }

  const draftsNowMatchingSavedDestinations = [];
  for (const [destKey, rawPropEntry] of Object.entries(safeProposed)) {
    const propVal = getProposalValueString(rawPropEntry);
    if (isBlankOrWhitespaceOnly(propVal)) continue;
    const nextObs = buildBaselineObservation(
      nextBaselineSnapshot,
      destKey,
      effectivePolicyContext
    );
    if (!nextObs.evidenceAvailable || nextObs.presence !== "present") continue;

    if (destKey === "native_image_alt" && effectivePolicyContext) {
      const mediaCheck = inspectAndValidateProposedMediaAltCollectionJson(
        propVal,
        nextObs
      );
      if (mediaCheck.valid && mediaCheck.isUnchangedFromStored) {
        draftsNowMatchingSavedDestinations.push(destKey);
      }
      continue;
    }

    if (typeof nextObs.rawValue === "string" && nextObs.rawValue === propVal) {
      draftsNowMatchingSavedDestinations.push(destKey);
    }
  }

  return Object.freeze({
    preservedProposedMap: safeProposed,
    nextApprovalsMap,
    nextKeepOriginalMap,
    invalidatedApprovalDestinations: Object.freeze(
      invalidatedApprovalDestinations
    ),
    invalidatedKeepOriginalDestinations: Object.freeze(
      invalidatedKeepOriginalDestinations
    ),
    externallyChangedDestinations: Object.freeze(externallyChangedDestinations),
    draftsNowMatchingSavedDestinations: Object.freeze(
      draftsNowMatchingSavedDestinations
    )
  });
}