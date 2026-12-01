// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 STANDARDIZED REFERENCE LOADER (CLIENT MODULE)
// File: app/utils/bench-v2.reference-loader.jsx
//
// Extracted from app/routes/app.bench-v2.jsx (Step 1 of bounded extraction).
// Contains factual baseline context signature & attempt-key helpers,
// authoritative destination-policy resolution, pure response evaluation,
// the reusable client-safe useStandardizedReferenceChoiceLoader hook, and the
// backward-compatible useBenchV2StandardizedReferenceLoader wrapper for
// automatic once-per-factual-context and explicit retry read-only standardized
// reference choice loading, freshness/identity verification, and per-destination
// evidence merging.
// ==========================================================================

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useFetcher } from "react-router";
import {
  BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS,
  CANCELLED_INERT_DESTINATIONS,
  RETIRED_ERA_DESTINATIONS,
  isRetiredParkedBenchDestination,
  isExactProductGid,
  isExactMetaobjectDefinitionGid
} from "./bench-v2.contract.jsx";
import {
  SUPPORTED_STANDARDIZED_REFERENCE_KEYS,
  sanitizeStandardizedCandidates,
  isExactMetaobjectGid,
  extractEntryGid,
  extractEntryLabel,
  extractEntryDefinitionId
} from "./meta-injector.standardized.jsx";

const DEFAULT_REFERENCE_CHOICES_ACTION_PATH = "/app/meta-injector-api";
const DEFAULT_REFERENCE_CHOICES_REQUEST_PREFIX = "bench_v2_refchoices";
const MAX_STALE_DISCARD_AUTO_RECOVERY_ATTEMPTS = 1;

const ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS = Object.freeze(
  SUPPORTED_STANDARDIZED_REFERENCE_KEYS.filter((k) =>
    BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS.has(`shopify.${k}`)
  )
);

const AUTHORITATIVE_SUPPORTED_BARE_KEY_SET = new Set(
  ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS
);

const MULTILINE_SCOPED_DESTINATION_ERROR_REGEX = /^\[([^\]]+)\]\s*([\s\S]+)$/;

/**
 * Filters and sanitizes staged Vision standardized candidates strictly for
 * active, non-retired Bench V2 destinations using owning catalog policies and
 * `sanitizeStandardizedCandidates`, so retired, non-active, or malformed
 * candidate entries cannot abort `enumerate_destinations` while valid active
 * Vision candidates remain intact.
 */
function buildSafeBenchV2CandidatesPayload(
  rawContainer,
  allowedDestinationSet = BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS
) {
  const safePayload = {};
  if (!rawContainer || typeof rawContainer !== "object" || Array.isArray(rawContainer)) {
    return safePayload;
  }

  const sharedSanitized = sanitizeStandardizedCandidates(rawContainer);
  for (const [bareKey, entry] of Object.entries(sharedSanitized)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const destKey = `shopify.${bareKey}`;
    if (
      CANCELLED_INERT_DESTINATIONS.has(destKey) ||
      RETIRED_ERA_DESTINATIONS.has(destKey) ||
      isRetiredParkedBenchDestination(destKey, "PRODUCT") ||
      !AUTHORITATIVE_SUPPORTED_BARE_KEY_SET.has(bareKey) ||
      !BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS.has(destKey) ||
      (allowedDestinationSet instanceof Set && !allowedDestinationSet.has(destKey))
    ) {
      continue;
    }

    safePayload[bareKey] = {
      labels: [...entry.labels],
      evidence: entry.evidence
    };
  }

  return safePayload;
}

/**
 * Resolves and validates requested standardized reference keys against the
 * authoritative supported destination policy.
 * - Omitted/null/undefined defaults to the active Bench V2 connected supported set.
 * - Provided arrays may only narrow the authoritative set; any empty or
 *   unsupported key is rejected (`ok: false`) and never broadens permissions.
 */
export function resolveSupportedDestinationKeys(requestedKeys = null) {
  if (requestedKeys === undefined || requestedKeys === null) {
    const bareKeys = [...ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS];
    const destinationKeys = bareKeys.map((k) => `shopify.${k}`);
    return {
      ok: true,
      bareKeys,
      destinationKeys,
      destinationSet: new Set(destinationKeys),
      rejectedKeys: [],
      error: null
    };
  }

  if (!Array.isArray(requestedKeys) || requestedKeys.length === 0) {
    return {
      ok: false,
      bareKeys: [],
      destinationKeys: [],
      destinationSet: new Set(),
      rejectedKeys: [],
      error:
        "Requested standardized reference destinations must be a non-empty array of supported shopify.* keys."
    };
  }

  const requestedBareSet = new Set();
  const rejectedKeys = [];

  for (const rawItem of requestedKeys) {
    if (typeof rawItem !== "string" || rawItem.trim() === "") {
      rejectedKeys.push(String(rawItem));
      continue;
    }
    const trimmed = rawItem.trim();
    const bareKey = trimmed.startsWith("shopify.") ? trimmed.slice(8) : trimmed;
    const destKey = `shopify.${bareKey}`;

    if (
      !AUTHORITATIVE_SUPPORTED_BARE_KEY_SET.has(bareKey) ||
      !BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS.has(destKey)
    ) {
      rejectedKeys.push(trimmed);
      continue;
    }
    requestedBareSet.add(bareKey);
  }

  if (rejectedKeys.length > 0 || requestedBareSet.size === 0) {
    return {
      ok: false,
      bareKeys: [],
      destinationKeys: [],
      destinationSet: new Set(),
      rejectedKeys,
      error:
        rejectedKeys.length > 0
          ? `Rejected unsupported standardized reference destination(s): ${rejectedKeys.join(", ")}.`
          : "No supported standardized reference destinations remained after filtering."
    };
  }

  const orderedBareKeys = ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS.filter((k) =>
    requestedBareSet.has(k)
  );
  const orderedDestinationKeys = orderedBareKeys.map((k) => `shopify.${k}`);

  return {
    ok: true,
    bareKeys: orderedBareKeys,
    destinationKeys: orderedDestinationKeys,
    destinationSet: new Set(orderedDestinationKeys),
    rejectedKeys: [],
    error: null
  };
}

