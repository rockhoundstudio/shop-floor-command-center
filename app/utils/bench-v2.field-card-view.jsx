// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 FIELD CARD PRESENTATION MODULE
// File: app/utils/bench-v2.field-card-view.jsx
// ==========================================================================

import React from "react";
import {
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS,
  buildContractPolicyContext,
  resolveEffectiveFieldContract,
  isDestinationWritableForContext,
  isManualOnlyNoAiDestination,
  inspectStoredReferenceListRawValue,
  isExactValueApprovalValid
} from "./bench-v2.contract.jsx";
import {
  isContractRowLockedByParkedOrProtectedPolicy,
  resolveBenchV2ActiveInputReviewState
} from "./bench-v2.review-visibility.jsx";
import {
  formatRawBaselineValueForInspection,
  getShortPlainNotice,
  hasCategoryIneligibleDisplayContext,
  stripPermittedCategoryConstraintsFromNotice
} from "./bench-v2.field-filters.jsx";
import {
  BenchV2FieldProposedEditorBox
} from "./bench-v2.field-controls-view.jsx";

export const SHORT_NOTICE_TONE_STYLES = Object.freeze({
  error: Object.freeze({
    backgroundColor: "#fef2f2",
    color: "#991b1b",
    border: "1px solid #fca5a5"
  }),
  warning: Object.freeze({
    backgroundColor: "#fff7ed",
    color: "#9a3412",
    border: "1px solid #fdba74"
  }),
  muted: Object.freeze({
    backgroundColor: "#f1f5f9",
    color: "#334155",
    border: "1px solid #cbd5e1"
  })
});

export function getShortNoticeBoxStyle(tone) {
  const palette =
    tone === "error"
      ? SHORT_NOTICE_TONE_STYLES.error
      : tone === "warning"
        ? SHORT_NOTICE_TONE_STYLES.warning
        : SHORT_NOTICE_TONE_STYLES.muted;
  return {
    marginTop: "10px",
    padding: "8px 10px",
    borderRadius: "6px",
    fontSize: "14px",
    fontWeight: 600,
    ...palette
  };
}

export const DETAILS_PANEL_STYLE = Object.freeze({
  marginTop: "8px",
  padding: "10px 14px",
  backgroundColor: "#f8fafc",
  border: "1px solid #cbd5e1",
  borderRadius: "6px"
});

function formatCardCategoryIneligibleDisplayText(row, candidateText) {
  if (typeof candidateText !== "string" || candidateText === "") {
    return candidateText;
  }
  if (!hasCategoryIneligibleDisplayContext(row, candidateText)) {
    return candidateText;
  }
  return stripPermittedCategoryConstraintsFromNotice(candidateText);
}

function resolveValidatedCardPolicyContext({
  row,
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
        "allowClonePolicyHeldFields"
      ) &&
      rawPolicyContext.allowClonePolicyHeldFields !== undefined &&
      typeof rawPolicyContext.allowClonePolicyHeldFields !== "boolean"
    ) {
      return null;
    }
  }

  const candidateProductId =
    typeof rawPolicyContext?.productId === "string" &&
    rawPolicyContext.productId.trim() !== ""
      ? rawPolicyContext.productId
      : row?.contract?.clonePolicyExceptionProductId ===
          BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
        ? BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
        : null;

  return buildContractPolicyContext(
    candidateProductId,
    rawPolicyContext,
    rawAllowClonePolicyHeldFields
  );
}

