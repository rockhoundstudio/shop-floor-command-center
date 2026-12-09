// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 CLONE POLICY & BOUNDED TEST FENCE
// File: app/utils/bench-v2.clone-policy.jsx
// Pure browser-safe clone policy module: zero React hooks/effects, zero storage,
// zero GraphQL/network calls, zero server-only imports.
// ==========================================================================

import {
  BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
  getFieldContractByDestination,
  resolveEffectiveFieldContract
} from "./bench-v2.registry.jsx";
import {
  isExactProductGid
} from "./bench-v2.observation.jsx";
import {
  buildContractPolicyContext,
  isEffectiveContractWritableInContext,
  BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_CLONE_FIXTURE_REMNANT_DESTINATIONS,
  BENCH_V2_CLONE_LINKED_LIVE_PATHS,
  BENCH_V2_EXECUTION_MODES,
  ALLOWED_NATIVE_CHANGES_KEYS,
  FORBIDDEN_ISOLATION_OR_CHANNEL_KEYS,
  NON_PRODUCT_SHOPIFY_GID_REGEX,
  isPlainRecordObject,
  containsRecognizableCredentialPattern,
  canonicalizeSubmittedRepairKey,
  normalizeSubmittedNativeShippingWeightCandidate,
  resolveComparableProductGidCandidate,
  hasRequiredCloneTestTitleMarkers
} from "./bench-v2.contract-core.jsx";

export function isCloneFixtureRemnantDestination(destinationKey) {
  if (typeof destinationKey !== "string") return false;
  return BENCH_V2_CLONE_FIXTURE_REMNANT_DESTINATIONS.has(destinationKey.trim());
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