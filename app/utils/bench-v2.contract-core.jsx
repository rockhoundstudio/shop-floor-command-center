// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 CONTRACT CORE PRIMITIVES & VALUE VALIDATION
// File: app/utils/bench-v2.contract-core.jsx
// Pure browser-safe contract core module: zero React hooks/effects, zero storage,
// zero GraphQL/network calls, zero server-only imports.
// ==========================================================================

import {
  isExactMetaobjectGid,
  areReferenceGidSetsSemanticallyEquivalent
} from "./meta-injector.standardized.jsx";
import {
  REMOVED_PARKED_CANONICAL_IDENTITIES,
  REMOVED_PARKED_DESTINATIONS,
  REMOVED_PARKED_CUSTOM_INPUT_ALIASES,
  CANCELLED_INERT_DESTINATIONS,
  BENCH_V2_CONNECTED_NATIVE_PRODUCT_DESTINATIONS,
  KNOWN_STUDIO_HARDWARE_LENGTH_IN,
  resolveKnownStudioHardwareOptionLength,
  areHardwareOptionsCompatibleForKnownStudioLength,
  BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS,
  getFieldContractByDestination,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS,
  isClonePolicyHeldExceptionContextActive,
  resolveEffectiveFieldContract
} from "./bench-v2.registry.jsx";
import {
  isExactProductGid,
  isExactProductVariantGid,
  isExactMediaImageGid,
  serializeVerifiedInventoryShippingWeightOunces,
  inspectStoredReferenceListRawValue,
  inspectVerifiedReferenceEvidenceForDestination,
  buildBaselineObservation,
  evaluateDestinationTypeAndCompleteness
} from "./bench-v2.observation.jsx";

// ==========================================================================
// PURE VALIDATION, BASELINE & KEEP-ORIGINAL CORE HELPERS
// ==========================================================================

export const COLLECTION_DATE_PLACEHOLDER_REGEX = /^(n\/a|none|unknown)$/i;
export const CANONICAL_DECIMAL_NUMBER_REGEX = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const CANONICAL_USD_TWO_DECIMAL_MONEY_REGEX = /^(?:0|[1-9]\d*)\.\d{2}$/;
const STORED_SHOPIFY_MONEY_DECIMAL_REGEX = /^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/;
const PLAIN_TEXT_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NATIVE_IMAGE_ALT_MAX_LENGTH = 512;

export const isBlankOrWhitespaceOnly = (str) =>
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

export function isEffectiveContractWritableInContext(contract, effectivePolicyContext = null) {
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

export function requiresSingleVariantTargetBinding(contract) {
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

export function parseExactMoneyStringToCentsBigInt(moneyStr) {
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
export function sanitizeWriterDescriptionHtml(html) {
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

export function areStringArraysExactEqual(arrA, arrB) {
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

// ==========================================================================
// MULTI TOOL STEP 1 SHARED CONSTANTS & CORE PRIMITIVE HELPERS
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

export const ALLOWED_NATIVE_CHANGES_KEYS = Object.freeze(
  new Set([
    "title",
    "description",
    "seoTitle",
    "seoDescription",
    "shippingWeight",
    "imageAlts"
  ])
);

export const FORBIDDEN_ISOLATION_OR_CHANNEL_KEYS = Object.freeze(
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

export const NON_PRODUCT_SHOPIFY_GID_REGEX =
  /^gid:\/\/shopify\/(?!Product\/\d+$)[A-Za-z0-9_]+\/.+$/i;

export function isPlainRecordObject(val) {
  if (val === null || typeof val !== "object" || Array.isArray(val)) {
    return false;
  }
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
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

export function normalizeSubmittedNativeShippingWeightCandidate(nativeWeightVal) {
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

export function resolveComparableProductGidCandidate(rawId) {
  if (typeof rawId !== "string") return "";
  const trimmed = rawId.trim();
  if (!trimmed) return "";
  if (isExactProductGid(trimmed)) return trimmed;
  if (/^\d+$/.test(trimmed)) return `gid://shopify/Product/${trimmed}`;
  return trimmed;
}

export function hasRequiredCloneTestTitleMarkers(candidateTitle) {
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

export function formatBoundedReceiptValuePreview(rawVal, maxChars = 96) {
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