export function inspectActiveReferenceSelectionForCard({
  row,
  isShopifyReference,
  isRefEvidenceCompleteForRow
}) {
  if (!isShopifyReference || !row?.contract?.isWritableInBatch1) {
    return null;
  }

  const obs = row.baselineObservation;
  const referenceEvidence = row.referenceEvidence;
  const entriesByGid =
    isRefEvidenceCompleteForRow && referenceEvidence?.entriesByGid instanceof Map
      ? referenceEvidence.entriesByGid
      : null;

  const storedCheck = inspectStoredReferenceListRawValue(obs?.rawValue);
  const storedGids = storedCheck.valid ? storedCheck.gids : [];
  const storedSet = new Set(storedGids);

  const mapGidToItem = (gid) => {
    const verifiedEntry = entriesByGid ? entriesByGid.get(gid) : null;
    return {
      gid,
      label:
        verifiedEntry && typeof verifiedEntry.label === "string" && verifiedEntry.label.trim() !== ""
          ? verifiedEntry.label.trim()
          : null,
      isVerifiedMember: Boolean(verifiedEntry),
      isSavedInBaseline: storedSet.has(gid)
    };
  };

  if (row.hasProposalKey) {
    const rawDraft = typeof row.proposedValue === "string" ? row.proposedValue : "";
    const trimmedDraft = rawDraft.trim();
    const displayValidationReason = formatCardCategoryIneligibleDisplayText(
      row,
      row.validation?.reason
    );

    if (trimmedDraft === "") {
      return {
        mode: "draft_empty",
        valid: false,
        items: [],
        removedSavedItems: [],
        error: "Active draft is empty. Enter a valid reference list or click Reset to Saved."
      };
    }

    let parsedDraft;
    try {
      parsedDraft = JSON.parse(rawDraft);
    } catch {
      return {
        mode: "draft_invalid",
        valid: false,
        items: [],
        removedSavedItems: [],
        error:
          displayValidationReason ||
          "Active draft is not a canonical JSON array of Metaobject GIDs. Fix the draft or click Reset to Saved."
      };
    }

    if (!Array.isArray(parsedDraft)) {
      return {
        mode: "draft_invalid",
        valid: false,
        items: [],
        removedSavedItems: [],
        error:
          displayValidationReason ||
          "Active draft is not a JSON array of Metaobject GIDs. Fix the draft or click Reset to Saved."
      };
    }

    if (parsedDraft.length === 0) {
      return {
        mode: "draft_empty_array",
        valid: false,
        items: [],
        removedSavedItems: storedGids.map(mapGidToItem),
        error:
          displayValidationReason ||
          "Clearing the last reference entry to an empty list is not supported by the current app validation and writer. Click Reset to Saved to restore the saved selection."
      };
    }

    const draftCheck = inspectStoredReferenceListRawValue(rawDraft);
    const hasDuplicateOrNonCanonical =
      !draftCheck.valid ||
      draftCheck.gids.length !== parsedDraft.length ||
      JSON.stringify(parsedDraft) !== rawDraft;

    if (hasDuplicateOrNonCanonical) {
      return {
        mode: "draft_invalid",
        valid: false,
        items: [],
        removedSavedItems: [],
        error:
          displayValidationReason ||
          draftCheck.error ||
          "Active draft contains duplicate, untrimmed, or invalid Metaobject GIDs. Fix the draft or click Reset to Saved."
      };
    }

    const activeSet = new Set(draftCheck.gids);
    const items = draftCheck.gids.map(mapGidToItem);
    const removedSavedItems = storedGids
      .filter((g) => !activeSet.has(g))
      .map(mapGidToItem);

    const isDraftValidForRemoval = Boolean(
      !row.validation || row.validation.valid === true
    );

    return {
      mode: "draft",
      valid: isDraftValidForRemoval,
      items,
      removedSavedItems,
      error: !isDraftValidForRemoval ? displayValidationReason || null : null
    };
  }

  if (!storedCheck.valid) {
    return {
      mode: "baseline_invalid",
      valid: false,
      items: [],
      removedSavedItems: [],
      error: storedCheck.error || "Saved reference list could not be parsed safely."
    };
  }

  return {
    mode: "baseline",
    valid: true,
    items: storedGids.map(mapGidToItem),
    removedSavedItems: [],
    error: null
  };
}