export function buildStandardizedBaselineContextSignature(
  baselineSnap,
  supportedBareKeys = ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS
) {
  if (!baselineSnap || typeof baselineSnap !== "object") return "no_baseline";
  const productId =
    typeof baselineSnap.productId === "string" && baselineSnap.productId.trim() !== ""
      ? baselineSnap.productId.trim()
      : "no_product";
  const hasCatObj =
    baselineSnap.productCategory && typeof baselineSnap.productCategory === "object";
  const catState =
    baselineSnap.productCategory === undefined
      ? "cat_missing"
      : baselineSnap.productCategory === null
        ? "cat_null"
        : "cat_object";
  const catId =
    hasCatObj && typeof baselineSnap.productCategory.id === "string"
      ? baselineSnap.productCategory.id
      : "";
  const catFullName =
    hasCatObj && typeof baselineSnap.productCategory.fullName === "string"
      ? baselineSnap.productCategory.fullName
      : "";
  const mfComplete =
    baselineSnap.metafieldsReadComplete === true
      ? "complete"
      : baselineSnap.metafieldsReadComplete === false
        ? "incomplete"
        : "unknown";
  const defsComplete =
    baselineSnap.defsReadComplete === true
      ? "complete"
      : baselineSnap.defsReadComplete === false
        ? "incomplete"
        : "unknown";
  const catComplete =
    baselineSnap.productCategoryReadComplete === true
      ? "complete"
      : baselineSnap.productCategoryReadComplete === false
        ? "incomplete"
        : "unknown";
  const mfReadErr =
    typeof baselineSnap.metafieldsReadError === "string"
      ? baselineSnap.metafieldsReadError
      : "";
  const defReadErrs = Array.isArray(baselineSnap.defReadErrors)
    ? baselineSnap.defReadErrors.map((e) => String(e ?? "")).join(";")
    : "no_def_err_array";
  const topErrs = Array.isArray(baselineSnap.errors)
    ? baselineSnap.errors.map((e) => String(e ?? "")).join(";")
    : "no_top_err_array";

  const hasLiveDefsMap = Boolean(
    baselineSnap.liveDefinitions &&
      typeof baselineSnap.liveDefinitions === "object" &&
      !Array.isArray(baselineSnap.liveDefinitions)
  );
  const hasEligMap = Boolean(
    baselineSnap.categoryEligibilityByDestination &&
      typeof baselineSnap.categoryEligibilityByDestination === "object" &&
      !Array.isArray(baselineSnap.categoryEligibilityByDestination)
  );
  const hasConstraintErrMap = Boolean(
    baselineSnap.constraintErrorsByDestination &&
      typeof baselineSnap.constraintErrorsByDestination === "object" &&
      !Array.isArray(baselineSnap.constraintErrorsByDestination)
  );
  const hasMfMap = Boolean(
    baselineSnap.currentMetafields &&
      typeof baselineSnap.currentMetafields === "object" &&
      !Array.isArray(baselineSnap.currentMetafields)
  );
  const hasMfTypesMap = Boolean(
    baselineSnap.currentMetafieldTypes &&
      typeof baselineSnap.currentMetafieldTypes === "object" &&
      !Array.isArray(baselineSnap.currentMetafieldTypes)
  );

  const filteredCandidateBareKeys = Array.isArray(supportedBareKeys)
    ? supportedBareKeys.filter(
        (k) =>
          AUTHORITATIVE_SUPPORTED_BARE_KEY_SET.has(k) &&
          BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS.has(`shopify.${k}`)
      )
    : [];

  const keysToInspect =
    filteredCandidateBareKeys.length > 0
      ? filteredCandidateBareKeys
      : ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS;

  const perDestParts = keysToInspect
    .map((k) => {
      const dest = `shopify.${k}`;
      const hasDef =
        hasLiveDefsMap &&
        Object.prototype.hasOwnProperty.call(baselineSnap.liveDefinitions, dest) &&
        baselineSnap.liveDefinitions[dest] !== undefined &&
        baselineSnap.liveDefinitions[dest] !== null;
      const def = hasDef ? baselineSnap.liveDefinitions[dest] : null;
      const defConstraints =
        def && def.constraints && typeof def.constraints === "object"
          ? def.constraints
          : null;
      const constraintVals = Array.isArray(defConstraints?.values)
        ? defConstraints.values.map((v) => String(v ?? "")).join(",")
        : "no_vals";

      const hasElig =
        hasEligMap &&
        Object.prototype.hasOwnProperty.call(
          baselineSnap.categoryEligibilityByDestination,
          dest
        ) &&
        baselineSnap.categoryEligibilityByDestination[dest] !== undefined &&
        baselineSnap.categoryEligibilityByDestination[dest] !== null;
      const elig = hasElig ? baselineSnap.categoryEligibilityByDestination[dest] : null;

      const constraintErr =
        hasConstraintErrMap &&
        Object.prototype.hasOwnProperty.call(
          baselineSnap.constraintErrorsByDestination,
          dest
        )
          ? String(baselineSnap.constraintErrorsByDestination[dest] ?? "")
          : "";

      const hasStoredMf =
        hasMfMap &&
        Object.prototype.hasOwnProperty.call(baselineSnap.currentMetafields, dest) &&
        baselineSnap.currentMetafields[dest] !== undefined;
      const rawStored = hasStoredMf ? baselineSnap.currentMetafields[dest] : undefined;
      const storedPresence = !hasMfMap
        ? "mf_map_missing"
        : !hasStoredMf
          ? "absent"
          : rawStored === null
            ? "null"
            : "present";
      const storedValStr =
        rawStored === undefined || rawStored === null ? "" : String(rawStored);
      const storedType =
        hasMfTypesMap &&
        Object.prototype.hasOwnProperty.call(baselineSnap.currentMetafieldTypes, dest) &&
        baselineSnap.currentMetafieldTypes[dest] !== undefined &&
        baselineSnap.currentMetafieldTypes[dest] !== null
          ? String(baselineSnap.currentMetafieldTypes[dest])
          : "";

      return JSON.stringify([
        dest,
        hasLiveDefsMap ? (hasDef ? "def_present" : "def_absent") : "defs_map_missing",
        def?.id || "",
        def?.type || "",
        def?.restrictedMetaobjectDefinitionId || def?.requiredDefinitionId || "",
        defConstraints
          ? `${String(defConstraints.hasConstraints)}:${defConstraints.key || ""}:${String(defConstraints.isComplete)}:${defConstraints.error || ""}:${constraintVals}`
          : "no_constraints_obj",
        hasEligMap ? (hasElig ? "elig_present" : "elig_absent") : "elig_map_missing",
        elig
          ? `${String(elig.isComplete)}:${String(elig.isEligible)}:${elig.status || ""}:${elig.matchedConstraintValue || ""}:${elig.reason || ""}`
          : "no_elig_obj",
        constraintErr,
        storedPresence,
        storedType,
        storedValStr
      ]);
    })
    .join("|");

  return `${productId}::${catState}:${catId}:${catFullName}::${mfComplete}::${defsComplete}::${catComplete}::${mfReadErr}::${defReadErrs}::${topErrs}::${perDestParts}`;
}

/**
 * Builds a structural baseline signature (product, category, read completeness,
 * live PRODUCT definitions, constraints, category eligibility, and conflicting
 * stored metafield types - excluding stored metafield value/presence and
 * matching stored types) solely to bound post-Save auto-refresh suppression so
 * absent/present value transitions do not break suppression while a genuine
 * category, definition, constraint, or stored-type conflict still auto-loads.
 */
function buildPostSaveSuppressionStructureSig(
  baselineSnap,
  supportedBareKeys = ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS
) {
  if (!baselineSnap || typeof baselineSnap !== "object") return "no_baseline";
  const productId =
    typeof baselineSnap.productId === "string" && baselineSnap.productId.trim() !== ""
      ? baselineSnap.productId.trim()
      : "no_product";
  const hasCatObj =
    baselineSnap.productCategory && typeof baselineSnap.productCategory === "object";
  const catState =
    baselineSnap.productCategory === undefined
      ? "cat_missing"
      : baselineSnap.productCategory === null
        ? "cat_null"
        : "cat_object";
  const catId =
    hasCatObj && typeof baselineSnap.productCategory.id === "string"
      ? baselineSnap.productCategory.id
      : "";
  const catFullName =
    hasCatObj && typeof baselineSnap.productCategory.fullName === "string"
      ? baselineSnap.productCategory.fullName
      : "";
  const mfComplete =
    baselineSnap.metafieldsReadComplete === true
      ? "complete"
      : baselineSnap.metafieldsReadComplete === false
        ? "incomplete"
        : "unknown";
  const defsComplete =
    baselineSnap.defsReadComplete === true
      ? "complete"
      : baselineSnap.defsReadComplete === false
        ? "incomplete"
        : "unknown";
  const catComplete =
    baselineSnap.productCategoryReadComplete === true
      ? "complete"
      : baselineSnap.productCategoryReadComplete === false
        ? "incomplete"
        : "unknown";
  const mfReadErr =
    typeof baselineSnap.metafieldsReadError === "string"
      ? baselineSnap.metafieldsReadError
      : "";
  const defReadErrs = Array.isArray(baselineSnap.defReadErrors)
    ? baselineSnap.defReadErrors.map((e) => String(e ?? "")).join(";")
    : "no_def_err_array";
  const topErrs = Array.isArray(baselineSnap.errors)
    ? baselineSnap.errors.map((e) => String(e ?? "")).join(";")
    : "no_top_err_array";

  const hasLiveDefsMap = Boolean(
    baselineSnap.liveDefinitions &&
      typeof baselineSnap.liveDefinitions === "object" &&
      !Array.isArray(baselineSnap.liveDefinitions)
  );
  const hasEligMap = Boolean(
    baselineSnap.categoryEligibilityByDestination &&
      typeof baselineSnap.categoryEligibilityByDestination === "object" &&
      !Array.isArray(baselineSnap.categoryEligibilityByDestination)
  );
  const hasConstraintErrMap = Boolean(
    baselineSnap.constraintErrorsByDestination &&
      typeof baselineSnap.constraintErrorsByDestination === "object" &&
      !Array.isArray(baselineSnap.constraintErrorsByDestination)
  );
  const hasMfTypesMap = Boolean(
    baselineSnap.currentMetafieldTypes &&
      typeof baselineSnap.currentMetafieldTypes === "object" &&
      !Array.isArray(baselineSnap.currentMetafieldTypes)
  );

  const filteredCandidateBareKeys = Array.isArray(supportedBareKeys)
    ? supportedBareKeys.filter(
        (k) =>
          AUTHORITATIVE_SUPPORTED_BARE_KEY_SET.has(k) &&
          BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS.has(`shopify.${k}`)
      )
    : [];

  const keysToInspect =
    filteredCandidateBareKeys.length > 0
      ? filteredCandidateBareKeys
      : ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS;

  const perDestParts = keysToInspect
    .map((k) => {
      const dest = `shopify.${k}`;
      const hasDef =
        hasLiveDefsMap &&
        Object.prototype.hasOwnProperty.call(baselineSnap.liveDefinitions, dest) &&
        baselineSnap.liveDefinitions[dest] !== undefined &&
        baselineSnap.liveDefinitions[dest] !== null;
      const def = hasDef ? baselineSnap.liveDefinitions[dest] : null;
      const defConstraints =
        def && def.constraints && typeof def.constraints === "object"
          ? def.constraints
          : null;
      const constraintVals = Array.isArray(defConstraints?.values)
        ? defConstraints.values.map((v) => String(v ?? "")).join(",")
        : "no_vals";

      const hasElig =
        hasEligMap &&
        Object.prototype.hasOwnProperty.call(
          baselineSnap.categoryEligibilityByDestination,
          dest
        ) &&
        baselineSnap.categoryEligibilityByDestination[dest] !== undefined &&
        baselineSnap.categoryEligibilityByDestination[dest] !== null;
      const elig = hasElig ? baselineSnap.categoryEligibilityByDestination[dest] : null;

      const constraintErr =
        hasConstraintErrMap &&
        Object.prototype.hasOwnProperty.call(
          baselineSnap.constraintErrorsByDestination,
          dest
        )
          ? String(baselineSnap.constraintErrorsByDestination[dest] ?? "")
          : "";

      const rawStoredType =
        hasMfTypesMap &&
        Object.prototype.hasOwnProperty.call(baselineSnap.currentMetafieldTypes, dest) &&
        baselineSnap.currentMetafieldTypes[dest] !== undefined &&
        baselineSnap.currentMetafieldTypes[dest] !== null
          ? String(baselineSnap.currentMetafieldTypes[dest]).trim()
          : "";
      const liveDefType = typeof def?.type === "string" ? def.type.trim() : "";
      const conflictingStoredType =
        rawStoredType !== "" && rawStoredType !== liveDefType ? rawStoredType : "";

      return JSON.stringify([
        dest,
        hasLiveDefsMap ? (hasDef ? "def_present" : "def_absent") : "defs_map_missing",
        def?.id || "",
        def?.type || "",
        def?.restrictedMetaobjectDefinitionId || def?.requiredDefinitionId || "",
        defConstraints
          ? `${String(defConstraints.hasConstraints)}:${defConstraints.key || ""}:${String(defConstraints.isComplete)}:${defConstraints.error || ""}:${constraintVals}`
          : "no_constraints_obj",
        hasEligMap ? (hasElig ? "elig_present" : "elig_absent") : "elig_map_missing",
        elig
          ? `${String(elig.isComplete)}:${String(elig.isEligible)}:${elig.status || ""}:${elig.matchedConstraintValue || ""}:${elig.reason || ""}`
          : "no_elig_obj",
        constraintErr,
        conflictingStoredType
      ]);
    })
    .join("|");

  return `${productId}::${catState}:${catId}:${catFullName}::${mfComplete}::${defsComplete}::${catComplete}::${mfReadErr}::${defReadErrs}::${topErrs}::${perDestParts}`;
}

