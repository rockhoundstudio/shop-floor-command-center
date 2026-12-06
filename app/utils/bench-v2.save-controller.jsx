// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 SAVE CONTROLLER (CLIENT MODULE)
// File: app/utils/bench-v2.save-controller.jsx
//
// Extracted from app/routes/app.bench-v2.jsx (File 1 of 2 for Save controller
// extraction). Owns writerFetcher, activeSaveSubmission, lastSaveReport,
// processedSubmissionIdRef, activeSaveSubmissionRef, derived isWriterBusy,
// explicit Save & optional no-write preflight submission, per-destination
// approvalPreconditions + scoped testExecutionContext envelope assembly,
// honest stage-aware cancellation bounds, and read-back verified baseline
// & draft/approval clearing.
// ==========================================================================

import { useState, useEffect, useRef, useCallback } from "react";
import { useFetcher } from "react-router";
import {
  BENCH_V2_CONNECTED_VARIANT_DESTINATIONS,
  BENCH_V2_CONNECTED_NATIVE_PRODUCT_DESTINATIONS,
  BENCH_V2_WRITER_OPT_IN_FIELD,
  BENCH_V2_WRITER_OPT_IN_VALUE,
  BENCH_V2_TEST_CONTEXT_FIELD,
  BENCH_V2_APPROVAL_PRECONDITIONS_FIELD,
  BENCH_V2_EXECUTION_MODE_FIELD,
  BENCH_V2_EXECUTION_MODES,
  buildContractPolicyContext,
  resolveEffectiveFieldContract,
  isDestinationWritableForContext,
  checkExistingWriterStringFidelity,
  isExactProductVariantGid,
  getFieldContractByDestination,
  evaluateAiHardwareLengthSupport,
  validateBatch1ProposedValue,
  isExactValueApprovalValid,
  isKeepOriginalRecordValid,
  parseTestExecutionContext,
  evaluateBoundedCloneTestFence,
  buildApprovalPreconditionsPayload,
  describeRepairCancellationBounds,
  buildRepairOutcomeReceiptSummary
} from "./bench-v2.contract.jsx";
import {
  getProposalValueString,
  hasExplicitReferenceReplacementFlag
} from "./bench-v2.json-draft-importer.jsx";