export function BenchV2FieldCard({
  row,
  isAnyOperationBusy,
  isRefChoicesBusy,
  isCurrentRefChoicesBoundAndFresh,
  currentRefChoicesRecord,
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
  // Optional policy context & canonical review metadata props (safe backward-compatible defaults)
  policyContext = null,
  allowClonePolicyHeldFields = undefined,
  missingApplicableFactMeta: propMissingApplicableFactMeta = undefined,
  unresolvedApplicabilityMeta: propUnresolvedApplicabilityMeta = undefined
}) {
  const effectivePolicyContext = resolveValidatedCardPolicyContext({
    row,
    rawPolicyContext: policyContext,
    rawAllowClonePolicyHeldFields: allowClonePolicyHeldFields
  });

  const baseContract = row.contract;
  const destKey = baseContract.destinationKey;

  const contract = React.useMemo(() => {
    const resolved = effectivePolicyContext
      ? resolveEffectiveFieldContract(destKey, effectivePolicyContext)
      : resolveEffectiveFieldContract(destKey, null);
    if (!resolved) {
      return baseContract;
    }
    // If `row.contract` was a clone-policy projection but the current policy
    // context is inactive/mismatched, never carry active clone-exception flags
    // from a prior evaluation onto the rendered card contract.
    if (
      baseContract.isClonePolicyExceptionActive === true &&
      !effectivePolicyContext &&
      resolved.isClonePolicyExceptionActive !== true
    ) {
      return resolved;
    }
    return resolved;
  }, [baseContract, destKey, effectivePolicyContext]);

  const isContractWritable = isDestinationWritableForContext(
    contract,
    effectivePolicyContext
  );

  const isClonePolicyExceptionActiveForRow = Boolean(
    effectivePolicyContext &&
      contract.isClonePolicyExceptionActive === true &&
      isContractWritable &&
      BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS.has(destKey)
  );

  const {
    baselineObservation: obs,
    typeAndCompleteness,
    referenceEvidence,
    options,
    hasProposalKey,
    proposedValue,
    proposedDisplayValue,
    proposalSource,
    proposalOrigin,
    heldAiAlternative,
    scanProposalMeta,
    actionableScanMeta,
    validation,
    isKeepOriginal,
    fidelityCheck,
    effectiveConnectionStatus,
    effectiveReviewStatus,
    effectiveStatusReason,
    plainLabel,
    readableSaved,
    canSelectKeepOriginal
  } = row;

  const hasSaveErrorOrConflict = row.hasSaveErrorOrConflict === true;

  const missingApplicableFactMeta =
    propMissingApplicableFactMeta !== undefined
      ? propMissingApplicableFactMeta
      : row.missingApplicableFactMeta ?? null;

  const unresolvedApplicabilityMeta =
    propUnresolvedApplicabilityMeta !== undefined
      ? propUnresolvedApplicabilityMeta
      : row.unresolvedApplicabilityMeta ?? null;

  // Fail closed on stale/mismatched approvals: if a clone policy exception was
  // required or the baseline observation no longer matches `effectivePolicyContext`,
  // do not visually render an invalid approval as approved.
  const isApproved = React.useMemo(() => {
    if (row.isApproved !== true) return false;
    if (
      row.approvalRecord &&
      typeof row.approvalRecord === "object" &&
      typeof effectivePolicyContext?.productId === "string"
    ) {
      const approvalValidInContext = isExactValueApprovalValid({
        approvalRecord: row.approvalRecord,
        productId: effectivePolicyContext.productId,
        destinationKey: destKey,
        currentProposedValue: proposedValue,
        baselineSnapshot: row.baselineSnapshot || null,
        allowExplicitReferenceListReplacement: Boolean(
          row.allowExplicitReferenceListReplacement
        ),
        policyContext: effectivePolicyContext
      });
      if (!approvalValidInContext && row.baselineSnapshot) {
        return false;
      }
    }
    if (
      baseContract.isClonePolicyExceptionActive === true &&
      !isClonePolicyExceptionActiveForRow
    ) {
      return false;
    }
    return true;
  }, [
    row.isApproved,
    row.approvalRecord,
    row.baselineSnapshot,
    row.allowExplicitReferenceListReplacement,
    baseContract.isClonePolicyExceptionActive,
    isClonePolicyExceptionActiveForRow,
    effectivePolicyContext,
    destKey,
    proposedValue
  ]);

  const isShopifyReference = contract.namespace === "shopify";
  const isListReferenceContract =
    isShopifyReference &&
    contract.expectedType === "list.metaobject_reference";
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
  const isProductChainCordLength =
    contract.owner === "PRODUCT" &&
    contract.namespace === "custom" &&
    contract.destinationKey === "custom.chain_cord_length_in";
  const isDecimalInputModeField =
    isNativeVariantPrice ||
    contract.expectedType === "number_decimal" ||
    isNativeShippingWeight;
  const usesMeaningDisplay = Boolean(
    contract.usesYesNoMeaningDisplay || isShopifyReference
  );
  const isManualOnlyField = isManualOnlyNoAiDestination(
    contract.destinationKey,
    contract
  );
  const isMultilineField = contract.control === "multiline";

  const canEditDraftInBatch1 =
    isContractWritable &&
    obs.evidenceAvailable &&
    (!isShopifyReference || typeAndCompleteness?.ready === true);

  const hasAvailableOptions =
    Array.isArray(options) && options.length > 0;
  const shouldRenderPresetSelect =
    isContractWritable &&
    (isShopifyReference || hasAvailableOptions);

  const isRefEvidenceCompleteForRow = Boolean(
    referenceEvidence && referenceEvidence.isComplete === true
  );
  const isRefEvidenceVerifiedEmpty = Boolean(
    isRefEvidenceCompleteForRow &&
      referenceEvidence.entriesByGid instanceof Map &&
      referenceEvidence.entriesByGid.size === 0
  );

  const canSelectReferenceOptionInBatch1 = isShopifyReference
    ? Boolean(
        canEditDraftInBatch1 &&
          !isAnyOperationBusy &&
          !isRefChoicesBusy &&
          isRefEvidenceCompleteForRow &&
          hasAvailableOptions
      )
    : Boolean(
        canEditDraftInBatch1 &&
          !isAnyOperationBusy &&
          hasAvailableOptions
      );

  const canEditManualInputInBatch1 = isShopifyReference
    ? Boolean(
        canEditDraftInBatch1 &&
          isRefEvidenceCompleteForRow &&
          !isRefEvidenceVerifiedEmpty
      )
    : canEditDraftInBatch1;

  const canApproveForSave =
    isContractWritable &&
    hasProposalKey &&
    Boolean(validation?.valid && !validation?.isUnchangedFromStored) &&
    fidelityCheck.faithful;

  const isCategoryIneligibleRow = Boolean(
    isShopifyReference &&
      isContractWritable &&
      obs.evidenceAvailable &&
      typeAndCompleteness?.ready !== true &&
      (row.isConfirmedCategoryIneligible === true ||
        obs.categoryEligibility?.status === "category_ineligible")
  );

  const isUnchangedStagedDraft = Boolean(
    hasProposalKey && validation?.isUnchangedFromStored === true
  );

  const displayActionableScanMeta = React.useMemo(() => {
    if (!actionableScanMeta || !isShopifyReference) {
      return actionableScanMeta;
    }
    const rawSummary = actionableScanMeta.summaryText;
    const formattedSummary = formatCardCategoryIneligibleDisplayText(
      row,
      rawSummary
    );
    if (formattedSummary === rawSummary) {
      return actionableScanMeta;
    }
    return Object.freeze({
      ...actionableScanMeta,
      summaryText: formattedSummary
    });
  }, [actionableScanMeta, isShopifyReference, row]);

  const isProtectedAppDataForCard = Boolean(
    contract.batchStage === "PROTECTED_READ_ONLY" ||
      contract.writeCapability === "PROTECTED_NO_WRITE"
  );
  const isParkedExcludedForCard = Boolean(
    !isProtectedAppDataForCard &&
      isContractRowLockedByParkedOrProtectedPolicy(
        contract,
        effectivePolicyContext
      )
  );

  // Reuse precomputed row active-input booleans ONLY when present and compatible
  // with this card's validated contract/policy, approval check, category state,
  // and effective metadata (including optional prop overrides). Otherwise invoke
  // the shared pure classifier directly.
  const canReusePrecomputedActiveInputFlags = Boolean(
    typeof row.isActiveMissingApplicable === "boolean" &&
      typeof row.isActiveUnresolvedApplicability === "boolean" &&
      contract.isWritableInBatch1 === baseContract.isWritableInBatch1 &&
      Boolean(contract.isClonePolicyExceptionActive) ===
        Boolean(baseContract.isClonePolicyExceptionActive) &&
      isContractWritable === (baseContract.isWritableInBatch1 === true) &&
      isApproved === (row.isApproved === true) &&
      missingApplicableFactMeta === (row.missingApplicableFactMeta ?? null) &&
      unresolvedApplicabilityMeta === (row.unresolvedApplicabilityMeta ?? null) &&
      isCategoryIneligibleRow === (row.isConfirmedCategoryIneligible === true)
  );

  const activeInputReviewState = canReusePrecomputedActiveInputFlags
    ? {
        isActiveMissingApplicable: row.isActiveMissingApplicable,
        isActiveUnresolvedApplicability: row.isActiveUnresolvedApplicability
      }
    : resolveBenchV2ActiveInputReviewState({
        missingApplicableFactMeta,
        unresolvedApplicabilityMeta,
        isWritableInContext: isContractWritable === true,
        isParkedExcluded: isParkedExcludedForCard,
        isProtectedAppData: isProtectedAppDataForCard,
        isConfirmedCategoryIneligible: isCategoryIneligibleRow,
        hasSaveErrorOrConflict,
        hasProposalKey: Boolean(hasProposalKey),
        isKeepOriginal: Boolean(isKeepOriginal),
        isApproved: Boolean(isApproved),
        hasActionableUnresolvedScanCandidate: Boolean(displayActionableScanMeta)
      });

  const isActiveUnaddressedMissingApplicable =
    activeInputReviewState.isActiveMissingApplicable;
  const isActiveUnresolvedApplicability =
    activeInputReviewState.isActiveUnresolvedApplicability;

  let rowHeaderStatusLabel = "Unchanged";
  let rowHeaderStatusColor = "#334155";
  if (hasSaveErrorOrConflict) {
    rowHeaderStatusLabel = "Save error / conflict (needs review)";
    rowHeaderStatusColor = "#991b1b";
  } else if (isApproved) {
    if (isNativeImageAltCollection && isClonePolicyExceptionActiveForRow) {
      rowHeaderStatusLabel =
        "Approved for preflight only (media write held pending server isolation)";
      rowHeaderStatusColor = "#9a3412";
    } else {
      rowHeaderStatusLabel =
        proposalOrigin === "Manual"
          ? "Approved to save (exact manual replacement)"
          : "Approved to save";
      rowHeaderStatusColor = "#15803d";
    }
  } else if (isKeepOriginal) {
    rowHeaderStatusLabel = "Keeping original";
  } else if (hasProposalKey) {
    if (isUnchangedStagedDraft) {
      rowHeaderStatusLabel = "Already saved on product (no change to approve)";
    } else if (!validation?.valid || !fidelityCheck.faithful) {
      rowHeaderStatusLabel = "Blocked draft (cannot approve)";
      rowHeaderStatusColor = "#991b1b";
    } else if (isNativeImageAltCollection && isClonePolicyExceptionActiveForRow) {
      rowHeaderStatusLabel =
        "Clone media collection draft staged (write held — isolation unverified)";
      rowHeaderStatusColor = "#9a3412";
    } else if (proposalOrigin === "AI") {
      rowHeaderStatusLabel = "AI suggestion (unapproved)";
      rowHeaderStatusColor = "#1e3a8a";
    } else {
      rowHeaderStatusLabel = "Manual replacement staged (unapproved)";
      rowHeaderStatusColor = "#1e3a8a";
    }
  } else if (isCategoryIneligibleRow) {
    rowHeaderStatusLabel = "Ineligible for product category (write blocked)";
    rowHeaderStatusColor = "#991b1b";
  } else if (displayActionableScanMeta) {
    rowHeaderStatusLabel = "Unresolved AI candidate (no valid draft staged)";
    rowHeaderStatusColor =
      displayActionableScanMeta.tone === "error"
        ? "#991b1b"
        : displayActionableScanMeta.tone === "warning"
          ? "#9a3412"
          : "#334155";
  } else if (isActiveUnaddressedMissingApplicable) {
    rowHeaderStatusLabel =
      "Missing applicable input (needs human input or measurement)";
    rowHeaderStatusColor = "#9a3412";
  } else if (isActiveUnresolvedApplicability) {
    rowHeaderStatusLabel =
      "Applicability unresolved (needs human review)";
    rowHeaderStatusColor = "#334155";
  } else if (
    isNativeImageAltCollection &&
    isClonePolicyExceptionActiveForRow &&
    obs.evidenceAvailable &&
    typeAndCompleteness?.ready === true
  ) {
    rowHeaderStatusLabel =
      "Clone policy exception unlocked for draft/preflight (media write held)";
    rowHeaderStatusColor = "#9a3412";
  } else if (
    obs.evidenceAvailable &&
    obs.presence === "present" &&
    !(isNativeImageAltCollection && obs.allMediaAltsBlank === true) &&
    !(
      isShopifyReference &&
      typeof obs.rawValue === "string" &&
      obs.rawValue.trim() === "[]"
    )
  ) {
    rowHeaderStatusLabel = "Already saved on product (no change to approve)";
  }

  const rowForNotice = React.useMemo(
    () => ({
      ...row,
      contract,
      missingApplicableFactMeta,
      unresolvedApplicabilityMeta,
      isActiveMissingApplicable: isActiveUnaddressedMissingApplicable,
      isActiveUnresolvedApplicability
    }),
    [
      row,
      contract,
      missingApplicableFactMeta,
      unresolvedApplicabilityMeta,
      isActiveUnaddressedMissingApplicable,
      isActiveUnresolvedApplicability
    ]
  );

  const shortNotice = getShortPlainNotice(rowForNotice, isRefChoicesBusy);

  const showSeparateActionableScanNotice = Boolean(
    isContractWritable &&
      displayActionableScanMeta &&
      displayActionableScanMeta.summaryText &&
      (!shortNotice ||
        shortNotice.text !== displayActionableScanMeta.summaryText)
  );

  const activeReferenceSelection = isListReferenceContract
    ? inspectActiveReferenceSelectionForCard({
        row: rowForNotice,
        isShopifyReference,
        isRefEvidenceCompleteForRow
      })
    : null;

  const hasRemoveHandlerAvailable =
    typeof handleRemoveReferenceChoiceGid === "function";

  const canTriggerIndividualReferenceRemove = Boolean(
    isListReferenceContract &&
      canEditManualInputInBatch1 &&
      !isAnyOperationBusy &&
      !isRefChoicesBusy &&
      hasRemoveHandlerAvailable &&
      activeReferenceSelection?.valid === true &&
      activeReferenceSelection.items.length > 1
  );

  let selectPlaceholderLabel = "Choose an option...";
  if (isShopifyReference) {
    if (!obs.evidenceAvailable) {
      selectPlaceholderLabel =
        "Product baseline not loaded — reload product first";
    } else if (typeAndCompleteness?.ready !== true) {
      selectPlaceholderLabel =
        isCategoryIneligibleRow ||
        obs.categoryEligibility?.status === "category_ineligible"
          ? "Ineligible for this product category (blocked)"
          : "Blocked by category or definition constraint on this product";
    } else if (isRefChoicesBusy) {
      selectPlaceholderLabel = `Loading verified Metaobject choices (${obs.restrictedMetaobjectDefinitionId || "definition"})...`;
    } else if (!referenceEvidence || !referenceEvidence.evidenceLoaded) {
      selectPlaceholderLabel =
        !isCurrentRefChoicesBoundAndFresh && currentRefChoicesRecord
          ? "Reference choices out of date — click Retry Reference Choices"
          : "Verified reference choices not loaded — click Retry Reference Choices";
    } else if (!referenceEvidence.isComplete) {
      selectPlaceholderLabel =
        "Reference choice verification incomplete — click Retry Reference Choices";
    } else if (isRefEvidenceVerifiedEmpty) {
      selectPlaceholderLabel = `0 verified Metaobject entries exist in Shopify (${obs.restrictedMetaobjectDefinitionId || "definition"})`;
    } else if (
      hasProposalKey &&
      activeReferenceSelection &&
      !activeReferenceSelection.valid
    ) {
      selectPlaceholderLabel =
        "Active draft list is invalid or empty — fix or click Reset to Saved";
    } else if (!hasAvailableOptions) {
      selectPlaceholderLabel =
        "Stored reference list invalid — inspect details before editing";
    } else {
      selectPlaceholderLabel = `Choose verified Metaobject entry (${options.length} available)...`;
    }
  }

  let inputPlaceholder = "Type proposed value...";
  if (!canEditDraftInBatch1) {
    inputPlaceholder =
      isNativeShippingWeight
        ? obs.presence === "multiple_variants_hold"
          ? "Held read-only: product has multiple variants"
          : obs.presence === "zero_variants_hold"
            ? "Held read-only: product has zero variants"
            : "Editing locked until single-variant shipping weight baseline loads"
        : isNativeImageAltCollection
          ? obs.isEmptyMediaCollection
            ? "0 verified MediaImage nodes on product — no photo alt collection to edit"
            : "Editing locked until complete MediaImage baseline loads"
          : contract.owner === "PRODUCTVARIANT"
            ? "Editing locked until single-variant baseline loads"
            : isShopifyReference
              ? "Blocked by category or definition constraint on this product"
              : "Editing locked until baseline loads";
  } else if (isShopifyReference) {
    if (isRefChoicesBusy) {
      inputPlaceholder =
        "Waiting for verified Metaobject reference choices to finish loading...";
    } else if (!isRefEvidenceCompleteForRow) {
      inputPlaceholder =
        "Load or retry verified reference choices before staging a reference GID list...";
    } else if (isRefEvidenceVerifiedEmpty) {
      inputPlaceholder =
        "0 verified Metaobject entries exist in Shopify for this definition...";
    } else {
      inputPlaceholder =
        'Select a verified reference choice above or enter canonical JSON GID array (e.g. ["gid://shopify/Metaobject/..."])...';
    }
  } else if (isNativeShippingWeight && isClonePolicyExceptionActiveForRow) {
    inputPlaceholder =
      'Enter canonical OUNCES decimal string for single-variant shipping weight, e.g. "1" or "1.5"';
  } else if (isNativeImageAltCollection && isClonePolicyExceptionActiveForRow) {
    inputPlaceholder =
      'Enter canonical JSON array [{"imageId":"gid://shopify/MediaImage/...","altText":"..."}] (preflight/draft only — media write held)';
  } else if (isNativeVariantPrice) {
    inputPlaceholder = "Enter price in USD, e.g. 45.00";
  } else if (isProductChainCordLength) {
    inputPlaceholder =
      "Enter manual length in inches (e.g. 18 or 18 + 2 extender), or review a confirmed-stock 18 suggestion...";
  } else if (contract.destinationKey === "custom.dimensions_mm") {
    inputPlaceholder = "Enter manual measurement (e.g. 38 x 24 x 6 mm)...";
  } else if (contract.destinationKey === "custom.weight_grams") {
    inputPlaceholder = "Enter manual scale weight in grams (e.g. 14.5)...";
  }

  const showReferenceDraftHelper = Boolean(
    isShopifyReference &&
      isContractWritable &&
      canEditDraftInBatch1 &&
      isRefEvidenceCompleteForRow &&
      hasAvailableOptions &&
      !hasProposalKey
  );

  let cardBorder = "1px solid #cbd5e1";
  let cardBg = "#ffffff";
  if (hasSaveErrorOrConflict) {
    cardBorder = "2px solid #b91c1c";
    cardBg = "#fef2f2";
  } else if (isApproved) {
    if (isNativeImageAltCollection && isClonePolicyExceptionActiveForRow) {
      cardBorder = "2px solid #d97706";
      cardBg = "#fffbeb";
    } else {
      cardBorder = "2px solid #15803d";
      cardBg = "#f0fdf4";
    }
  } else if (
    hasProposalKey &&
    (!validation?.valid || !fidelityCheck.faithful)
  ) {
    cardBorder = "2px solid #b45309";
    cardBg = "#fffbeb";
  } else if (hasProposalKey && !isKeepOriginal) {
    cardBorder = "2px solid #2563eb";
  } else if (isActiveUnaddressedMissingApplicable) {
    cardBorder = "2px solid #d97706";
  }

  return (
    <div
      style={{
        backgroundColor: cardBg,
        border: cardBorder,
        borderRadius: "8px",
        padding: "16px 18px"
      }}
    >
      {/* FIELD TITLE ROW */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "baseline",
          gap: "8px",
          marginBottom: "12px"
        }}
      >
        <div style={{ fontSize: "18px", fontWeight: 700, color: "#0f172a" }}>
          {plainLabel}
          {contract.destinationKey === "custom.is_ooak" && (
            <span
              style={{
                fontSize: "14px",
                fontWeight: 500,
                color: "#475569",
                marginLeft: "8px"
              }}
            >
              (Second OOAK field — custom.is_ooak)
            </span>
          )}
          {contract.destinationKey === "custom.is_one_of_a_kind" && (
            <span
              style={{
                fontSize: "14px",
                fontWeight: 500,
                color: "#475569",
                marginLeft: "8px"
              }}
            >
              (Primary OOAK field — custom.is_one_of_a_kind)
            </span>
          )}
          {isNativeShippingWeight && isClonePolicyExceptionActiveForRow && (
            <span
              style={{
                fontSize: "13px",
                fontWeight: 600,
                color: "#1e3a8a",
                marginLeft: "8px"
              }}
            >
              (Clone Policy Exception — Single-Variant OUNCES shipping weight)
            </span>
          )}
          {isNativeImageAltCollection && isClonePolicyExceptionActiveForRow && (
            <span
              style={{
                fontSize: "13px",
                fontWeight: 600,
                color: "#9a3412",
                marginLeft: "8px"
              }}
            >
              (Clone Policy Exception — MediaImage collection JSON; write held pending server isolation)
            </span>
          )}
          {isClonePolicyExceptionActiveForRow &&
            !isNativeShippingWeight &&
            !isNativeImageAltCollection && (
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#0f766e",
                  marginLeft: "8px"
                }}
              >
                (Clone Policy Exception — {contract.destinationKey})
              </span>
            )}
          {contract.owner === "PRODUCTVARIANT" &&
            isContractWritable && (
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#1e3a8a",
                  marginLeft: "8px"
                }}
              >
                {isNativeVariantPrice
                  ? "(Single-Variant USD price — manual entry only, no AI price suggestions)"
                  : `(Single-Variant ${contract.destinationKey} — manual/preset)`}
              </span>
            )}
          {isShopifyReference && isContractWritable && (
            <span
              style={{
                fontSize: "13px",
                fontWeight: 600,
                color: "#0f766e",
                marginLeft: "8px"
              }}
            >
              (Standardized Reference {contract.destinationKey})
            </span>
          )}
          {isManualOnlyField &&
            isContractWritable &&
            contract.owner !== "PRODUCTVARIANT" &&
            !isShopifyReference && (
              <span
                style={{
                  fontSize: "13px",
                  fontWeight: 600,
                  color: "#334155",
                  marginLeft: "8px"
                }}
              >
                {isProductChainCordLength
                  ? "(Manual measurement or confirmed 18 in studio hardware stock)"
                  : "(Manual entry only — no AI scan)"}
              </span>
            )}
        </div>

        <div
          style={{
            fontSize: "15px",
            fontWeight: 600,
            color: rowHeaderStatusColor
          }}
        >
          {rowHeaderStatusLabel}
        </div>
      </div>

      {/* SAVED VS. PROPOSED SIDE-BY-SIDE */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
          gap: "16px",
          alignItems: "stretch"
        }}
      >
        {/* SAVED BOX */}
        <div
          style={{
            backgroundColor: "#f8fafc",
            border: "1px solid #94a3b8",
            borderRadius: "6px",
            padding: "12px 14px"
          }}
        >
          <div
            style={{
              fontSize: "14px",
              fontWeight: 700,
              color: "#334155",
              marginBottom: "6px"
            }}
          >
            Saved
          </div>
          <div
            style={{
              fontSize: "16px",
              color:
                obs.presence === "present" ? "#0f172a" : "#475569",
              fontWeight: obs.presence === "present" ? 600 : 400,
              wordBreak: "break-word",
              whiteSpace: "pre-wrap"
            }}
          >
            {readableSaved}
          </div>
          {isShopifyReference &&
            obs.presence === "present" &&
            typeof obs.rawValue === "string" &&
            obs.rawValue.trim() !== "" && (
              <div
                style={{
                  marginTop: "6px",
                  fontSize: "13px",
                  color: "#475569",
                  wordBreak: "break-all"
                }}
              >
                Raw JSON: <code>{obs.rawValue}</code>
              </div>
            )}
          {isNativeImageAltCollection &&
            isClonePolicyExceptionActiveForRow &&
            obs.evidenceAvailable &&
            typeof obs.rawValue === "string" && (
              <div
                style={{
                  marginTop: "6px",
                  fontSize: "13px",
                  color: "#475569",
                  wordBreak: "break-all"
                }}
              >
                Verified Collection JSON: <code>{obs.rawValue}</code>
              </div>
            )}
        </div>

        {/* PROPOSED BOX + NEARBY APPROVAL CONTROLS */}
        <BenchV2FieldProposedEditorBox
          row={rowForNotice}
          contract={contract}
          options={options}
          hasProposalKey={hasProposalKey}
          proposedValue={proposedValue}
          proposedDisplayValue={proposedDisplayValue}
          proposalSource={proposalSource}
          heldAiAlternative={heldAiAlternative}
          actionableScanMeta={displayActionableScanMeta}
          isApproved={isApproved}
          isKeepOriginal={isKeepOriginal}
          canSelectKeepOriginal={canSelectKeepOriginal}
          isShopifyReference={isShopifyReference}
          isListReferenceContract={isListReferenceContract}
          isDecimalInputModeField={isDecimalInputModeField}
          usesMeaningDisplay={usesMeaningDisplay}
          isManualOnlyField={isManualOnlyField}
          isMultilineField={isMultilineField}
          hasAvailableOptions={hasAvailableOptions}
          shouldRenderPresetSelect={shouldRenderPresetSelect}
          isRefEvidenceCompleteForRow={isRefEvidenceCompleteForRow}
          canSelectReferenceOptionInBatch1={canSelectReferenceOptionInBatch1}
          canEditManualInputInBatch1={canEditManualInputInBatch1}
          canApproveForSave={canApproveForSave}
          shortNotice={shortNotice}
          showSeparateActionableScanNotice={showSeparateActionableScanNotice}
          activeReferenceSelection={activeReferenceSelection}
          canTriggerIndividualReferenceRemove={canTriggerIndividualReferenceRemove}
          selectPlaceholderLabel={selectPlaceholderLabel}
          inputPlaceholder={inputPlaceholder}
          showReferenceDraftHelper={showReferenceDraftHelper}
          isAnyOperationBusy={isAnyOperationBusy}
          getShortNoticeBoxStyle={getShortNoticeBoxStyle}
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
        />
      </div>

      {/* ACCESSIBLE PER-FIELD TECHNICAL DETAILS DISCLOSURE */}
      <details
        style={{ marginTop: "10px", fontSize: "14px", color: "#334155" }}
      >
        <summary style={{ cursor: "pointer", fontWeight: 600 }}>
          Details for {plainLabel}
        </summary>
        <div
          style={{
            ...DETAILS_PANEL_STYLE,
            padding: "10px 12px"
          }}
        >
          <div>
            <strong>Destination Key:</strong>{" "}
            <code>{contract.destinationKey}</code> ({contract.owner})
            {(contract.owner === "PRODUCTVARIANT" ||
              isNativeShippingWeight) && (
              <>
                {" "}
                | <strong>Observed Variant GID:</strong>{" "}
                <code>{obs.variantId || "none"}</code>
                {obs.variantTargetStatus
                  ? ` (${obs.variantTargetStatus})`
                  : ""}
              </>
            )}
            {isNativeImageAltCollection && isClonePolicyExceptionActiveForRow && (
              <>
                {" "}
                | <strong>Media Isolation Status:</strong>{" "}
                <code>unverified_server_isolation_write_held</code>
              </>
            )}
            {isShopifyReference && (
              <>
                {" "}
                | <strong>Restricted MetaobjectDef:</strong>{" "}
                <code>
                  {obs.restrictedMetaobjectDefinitionId || "none"}
                </code>
                {obs.categoryEligibility?.status
                  ? ` (Category Eligibility: ${obs.categoryEligibility.status})`
                  : ""}
              </>
            )}
          </div>
          <div>
            <strong>Connection Status:</strong> {effectiveConnectionStatus}
          </div>
          <div>
            <strong>Review Status:</strong> {effectiveReviewStatus}
          </div>
          {hasProposalKey && (
            <div>
              <strong>Staged Draft Source:</strong>{" "}
              {proposalSource && proposalSource !== "None"
                ? proposalSource
                : "Source not reported"}{" "}
              | <strong>Exact Staged Value:</strong>{" "}
              <code>{proposedValue}</code>
            </div>
          )}
          {scanProposalMeta && (
            <div>
              <strong>Last AI Scan Suggestion:</strong> "
              {scanProposalMeta.value}" | <strong>Source:</strong>{" "}
              {typeof scanProposalMeta.source === "string" &&
              scanProposalMeta.source.trim() !== ""
                ? scanProposalMeta.source.trim()
                : "Source not reported"}{" "}
              | <strong>Outcome:</strong> {scanProposalMeta.disposition}
            </div>
          )}
          {actionableScanMeta && (
            <div>
              <strong>Unresolved AI Candidate Diagnostic:</strong>{" "}
              {actionableScanMeta.summaryText}
            </div>
          )}
          {missingApplicableFactMeta && (
            <div>
              <strong>Missing Applicable Input Diagnostic:</strong>{" "}
              {missingApplicableFactMeta.reason}
              {missingApplicableFactMeta.hasOverlappingVerifiedRemedyCandidate &&
                missingApplicableFactMeta.overlappingRemedyLabel && (
                  <>
                    {" "}
                    (Overlapping verified reference candidate:{" "}
                    &quot;{missingApplicableFactMeta.overlappingRemedyLabel}&quot;
                    {missingApplicableFactMeta.overlappingRemedyGid
                      ? ` [${missingApplicableFactMeta.overlappingRemedyGid}]`
                      : ""}
                    )
                  </>
                )}
            </div>
          )}
          {unresolvedApplicabilityMeta && (
            <div>
              <strong>Unresolved Applicability Diagnostic:</strong>{" "}
              {unresolvedApplicabilityMeta.reason || unresolvedApplicabilityMeta.summaryText}
              {unresolvedApplicabilityMeta.applicabilityRule && (
                <>
                  {" "}
                  | <strong>Applicability Rule:</strong>{" "}
                  <code>{unresolvedApplicabilityMeta.applicabilityRule}</code>
                </>
              )}
            </div>
          )}
          {effectiveStatusReason && (
            <div>
              <strong>Notes:</strong> {effectiveStatusReason}
            </div>
          )}
          <div>
            <strong>Allowed Type(s):</strong>{" "}
            <code>
              {(contract.allowedTypes || [contract.expectedType]).join(
                " | "
              )}
            </code>
            {contract.maxLength ? ` (max ${contract.maxLength} chars)` : ""}
          </div>
          <div>
            <strong>Observed Types:</strong> Live Definition={" "}
            <code>{obs.liveDefType || "none"}</code> | Stored={" "}
            <code>{obs.storedType || "none"}</code>
            {typeAndCompleteness?.typeEvidenceSource && (
              <>
                {" "}
                | <strong>Type Evidence Source:</strong>{" "}
                <code>{typeAndCompleteness.typeEvidenceSource}</code>
                {typeAndCompleteness.verifiedActualType
                  ? ` (Resolved Write Type: ${typeAndCompleteness.verifiedActualType})`
                  : ""}
              </>
            )}
          </div>
          <div>
            <strong>Completeness:</strong> Metafields={" "}
            {obs.metafieldsCompleteState} | Definitions={" "}
            {obs.defsCompleteState}
          </div>
          <div>
            <strong>Raw Baseline Inspection:</strong>{" "}
            <code>{formatRawBaselineValueForInspection(obs)}</code>
          </div>
          {contract.unresolvedPolicyQuestion && (
            <div style={{ marginTop: "4px", color: "#9a3412" }}>
              <strong>Policy Note:</strong>{" "}
              {contract.unresolvedPolicyQuestion}
            </div>
          )}
        </div>
      </details>
    </div>
  );
}