export function buildAutoRefChoicesAttemptKey(
  benchSessionId,
  productId,
  baselineContextSig
) {
  return `${String(benchSessionId || "")}::${String(productId || "")}::${String(baselineContextSig || "")}`;
}

/**
 * Pure, deterministic evaluator for a completed `resolveStandardizedCandidates`
 * response. Enforces all mandatory request/session/product/category/baseline
 * freshness checks, global prerequisite checks, unscoped vs. scoped `[shopify.*]`
 * error partitioning, and per-destination restricted MetaobjectDefinition &
 * entry membership verification.
 */
export function evaluateStandardizedReferenceChoicesResponse({
  rawResponse,
  pendingReq,
  currentSessionId,
  latestBaseline,
  latestContextSig,
  productTitle,
  supportedKeys = null,
  actionPath = DEFAULT_REFERENCE_CHOICES_ACTION_PATH,
  completedAt = null
}) {
  const reqId = pendingReq?.requestId || null;
  const reqSessionId =
    pendingReq?.sessionId ?? pendingReq?.benchSessionId ?? null;
  const reqProductId = pendingReq?.productId || null;
  const reqBaselineContextSig = pendingReq?.baselineContextSig || null;
  const reqCategoryId = pendingReq?.productCategoryId ?? null;
  const finishedAt = completedAt || new Date().toISOString();

  const makeFailureRecord = (stateTag, summary, errorsList = []) => ({
    requestId: reqId,
    sessionId: reqSessionId,
    benchSessionId: reqSessionId,
    productId: reqProductId,
    baselineContextSig: reqBaselineContextSig,
    productCategoryId: reqCategoryId,
    completedAt: finishedAt,
    ok: false,
    state: stateTag,
    summary,
    errors: errorsList,
    verifiedReferenceEntriesByDestination: {},
    rawResponse: null
  });

  const policyResolution = resolveSupportedDestinationKeys(
    supportedKeys ?? pendingReq?.requestedDestinations ?? null
  );
  if (!policyResolution.ok) {
    return makeFailureRecord(
      "failed_or_incomplete",
      policyResolution.error,
      [policyResolution.error]
    );
  }

  const activeBareKeys = policyResolution.bareKeys;
  const activeDestinationSet = policyResolution.destinationSet;

  if (!rawResponse || typeof rawResponse !== "object") {
    return makeFailureRecord(
      "failed_or_incomplete",
      `Reference choices load failed: no structured response returned by ${actionPath}.`,
      [`No structured response returned by ${actionPath}.`]
    );
  }

  if (
    rawResponse.intent !== "resolveStandardizedCandidates" ||
    rawResponse.readOnly !== true ||
    rawResponse.requestId !== reqId ||
    rawResponse.pieceId !== reqProductId ||
    reqSessionId !== currentSessionId
  ) {
    return makeFailureRecord(
      "discarded_stale",
      `Ignored mismatched or stale reference choices response (expected product ${reqProductId} / request ${reqId}, got product ${String(
        rawResponse.pieceId
      )} / request ${String(rawResponse.requestId)}).`,
      ["Mismatched requestId, pieceId, or session."]
    );
  }

  const responseCategoryId = rawResponse.productCategory?.id || null;
  if (
    !latestBaseline ||
    latestBaseline.productId !== reqProductId ||
    latestContextSig !== reqBaselineContextSig ||
    (latestBaseline.productCategory?.id || null) !== responseCategoryId
  ) {
    return makeFailureRecord(
      "discarded_stale",
      "Discarded stale reference choices response because the product baseline or category changed while the request was in flight.",
      ["Baseline or product category changed during reference enumeration."]
    );
  }

  const topErrors = Array.isArray(rawResponse.errors)
    ? rawResponse.errors.filter((e) => typeof e === "string" && e.trim() !== "")
    : [];
  if (
    typeof rawResponse.error === "string" &&
    rawResponse.error.trim() !== "" &&
    !topErrors.includes(rawResponse.error.trim())
  ) {
    topErrors.unshift(rawResponse.error.trim());
  }

  const hasResolutionsMap = Boolean(
    rawResponse.resolutions &&
      typeof rawResponse.resolutions === "object" &&
      !Array.isArray(rawResponse.resolutions)
  );
  const hasCurrentRefListsMap = Boolean(
    rawResponse.currentReferenceLists &&
      typeof rawResponse.currentReferenceLists === "object" &&
      !Array.isArray(rawResponse.currentReferenceLists)
  );
  const hasCategoryEligibilityMap = Boolean(
    rawResponse.categoryEligibility &&
      typeof rawResponse.categoryEligibility === "object" &&
      !Array.isArray(rawResponse.categoryEligibility)
  );

  const unscopedTopErrors = topErrors.filter((errText) => {
    const bracketMatch = MULTILINE_SCOPED_DESTINATION_ERROR_REGEX.exec(
      errText.trim()
    );
    if (!bracketMatch) return true;
    const scopedDest = bracketMatch[1].trim();
    return (
      !BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS.has(scopedDest) ||
      !activeDestinationSet.has(scopedDest)
    );
  });

  if (
    rawResponse.defsReadComplete !== true ||
    !hasResolutionsMap ||
    !hasCurrentRefListsMap ||
    !hasCategoryEligibilityMap ||
    unscopedTopErrors.length > 0
  ) {
    const globalFailureReasons =
      unscopedTopErrors.length > 0
        ? unscopedTopErrors
        : topErrors.length > 0
          ? topErrors
          : [
              rawResponse.defsReadComplete !== true
                ? "Live PRODUCT metafield definitions read did not complete."
                : "Top-level resolveStandardizedCandidates prerequisite evidence was missing or incomplete."
            ];

    return makeFailureRecord(
      "failed_or_incomplete",
      globalFailureReasons[0] ||
        "Reference choices enumeration failed global prerequisite checks.",
      globalFailureReasons
    );
  }

  const verifiedMapByDest = {};
  let eligibleWithChoicesCount = 0;
  let eligibleEmptyChoicesCount = 0;
  let categoryIneligibleCount = 0;
  let incompleteOrBlockedCount = 0;

  for (const stdKey of activeBareKeys) {
    const destKey = `shopify.${stdKey}`;
    const resObj = rawResponse.resolutions[destKey];
    const refListEntry = rawResponse.currentReferenceLists[destKey];
    const catEligEntry =
      resObj?.categoryEligibility || rawResponse.categoryEligibility[destKey] || null;
    const baselineDef = latestBaseline.liveDefinitions?.[destKey] || null;
    const expectedDefId = baselineDef?.restrictedMetaobjectDefinitionId || null;

    const scopedTopErrorsForDest = topErrors.filter((errText) => {
      const bracketMatch = MULTILINE_SCOPED_DESTINATION_ERROR_REGEX.exec(
        errText.trim()
      );
      return Boolean(bracketMatch && bracketMatch[1].trim() === destKey);
    });

    const isRefListEntryPresent = Boolean(
      refListEntry && typeof refListEntry === "object"
    );
    const isRefListCompleteAndValid = Boolean(
      isRefListEntryPresent &&
        refListEntry.readComplete === true &&
        refListEntry.parseValid === true
    );

    if (!resObj || typeof resObj !== "object") {
      const isCategoryIneligibleWithoutResObj = Boolean(
        isRefListCompleteAndValid &&
          catEligEntry &&
          typeof catEligEntry === "object" &&
          catEligEntry.isComplete === true &&
          catEligEntry.isEligible === false
      );

      if (isCategoryIneligibleWithoutResObj) {
        categoryIneligibleCount += 1;
        verifiedMapByDest[destKey] = {
          destination: destKey,
          attributeKey: stdKey,
          status: "category_ineligible",
          isComplete: true,
          isCategoryEligible: false,
          categoryEligibility: catEligEntry,
          currentAssignment: refListEntry,
          restrictedMetaobjectDefinitionId: expectedDefId,
          availableEntries: [],
          errors: catEligEntry.reason ? [catEligEntry.reason] : []
        };
        continue;
      }

      incompleteOrBlockedCount += 1;
      const missingResErrors =
        scopedTopErrorsForDest.length > 0
          ? [...scopedTopErrorsForDest]
          : [`Missing resolution entry for ${destKey}.`];
      if (!isRefListCompleteAndValid) {
        const refErrMsg = !isRefListEntryPresent
          ? `Missing currentReferenceLists entry for ${destKey}.`
          : refListEntry.parseError ||
            `Stored reference list read or parse was incomplete on ${destKey}.`;
        if (!missingResErrors.includes(refErrMsg)) {
          missingResErrors.push(refErrMsg);
        }
      }

      verifiedMapByDest[destKey] = {
        destination: destKey,
        attributeKey: stdKey,
        status: "incomplete",
        isComplete: false,
        isCategoryEligible: false,
        categoryEligibility: catEligEntry,
        currentAssignment: refListEntry || null,
        restrictedMetaobjectDefinitionId: expectedDefId,
        availableEntries: [],
        errors: missingResErrors
      };
      continue;
    }

    const resolvedDefId =
      resObj.restrictedMetaobjectDefinitionId ||
      resObj.restrictedMetaobjectDefinition?.id ||
      resObj.metafieldDefinition?.restrictedMetaobjectDefinitionId ||
      null;

    const defMatchesBaseline = Boolean(
      isExactMetaobjectDefinitionGid(resolvedDefId) &&
        isExactMetaobjectDefinitionGid(expectedDefId) &&
        resolvedDefId === expectedDefId &&
        resObj.metafieldDefinition?.type === "list.metaobject_reference" &&
        baselineDef?.type === "list.metaobject_reference"
    );

    const hasContinuation = Boolean(
      resObj.continuation &&
        typeof resObj.continuation === "object" &&
        resObj.continuation.hasNextPage === true
    );

    const isCatEligComplete = Boolean(
      catEligEntry &&
        typeof catEligEntry === "object" &&
        catEligEntry.isComplete === true
    );
    const isCatEligible = Boolean(
      isCatEligComplete &&
        catEligEntry.isEligible === true &&
        resObj.isCategoryEligible === true &&
        resObj.status !== "category_ineligible"
    );

    const rawFieldErrors = Array.isArray(resObj.errors)
      ? resObj.errors.filter((e) => typeof e === "string" && e.trim() !== "")
      : [];
    for (const scopedErr of scopedTopErrorsForDest) {
      if (!rawFieldErrors.includes(scopedErr)) {
        rawFieldErrors.push(scopedErr);
      }
    }

    const isCompleteCategoryIneligible = Boolean(
      resObj.isComplete === true &&
        !hasContinuation &&
        defMatchesBaseline &&
        isRefListCompleteAndValid &&
        isCatEligComplete &&
        (resObj.status === "category_ineligible" ||
          resObj.isCategoryEligible === false ||
          catEligEntry.isEligible === false)
    );

    const isFieldEligibleAndComplete = Boolean(
      resObj.isComplete === true &&
        !hasContinuation &&
        defMatchesBaseline &&
        isRefListCompleteAndValid &&
        isCatEligible &&
        resObj.status !== "incomplete" &&
        resObj.status !== "blocked" &&
        rawFieldErrors.length === 0
    );

    const rawAvailable = Array.isArray(resObj.availableEntries)
      ? resObj.availableEntries
      : [];
    const verifiedAvailable = [];
    if (isFieldEligibleAndComplete) {
      for (const item of rawAvailable) {
        if (!item || typeof item !== "object") continue;
        const gid = extractEntryGid(item);
        const entryDefId = extractEntryDefinitionId(item);
        if (!isExactMetaobjectGid(gid)) continue;
        if (!defMatchesBaseline || entryDefId !== resolvedDefId) continue;
        const resolvedLabel = extractEntryLabel(item) || gid;
        verifiedAvailable.push({
          id: gid,
          label: resolvedLabel,
          displayName: resolvedLabel,
          definitionId: entryDefId,
          definition: {
            id: entryDefId,
            type:
              item.definition?.type ||
              resObj.restrictedMetaobjectDefinition?.type ||
              null,
            name:
              item.definition?.name ||
              resObj.restrictedMetaobjectDefinition?.name ||
              null
          },
          taxonomy_reference: item.taxonomy_reference ?? null
        });
      }
    }

    if (isCompleteCategoryIneligible) {
      categoryIneligibleCount += 1;
    } else if (!isFieldEligibleAndComplete) {
      incompleteOrBlockedCount += 1;
    } else if (verifiedAvailable.length === 0) {
      eligibleEmptyChoicesCount += 1;
    } else {
      eligibleWithChoicesCount += 1;
    }

    const mergedFieldErrors = [...rawFieldErrors];
    if (!defMatchesBaseline) {
      mergedFieldErrors.push(
        `Restricted MetaobjectDefinition mismatch or invalid ID on ${destKey}.`
      );
    }
    if (!isRefListCompleteAndValid) {
      mergedFieldErrors.push(
        !isRefListEntryPresent
          ? `Missing currentReferenceLists entry for ${destKey}.`
          : refListEntry.parseError ||
              `Stored reference list read or parse was incomplete on ${destKey}.`
      );
    }
    if (
      !isCatEligComplete &&
      catEligEntry?.reason &&
      !mergedFieldErrors.includes(catEligEntry.reason)
    ) {
      mergedFieldErrors.push(catEligEntry.reason);
    }

    verifiedMapByDest[destKey] = {
      ...resObj,
      categoryEligibility: catEligEntry,
      isCategoryEligible: isCatEligible,
      currentAssignment: refListEntry || resObj.currentAssignment || null,
      restrictedMetaobjectDefinitionId: defMatchesBaseline ? resolvedDefId : null,
      isComplete: isFieldEligibleAndComplete,
      availableEntries: isFieldEligibleAndComplete ? verifiedAvailable : [],
      errors: mergedFieldErrors
    };
  }

  const overallState =
    incompleteOrBlockedCount > 0 ? "partial_or_blocked" : "choices_loaded";

  const resolvedProdTitle =
    latestBaseline?.productTitle || productTitle || reqProductId;

  const summaryText = `Reference choices loaded for ${resolvedProdTitle}: ${eligibleWithChoicesCount} eligible attribute${
    eligibleWithChoicesCount === 1 ? "" : "s"
  } with verified choices${
    eligibleEmptyChoicesCount > 0
      ? `, ${eligibleEmptyChoicesCount} eligible with 0 entries in Shopify`
      : ""
  }${
    categoryIneligibleCount > 0
      ? `, ${categoryIneligibleCount} ineligible for category`
      : ""
  }${
    incompleteOrBlockedCount > 0
      ? `, ${incompleteOrBlockedCount} incomplete or blocked`
      : ""
  }.`;

  return {
    requestId: reqId,
    sessionId: reqSessionId,
    benchSessionId: reqSessionId,
    productId: reqProductId,
    baselineContextSig: reqBaselineContextSig,
    productCategoryId: responseCategoryId,
    completedAt: finishedAt,
    ok: incompleteOrBlockedCount === 0,
    state: overallState,
    summary: summaryText,
    eligibleWithChoicesCount,
    eligibleEmptyChoicesCount,
    categoryIneligibleCount,
    incompleteOrBlockedCount,
    errors: topErrors,
    verifiedReferenceEntriesByDestination: verifiedMapByDest,
    rawResponse
  };
}