function isPlainRecordObject(val) {
  if (val === null || typeof val !== "object" || Array.isArray(val)) {
    return false;
  }
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function collectDrawerIdsForDestinations(destinationList) {
  const drawerIds = new Set();
  if (!Array.isArray(destinationList)) return drawerIds;
  for (const destKey of destinationList) {
    if (typeof destKey !== "string" || !destKey.trim()) continue;
    const contract = getFieldContractByDestination(destKey.trim());
    if (contract && typeof contract.drawerId === "string" && contract.drawerId.trim() !== "") {
      drawerIds.add(contract.drawerId.trim());
    }
  }
  return drawerIds;
}

function serializeTestExecutionContextForTransport(rawTestExecutionContext) {
  if (
    rawTestExecutionContext === undefined ||
    rawTestExecutionContext === null ||
    rawTestExecutionContext === false
  ) {
    return null;
  }
  if (typeof rawTestExecutionContext === "string") {
    return rawTestExecutionContext;
  }
  if (rawTestExecutionContext === true) {
    return "true";
  }
  try {
    return JSON.stringify(rawTestExecutionContext);
  } catch {
    return "__INVALID_NON_SERIALIZABLE_TEST_EXECUTION_CONTEXT__";
  }
}

export function useBenchV2SaveController({
  activeProductId,
  activeProductTitle,
  revalidator,
  currentBaselineRef,
  isAiScanBusyRef,
  isRefChoicesBusyRef,
  isJsonImportBusy,
  proposedByProduct,
  setProposedByProduct,
  approvalsByProduct,
  setApprovalsByProduct,
  keepOriginalByProduct,
  setBaselineByProduct,
  setKnownProductsById,
  setClientPrevalidationBanner,
  setOpenDrawersById = null,
  activeTestExecutionContext = null
}) {
  const writerFetcher = useFetcher();

  // Save Request Tracking & Honest Outcome Reporting
  const [activeSaveSubmission, setActiveSaveSubmission] = useState(null);
  const [lastSaveReport, setLastSaveReport] = useState(null);
  const processedSubmissionIdRef = useRef(null);
  const activeSaveSubmissionRef = useRef(null);
  const activeTestExecutionContextRef = useRef(activeTestExecutionContext);
  activeTestExecutionContextRef.current = activeTestExecutionContext;

  useEffect(() => {
    activeSaveSubmissionRef.current = activeSaveSubmission;
  }, [activeSaveSubmission]);

  const isWriterBusy = writerFetcher.state !== "idle" || Boolean(activeSaveSubmission);

  const currentProposedMap = proposedByProduct[activeProductId] || {};
  const currentApprovalsMap = approvalsByProduct[activeProductId] || {};
  const currentKeepOriginalMap = keepOriginalByProduct[activeProductId] || {};

  const openDrawersForDestinations = useCallback(
    (destinationKeys) => {
      if (typeof setOpenDrawersById !== "function") return;
      const drawerIds = collectDrawerIdsForDestinations(destinationKeys);
      if (drawerIds.size === 0) return;
      setOpenDrawersById((prev) => {
        const baseMap = prev && typeof prev === "object" ? prev : {};
        let didChange = false;
        const nextMap = { ...baseMap };
        drawerIds.forEach((drawerId) => {
          if (nextMap[drawerId] !== true) {
            nextMap[drawerId] = true;
            didChange = true;
          }
        });
        return didChange ? nextMap : prev;
      });
    },
    [setOpenDrawersById]
  );

  /**
- Honest stage-aware cancellation inspection / notice helper.
- - Before dispatch: unchecking Approve or Reset to Saved prevents any store write.
- - While `isWriterBusy` (request in flight): explicitly reports that an already-sent
-   HTTP POST or Shopify mutation CANNOT be rolled back or cancelled in the browser
-   (no universal Undo) and never clears drafts or triggers a retry.
   */
  const inspectSaveCancellationBounds = useCallback(
    ({ showBannerIfInFlight = false } = {}) => {
      if (isWriterBusy || activeSaveSubmissionRef.current) {
        const bounds = describeRepairCancellationBounds("request_in_flight");
        if (showBannerIfInFlight && typeof setClientPrevalidationBanner === "function") {
          setClientPrevalidationBanner({
            tone: "warning",
            title: "Cannot cancel an in-flight request on Shopify (No Universal Undo)",
            reasons: [
              bounds.summary,
              ...bounds.cannotStop.map((item) => `Cannot stop: ${item}`)
            ]
          });
        }
        return bounds;
      }
      if (lastSaveReport && lastSaveReport.verifiedDestinations?.length > 0) {
        return describeRepairCancellationBounds("post_save_completed");
      }
      return describeRepairCancellationBounds("pre_submit");
    },
    [isWriterBusy, lastSaveReport, setClientPrevalidationBanner]
  );

  useEffect(() => {
    if (writerFetcher.state !== "idle") return;
    const pendingSub = activeSaveSubmissionRef.current;
    if (!pendingSub) return;

    const rawResponse = writerFetcher.data;
    if (processedSubmissionIdRef.current === pendingSub.submissionId) {
      return;
    }

    processedSubmissionIdRef.current = pendingSub.submissionId;

    const submittedProductId = pendingSub.productId;
    const submittedVariantTargetId = pendingSub.variantTargetId || null;
    const submittedDestinations = pendingSub.submittedDestinations || [];
    const submittedValuesByDest = pendingSub.submittedValuesByDestination || {};
    const submittedExecutionMode =
      pendingSub.executionMode || BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE;
    const submittedIsTestContextActive = Boolean(pendingSub.isTestContextActive);
    const localBlockedFields =
      pendingSub.localBlockedFields &&
      typeof pendingSub.localBlockedFields === "object" &&
      !Array.isArray(pendingSub.localBlockedFields)
        ? { ...pendingSub.localBlockedFields }
        : {};
    const localBlockedKeys = Object.keys(localBlockedFields);

    const recordAbortedSaveReport = (overallOutcome, writerStatus, message, errors) => {
      const completedIso = new Date().toISOString();
      const isPreflight =
        submittedExecutionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT;
      const mergedErrors = [
        ...localBlockedKeys.map((dest) => ({
          destination: dest,
          message: `[Client Preflight Blocked — Not Sent] ${localBlockedFields[dest]}`
        })),
        ...(Array.isArray(errors) ? errors : [])
      ];

      openDrawersForDestinations([...submittedDestinations, ...localBlockedKeys]);

      const unconfirmedList = isPreflight ? [] : [...submittedDestinations];
      const fallbackOutcomeReceipt = buildRepairOutcomeReceiptSummary({
        productId: submittedProductId,
        variantTargetId: submittedVariantTargetId,
        executionMode: submittedExecutionMode,
        isTestContextActive: submittedIsTestContextActive,
        submittedDestinations,
        submittedValuesByDestination: submittedValuesByDest,
        blockedFields: localBlockedFields,
        unconfirmedDestinations: unconfirmedList,
        readBackVerified: false,
        networkOrResponseMissing: !isPreflight,
        completedAt: completedIso
      });

      setLastSaveReport({
        submissionId: pendingSub.submissionId,
        productId: submittedProductId,
        variantTargetId: submittedVariantTargetId,
        executionMode: submittedExecutionMode,
        isNoWritePreflight: isPreflight,
        writesExecuted: false,
        isTestContextActive: submittedIsTestContextActive,
        completedAt: completedIso,
        overallOutcome,
        writerStatus,
        message,
        submittedDestinations,
        submittedValuesByDestination: submittedValuesByDest,
        preflightValidatedDestinations: [],
        verifiedDestinations: [],
        blockedFields: localBlockedFields,
        skippedKeys: [],
        unsupportedKeys: [],
        unchanged: [],
        unresolvedChanges: {},
        conflicts: {},
        errors: mergedErrors,
        unconfirmedDestinations: unconfirmedList,
        readBackVerified: false,
        fenceEvaluation: null,
        preconditionEvaluation: null,
        outcomeReceipt: fallbackOutcomeReceipt,
        telemetryReceiptMeta: null,
        cancellationBounds: describeRepairCancellationBounds(
          isPreflight ? "pre_submit" : "request_in_flight"
        )
      });
      setActiveSaveSubmission(null);
      if (!isPreflight) {
        revalidator.revalidate();
      }
    };

    if (!rawResponse || typeof rawResponse !== "object") {
      const isPreflight =
        submittedExecutionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT;
      recordAbortedSaveReport(
        isPreflight
          ? "PREFLIGHT_UNCONFIRMED_NETWORK_FAILURE"
          : "UNCONFIRMED_NETWORK_OR_SERVER_FAILURE",
        "NO_RESPONSE_PAYLOAD",
        isPreflight
          ? "The no-write preflight request ended without a response. Zero writes were requested, and all drafts remain untouched."
          : `The save request ended without a response. Do not assume zero writes occurred (${describeRepairCancellationBounds("request_in_flight").summary}) Reloading live data from Shopify to check what was saved.`,
        [{ message: "No structured response returned by writer endpoint." }]
      );
      return;
    }

    const responsePieceId = rawResponse.pieceId || rawResponse.productId || null;
    if (responsePieceId && responsePieceId !== submittedProductId) {
      recordAbortedSaveReport(
        "MISMATCHED_PRODUCT_RESPONSE_IGNORED",
        String(rawResponse.status || "MISMATCH"),
        `Writer response pieceId (${responsePieceId}) did not match submitted productId (${submittedProductId}). Keeping all drafts and reloading live baseline.`,
        Array.isArray(rawResponse.errors) ? rawResponse.errors : []
      );
      return;
    }

    const isNoWritePreflightResponse = Boolean(
      submittedExecutionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT ||
        rawResponse.noWritePreflight === true ||
        rawResponse.executionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT ||
        rawResponse.status === "NO_WRITE_PREFLIGHT_PASSED" ||
        rawResponse.status === "PREFLIGHT_BLOCKED_NO_WRITE"
    );

    const serverBlockedFields =
      rawResponse.blockedFields && typeof rawResponse.blockedFields === "object"
        ? rawResponse.blockedFields
        : {};
    const blockedFields = {
      ...localBlockedFields,
      ...serverBlockedFields
    };
    const skippedKeys = Array.isArray(rawResponse.skippedKeys) ? rawResponse.skippedKeys : [];
    const unsupportedKeys = Array.isArray(rawResponse.unsupportedKeys)
      ? rawResponse.unsupportedKeys
      : [];
    const unchangedList = Array.isArray(rawResponse.unchanged) ? rawResponse.unchanged : [];
    const unresolvedChanges =
      rawResponse.unresolvedChanges && typeof rawResponse.unresolvedChanges === "object"
        ? { ...rawResponse.unresolvedChanges }
        : {};
    const conflicts =
      rawResponse.conflicts && typeof rawResponse.conflicts === "object"
        ? { ...rawResponse.conflicts }
        : {};
    const serverErrorsList = Array.isArray(rawResponse.errors)
      ? rawResponse.errors
      : rawResponse.error
        ? [{ message: String(rawResponse.error) }]
        : [];
    const errorsList = [
      ...localBlockedKeys.map((dest) => ({
        destination: dest,
        message: `[Client Preflight Blocked — Not Sent] ${localBlockedFields[dest]}`
      })),
      ...serverErrorsList
    ];
    const responseVariantTarget =
      rawResponse.primaryVariantId || rawResponse.variantTarget || null;

    for (const unsupportedDest of unsupportedKeys) {
      if (
        typeof unsupportedDest === "string" &&
        unsupportedDest.trim() !== "" &&
        !Object.prototype.hasOwnProperty.call(blockedFields, unsupportedDest) &&
        !Object.prototype.hasOwnProperty.call(unresolvedChanges, unsupportedDest)
      ) {
        blockedFields[unsupportedDest] =
          "Destination reported as unsupported by the writer endpoint.";
      }
    }

    // ── GENUINE NO-WRITE PREFLIGHT RESPONSE HANDLING ──
    // Never treat no-write preflight validation as a saved store write:
    // keep `verifiedDestinations: []`, never mutate `baselineByProduct`, and
    // never clear staged drafts or exact-value approvals.
    if (isNoWritePreflightResponse) {
      const preflightValidatedDestinations = Array.isArray(
        rawResponse.preflightValidatedDestinations
      )
        ? rawResponse.preflightValidatedDestinations
        : [];

      for (const skippedDest of skippedKeys) {
        if (
          typeof skippedDest === "string" &&
          skippedDest.trim() !== "" &&
          submittedDestinations.includes(skippedDest) &&
          !Object.prototype.hasOwnProperty.call(blockedFields, skippedDest) &&
          !Object.prototype.hasOwnProperty.call(unresolvedChanges, skippedDest)
        ) {
          blockedFields[skippedDest] =
            "Destination would be skipped without saving during write execution.";
        }
      }

      const preflightProblemDestinations = [
        ...Object.keys(blockedFields),
        ...Object.keys(unresolvedChanges),
        ...Object.keys(conflicts),
        ...unsupportedKeys,
        ...skippedKeys
      ];
      if (preflightProblemDestinations.length > 0) {
        openDrawersForDestinations(preflightProblemDestinations);
      }

      const preflightPassedCleanly =
        rawResponse.success === true &&
        rawResponse.status === "NO_WRITE_PREFLIGHT_PASSED" &&
        Object.keys(blockedFields).length === 0 &&
        unsupportedKeys.length === 0 &&
        skippedKeys.length === 0;

      const completedIso = new Date().toISOString();
      const preflightOutcomeReceipt = isPlainRecordObject(rawResponse.outcomeReceipt)
        ? rawResponse.outcomeReceipt
        : buildRepairOutcomeReceiptSummary({
            productId: submittedProductId,
            variantTargetId: submittedVariantTargetId,
            executionMode: BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT,
            isTestContextActive: submittedIsTestContextActive,
            fenceEvaluation: rawResponse.fenceEvaluation || null,
            preconditionEvaluation: rawResponse.preconditionEvaluation || null,
            submittedDestinations,
            submittedValuesByDestination: submittedValuesByDest,
            unchangedDestinations: unchangedList,
            blockedFields,
            skippedKeys,
            unsupportedKeys,
            readBackVerified: false,
            completedAt: completedIso
          });

      const basePreflightMsg =
        rawResponse.message ||
        rawResponse.error ||
        (preflightPassedCleanly
          ? `No-write preflight passed (${preflightValidatedDestinations.length} field(s) validated; 0 Shopify writes executed). Drafts and approvals remain staged.`
          : "No-write preflight reported blocked or invalid fields (0 Shopify writes executed).");

      const combinedPreflightMsg =
        localBlockedKeys.length > 0
          ? `${basePreflightMsg} (${localBlockedKeys.length} locally blocked field${
              localBlockedKeys.length === 1 ? " was" : "s were"
            } held back: ${localBlockedKeys.join(", ")}.)`
          : basePreflightMsg;

      setLastSaveReport({
        submissionId: pendingSub.submissionId,
        productId: submittedProductId,
        variantTargetId: submittedVariantTargetId,
        responseVariantTarget,
        executionMode: BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT,
        isNoWritePreflight: true,
        writesExecuted: false,
        isTestContextActive: submittedIsTestContextActive,
        completedAt: completedIso,
        overallOutcome: preflightPassedCleanly
          ? "NO_WRITE_PREFLIGHT_PASSED"
          : String(rawResponse.status || "") === "FENCE_REJECTED"
            ? "FENCE_REJECTED_NO_WRITE"
            : String(rawResponse.status || "") === "PRECONDITION_BLOCKED"
              ? "PRECONDITION_BLOCKED_NO_WRITE"
              : "PREFLIGHT_BLOCKED_NO_WRITE",
        writerStatus: String(
          rawResponse.status ||
            (preflightPassedCleanly
              ? "NO_WRITE_PREFLIGHT_PASSED"
              : "PREFLIGHT_BLOCKED_NO_WRITE")
        ),
        message: combinedPreflightMsg,
        submittedDestinations,
        submittedValuesByDestination: submittedValuesByDest,
        preflightValidatedDestinations,
        verifiedDestinations: [],
        blockedFields,
        skippedKeys,
        unsupportedKeys,
        unchanged: unchangedList,
        unresolvedChanges,
        conflicts,
        errors: errorsList,
        unconfirmedDestinations: [],
        readBackVerified: false,
        fenceEvaluation: rawResponse.fenceEvaluation || null,
        preconditionEvaluation: rawResponse.preconditionEvaluation || null,
        outcomeReceipt: preflightOutcomeReceipt,
        telemetryReceiptMeta: rawResponse.telemetryReceiptMeta || null,
        cancellationBounds: describeRepairCancellationBounds("pre_submit")
      });

      setActiveSaveSubmission(null);
      return;
    }

    // ── REAL WRITE EXECUTION RESPONSE HANDLING ──
    const verifiedList = Array.isArray(rawResponse.verifiedDestinations)
      ? rawResponse.verifiedDestinations
      : [];
    const readBackVerified = rawResponse.readBackVerified === true;

    const hasReturnedProductMetafields = Boolean(
      rawResponse.currentMetafields &&
      typeof rawResponse.currentMetafields === "object" &&
      !Array.isArray(rawResponse.currentMetafields)
    );
    const hasReturnedVariantMetafields = Boolean(
      rawResponse.currentVariantMetafields &&
      typeof rawResponse.currentVariantMetafields === "object" &&
      !Array.isArray(rawResponse.currentVariantMetafields) &&
      rawResponse.variantMetafieldsReadComplete === true &&
      submittedVariantTargetId &&
      responseVariantTarget === submittedVariantTargetId
    );
    const returnedNativeTargets =
      rawResponse.nativeTargets &&
      typeof rawResponse.nativeTargets === "object" &&
      !Array.isArray(rawResponse.nativeTargets) &&
      (!rawResponse.nativeTargets.productId ||
        rawResponse.nativeTargets.productId === submittedProductId)
        ? rawResponse.nativeTargets
        : null;

    const canConfirmClientSideVerifiedDest = (vDest) => {
      if (
        vDest === "native_shipping_weight" ||
        vDest === "native_image_alt" ||
        (typeof vDest === "string" && vDest.startsWith("native_image_alts_"))
      ) {
        return false;
      }
      const contract = getFieldContractByDestination(vDest);
      if (vDest === "native_price") {
        if (!returnedNativeTargets) return false;
        const unverifiedNativeList = Array.isArray(returnedNativeTargets.unverifiedFields)
          ? returnedNativeTargets.unverifiedFields
          : [];
        return Boolean(
          submittedVariantTargetId &&
          responseVariantTarget === submittedVariantTargetId &&
          !unverifiedNativeList.includes("price") &&
          typeof returnedNativeTargets.price === "string" &&
          returnedNativeTargets.price === submittedValuesByDest["native_price"]
        );
      }
      const isVariantMetafieldDest =
        (contract?.owner === "PRODUCTVARIANT" && contract?.namespace !== "native") ||
        BENCH_V2_CONNECTED_VARIANT_DESTINATIONS.has(vDest);
      if (isVariantMetafieldDest) {
        return Boolean(
          submittedVariantTargetId &&
          responseVariantTarget === submittedVariantTargetId &&
          rawResponse.variantMetafieldsReadComplete === true &&
          hasReturnedVariantMetafields &&
          Object.prototype.hasOwnProperty.call(rawResponse.currentVariantMetafields, vDest)
        );
      }
      if (BENCH_V2_CONNECTED_NATIVE_PRODUCT_DESTINATIONS.has(vDest)) {
        if (!returnedNativeTargets) return false;
        const unverifiedNativeList = Array.isArray(returnedNativeTargets.unverifiedFields)
          ? returnedNativeTargets.unverifiedFields
          : [];
        if (vDest === "native_title") {
          return (
            !unverifiedNativeList.includes("productTitle") &&
            typeof returnedNativeTargets.productTitle === "string"
          );
        }
        if (vDest === "native_description") {
          return (
            !unverifiedNativeList.includes("descriptionHtml") &&
            typeof returnedNativeTargets.descriptionHtml === "string"
          );
        }
        if (vDest === "native_seo_title") {
          return (
            !unverifiedNativeList.includes("seo") &&
            typeof returnedNativeTargets.seo?.title === "string"
          );
        }
        if (vDest === "native_seo_description") {
          return (
            !unverifiedNativeList.includes("seo") &&
            typeof returnedNativeTargets.seo?.description === "string"
          );
        }
      }
      return Boolean(
        hasReturnedProductMetafields &&
        rawResponse.metafieldsReadComplete === true &&
        Object.prototype.hasOwnProperty.call(rawResponse.currentMetafields, vDest)
      );
    };

    const confirmedVerifiedList = verifiedList.filter((vDest) =>
      canConfirmClientSideVerifiedDest(vDest)
    );
    const confirmedVerifiedSet = new Set(confirmedVerifiedList);

    const hasVerifiedNativeDestination = confirmedVerifiedList.some(
      (vDest) =>
        BENCH_V2_CONNECTED_NATIVE_PRODUCT_DESTINATIONS.has(vDest) ||
        vDest === "native_price"
    );

    const unconfirmedDestinations = submittedDestinations.filter(
      (dest) =>
        !confirmedVerifiedSet.has(dest) &&
        !Object.prototype.hasOwnProperty.call(blockedFields, dest) &&
        !Object.prototype.hasOwnProperty.call(unresolvedChanges, dest) &&
        !Object.prototype.hasOwnProperty.call(conflicts, dest) &&
        !skippedKeys.includes(dest) &&
        !unsupportedKeys.includes(dest) &&
        !unchangedList.includes(dest)
    );

    for (const skippedDest of skippedKeys) {
      if (
        typeof skippedDest === "string" &&
        skippedDest.trim() !== "" &&
        submittedDestinations.includes(skippedDest) &&
        !confirmedVerifiedSet.has(skippedDest) &&
        !Object.prototype.hasOwnProperty.call(blockedFields, skippedDest) &&
        !Object.prototype.hasOwnProperty.call(unresolvedChanges, skippedDest)
      ) {
        unresolvedChanges[skippedDest] = {
          reason: "Destination was skipped by the writer endpoint without saving.",
          expected: submittedValuesByDest[skippedDest] ?? "Submitted proposal",
          actual: "Skipped"
        };
      }
    }

    if (
      confirmedVerifiedList.length > 0 &&
      (hasReturnedProductMetafields ||
        hasReturnedVariantMetafields ||
        (hasVerifiedNativeDestination && returnedNativeTargets))
    ) {
      setBaselineByProduct((prev) => {
        const existingSnap = prev[submittedProductId];
        if (!existingSnap || existingSnap.productId !== submittedProductId) return prev;

        const updatedMetafields = { ...(existingSnap.currentMetafields || {}) };
        const updatedTypes = { ...(existingSnap.currentMetafieldTypes || {}) };

        let updatedVariantMetafields = existingSnap.currentVariantMetafields
          ? { ...existingSnap.currentVariantMetafields }
          : null;
        let updatedVariantTypes = existingSnap.currentVariantMetafieldTypes
          ? { ...existingSnap.currentVariantMetafieldTypes }
          : null;
        let updatedVariantIds = existingSnap.currentVariantMetafieldIds
          ? { ...existingSnap.currentVariantMetafieldIds }
          : null;
        let nextVariantReadComplete = existingSnap.variantMetafieldsReadComplete === true;

        const existingNativeTargets =
          existingSnap.nativeTargets && typeof existingSnap.nativeTargets === "object"
            ? existingSnap.nativeTargets
            : {};
        let updatedNativeTargets = {
          ...existingNativeTargets,
          seo:
            existingNativeTargets.seo && typeof existingNativeTargets.seo === "object"
              ? { ...existingNativeTargets.seo }
              : { title: null, description: null }
        };
        let nextProductTitle = existingSnap.productTitle;

        for (const vDest of confirmedVerifiedList) {
          const contract = getFieldContractByDestination(vDest);
          const isVariantMetafieldDest =
            (contract?.owner === "PRODUCTVARIANT" && contract?.namespace !== "native") ||
            BENCH_V2_CONNECTED_VARIANT_DESTINATIONS.has(vDest);

          if (vDest === "native_price") {
            if (!returnedNativeTargets) continue;
            const unverifiedNativeList = Array.isArray(returnedNativeTargets.unverifiedFields)
              ? returnedNativeTargets.unverifiedFields
              : [];
            if (
              submittedVariantTargetId &&
              responseVariantTarget === submittedVariantTargetId &&
              existingSnap.primaryVariantId === submittedVariantTargetId &&
              !unverifiedNativeList.includes("price") &&
              typeof returnedNativeTargets.price === "string" &&
              returnedNativeTargets.price === submittedValuesByDest["native_price"]
            ) {
              const verifiedPriceStr = returnedNativeTargets.price;
              updatedNativeTargets.price = verifiedPriceStr;
              if (Array.isArray(updatedNativeTargets.variants?.edges)) {
                updatedNativeTargets.variants = {
                  ...updatedNativeTargets.variants,
                  edges: updatedNativeTargets.variants.edges.map((edge) =>
                    edge?.node?.id === submittedVariantTargetId
                      ? {
                          ...edge,
                          node: {
                            ...edge.node,
                            price: verifiedPriceStr
                          }
                        }
                      : edge
                  )
                };
              }
            }
          } else if (BENCH_V2_CONNECTED_NATIVE_PRODUCT_DESTINATIONS.has(vDest)) {
            if (!returnedNativeTargets) continue;
            const unverifiedNativeList = Array.isArray(returnedNativeTargets.unverifiedFields)
              ? returnedNativeTargets.unverifiedFields
              : [];

            if (
              vDest === "native_title" &&
              !unverifiedNativeList.includes("productTitle") &&
              typeof returnedNativeTargets.productTitle === "string"
            ) {
              updatedNativeTargets.productTitle = returnedNativeTargets.productTitle;
              nextProductTitle = returnedNativeTargets.productTitle;
            } else if (
              vDest === "native_description" &&
              !unverifiedNativeList.includes("descriptionHtml") &&
              typeof returnedNativeTargets.descriptionHtml === "string"
            ) {
              updatedNativeTargets.descriptionHtml = returnedNativeTargets.descriptionHtml;
            } else if (
              vDest === "native_seo_title" &&
              !unverifiedNativeList.includes("seo") &&
              returnedNativeTargets.seo &&
              typeof returnedNativeTargets.seo === "object" &&
              typeof returnedNativeTargets.seo.title === "string"
            ) {
              updatedNativeTargets.seo = {
                ...(updatedNativeTargets.seo || {}),
                title: returnedNativeTargets.seo.title
              };
            } else if (
              vDest === "native_seo_description" &&
              !unverifiedNativeList.includes("seo") &&
              returnedNativeTargets.seo &&
              typeof returnedNativeTargets.seo === "object" &&
              typeof returnedNativeTargets.seo.description === "string"
            ) {
              updatedNativeTargets.seo = {
                ...(updatedNativeTargets.seo || {}),
                description: returnedNativeTargets.seo.description
              };
            }
          } else if (isVariantMetafieldDest) {
            if (
              hasReturnedVariantMetafields &&
              existingSnap.primaryVariantId === submittedVariantTargetId &&
              Object.prototype.hasOwnProperty.call(rawResponse.currentVariantMetafields, vDest)
            ) {
              if (!updatedVariantMetafields) updatedVariantMetafields = {};
              if (!updatedVariantTypes) updatedVariantTypes = {};
              updatedVariantMetafields[vDest] = rawResponse.currentVariantMetafields[vDest];
              const returnedVarType =
                rawResponse.currentVariantMetafieldTypes?.[vDest] ||
                existingSnap.liveVariantDefinitions?.[vDest]?.type ||
                null;
              if (returnedVarType) {
                updatedVariantTypes[vDest] = returnedVarType;
              }
              if (
                rawResponse.currentVariantMetafieldIds &&
                typeof rawResponse.currentVariantMetafieldIds === "object" &&
                rawResponse.currentVariantMetafieldIds[vDest]
              ) {
                if (!updatedVariantIds) updatedVariantIds = {};
                updatedVariantIds[vDest] = rawResponse.currentVariantMetafieldIds[vDest];
              }
              nextVariantReadComplete = rawResponse.variantMetafieldsReadComplete === true;
            }
          } else if (
            hasReturnedProductMetafields &&
            Object.prototype.hasOwnProperty.call(rawResponse.currentMetafields, vDest)
          ) {
            updatedMetafields[vDest] = rawResponse.currentMetafields[vDest];
            const returnedProdType =
              rawResponse.currentMetafieldTypes?.[vDest] ||
              existingSnap.liveDefinitions?.[vDest]?.type ||
              null;
            if (!updatedTypes[vDest] && returnedProdType) {
              updatedTypes[vDest] = returnedProdType;
            }
          }
        }

        return {
          ...prev,
          [submittedProductId]: {
            ...existingSnap,
            productTitle: nextProductTitle,
            nativeTargets: updatedNativeTargets,
            currentMetafields: updatedMetafields,
            currentMetafieldTypes: updatedTypes,
            currentVariantMetafields: updatedVariantMetafields,
            currentVariantMetafieldTypes: updatedVariantTypes,
            currentVariantMetafieldIds: updatedVariantIds,
            variantMetafieldsReadComplete: nextVariantReadComplete,
            // Clear revision token until revalidator.revalidate() returns the fresh complete snapshot
            baselineRevisionToken: null,
            loadedAt: new Date().toISOString()
          }
        };
      });

      if (
        confirmedVerifiedSet.has("native_title") &&
        returnedNativeTargets &&
        typeof returnedNativeTargets.productTitle === "string" &&
        returnedNativeTargets.productTitle.trim() !== ""
      ) {
        const verifiedTitle = returnedNativeTargets.productTitle;
        setKnownProductsById((prev) => {
          const existing = prev[submittedProductId] || {
            id: submittedProductId,
            title: verifiedTitle,
            pieceName: null
          };
          return {
            ...prev,
            [submittedProductId]: {
              ...existing,
              title: verifiedTitle
            }
          };
        });
      }
    }

    // Clear drafts and exact-value approvals ONLY for destinations confirmed
    // saved & readback-verified whose local draft still matches the submitted value.
    // Blocked, partial, failed, and unconfirmed destinations stay staged for honest review.
    if (confirmedVerifiedSet.size > 0) {
      setProposedByProduct((prev) => {
        const prodMap = { ...(prev[submittedProductId] || {}) };
        for (const vDest of confirmedVerifiedSet) {
          const currentEntry = prodMap[vDest];
          const currentVal =
            currentEntry && typeof currentEntry === "object"
              ? currentEntry.value
              : currentEntry;
          if (currentVal === submittedValuesByDest[vDest]) {
            delete prodMap[vDest];
          }
        }
        return { ...prev, [submittedProductId]: prodMap };
      });

      setApprovalsByProduct((prev) => {
        const prodApprovals = { ...(prev[submittedProductId] || {}) };
        for (const vDest of confirmedVerifiedSet) {
          const rec = prodApprovals[vDest];
          if (rec && rec.approvedValue === submittedValuesByDest[vDest]) {
            delete prodApprovals[vDest];
          }
        }
        return { ...prev, [submittedProductId]: prodApprovals };
      });
    }

    const nonVerifiedProblemDestinations = [
      ...Object.keys(blockedFields),
      ...Object.keys(unresolvedChanges),
      ...Object.keys(conflicts),
      ...unconfirmedDestinations,
      ...unsupportedKeys,
      ...skippedKeys.filter((k) => submittedDestinations.includes(k) && !confirmedVerifiedSet.has(k))
    ];

    if (nonVerifiedProblemDestinations.length > 0) {
      openDrawersForDestinations(nonVerifiedProblemDestinations);
    }

    const hasAnyBlockedOrUnresolved =
      Object.keys(blockedFields).length > 0 ||
      Object.keys(unresolvedChanges).length > 0 ||
      Object.keys(conflicts).length > 0 ||
      unconfirmedDestinations.length > 0 ||
      unsupportedKeys.length > 0;

    const rawStatusStr = String(
      rawResponse.status || (rawResponse.success ? "OK" : "FAILED")
    );

    const effectiveOverallOutcome =
      rawResponse.success === true &&
      rawStatusStr === "REPAIRED" &&
      readBackVerified &&
      !hasAnyBlockedOrUnresolved &&
      confirmedVerifiedList.length === submittedDestinations.length
        ? "ALL_SUBMITTED_DESTINATIONS_VERIFIED"
        : rawResponse.success === true &&
            rawStatusStr === "NO_CHANGES_REQUIRED" &&
            !hasAnyBlockedOrUnresolved &&
            confirmedVerifiedList.length === 0
          ? "NO_CHANGES_REQUIRED"
          : confirmedVerifiedList.length > 0
            ? "PARTIAL_OR_UNRESOLVED_WRITE_OUTCOME"
            : rawStatusStr === "FENCE_REJECTED"
              ? "FENCE_REJECTED_NO_WRITE"
              : rawStatusStr === "PRECONDITION_BLOCKED"
                ? "PRECONDITION_BLOCKED_NO_WRITE"
                : unconfirmedDestinations.length > 0
                  ? "UNCONFIRMED_WRITE_OUTCOME"
                  : "WRITE_FAILED_OR_BLOCKED";

    const effectiveWriterStatus =
      hasAnyBlockedOrUnresolved && confirmedVerifiedList.length > 0
        ? "PARTIAL_SUCCESS"
        : rawStatusStr;

    const serverBaseMsg =
      rawResponse.message ||
      rawResponse.error ||
      "Save finished. Review the field results below.";

    const combinedMessage =
      localBlockedKeys.length > 0
        ? `${serverBaseMsg} (${localBlockedKeys.length} locally blocked field${
            localBlockedKeys.length === 1 ? " was" : "s were"
          } not sent: ${localBlockedKeys.join(", ")}.)`
        : serverBaseMsg;

    const completedIso = new Date().toISOString();
    const resolvedOutcomeReceipt =
      isPlainRecordObject(rawResponse.outcomeReceipt) && localBlockedKeys.length === 0
        ? rawResponse.outcomeReceipt
        : buildRepairOutcomeReceiptSummary({
            productId: submittedProductId,
            variantTargetId: submittedVariantTargetId,
            executionMode: BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE,
            isTestContextActive: submittedIsTestContextActive,
            fenceEvaluation: rawResponse.fenceEvaluation || null,
            preconditionEvaluation: rawResponse.preconditionEvaluation || null,
            submittedDestinations,
            submittedValuesByDestination: submittedValuesByDest,
            verifiedDestinations: confirmedVerifiedList,
            unchangedDestinations: unchangedList,
            blockedFields,
            skippedKeys,
            unsupportedKeys,
            unresolvedChanges,
            conflicts,
            unconfirmedDestinations,
            readBackVerified: Boolean(readBackVerified && localBlockedKeys.length === 0),
            completedAt: completedIso
          });

    const cancellationStage =
      confirmedVerifiedList.length > 0
        ? "post_save_completed"
        : unconfirmedDestinations.length > 0
          ? "request_in_flight"
          : "pre_submit";

    setLastSaveReport({
      submissionId: pendingSub.submissionId,
      productId: submittedProductId,
      variantTargetId: submittedVariantTargetId,
      responseVariantTarget,
      executionMode: BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE,
      isNoWritePreflight: false,
      writesExecuted: confirmedVerifiedList.length > 0 || unconfirmedDestinations.length > 0,
      isTestContextActive: submittedIsTestContextActive,
      completedAt: completedIso,
      overallOutcome: effectiveOverallOutcome,
      writerStatus: effectiveWriterStatus,
      message: combinedMessage,
      submittedDestinations,
      submittedValuesByDestination: submittedValuesByDest,
      preflightValidatedDestinations: [],
      verifiedDestinations: confirmedVerifiedList,
      blockedFields,
      skippedKeys,
      unsupportedKeys,
      unchanged: unchangedList,
      unresolvedChanges,
      conflicts,
      errors: errorsList,
      unconfirmedDestinations,
      readBackVerified: Boolean(readBackVerified && localBlockedKeys.length === 0),
      fenceEvaluation: rawResponse.fenceEvaluation || null,
      preconditionEvaluation: rawResponse.preconditionEvaluation || null,
      outcomeReceipt: resolvedOutcomeReceipt,
      telemetryReceiptMeta: rawResponse.telemetryReceiptMeta || null,
      cancellationBounds: describeRepairCancellationBounds(cancellationStage)
    });

    setActiveSaveSubmission(null);
    // Avoid redundant store reload when server rejected cleanly before any write
    if (
      rawStatusStr !== "FENCE_REJECTED" &&
      rawStatusStr !== "PRECONDITION_BLOCKED" &&
      rawStatusStr !== "REPAIR_BLOCKED"
    ) {
      revalidator.revalidate();
    }
  }, [
    writerFetcher.state,
    writerFetcher.data,
    revalidator,
    setBaselineByProduct,
    setKnownProductsById,
    setProposedByProduct,
    setApprovalsByProduct,
    openDrawersForDestinations
  ]);

  const submitApprovedChangesInternal = (options = {}) => {
    setClientPrevalidationBanner(null);

    const safeOptions = isPlainRecordObject(options) ? options : {};
    const rawRequestedExecutionMode =
      safeOptions.executionMode !== undefined ? safeOptions.executionMode : null;
    const effectiveRawTestContext =
      safeOptions.testExecutionContext !== undefined
        ? safeOptions.testExecutionContext
        : activeTestExecutionContextRef.current;

    const currentBaseline = currentBaselineRef.current;
    const isAiScanBusy = Boolean(isAiScanBusyRef.current);
    const isRefChoicesBusy = Boolean(isRefChoicesBusyRef.current);

    if (isWriterBusy || isAiScanBusy || isRefChoicesBusy || isJsonImportBusy) {
      const inFlightCancelBounds = describeRepairCancellationBounds("request_in_flight");
      setClientPrevalidationBanner({
        tone: "warning",
        title: isWriterBusy
          ? "Save or preflight request already in progress"
          : isAiScanBusy
            ? "AI Scan in progress"
            : isJsonImportBusy
              ? "JSON draft import in progress"
              : "Reference choices load in progress",
        reasons: [
          isWriterBusy
            ? `Wait for the current request to finish before submitting again. ${inFlightCancelBounds.summary}`
            : isAiScanBusy
              ? "Wait for the current AI Scan to finish before saving."
              : isJsonImportBusy
                ? "Wait for the current JSON draft import to finish before saving."
                : "Wait for the current reference choices load to finish before saving."
        ]
      });
      return;
    }

    // Parse explicit `testExecutionContext` & `executionMode` fail-closed.
    // NEVER infer Clone Test Mode from product title, and NEVER drop or downgrade
    // a malformed active test context into normal unfenced mode.
    const parsedContext = parseTestExecutionContext(
      effectiveRawTestContext,
      rawRequestedExecutionMode
    );

    if (!parsedContext.contextValid) {
      const errReason =
        parsedContext.errorMessage ||
        "Invalid testExecutionContext or executionMode configuration.";
      const invalidCtxId = `bench_v2_ctx_rejected_${Date.now()}_${Math.random()
        .toString(36)
        .slice(2, 8)}`;

      setClientPrevalidationBanner({
        tone: "error",
        title: parsedContext.isTestContextActive
          ? "Clone Test Fence blocked submission (nothing was sent)"
          : "Invalid execution mode (nothing was sent)",
        reasons: [
          errReason,
          describeRepairCancellationBounds("pre_submit").summary
        ]
      });

      const rejectedFenceObj = Object.freeze({
        isTestContextActive: parsedContext.isTestContextActive,
        executionMode: parsedContext.executionMode,
        isNoWritePreflight: false,
        allowed: false,
        status: parsedContext.isTestContextActive
          ? "FENCE_REJECTED"
          : "INVALID_EXECUTION_MODE",
        code: parsedContext.errorCode,
        reason: errReason,
        violations: Object.freeze([
          Object.freeze({ code: parsedContext.errorCode, message: errReason })
        ])
      });

      setLastSaveReport({
        submissionId: invalidCtxId,
        productId: activeProductId,
        variantTargetId: null,
        responseVariantTarget: null,
        executionMode: parsedContext.executionMode,
        isNoWritePreflight: false,
        writesExecuted: false,
        isTestContextActive: parsedContext.isTestContextActive,
        completedAt: new Date().toISOString(),
        overallOutcome: parsedContext.isTestContextActive
          ? "FENCE_REJECTED_NO_WRITE"
          : "WRITE_FAILED_OR_BLOCKED",
        writerStatus: rejectedFenceObj.status,
        message: `${errReason} Zero changes were sent to Shopify.`,
        submittedDestinations: [],
        submittedValuesByDestination: {},
        preflightValidatedDestinations: [],
        verifiedDestinations: [],
        blockedFields: {},
        skippedKeys: [],
        unsupportedKeys: [],
        unchanged: [],
        unresolvedChanges: {},
        conflicts: {},
        errors: [{ code: parsedContext.errorCode, message: errReason }],
        unconfirmedDestinations: [],
        readBackVerified: true,
        fenceEvaluation: rejectedFenceObj,
        preconditionEvaluation: null,
        outcomeReceipt: buildRepairOutcomeReceiptSummary({
          productId: activeProductId,
          executionMode: parsedContext.executionMode,
          isTestContextActive: parsedContext.isTestContextActive,
          fenceEvaluation: rejectedFenceObj,
          readBackVerified: true
        }),
        telemetryReceiptMeta: null,
        cancellationBounds: describeRepairCancellationBounds("pre_submit")
      });
      return;
    }

    const effectiveExecutionMode = parsedContext.executionMode;
    const isNoWritePreflight =
      effectiveExecutionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT;
    const isTestContextActive = parsedContext.isTestContextActive;

    if (!currentBaseline || currentBaseline.productId !== activeProductId) {
      setClientPrevalidationBanner({
        tone: "error",
        title: isNoWritePreflight
          ? "Cannot run preflight: Product data not loaded"
          : "Cannot save: Product data not loaded",
        reasons: [`Live product baseline is not loaded for ${activeProductTitle}.`]
      });
      return;
    }

    // Derive fail-closed clone policy exception context ONLY when activeProductId
    // matches the authorized Stage Test clone AND validated testExecutionContext
    // explicitly specifies strict boolean `allowClonePolicyHeldFields === true`.
    const effectivePolicyContext =
      isTestContextActive &&
      parsedContext.contextValid &&
      parsedContext.context?.allowClonePolicyHeldFields === true
        ? buildContractPolicyContext(activeProductId, null, true)
        : null;

    const approvalEntries = Object.entries(currentApprovalsMap || {});
    if (approvalEntries.length === 0) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: isNoWritePreflight
          ? "Nothing approved for no-write preflight"
          : "Nothing approved to save",
        reasons: [
          "No fields are approved for this product. Edit or review a connected field (where ready on this product) and check Approve first."
        ]
      });
      return;
    }

    const prevalidationErrors = [];
    const localBlockedFields = {};
    const safePlanToSubmit = {};
    const safeNativeChangesToSubmit = {};
    const safeExplicitReferenceReplacementsToSubmit = {};
    const verifiedApprovalsForPreconditions = {};
    let requiredVariantTargetId = null;

    const recordLocalPreflightBlock = (destKey, reasonText) => {
      const cleanReason =
        typeof reasonText === "string" && reasonText.trim() !== ""
          ? reasonText.trim()
          : "Blocked during client prevalidation.";
      localBlockedFields[destKey] = cleanReason;
      prevalidationErrors.push(`[${destKey}] ${cleanReason}`);
    };

    for (const [destKey, approvalRec] of approvalEntries) {
      const contract = effectivePolicyContext
        ? resolveEffectiveFieldContract(destKey, effectivePolicyContext)
        : getFieldContractByDestination(destKey);
      if (
        !contract ||
        !isDestinationWritableForContext(contract, effectivePolicyContext)
      ) {
        recordLocalPreflightBlock(
          destKey,
          "Not an eligible writable destination."
        );
        continue;
      }

      const rawPropEntry = currentProposedMap[destKey];
      const currentProposedValue = getProposalValueString(rawPropEntry);
      const allowExplicitReplacement = hasExplicitReferenceReplacementFlag(
        rawPropEntry,
        destKey,
        currentProposedValue
      );

      const keepOrigRec = currentKeepOriginalMap[destKey] || null;
      if (
        keepOrigRec &&
        isKeepOriginalRecordValid({
          keepOriginalRecord: keepOrigRec,
          productId: activeProductId,
          destinationKey: destKey,
          currentProposedValue,
          baselineSnapshot: currentBaseline,
          policyContext: effectivePolicyContext
        })
      ) {
        recordLocalPreflightBlock(
          destKey,
          "Marked Keep Original; cannot be submitted for Save."
        );
        continue;
      }

      const fidelity = checkExistingWriterStringFidelity(currentProposedValue);
      if (!fidelity.faithful) {
        recordLocalPreflightBlock(destKey, fidelity.reason);
        continue;
      }

      const validation = validateBatch1ProposedValue({
        productId: activeProductId,
        destinationKey: destKey,
        proposedValue: currentProposedValue,
        baselineSnapshot: currentBaseline,
        allowExplicitReferenceListReplacement: allowExplicitReplacement,
        policyContext: effectivePolicyContext
      });

      if (!validation.valid) {
        recordLocalPreflightBlock(destKey, validation.reason);
        continue;
      }

      if (validation.isUnchangedFromStored) {
        recordLocalPreflightBlock(
          destKey,
          "Proposed value matches the saved value; uncheck Approve or enter a changed value."
        );
        continue;
      }

      if (
        contract.owner === "PRODUCT" &&
        contract.destinationKey === "custom.chain_cord_length_in"
      ) {
        const isAiDerivedLengthEntry = Boolean(
          rawPropEntry &&
            typeof rawPropEntry === "object" &&
            !Array.isArray(rawPropEntry) &&
            rawPropEntry.origin === "AI"
        );
        const hasRecordedAiBasisSignature = Boolean(
          approvalRec &&
            typeof approvalRec === "object" &&
            approvalRec.aiHardwareBasisSignature !== undefined &&
            approvalRec.aiHardwareBasisSignature !== null
        );

        if (isAiDerivedLengthEntry || hasRecordedAiBasisSignature) {
          if (
            !isAiDerivedLengthEntry ||
            typeof approvalRec?.aiHardwareBasisSignature !== "string" ||
            approvalRec.aiHardwareBasisSignature === ""
          ) {
            recordLocalPreflightBlock(
              destKey,
              "Approval record for AI studio-stock chain/cord length is out of date or missing verified hardware basis provenance. Review the value and check Approve again."
            );
            continue;
          }

          const hwSupport = evaluateAiHardwareLengthSupport({
            productId: activeProductId,
            rawLengthPropEntry: rawPropEntry,
            baselineSnapshot: currentBaseline,
            proposedMapForProduct: currentProposedMap,
            keepOriginalMapForProduct: currentKeepOriginalMap
          });

          if (!hwSupport.isAiHardwareDerived || !hwSupport.supported) {
            recordLocalPreflightBlock(
              destKey,
              hwSupport.reason ||
                "AI studio-stock chain/cord length proposal is no longer supported by the current hardware state."
            );
            continue;
          }

          if (hwSupport.effectiveHardwareSignature !== approvalRec.aiHardwareBasisSignature) {
            recordLocalPreflightBlock(
              destKey,
              "Studio hardware basis changed since this 18 in length was approved. Review custom.chain_cord_length_in and check Approve again."
            );
            continue;
          }
        }
      }

      const stillValidApproval = isExactValueApprovalValid({
        approvalRecord: approvalRec,
        productId: activeProductId,
        destinationKey: destKey,
        currentProposedValue,
        baselineSnapshot: currentBaseline,
        allowExplicitReferenceListReplacement: allowExplicitReplacement,
        rawProposalEntry: rawPropEntry,
        proposedMapForProduct: currentProposedMap,
        keepOriginalMapForProduct: currentKeepOriginalMap,
        policyContext: effectivePolicyContext
      });

      if (!stillValidApproval) {
        recordLocalPreflightBlock(
          destKey,
          "Approval record is out of date. Please review the value and check Approve again."
        );
        continue;
      }

      if (
        typeof approvalRec?.baselineSignature !== "string" ||
        approvalRec.baselineSignature.trim() === "" ||
        approvalRec.baselineSignature !== validation.baselineObservation?.signature ||
        approvalRec.approvedValue !== validation.normalizedValue ||
        approvalRec.verifiedType !== validation.verifiedActualType
      ) {
        recordLocalPreflightBlock(
          destKey,
          "Approval precondition signature or verified type no longer matches current baseline observation. Please re-approve before saving."
        );
        continue;
      }

      if (isTestContextActive) {
        const perFieldFenceCheck = evaluateBoundedCloneTestFence({
          rawTestExecutionContext: effectiveRawTestContext,
          rawExecutionMode: effectiveExecutionMode,
          intent: "executeRepairPlan",
          isBenchV2OptIn: true,
          rawPieceId: activeProductId,
          resolvedProductGid: activeProductId,
          productLookupComplete: true,
          resolvedServerProductId: currentBaseline.productId,
          liveProductStatus:
            currentBaseline.statusReadComplete === true
              ? currentBaseline.productStatus
              : currentBaseline.nativeTargets?.status || null,
          repairPlan: { [destKey]: validation.normalizedValue },
          nativeChanges:
            destKey === "native_title" ? { title: validation.normalizedValue } : {},
          legacyKeysToRemove: [],
          rawApprovalPreconditions: { [destKey]: approvalRec },
          requireLiveServerProductRead: Boolean(
            currentBaseline.statusReadComplete === true ||
              typeof currentBaseline.nativeTargets?.status === "string"
          )
        });

        if (!perFieldFenceCheck.allowed) {
          recordLocalPreflightBlock(
            destKey,
            perFieldFenceCheck.reason || "Blocked by Clone Test Fence."
          );
          continue;
        }
      }

      if (
        contract.namespace === "shopify" &&
        validation.allowExplicitReferenceListReplacement === true &&
        Array.isArray(validation.removedStoredReferenceGids) &&
        validation.removedStoredReferenceGids.length > 0
      ) {
        if (
          approvalRec?.allowExplicitReferenceListReplacement !== true ||
          approvalRec?.approvedValue !== validation.normalizedValue ||
          approvalRec?.baselineSignature !== validation.baselineObservation?.signature ||
          approvalRec?.restrictedMetaobjectDefinitionId !==
            validation.baselineObservation?.restrictedMetaobjectDefinitionId
        ) {
          recordLocalPreflightBlock(
            destKey,
            "Explicit reference list replacement approval does not match current baseline evidence. Please re-approve before saving."
          );
          continue;
        }
        safeExplicitReferenceReplacementsToSubmit[destKey] = {
          allowExplicitReferenceListReplacement: true,
          productId: approvalRec.productId,
          destinationKey: approvalRec.destinationKey,
          approvedValue: approvalRec.approvedValue,
          baselineSignature: approvalRec.baselineSignature,
          restrictedMetaobjectDefinitionId: approvalRec.restrictedMetaobjectDefinitionId,
          productCategoryId: approvalRec.productCategoryId || null,
          categoryEligibilityStatus: approvalRec.categoryEligibilityStatus || null,
          removedStoredReferenceGids: Array.isArray(approvalRec.removedStoredReferenceGids)
            ? [...approvalRec.removedStoredReferenceGids]
            : [...validation.removedStoredReferenceGids]
        };
      }

      const isNativeShippingWeightDest =
        contract.owner === "INVENTORYITEM" &&
        contract.namespace === "native" &&
        destKey === "native_shipping_weight";

      if (contract.owner === "PRODUCTVARIANT" || isNativeShippingWeightDest) {
        const obsVariantId = validation.baselineObservation?.variantId || null;
        const baselinePrimaryVariantId = currentBaseline?.primaryVariantId || null;
        const isNativeVariantPriceDest =
          contract.owner === "PRODUCTVARIANT" &&
          contract.namespace === "native" &&
          destKey === "native_price";

        if (isNativeVariantPriceDest || isNativeShippingWeightDest) {
          if (
            currentBaseline?.variantsReadComplete !== true ||
            currentBaseline?.variantTargetStatus !== "single_variant_verified" ||
            !isExactProductVariantGid(baselinePrimaryVariantId) ||
            !isExactProductVariantGid(obsVariantId) ||
            obsVariantId !== baselinePrimaryVariantId ||
            approvalRec?.owner !== contract.owner ||
            approvalRec?.variantId !== baselinePrimaryVariantId
          ) {
            recordLocalPreflightBlock(
              destKey,
              isNativeShippingWeightDest
                ? "Single-variant target identity is not verified for this shipping weight approval. Reload product data and re-approve."
                : "Single-variant target identity is not verified for this price approval. Reload product data and re-approve."
            );
            continue;
          }
        } else if (
          currentBaseline?.variantsReadComplete !== true ||
          currentBaseline?.variantTargetStatus !== "single_variant_verified" ||
          currentBaseline?.variantMetafieldsReadComplete !== true ||
          currentBaseline?.variantDefsReadComplete !== true ||
          !isExactProductVariantGid(baselinePrimaryVariantId) ||
          !isExactProductVariantGid(obsVariantId) ||
          obsVariantId !== baselinePrimaryVariantId ||
          approvalRec?.owner !== "PRODUCTVARIANT" ||
          approvalRec?.variantId !== baselinePrimaryVariantId
        ) {
          recordLocalPreflightBlock(
            destKey,
            "Variant target identity or completeness is not verified for this approval. Reload product data and re-approve."
          );
          continue;
        }

        if (requiredVariantTargetId && requiredVariantTargetId !== baselinePrimaryVariantId) {
          recordLocalPreflightBlock(
            destKey,
            `Conflicting variantTargetId detected across approved variant/inventory fields (${requiredVariantTargetId} vs. ${baselinePrimaryVariantId}).`
          );
          continue;
        }
        requiredVariantTargetId = baselinePrimaryVariantId;
      }

      if (destKey === "native_title") {
        safeNativeChangesToSubmit.title = validation.normalizedValue;
      }

      safePlanToSubmit[destKey] = validation.normalizedValue;
      verifiedApprovalsForPreconditions[destKey] = approvalRec;
    }

    const submittedDestinations = Object.keys(safePlanToSubmit);
    const localBlockedDestKeys = Object.keys(localBlockedFields);

    if (submittedDestinations.length === 0) {
      if (localBlockedDestKeys.length > 0) {
        const localOnlySubmissionId = `bench_v2_local_blocked_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 8)}`;

        openDrawersForDestinations(localBlockedDestKeys);

        setClientPrevalidationBanner({
          tone: "error",
          title: `${isNoWritePreflight ? "Preflight" : "Save"} stopped (${
            prevalidationErrors.length
          } issue${prevalidationErrors.length === 1 ? "" : "s"} found — nothing was sent)`,
          reasons: [
            ...prevalidationErrors,
            describeRepairCancellationBounds("pre_submit").summary
          ]
        });

        const completedIso = new Date().toISOString();
        const localBlockedOutcomeReceipt = buildRepairOutcomeReceiptSummary({
          productId: activeProductId,
          variantTargetId: null,
          executionMode: effectiveExecutionMode,
          isTestContextActive,
          submittedDestinations: [],
          submittedValuesByDestination: {},
          blockedFields: { ...localBlockedFields },
          readBackVerified: true,
          completedAt: completedIso
        });

        setLastSaveReport({
          submissionId: localOnlySubmissionId,
          productId: activeProductId,
          variantTargetId: null,
          responseVariantTarget: null,
          executionMode: effectiveExecutionMode,
          isNoWritePreflight,
          writesExecuted: false,
          isTestContextActive,
          completedAt: completedIso,
          overallOutcome: isNoWritePreflight
            ? "PREFLIGHT_BLOCKED_NO_WRITE"
            : "WRITE_FAILED_OR_BLOCKED",
          writerStatus: "REPAIR_BLOCKED",
          message: `No changes were sent to Shopify because ${localBlockedDestKeys.length} approved field${
            localBlockedDestKeys.length === 1 ? " was" : "s were"
          } blocked during preflight checks (${localBlockedDestKeys.join(", ")}).`,
          submittedDestinations: [],
          submittedValuesByDestination: {},
          preflightValidatedDestinations: [],
          verifiedDestinations: [],
          blockedFields: { ...localBlockedFields },
          skippedKeys: [],
          unsupportedKeys: [],
          unchanged: [],
          unresolvedChanges: {},
          conflicts: {},
          errors: localBlockedDestKeys.map((dest) => ({
            destination: dest,
            message: localBlockedFields[dest]
          })),
          unconfirmedDestinations: [],
          readBackVerified: true,
          fenceEvaluation: null,
          preconditionEvaluation: null,
          outcomeReceipt: localBlockedOutcomeReceipt,
          telemetryReceiptMeta: null,
          cancellationBounds: describeRepairCancellationBounds("pre_submit")
        });
        return;
      }

      setClientPrevalidationBanner({
        tone: "warning",
        title: "No eligible approved changes",
        reasons: ["No valid approved changes remained after preflight checks."]
      });
      return;
    }

    const approvalPreconditionsPayload = buildApprovalPreconditionsPayload({
      productId: activeProductId,
      submittedValuesByDestination: safePlanToSubmit,
      approvalsMapForProduct: verifiedApprovalsForPreconditions
    });

    const missingPreconditionKeys = submittedDestinations.filter(
      (dKey) => !isPlainRecordObject(approvalPreconditionsPayload[dKey])
    );
    if (missingPreconditionKeys.length > 0) {
      setClientPrevalidationBanner({
        tone: "error",
        title: "Save stopped — missing exact approval preconditions (nothing was sent)",
        reasons: missingPreconditionKeys.map(
          (dKey) =>
            `[${dKey}] Approval precondition record could not be assembled; please uncheck and re-check Approve.`
        )
      });
      return;
    }

    // Final whole-bundle Clone Test Fence check when Clone Test Mode is active
    if (isTestContextActive) {
      const bundleFenceEval = evaluateBoundedCloneTestFence({
        rawTestExecutionContext: effectiveRawTestContext,
        rawExecutionMode: effectiveExecutionMode,
        intent: "executeRepairPlan",
        isBenchV2OptIn: true,
        rawPieceId: activeProductId,
        resolvedProductGid: activeProductId,
        productLookupComplete: true,
        resolvedServerProductId: currentBaseline.productId,
        liveProductStatus:
          currentBaseline.statusReadComplete === true
            ? currentBaseline.productStatus
            : currentBaseline.nativeTargets?.status || null,
        repairPlan: safePlanToSubmit,
        nativeChanges: safeNativeChangesToSubmit,
        legacyKeysToRemove: [],
        rawApprovalPreconditions: approvalPreconditionsPayload,
        requireLiveServerProductRead: Boolean(
          currentBaseline.statusReadComplete === true ||
            typeof currentBaseline.nativeTargets?.status === "string"
        )
      });

      if (!bundleFenceEval.allowed) {
        const fenceBlockMap = { ...localBlockedFields };
        for (const destKey of submittedDestinations) {
          fenceBlockMap[destKey] =
            bundleFenceEval.reason || "Blocked by Clone Test Fence.";
        }
        const fenceStopId = `bench_v2_fence_blocked_${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 8)}`;

        openDrawersForDestinations(Object.keys(fenceBlockMap));

        setClientPrevalidationBanner({
          tone: "error",
          title: "Clone Test Fence blocked submission (nothing was sent)",
          reasons: [
            ...bundleFenceEval.violations.map((v) => v.message),
            describeRepairCancellationBounds("pre_submit").summary
          ]
        });

        const completedIso = new Date().toISOString();
        setLastSaveReport({
          submissionId: fenceStopId,
          productId: activeProductId,
          variantTargetId: requiredVariantTargetId,
          responseVariantTarget: null,
          executionMode: effectiveExecutionMode,
          isNoWritePreflight,
          writesExecuted: false,
          isTestContextActive: true,
          completedAt: completedIso,
          overallOutcome: "FENCE_REJECTED_NO_WRITE",
          writerStatus: "FENCE_REJECTED",
          message: `${bundleFenceEval.reason} Zero changes were sent to Shopify.`,
          submittedDestinations: [],
          submittedValuesByDestination: {},
          preflightValidatedDestinations: [],
          verifiedDestinations: [],
          blockedFields: fenceBlockMap,
          skippedKeys: [],
          unsupportedKeys: [],
          unchanged: [],
          unresolvedChanges: {},
          conflicts: {},
          errors: bundleFenceEval.violations.map((v) => ({
            code: v.code,
            message: v.message
          })),
          unconfirmedDestinations: [],
          readBackVerified: true,
          fenceEvaluation: bundleFenceEval,
          preconditionEvaluation: null,
          outcomeReceipt: buildRepairOutcomeReceiptSummary({
            productId: activeProductId,
            variantTargetId: requiredVariantTargetId,
            executionMode: effectiveExecutionMode,
            isTestContextActive: true,
            fenceEvaluation: bundleFenceEval,
            submittedDestinations,
            submittedValuesByDestination: safePlanToSubmit,
            blockedFields: fenceBlockMap,
            readBackVerified: true,
            completedAt: completedIso
          }),
          telemetryReceiptMeta: null,
          cancellationBounds: describeRepairCancellationBounds("pre_submit")
        });
        return;
      }
    }

    if (localBlockedDestKeys.length > 0) {
      openDrawersForDestinations(localBlockedDestKeys);
      setClientPrevalidationBanner({
        tone: "warning",
        title: `${isNoWritePreflight ? "Validating" : "Saving"} ${
          submittedDestinations.length
        } valid approved field${
          submittedDestinations.length === 1 ? "" : "s"
        }; ${localBlockedDestKeys.length} blocked field${
          localBlockedDestKeys.length === 1 ? "" : "s were"
        } held back in Needs Review`,
        reasons: prevalidationErrors
      });
    }

    const submissionPrefix = isNoWritePreflight ? "bench_v2_preflight" : "bench_v2_save";
    const submissionId = `${submissionPrefix}_${Date.now()}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;

    const submissionMeta = {
      submissionId,
      productId: activeProductId,
      variantTargetId: requiredVariantTargetId,
      executionMode: effectiveExecutionMode,
      isNoWritePreflight,
      isTestContextActive,
      submittedDestinations,
      submittedValuesByDestination: { ...safePlanToSubmit },
      submittedNativeChanges: { ...safeNativeChangesToSubmit },
      submittedExplicitReferenceReplacements: { ...safeExplicitReferenceReplacementsToSubmit },
      submittedApprovalPreconditions: approvalPreconditionsPayload,
      localBlockedFields: { ...localBlockedFields },
      cancellationBounds: describeRepairCancellationBounds(
        isNoWritePreflight ? "pre_submit" : "request_in_flight"
      ),
      startedAt: new Date().toISOString()
    };

    setActiveSaveSubmission(submissionMeta);

    const formData = new FormData();
    formData.append("intent", "executeRepairPlan");
    formData.append(BENCH_V2_WRITER_OPT_IN_FIELD, BENCH_V2_WRITER_OPT_IN_VALUE);
    formData.append("submissionId", submissionId);
    formData.append("pieceId", activeProductId);
    if (requiredVariantTargetId) {
      formData.append("variantTargetId", requiredVariantTargetId);
    }
    formData.append("repairPlan", JSON.stringify(safePlanToSubmit));
    formData.append("nativeChanges", JSON.stringify(safeNativeChangesToSubmit));
    formData.append(
      BENCH_V2_APPROVAL_PRECONDITIONS_FIELD,
      JSON.stringify(approvalPreconditionsPayload)
    );
    if (isNoWritePreflight) {
      formData.append(
        BENCH_V2_EXECUTION_MODE_FIELD,
        BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT
      );
    }
    if (isTestContextActive) {
      const serializedTestCtx = serializeTestExecutionContextForTransport(
        effectiveRawTestContext
      );
      if (serializedTestCtx !== null) {
        formData.append(BENCH_V2_TEST_CONTEXT_FIELD, serializedTestCtx);
      }
    }
    if (Object.keys(safeExplicitReferenceReplacementsToSubmit).length > 0) {
      formData.append(
        "explicitReferenceReplacements",
        JSON.stringify(safeExplicitReferenceReplacementsToSubmit)
      );
    }
    formData.append("legacyKeysToRemove", JSON.stringify([]));

    writerFetcher.submit(formData, {
      method: "POST",
      action: "/app/meta-injector-api"
    });
  };

  const handleExplicitSaveApprovedChanges = (overrideOptions = undefined) => {
    const cleanOverrides =
      overrideOptions &&
      typeof overrideOptions === "object" &&
      !Array.isArray(overrideOptions) &&
      typeof overrideOptions.preventDefault !== "function"
        ? overrideOptions
        : {};
    submitApprovedChangesInternal({
      ...cleanOverrides,
      executionMode:
        cleanOverrides.executionMode !== undefined
          ? cleanOverrides.executionMode
          : BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE
    });
  };

  const handleExplicitNoWritePreflightApprovedChanges = (
    overrideOptions = undefined
  ) => {
    const cleanOverrides =
      overrideOptions &&
      typeof overrideOptions === "object" &&
      !Array.isArray(overrideOptions) &&
      typeof overrideOptions.preventDefault !== "function"
        ? overrideOptions
        : {};
    submitApprovedChangesInternal({
      ...cleanOverrides,
      executionMode: BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT
    });
  };

  return {
    isWriterBusy,
    activeSaveSubmission,
    lastSaveReport,
    setLastSaveReport,
    handleExplicitSaveApprovedChanges,
    handleExplicitNoWritePreflightApprovedChanges,
    inspectSaveCancellationBounds
  };
}