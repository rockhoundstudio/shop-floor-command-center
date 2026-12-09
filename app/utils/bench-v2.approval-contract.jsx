// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 APPROVAL, PRECONDITIONS & OUTCOME CONTRACT
// File: app/utils/bench-v2.approval-contract.jsx
// Pure browser-safe approval contract module: zero React hooks/effects,
// zero storage, zero GraphQL/network calls, zero server-only imports.
// ==========================================================================

import {
  resolveKnownStudioHardwareOptionLength,
  BENCH_V2_FIELD_CONTRACTS,
  getFieldContractByDestination,
  resolveEffectiveFieldContract
} from "./bench-v2.registry.jsx";
import {
  isExactProductGid,
  isExactProductVariantGid,
  isExactMetaobjectDefinitionGid,
  serializeVerifiedInventoryShippingWeightOunces,
  buildBaselineObservation,
  evaluateDestinationTypeAndCompleteness
} from "./bench-v2.observation.jsx";
import {
  CANONICAL_DECIMAL_NUMBER_REGEX,
  isBlankOrWhitespaceOnly,
  buildContractPolicyContext,
  isEffectiveContractWritableInContext,
  requiresSingleVariantTargetBinding,
  inspectAndValidateProposedMediaAltCollectionJson,
  getProposalValueString,
  hasExplicitReferenceReplacementFlag,
  evaluateAiHardwareLengthSupport,
  parseExactMoneyStringToCentsBigInt,
  areStringArraysExactEqual,
  validateBatch1ProposedValue,
  isKeepOriginalRecordValid,
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_EXECUTION_MODES,
  BENCH_V2_OUTCOME_CLASSES,
  isPlainRecordObject,
  canonicalizeSubmittedRepairKey,
  describeRepairCancellationBounds,
  formatBoundedReceiptValuePreview
} from "./bench-v2.contract-core.jsx";
import {
  isCloneFixtureRemnantDestination
} from "./bench-v2.clone-policy.jsx";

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