function buildDefaultPrevalidationMessages(productTitle, reloadActionLabel = "Reload Product") {
  const safeTitle = productTitle || " the selected product";
  return {
    busyNotice: {
      tone: "warning",
      title: "Operation already in progress",
      reasons: [
        "Wait for the current operation to complete before retrying standardized reference choices."
      ]
    },
    baselineNotLoadedNotice: {
      tone: "error",
      title: "Cannot load reference choices: Product baseline not loaded",
      reasons: [`Reload ${safeTitle} so its baseline and definitions are available.`]
    },
    baselineIncompleteNotice: {
      tone: "error",
      title: "Cannot load reference choices: Baseline read incomplete",
      reasons: [
        `Product metafields, product category, or live PRODUCT definitions did not finish loading. Click ${reloadActionLabel} first.`
      ]
    }
  };
}

/**
 * Reusable client-safe hook for once-per-factual-context automatic, bounded
 * stale-discard recovery, and explicit retry read-only standardized reference
 * choice loading.
 */
export function useStandardizedReferenceChoiceLoader({
  sessionId,
  productId,
  productTitle,
  isSwitchingProduct = false,
  rawBaseline,
  getLatestBaselineForProduct,
  getStagedCandidatesForProduct,
  isExternalBusy = false,
  isWriterBusy = false,
  isBaselineReloading = false,
  onPrevalidationNotice = null,
  onClearNotice = null,
  requestedDestinations = null,
  requestIdPrefix = DEFAULT_REFERENCE_CHOICES_REQUEST_PREFIX,
  actionPath = DEFAULT_REFERENCE_CHOICES_ACTION_PATH,
  messages = null
}) {
  const refChoicesFetcher = useFetcher();

  const [activeRefChoicesRequest, setActiveRefChoicesRequest] = useState(null);
  const [refChoicesStateByProduct, setRefChoicesStateByProduct] = useState({});
  const [bannerDismissedRequestIdByProduct, setBannerDismissedRequestIdByProduct] =
    useState({});
  const [staleRecoverySignal, setStaleRecoverySignal] = useState(0);

  const processedRefChoicesRequestIdRef = useRef(null);
  const activeRefChoicesRequestRef = useRef(null);
  const observedBusyRequestIdRef = useRef(null);
  const autoRefChoicesAttemptedKeysRef = useRef(new Set());
  const pendingStaleRecoveryByProductRef = useRef({});
  const staleDiscardAutoRecoveryCountByAttemptKeyRef = useRef(new Map());

  // Tracks active Save transitions per product so post-Save baseline updates and
  // post-Save revalidation do not auto-launch a reference-choices refresh, while
  // keeping initial load, product switch, category/definition changes, AI Scan,
  // and manual Retry Reference Choices intact.
  const writerActiveForProductRef = useRef(null);
  const postSaveAutoSuppressByProductRef = useRef({});

  const refChoicesFetcherRef = useRef(refChoicesFetcher);
  refChoicesFetcherRef.current = refChoicesFetcher;

  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;

  const isExternalBusyRef = useRef(Boolean(isExternalBusy));
  isExternalBusyRef.current = Boolean(isExternalBusy);

  const isSwitchingProductRef = useRef(Boolean(isSwitchingProduct));
  isSwitchingProductRef.current = Boolean(isSwitchingProduct);

  const getLatestBaselineRef = useRef(getLatestBaselineForProduct);
  getLatestBaselineRef.current = getLatestBaselineForProduct;

  const getStagedCandidatesRef = useRef(getStagedCandidatesForProduct);
  getStagedCandidatesRef.current = getStagedCandidatesForProduct;

  useEffect(() => {
    activeRefChoicesRequestRef.current = activeRefChoicesRequest;
  }, [activeRefChoicesRequest]);

  const destinationPolicy = React.useMemo(
    () => resolveSupportedDestinationKeys(requestedDestinations),
    [requestedDestinations]
  );

  const rawRefChoicesRecordForProduct = refChoicesStateByProduct[productId] || null;
  const dismissedRequestIdForProduct =
    bannerDismissedRequestIdByProduct[productId] || null;

  const currentRefChoicesRecord = React.useMemo(() => {
    if (!rawRefChoicesRecordForProduct) return null;
    const isBannerDismissed = Boolean(
      rawRefChoicesRecordForProduct.requestId &&
        dismissedRequestIdForProduct === rawRefChoicesRecordForProduct.requestId
    );
    return {
      ...rawRefChoicesRecordForProduct,
      bannerDismissed: isBannerDismissed
    };
  }, [rawRefChoicesRecordForProduct, dismissedRequestIdForProduct]);

  const currentBaselineContextSig = React.useMemo(
    () =>
      buildStandardizedBaselineContextSignature(
        rawBaseline,
        destinationPolicy.ok
          ? destinationPolicy.bareKeys
          : ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS
      ),
    [rawBaseline, destinationPolicy]
  );

  const currentBaselineStructureSig = React.useMemo(
    () =>
      buildPostSaveSuppressionStructureSig(
        rawBaseline,
        destinationPolicy.ok
          ? destinationPolicy.bareKeys
          : ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS
      ),
    [rawBaseline, destinationPolicy]
  );

  // Synchronously observe writer activity and post-Save baseline transitions so
  // neither the Save read-back baseline update nor its resulting revalidation
  // triggers an automatic reference-choices refresh.
  if (isWriterBusy && isExactProductGid(productId) && !isSwitchingProduct) {
    if (
      !writerActiveForProductRef.current ||
      writerActiveForProductRef.current.productId !== productId ||
      writerActiveForProductRef.current.sessionId !== sessionId
    ) {
      writerActiveForProductRef.current = {
        sessionId,
        productId,
        preSaveContextSig:
          rawBaseline && rawBaseline.productId === productId
            ? currentBaselineContextSig
            : null,
        preSaveStructureSig:
          rawBaseline && rawBaseline.productId === productId
            ? currentBaselineStructureSig
            : null
      };
    }
  } else if (!isWriterBusy && writerActiveForProductRef.current) {
    const completedWriterMeta = writerActiveForProductRef.current;
    writerActiveForProductRef.current = null;

    if (
      completedWriterMeta.sessionId === sessionId &&
      isExactProductGid(completedWriterMeta.productId)
    ) {
      const targetProdId = completedWriterMeta.productId;
      const latestForSavedProd =
        targetProdId === productId && rawBaseline && rawBaseline.productId === targetProdId
          ? rawBaseline
          : typeof getLatestBaselineForProduct === "function"
            ? getLatestBaselineForProduct(targetProdId)
            : null;

      const bareKeysForSig = destinationPolicy.ok
        ? destinationPolicy.bareKeys
        : ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS;

      const postSaveStructureSig = latestForSavedProd
        ? buildPostSaveSuppressionStructureSig(latestForSavedProd, bareKeysForSig)
        : completedWriterMeta.preSaveStructureSig;
      const postSaveContextSig = latestForSavedProd
        ? buildStandardizedBaselineContextSignature(latestForSavedProd, bareKeysForSig)
        : null;

      // Latch suppression ONLY when Save completed (either changing stored values
      // on the same structural product/category/definition context or kicking off
      // post-Save revalidator reload).
      if (
        isBaselineReloading ||
        (postSaveContextSig &&
          completedWriterMeta.preSaveContextSig &&
          postSaveContextSig !== completedWriterMeta.preSaveContextSig)
      ) {
        postSaveAutoSuppressByProductRef.current[targetProdId] = {
          sessionId,
          productId: targetProdId,
          structureSig: postSaveStructureSig || completedWriterMeta.preSaveStructureSig || null
        };
        if (pendingStaleRecoveryByProductRef.current[targetProdId]) {
          delete pendingStaleRecoveryByProductRef.current[targetProdId];
        }
      }
    }
  }

  const isCurrentBaselineReadyForStandardizedLookup = Boolean(
    destinationPolicy.ok &&
      !isSwitchingProduct &&
      isExactProductGid(productId) &&
      rawBaseline &&
      rawBaseline.productId === productId &&
      rawBaseline.metafieldsReadComplete === true &&
      rawBaseline.defsReadComplete === true &&
      rawBaseline.productCategoryReadComplete === true
  );

  // Merge verified reference evidence into currentBaseline ONLY when bound to the
  // current session, current productId, current category, and current baseline context.
  const isCurrentRefChoicesBoundAndFresh = Boolean(
    rawBaseline &&
      currentRefChoicesRecord &&
      (currentRefChoicesRecord.sessionId ?? currentRefChoicesRecord.benchSessionId) ===
        sessionIdRef.current &&
      currentRefChoicesRecord.productId === productId &&
      currentRefChoicesRecord.baselineContextSig === currentBaselineContextSig &&
      (currentRefChoicesRecord.productCategoryId || null) ===
        (rawBaseline.productCategory?.id || null)
  );

  const isCurrentRefChoicesBoundAndFreshRef = useRef(isCurrentRefChoicesBoundAndFresh);
  isCurrentRefChoicesBoundAndFreshRef.current = isCurrentRefChoicesBoundAndFresh;

  const currentBaseline = React.useMemo(() => {
    if (!rawBaseline) return null;
    if (!isCurrentRefChoicesBoundAndFresh || !currentRefChoicesRecord) {
      return rawBaseline;
    }
    return {
      ...rawBaseline,
      verifiedReferenceEntriesByDestination:
        currentRefChoicesRecord.verifiedReferenceEntriesByDestination || {},
      standardizedReferenceResolutions:
        currentRefChoicesRecord.rawResponse || null
    };
  }, [rawBaseline, isCurrentRefChoicesBoundAndFresh, currentRefChoicesRecord]);

  const isRefChoicesBusy =
    refChoicesFetcher.state !== "idle" || Boolean(activeRefChoicesRequest);
  const isAnyOperationBusy = Boolean(isExternalBusy || isRefChoicesBusy);

  const cleanPrefix =
    typeof requestIdPrefix === "string" && requestIdPrefix.trim() !== ""
      ? requestIdPrefix.trim().replace(/[^A-Za-z0-9_-]/g, "")
      : DEFAULT_REFERENCE_CHOICES_REQUEST_PREFIX;

  const resolvedActionPath =
    typeof actionPath === "string" && actionPath.trim() !== ""
      ? actionPath.trim()
      : DEFAULT_REFERENCE_CHOICES_ACTION_PATH;

  // ==========================================================================
  // AUTOMATIC + EXPLICIT RETRY READ-ONLY STANDARDIZED REFERENCE CHOICES LOADER
  // ==========================================================================
  const submitStandardizedReferenceChoicesRequest = useCallback(
    ({ targetProductId, targetBaselineSnap, targetContextSig }) => {
      if (
        activeRefChoicesRequestRef.current ||
        refChoicesFetcherRef.current.state !== "idle" ||
        isExternalBusyRef.current ||
        isSwitchingProductRef.current
      ) {
        return false;
      }

      if (
        !destinationPolicy.ok ||
        !isExactProductGid(targetProductId) ||
        !targetBaselineSnap ||
        targetBaselineSnap.productId !== targetProductId ||
        targetBaselineSnap.metafieldsReadComplete !== true ||
        targetBaselineSnap.defsReadComplete !== true ||
        targetBaselineSnap.productCategoryReadComplete !== true
      ) {
        return false;
      }

      const expectedContextSig = buildStandardizedBaselineContextSignature(
        targetBaselineSnap,
        destinationPolicy.bareKeys
      );
      if (
        typeof targetContextSig !== "string" ||
        targetContextSig.trim() === "" ||
        targetContextSig === "no_baseline" ||
        targetContextSig !== expectedContextSig
      ) {
        return false;
      }

      const attemptKey = buildAutoRefChoicesAttemptKey(
        sessionIdRef.current,
        targetProductId,
        targetContextSig
      );
      autoRefChoicesAttemptedKeysRef.current.add(attemptKey);
      if (pendingStaleRecoveryByProductRef.current[targetProductId]) {
        delete pendingStaleRecoveryByProductRef.current[targetProductId];
      }
      if (postSaveAutoSuppressByProductRef.current[targetProductId]) {
        delete postSaveAutoSuppressByProductRef.current[targetProductId];
      }

      const requestId = `${cleanPrefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const enumerateList = destinationPolicy.destinationKeys;
      const rawCandidates =
        typeof getStagedCandidatesRef.current === "function"
          ? getStagedCandidatesRef.current(targetProductId)
          : {};
      const stagedCandidatesForProduct = buildSafeBenchV2CandidatesPayload(
        rawCandidates,
        destinationPolicy.destinationSet
      );

      const reqMeta = {
        requestId,
        sessionId: sessionIdRef.current,
        benchSessionId: sessionIdRef.current,
        productId: targetProductId,
        baselineContextSig: targetContextSig,
        productCategoryId: targetBaselineSnap.productCategory?.id || null,
        requestedDestinations: enumerateList,
        startedAt: new Date().toISOString()
      };

      setBannerDismissedRequestIdByProduct((prev) => {
        if (!prev[targetProductId]) return prev;
        const next = { ...prev };
        delete next[targetProductId];
        return next;
      });

      observedBusyRequestIdRef.current = null;
      activeRefChoicesRequestRef.current = reqMeta;
      setActiveRefChoicesRequest(reqMeta);

      const formData = new FormData();
      formData.append("intent", "resolveStandardizedCandidates");
      formData.append("pieceId", targetProductId);
      formData.append("requestId", requestId);
      formData.append("enumerate_destinations", JSON.stringify(enumerateList));
      formData.append(
        "standardized_candidates",
        JSON.stringify(stagedCandidatesForProduct)
      );

      try {
        refChoicesFetcherRef.current.submit(formData, {
          method: "POST",
          action: resolvedActionPath
        });
        return true;
      } catch (submitErr) {
        const errMessage =
          submitErr && typeof submitErr.message === "string" && submitErr.message.trim() !== ""
            ? submitErr.message.trim()
            : `Failed to submit standardized reference choices request to ${resolvedActionPath}.`;
        const failedSubmitRecord = {
          requestId,
          sessionId: reqMeta.sessionId,
          benchSessionId: reqMeta.benchSessionId,
          productId: targetProductId,
          baselineContextSig: targetContextSig,
          productCategoryId: reqMeta.productCategoryId,
          completedAt: new Date().toISOString(),
          ok: false,
          state: "failed_or_incomplete",
          summary: `Reference choices load failed: ${errMessage}`,
          errors: [errMessage],
          verifiedReferenceEntriesByDestination: {},
          rawResponse: null
        };
        setRefChoicesStateByProduct((prev) => ({
          ...prev,
          [targetProductId]: failedSubmitRecord
        }));
        if (activeRefChoicesRequestRef.current?.requestId === requestId) {
          observedBusyRequestIdRef.current = null;
          activeRefChoicesRequestRef.current = null;
          setActiveRefChoicesRequest((prevReq) =>
            prevReq?.requestId === requestId ? null : prevReq
          );
        }
        return false;
      }
    },
    [destinationPolicy, cleanPrefix, resolvedActionPath]
  );

  /**
   * Synchronous helper for coordinated actions (such as explicit AI Scan).
   * If verified reference choices for the current ready baseline context are
   * already bound & fresh, or if a reference-choices request is already in
   * flight, performs no extra submission. Otherwise delegates to the same
   * guarded `submitStandardizedReferenceChoicesRequest` owner.
   */
  const ensureStandardizedReferenceChoicesLoadedOrInFlight = useCallback(() => {
    try {
      if (!isCurrentBaselineReadyForStandardizedLookup || !rawBaseline) {
        return false;
      }
      if (isCurrentRefChoicesBoundAndFreshRef.current) {
        return false;
      }
      if (
        activeRefChoicesRequestRef.current ||
        refChoicesFetcherRef.current.state !== "idle" ||
        isExternalBusyRef.current ||
        isSwitchingProductRef.current
      ) {
        return false;
      }

      const latestSnap =
        typeof getLatestBaselineRef.current === "function"
          ? getLatestBaselineRef.current(productId) || rawBaseline
          : rawBaseline;
      if (
        !latestSnap ||
        latestSnap.productId !== productId ||
        latestSnap.metafieldsReadComplete !== true ||
        latestSnap.defsReadComplete !== true ||
        latestSnap.productCategoryReadComplete !== true
      ) {
        return false;
      }

      const latestSig = buildStandardizedBaselineContextSignature(
        latestSnap,
        destinationPolicy.ok
          ? destinationPolicy.bareKeys
          : ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS
      );
      if (latestSig !== currentBaselineContextSig) {
        return false;
      }

      return submitStandardizedReferenceChoicesRequest({
        targetProductId: productId,
        targetBaselineSnap: latestSnap,
        targetContextSig: latestSig
      });
    } catch {
      return false;
    }
  }, [
    isCurrentBaselineReadyForStandardizedLookup,
    rawBaseline,
    productId,
    destinationPolicy,
    currentBaselineContextSig,
    submitStandardizedReferenceChoicesRequest
  ]);

  // Automatic read-only reference-choice loading & bounded stale-discard recovery:
  // - Normal path: fires at most once per (sessionId, productId, factual baselineContextSig)
  //   when the selected product baseline is genuinely ready, recording the attempt key
  //   synchronously before submitting so Strict Mode or revalidation cannot loop.
  // - Post-Save suppression: when a Save just completed on `productId` (and across its
  //   ensuing baseline revalidation), suppresses the automatic post-Save refresh on the
  //   same structural context (product/category/definitions/constraints/types) without
  //   falsely marking old choices fresh and without blocking manual Retry Reference Choices,
  //   explicit AI Scan, product switching, or genuine category/definition changes.
  // - Stale-discard recovery path: if a prior in-flight request for `productId` in the
  //   active session was discarded as stale (`state === "discarded_stale"`) outside a
  //   suppressed post-Save transition, allows at most one bounded automatic recovery
  //   submission for the CURRENT ready baseline context once the fetcher is idle and
  //   external operations are no longer busy.
  useEffect(() => {
    if (!isCurrentBaselineReadyForStandardizedLookup || !rawBaseline) {
      return;
    }
    if (isCurrentRefChoicesBoundAndFresh) {
      if (pendingStaleRecoveryByProductRef.current[productId]) {
        delete pendingStaleRecoveryByProductRef.current[productId];
      }
      return;
    }
    if (
      activeRefChoicesRequestRef.current ||
      refChoicesFetcherRef.current.state !== "idle" ||
      isExternalBusy ||
      isSwitchingProduct
    ) {
      return;
    }

    const attemptKey = buildAutoRefChoicesAttemptKey(
      sessionIdRef.current,
      productId,
      currentBaselineContextSig
    );

    const postSaveSuppression = postSaveAutoSuppressByProductRef.current[productId];
    if (postSaveSuppression) {
      const matchesSuppressedPostSaveStructure =
        postSaveSuppression.sessionId === sessionIdRef.current &&
        postSaveSuppression.productId === productId &&
        postSaveSuppression.structureSig !== null &&
        postSaveSuppression.structureSig === currentBaselineStructureSig;

      if (matchesSuppressedPostSaveStructure) {
        autoRefChoicesAttemptedKeysRef.current.add(attemptKey);
        if (pendingStaleRecoveryByProductRef.current[productId]) {
          delete pendingStaleRecoveryByProductRef.current[productId];
        }
        return;
      }

      // Genuine structural change (e.g., category, definition, constraint, or stored
      // type changed on reload): lift the post-Save suppression and allow normal load.
      delete postSaveAutoSuppressByProductRef.current[productId];
    }

    if (!autoRefChoicesAttemptedKeysRef.current.has(attemptKey)) {
      submitStandardizedReferenceChoicesRequest({
        targetProductId: productId,
        targetBaselineSnap: rawBaseline,
        targetContextSig: currentBaselineContextSig
      });
      return;
    }

    const pendingStaleMeta = pendingStaleRecoveryByProductRef.current[productId];
    if (
      pendingStaleMeta &&
      pendingStaleMeta.sessionId === sessionIdRef.current &&
      pendingStaleMeta.productId === productId
    ) {
      const usedRecoveries =
        staleDiscardAutoRecoveryCountByAttemptKeyRef.current.get(attemptKey) || 0;
      if (usedRecoveries < MAX_STALE_DISCARD_AUTO_RECOVERY_ATTEMPTS) {
        staleDiscardAutoRecoveryCountByAttemptKeyRef.current.set(
          attemptKey,
          usedRecoveries + 1
        );
        delete pendingStaleRecoveryByProductRef.current[productId];
        submitStandardizedReferenceChoicesRequest({
          targetProductId: productId,
          targetBaselineSnap: rawBaseline,
          targetContextSig: currentBaselineContextSig
        });
      } else {
        delete pendingStaleRecoveryByProductRef.current[productId];
      }
    }
  }, [
    isCurrentBaselineReadyForStandardizedLookup,
    isCurrentRefChoicesBoundAndFresh,
    productId,
    currentBaselineContextSig,
    currentBaselineStructureSig,
    rawBaseline,
    isExternalBusy,
    isSwitchingProduct,
    isRefChoicesBusy,
    refChoicesFetcher.state,
    staleRecoverySignal,
    submitStandardizedReferenceChoicesRequest
  ]);

  const handleLoadStandardizedReferenceChoices = () => {
    if (typeof onClearNotice === "function") {
      onClearNotice();
    }

    const defaultNotices = buildDefaultPrevalidationMessages(
      productTitle || productId,
      messages?.reloadActionLabel || "Reload Product"
    );

    if (!destinationPolicy.ok) {
      if (typeof onPrevalidationNotice === "function") {
        onPrevalidationNotice({
          tone: "error",
          title: "Cannot load reference choices: Unsupported destination filter",
          reasons: [destinationPolicy.error]
        });
      }
      return;
    }

    if (isAnyOperationBusy) {
      if (typeof onPrevalidationNotice === "function") {
        onPrevalidationNotice(messages?.busyNotice || defaultNotices.busyNotice);
      }
      return;
    }

    if (!rawBaseline || rawBaseline.productId !== productId) {
      if (typeof onPrevalidationNotice === "function") {
        const customNotLoaded =
          typeof messages?.buildBaselineNotLoadedNotice === "function"
            ? messages.buildBaselineNotLoadedNotice(productTitle || productId)
            : messages?.baselineNotLoadedNotice;
        onPrevalidationNotice(customNotLoaded || defaultNotices.baselineNotLoadedNotice);
      }
      return;
    }

    if (
      rawBaseline.metafieldsReadComplete !== true ||
      rawBaseline.defsReadComplete !== true ||
      rawBaseline.productCategoryReadComplete !== true
    ) {
      if (typeof onPrevalidationNotice === "function") {
        onPrevalidationNotice(
          messages?.baselineIncompleteNotice || defaultNotices.baselineIncompleteNotice
        );
      }
      return;
    }

    submitStandardizedReferenceChoicesRequest({
      targetProductId: productId,
      targetBaselineSnap: rawBaseline,
      targetContextSig: currentBaselineContextSig
    });
  };

  useEffect(() => {
    const pendingReq = activeRefChoicesRequestRef.current;
    if (!pendingReq) return;

    if (refChoicesFetcher.state !== "idle") {
      observedBusyRequestIdRef.current = pendingReq.requestId;
      return;
    }

    const rawResponse = refChoicesFetcher.data;
    const hasMatchingResponseForPendingReq = Boolean(
      rawResponse &&
        typeof rawResponse === "object" &&
        rawResponse.requestId === pendingReq.requestId
    );

    if (
      observedBusyRequestIdRef.current !== pendingReq.requestId &&
      !hasMatchingResponseForPendingReq
    ) {
      return;
    }

    // If fetcher.data still holds an older response's echoed requestId before the
    // active request's response lands, do not let the old response clear or fail
    // the newer active request.
    const returnedRequestId =
      rawResponse && typeof rawResponse === "object"
        ? rawResponse.requestId || null
        : null;
    if (
      returnedRequestId &&
      returnedRequestId !== pendingReq.requestId &&
      observedBusyRequestIdRef.current !== pendingReq.requestId
    ) {
      return;
    }

    if (processedRefChoicesRequestIdRef.current === pendingReq.requestId) {
      return;
    }
    processedRefChoicesRequestIdRef.current = pendingReq.requestId;

    const reqProductId = pendingReq.productId;
    const latestBaselineForProduct =
      typeof getLatestBaselineRef.current === "function"
        ? getLatestBaselineRef.current(reqProductId)
        : rawBaseline && rawBaseline.productId === reqProductId
          ? rawBaseline
          : null;

    const latestContextSig = buildStandardizedBaselineContextSignature(
      latestBaselineForProduct,
      destinationPolicy.ok
        ? destinationPolicy.bareKeys
        : ACTIVE_BENCH_V2_SUPPORTED_BARE_KEYS
    );

    const evaluatedRecord = evaluateStandardizedReferenceChoicesResponse({
      rawResponse,
      pendingReq,
      currentSessionId: sessionIdRef.current,
      latestBaseline: latestBaselineForProduct,
      latestContextSig,
      productTitle,
      supportedKeys: pendingReq.requestedDestinations,
      actionPath: resolvedActionPath
    });

    const isPostSaveSuppressedForReqProduct = Boolean(
      reqProductId &&
        (postSaveAutoSuppressByProductRef.current[reqProductId]?.sessionId ===
          sessionIdRef.current ||
          (writerActiveForProductRef.current?.sessionId === sessionIdRef.current &&
            writerActiveForProductRef.current?.productId === reqProductId))
    );

    if (
      evaluatedRecord.state === "discarded_stale" &&
      (pendingReq.sessionId ?? pendingReq.benchSessionId) === sessionIdRef.current &&
      reqProductId &&
      !isPostSaveSuppressedForReqProduct
    ) {
      pendingStaleRecoveryByProductRef.current[reqProductId] = {
        discardedRequestId: pendingReq.requestId,
        sessionId: sessionIdRef.current,
        productId: reqProductId,
        discardedContextSig: pendingReq.baselineContextSig
      };
      setStaleRecoverySignal((prevSig) => prevSig + 1);
    } else if (
      evaluatedRecord.state === "choices_loaded" ||
      evaluatedRecord.state === "partial_or_blocked" ||
      isPostSaveSuppressedForReqProduct
    ) {
      if (pendingStaleRecoveryByProductRef.current[reqProductId]) {
        delete pendingStaleRecoveryByProductRef.current[reqProductId];
      }
    }

    setRefChoicesStateByProduct((prev) => {
      const existingRecord = prev[reqProductId];
      // Preserve already-fresh verified reference choices for the current baseline
      // context if a stale response from an earlier context arrives late.
      if (
        evaluatedRecord.state === "discarded_stale" &&
        existingRecord &&
        (existingRecord.sessionId ?? existingRecord.benchSessionId) ===
          sessionIdRef.current &&
        existingRecord.productId === reqProductId &&
        latestBaselineForProduct &&
        existingRecord.baselineContextSig === latestContextSig &&
        (existingRecord.productCategoryId || null) ===
          (latestBaselineForProduct.productCategory?.id || null) &&
        (existingRecord.state === "choices_loaded" ||
          existingRecord.state === "partial_or_blocked")
      ) {
        return prev;
      }
      return {
        ...prev,
        [reqProductId]: evaluatedRecord
      };
    });

    if (activeRefChoicesRequestRef.current?.requestId === pendingReq.requestId) {
      observedBusyRequestIdRef.current = null;
      activeRefChoicesRequestRef.current = null;
      setActiveRefChoicesRequest((prevReq) =>
        prevReq?.requestId === pendingReq.requestId ? null : prevReq
      );
    }
  }, [
    refChoicesFetcher.state,
    refChoicesFetcher.data,
    activeRefChoicesRequest,
    productTitle,
    rawBaseline,
    destinationPolicy,
    resolvedActionPath
  ]);

  const canRetryRefChoicesForCurrentProduct = Boolean(
    isCurrentBaselineReadyForStandardizedLookup && !isRefChoicesBusy
  );

  const dismissCurrentRefChoicesRecord = useCallback(() => {
    setBannerDismissedRequestIdByProduct((prev) => {
      const activeRecordForProduct = refChoicesStateByProduct[productId];
      const activeReqId = activeRecordForProduct?.requestId || null;
      if (!activeReqId || prev[productId] === activeReqId) {
        return prev;
      }
      return {
        ...prev,
        [productId]: activeReqId
      };
    });
  }, [productId, refChoicesStateByProduct]);

  return {
    currentBaseline,
    currentRefChoicesRecord,
    isCurrentRefChoicesBoundAndFresh,
    isRefChoicesBusy,
    canRetryRefChoicesForCurrentProduct,
    handleLoadStandardizedReferenceChoices,
    ensureStandardizedReferenceChoicesLoadedOrInFlight,
    dismissCurrentRefChoicesRecord
  };
}

/**
 * Backward-compatible Bench V2 wrapper hook.
 * Preserves the exact call signature, ref adapters, prevalidation banner
 * behavior, record fields, and return values expected by `app/routes/app.bench-v2.jsx`.
 */
export function useBenchV2StandardizedReferenceLoader({
  benchSessionId,
  activeProductId,
  activeProductTitle,
  isSwitchingSelectedProduct,
  rawCurrentBaseline,
  baselineByProductRef,
  stagedVisionCandidatesByProductRef,
  isWriterBusy,
  isAiScanBusy,
  isBaselineReloading,
  setClientPrevalidationBanner
}) {
  const activeProductIdRef = useRef(activeProductId);
  activeProductIdRef.current = activeProductId;

  const rawCurrentBaselineRef = useRef(rawCurrentBaseline);
  rawCurrentBaselineRef.current = rawCurrentBaseline;

  const getLatestBaselineForProduct = useCallback(
    (targetProdId) => {
      const fromRef = baselineByProductRef?.current?.[targetProdId] || null;
      if (fromRef && fromRef.productId === targetProdId) {
        return fromRef;
      }
      const fallbackRaw = rawCurrentBaselineRef.current;
      if (
        targetProdId === activeProductIdRef.current &&
        fallbackRaw &&
        fallbackRaw.productId === targetProdId
      ) {
        return fallbackRaw;
      }
      return null;
    },
    [baselineByProductRef]
  );

  const getStagedCandidatesForProduct = useCallback(
    (targetProdId) =>
      stagedVisionCandidatesByProductRef?.current?.[targetProdId] || {},
    [stagedVisionCandidatesByProductRef]
  );

  const handleClearNotice = useCallback(() => {
    if (typeof setClientPrevalidationBanner === "function") {
      setClientPrevalidationBanner(null);
    }
  }, [setClientPrevalidationBanner]);

  const handlePrevalidationNotice = useCallback(
    (notice) => {
      if (typeof setClientPrevalidationBanner === "function") {
        setClientPrevalidationBanner(notice);
      }
    },
    [setClientPrevalidationBanner]
  );

  return useStandardizedReferenceChoiceLoader({
    sessionId: benchSessionId,
    productId: activeProductId,
    productTitle: activeProductTitle,
    isSwitchingProduct: isSwitchingSelectedProduct,
    rawBaseline: rawCurrentBaseline,
    getLatestBaselineForProduct,
    getStagedCandidatesForProduct,
    isExternalBusy: Boolean(
      isWriterBusy || isBaselineReloading || isSwitchingSelectedProduct
    ),
    isWriterBusy: Boolean(isWriterBusy),
    isBaselineReloading: Boolean(isBaselineReloading),
    onPrevalidationNotice: handlePrevalidationNotice,
    onClearNotice: handleClearNotice,
    requestIdPrefix: DEFAULT_REFERENCE_CHOICES_REQUEST_PREFIX,
    actionPath: DEFAULT_REFERENCE_CHOICES_ACTION_PATH
  });
}