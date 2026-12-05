// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 ISOLATED READ-ONLY BASELINE CONNECTION
// File: app/utils/bench-v2.baseline.server.jsx
//
// Shared server-only read module for single-product baseline snapshots,
// category constraint eligibility, live PRODUCT / PRODUCTVARIANT metafield
// definition enumeration, owner metafield pagination, single-variant
// metafield reads, deterministic baselineRevisionToken computation, and
// lightweight read-only product freshness probing.
// Zero GraphQL mutations, zero AI calls, zero DB writes, zero telemetry writes.
// ==========================================================================

import { createHash } from "node:crypto";
import {
  isExactProductGid,
  isExactProductVariantGid,
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_CLONE_FIXTURE_REMNANT_LIST
} from "./bench-v2.contract.jsx";

const MAX_METAFIELD_PAGES = 10;
const MAX_VARIANT_PAGES = 10;
const MAX_MEDIA_PAGES = 10;
const MAX_DEF_PAGES = 10;
const MAX_CONSTRAINT_PAGES = 20;
const MAX_ADDITIONAL_CONSTRAINT_PAGES = 20;
const MAX_CONSTRAINT_CONTINUATION_BUDGET_MS = 8000;

const EXACT_METAFIELD_DEFINITION_GID_REGEX = /^gid:\/\/shopify\/MetafieldDefinition\/\d+$/;

export const BENCH_V2_CATEGORY_BYPASS_TEST_PRODUCT_GID =
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID;

export function isCategoryMismatchTestBypassProduct(productId) {
  return (
    typeof productId === "string" &&
    productId.trim() === BENCH_V2_CATEGORY_BYPASS_TEST_PRODUCT_GID
  );
}

function isExactMetafieldDefinitionGid(value) {
  return typeof value === "string" && EXACT_METAFIELD_DEFINITION_GID_REGEX.test(value.trim());
}

export function normalizeTaxonomyCategoryCode(rawVal) {
  if (typeof rawVal !== "string") return "";
  const trimmed = rawVal.trim();
  if (!trimmed) return "";
  const gidPrefix = "gid://shopify/TaxonomyCategory/";
  if (trimmed.startsWith(gidPrefix)) {
    return trimmed.slice(gidPrefix.length).trim();
  }
  return trimmed;
}

export function doesCategoryMatchConstraintValue(productCategoryId, constraintValue) {
  const prodCode = normalizeTaxonomyCategoryCode(productCategoryId);
  const consCode = normalizeTaxonomyCategoryCode(constraintValue);
  if (!prodCode || !consCode) return false;
  if (prodCode === consCode) return true;
  if (prodCode.startsWith(`${consCode}-`)) return true;
  return false;
}

/**
 * Evaluates category constraint eligibility for a destination using live
 * PRODUCT metafield definition constraints and the product's taxonomy category.
 */
export function evaluateStandardizedCategoryEligibility({
  productId = null,
  destination,
  liveDef,
  defsReadComplete,
  productCategory,
  productCategoryReadComplete
}) {
  const catId = productCategory?.id || null;
  const catFullName = productCategory?.fullName || null;
  const normalizedProductCategoryCode = normalizeTaxonomyCategoryCode(catId);

  if (defsReadComplete !== true || productCategoryReadComplete !== true) {
    return {
      destination,
      isComplete: false,
      isEligible: false,
      status: "incomplete",
      productCategory: productCategory || null,
      normalizedProductCategoryCode: normalizedProductCategoryCode || null,
      constraintKey: liveDef?.constraints?.key || null,
      permittedCategoryValues: liveDef?.constraints?.values || [],
      reason: "Prerequisite product category or PRODUCT metafieldDefinition enumeration did not complete."
    };
  }

  if (!liveDef) {
    return {
      destination,
      isComplete: true,
      isEligible: false,
      status: "missing_definition",
      productCategory: productCategory || null,
      normalizedProductCategoryCode: normalizedProductCategoryCode || null,
      constraintKey: null,
      permittedCategoryValues: [],
      reason: `Missing live PRODUCT metafield definition for ${destination}.`
    };
  }

  const constraintInfo = liveDef.constraints;
  if (!constraintInfo || typeof constraintInfo !== "object" || Array.isArray(constraintInfo)) {
    return {
      destination,
      isComplete: false,
      isEligible: false,
      status: "incomplete_constraints",
      productCategory: productCategory || null,
      normalizedProductCategoryCode: normalizedProductCategoryCode || null,
      constraintKey: null,
      permittedCategoryValues: [],
      continuation: null,
      reason: `Incomplete constraint enumeration on ${destination}.`
    };
  }

  const permittedValues = Array.isArray(constraintInfo.values) ? constraintInfo.values : [];
  const rawConstraintKey =
    typeof constraintInfo.key === "string" && constraintInfo.key.trim() !== ""
      ? constraintInfo.key.trim()
      : null;
  const isSupportedCategoryConstraintKey =
    rawConstraintKey === "category" ||
    (rawConstraintKey === null && permittedValues.length > 0);
  const continuation =
    constraintInfo.continuation &&
    typeof constraintInfo.continuation === "object" &&
    !Array.isArray(constraintInfo.continuation)
      ? constraintInfo.continuation
      : null;

  const isCleanBoundedPageCapStop =
    constraintInfo.isComplete === false &&
    !constraintInfo.error &&
    isSupportedCategoryConstraintKey &&
    continuation?.hasNextPage === true &&
    continuation?.stopReason === "max_pages_reached" &&
    typeof continuation.pagesFetched === "number" &&
    continuation.pagesFetched >= MAX_CONSTRAINT_PAGES &&
    typeof continuation.endCursor === "string" &&
    continuation.endCursor.trim() !== "";

  const isCleanTimeBudgetStop =
    constraintInfo.isComplete === false &&
    !constraintInfo.error &&
    isSupportedCategoryConstraintKey &&
    continuation?.hasNextPage === true &&
    continuation?.stopReason === "time_budget_reached" &&
    typeof continuation.pagesFetched === "number" &&
    continuation.pagesFetched >= MAX_CONSTRAINT_PAGES &&
    typeof continuation.endCursor === "string" &&
    continuation.endCursor.trim() !== "";

  const isCleanPartialMatchStop =
    constraintInfo.isComplete === false &&
    !constraintInfo.error &&
    isSupportedCategoryConstraintKey &&
    continuation?.hasNextPage === true &&
    continuation?.stopReason === "matched_product_category_early" &&
    typeof continuation.pagesFetched === "number" &&
    continuation.pagesFetched >= 1 &&
    typeof continuation.endCursor === "string" &&
    continuation.endCursor.trim() !== "";

  const isCleanPartialConstraintStop =
    isCleanBoundedPageCapStop || isCleanTimeBudgetStop || isCleanPartialMatchStop;

  if (constraintInfo.error || (constraintInfo.isComplete !== true && !isCleanPartialConstraintStop)) {
    return {
      destination,
      isComplete: false,
      isEligible: false,
      status: "incomplete_constraints",
      productCategory: productCategory || null,
      normalizedProductCategoryCode: normalizedProductCategoryCode || null,
      constraintKey: constraintInfo.key || null,
      permittedCategoryValues: permittedValues,
      continuation,
      reason: constraintInfo.error || `Incomplete constraint enumeration on ${destination}.`
    };
  }

  if (isCleanPartialConstraintStop) {
    const pagesFetchedNum =
      typeof continuation.pagesFetched === "number"
        ? continuation.pagesFetched
        : MAX_CONSTRAINT_PAGES;
    const boundedLimitReason =
      continuation.stopReason === "time_budget_reached"
        ? `Constraint values pagination for ${destination} reached bounded time budget after ${pagesFetchedNum} pages (endCursor: ${continuation.endCursor || "none"}).`
        : `Constraint values pagination for ${destination} reached bounded limit (${pagesFetchedNum} pages; endCursor: ${continuation.endCursor || "none"}).`;

    if (!catId || !normalizedProductCategoryCode) {
      return {
        destination,
        isComplete: true,
        isEligible: false,
        status: "missing_product_category",
        productCategory: productCategory || null,
        normalizedProductCategoryCode: null,
        constraintKey: rawConstraintKey || "category",
        permittedCategoryValues: permittedValues,
        continuation,
        reason: `Product has no assigned taxonomy category, but ${destination} requires category constraint (${rawConstraintKey || "category"}: [${permittedValues.join(", ")}]).`
      };
    }

    const matchedBoundedConstraintVal =
      permittedValues.find((val) => doesCategoryMatchConstraintValue(catId, val)) || null;

    if (matchedBoundedConstraintVal) {
      return {
        destination,
        isComplete: true,
        isEligible: true,
        status: "eligible",
        productCategory: productCategory || null,
        normalizedProductCategoryCode,
        constraintKey: rawConstraintKey || "category",
        permittedCategoryValues: permittedValues,
        matchedConstraintValue: matchedBoundedConstraintVal,
        continuation: null,
        reason: `Product category ${catFullName ? `"${catFullName}" (${catId})` : catId} satisfies ${destination} constraint (${matchedBoundedConstraintVal}).`
      };
    }

    return {
      destination,
      isComplete: false,
      isEligible: false,
      status: "incomplete_constraints",
      productCategory: productCategory || null,
      normalizedProductCategoryCode,
      constraintKey: rawConstraintKey || "category",
      permittedCategoryValues: permittedValues,
      continuation,
      reason: boundedLimitReason
    };
  }

  const hasCategoryConstraint = Boolean(
    constraintInfo.hasConstraints || rawConstraintKey || permittedValues.length > 0
  );

  if (!hasCategoryConstraint) {
    return {
      destination,
      isComplete: true,
      isEligible: true,
      status: "unconstrained_eligible",
      productCategory: productCategory || null,
      normalizedProductCategoryCode: normalizedProductCategoryCode || null,
      constraintKey: null,
      permittedCategoryValues: [],
      reason: `No owner-subtype/category constraints restricted on ${destination}.`
    };
  }

  if (!isSupportedCategoryConstraintKey) {
    return {
      destination,
      isComplete: false,
      isEligible: false,
      status: "incomplete_constraints",
      productCategory: productCategory || null,
      normalizedProductCategoryCode: normalizedProductCategoryCode || null,
      constraintKey: rawConstraintKey,
      permittedCategoryValues: permittedValues,
      continuation,
      reason: `Unsupported constraint key "${rawConstraintKey}" on ${destination}.`
    };
  }

  if (!catId || !normalizedProductCategoryCode) {
    return {
      destination,
      isComplete: true,
      isEligible: false,
      status: "missing_product_category",
      productCategory: productCategory || null,
      normalizedProductCategoryCode: null,
      constraintKey: rawConstraintKey || "category",
      permittedCategoryValues: permittedValues,
      reason: `Product has no assigned taxonomy category, but ${destination} requires category constraint (${rawConstraintKey || "category"}: [${permittedValues.join(", ")}]).`
    };
  }

  if (permittedValues.length === 0) {
    return {
      destination,
      isComplete: true,
      isEligible: false,
      status: "empty_constraint_values",
      productCategory: productCategory || null,
      normalizedProductCategoryCode,
      constraintKey: rawConstraintKey || "category",
      permittedCategoryValues: [],
      reason: `Metafield definition ${destination} declares constraint key "${rawConstraintKey}" with zero permitted values.`
    };
  }

  const matchedConstraintVal =
    permittedValues.find((val) => doesCategoryMatchConstraintValue(catId, val)) || null;

  if (!matchedConstraintVal) {
    const catDesc = catFullName ? `${catFullName} (${catId})` : catId;
    if (isCategoryMismatchTestBypassProduct(productId)) {
      return {
        destination,
        isComplete: true,
        isEligible: true,
        status: "category_mismatch_test_bypass",
        categoryMismatchTestBypass: true,
        productCategory: productCategory || null,
        normalizedProductCategoryCode,
        constraintKey: rawConstraintKey || "category",
        permittedCategoryValues: permittedValues,
        matchedConstraintValue: null,
        continuation: null,
        reason: `Test-fixture category-mismatch bypass active for ${BENCH_V2_CATEGORY_BYPASS_TEST_PRODUCT_GID}: product category "${catDesc}" is outside ${destination} definition constraints [${permittedValues.join(", ")}] (Shopify API write permission unverified until Save).`
      };
    }

    return {
      destination,
      isComplete: true,
      isEligible: false,
      status: "category_ineligible",
      productCategory: productCategory || null,
      normalizedProductCategoryCode,
      constraintKey: rawConstraintKey || "category",
      permittedCategoryValues: permittedValues,
      matchedConstraintValue: null,
      reason: `Category constraint mismatch on ${destination}: product category "${catDesc}" is not permitted by definition constraints [${permittedValues.join(", ")}].`
    };
  }

  return {
    destination,
    isComplete: true,
    isEligible: true,
    status: "eligible",
    productCategory: productCategory || null,
    normalizedProductCategoryCode,
    constraintKey: rawConstraintKey || "category",
    permittedCategoryValues: permittedValues,
    matchedConstraintValue: matchedConstraintVal,
    continuation: null,
    reason: `Product category ${catFullName ? `"${catFullName}" (${catId})` : catId} satisfies ${destination} constraint (${matchedConstraintVal}).`
  };
}

/**
 * Continues category-constraint pagination from a valid, authoritative clean page-cap
 * cursor for a single PRODUCT MetafieldDefinition and product category context.
 *
 * - Executes ONLY when `defsReadComplete === true`, `productCategoryReadComplete === true`,
 *   `productCategory?.id` is a valid non-empty category ID, `liveDef?.id` is an exact
 *   MetafieldDefinition GID, `liveDef.constraints` stopped cleanly at `stopReason === "max_pages_reached"`
 *   with a non-empty `endCursor` and zero errors, and initial `evaluateStandardizedCategoryEligibility`
 *   returned `status === "incomplete_constraints"`.
 * - Bounded to `maxAdditionalPages` (default 20) and `maxBudgetMs` (default 8000ms) with
 *   per-request timeout enforcement against remaining time budget.
 * - Preserves the distinction between:
 *   1. Positive exact/ancestor category match found early while `hasNextPage === true`
 *      (`liveDef.constraints.isComplete = false`, `stopReason: "matched_product_category_early"`),
 *      which proves category eligibility for `productCategory.id` without claiming full
 *      constraint-list exhaustion or Metaobject entry completeness.
 *   2. Full constraint-list exhaustion (`hasNextPage === false`), which sets
 *      `liveDef.constraints.isComplete = true` and `liveDef.constraints.continuation = null`
 *      (whether a category match was found on the final page or not).
 *   3. Still unresolved after bounded pages or time budget (`hasNextPage === true`), which
 *      retains `liveDef.constraints.isComplete = false` with truthful `stopReason`
 *      (`"max_pages_reached"` or `"time_budget_reached"`) and updated `endCursor`/`pagesFetched`.
 *   4. Transport, timeout, GraphQL, or cursor-integrity errors, which record `liveDef.constraints.error`
 *      and fail closed.
 */
export async function continueProductDefinitionCategoryConstraintMatch({
  admin,
  productId = null,
  destination,
  liveDef,
  defsReadComplete,
  productCategory,
  productCategoryReadComplete,
  maxAdditionalPages = MAX_ADDITIONAL_CONSTRAINT_PAGES,
  maxBudgetMs = MAX_CONSTRAINT_CONTINUATION_BUDGET_MS
}) {
  const initialElig = evaluateStandardizedCategoryEligibility({
    productId,
    destination,
    liveDef,
    defsReadComplete,
    productCategory,
    productCategoryReadComplete
  });

  if (
    !admin ||
    typeof admin.graphql !== "function" ||
    defsReadComplete !== true ||
    productCategoryReadComplete !== true ||
    initialElig.isComplete === true ||
    initialElig.status !== "incomplete_constraints"
  ) {
    return initialElig;
  }

  const catId =
    typeof productCategory?.id === "string" && productCategory.id.trim() !== ""
      ? productCategory.id.trim()
      : "";
  const normalizedCatCode = normalizeTaxonomyCategoryCode(catId);
  if (!catId || !normalizedCatCode) {
    return initialElig;
  }

  const defId =
    typeof liveDef?.id === "string" && isExactMetafieldDefinitionGid(liveDef.id)
      ? liveDef.id.trim()
      : "";
  if (!defId || liveDef.ownerType !== "PRODUCT") {
    return initialElig;
  }

  const constraintInfo = liveDef.constraints;
  if (
    !constraintInfo ||
    typeof constraintInfo !== "object" ||
    Array.isArray(constraintInfo) ||
    constraintInfo.isComplete !== false ||
    Boolean(constraintInfo.error)
  ) {
    return initialElig;
  }

  const rawConstraintKey =
    typeof constraintInfo.key === "string" && constraintInfo.key.trim() !== ""
      ? constraintInfo.key.trim()
      : null;
  const existingValues = Array.isArray(constraintInfo.values) ? constraintInfo.values : [];
  const isSupportedCategoryConstraintKey =
    rawConstraintKey === "category" ||
    (rawConstraintKey === null && existingValues.length > 0);
  if (!isSupportedCategoryConstraintKey) {
    return initialElig;
  }

  const continuation = constraintInfo.continuation;
  if (
    !continuation ||
    typeof continuation !== "object" ||
    Array.isArray(continuation) ||
    continuation.hasNextPage !== true ||
    continuation.stopReason !== "max_pages_reached" ||
    typeof continuation.pagesFetched !== "number" ||
    continuation.pagesFetched < MAX_CONSTRAINT_PAGES ||
    typeof continuation.endCursor !== "string" ||
    continuation.endCursor.trim() === ""
  ) {
    return initialElig;
  }

  if (existingValues.some((val) => doesCategoryMatchConstraintValue(catId, val))) {
    return initialElig;
  }

  const boundedExtraPages =
    typeof maxAdditionalPages === "number" &&
    Number.isFinite(maxAdditionalPages) &&
    maxAdditionalPages > 0
      ? Math.min(Math.floor(maxAdditionalPages), MAX_ADDITIONAL_CONSTRAINT_PAGES)
      : MAX_ADDITIONAL_CONSTRAINT_PAGES;

  const boundedBudgetMs =
    typeof maxBudgetMs === "number" &&
    Number.isFinite(maxBudgetMs) &&
    maxBudgetMs > 0
      ? Math.min(Math.floor(maxBudgetMs), MAX_CONSTRAINT_CONTINUATION_BUDGET_MS)
      : MAX_CONSTRAINT_CONTINUATION_BUDGET_MS;

  const seenConstraintValues = new Set(existingValues);
  const constraintValues = [...existingValues];
  const seenRequestedCursors = new Set();
  const seenReturnedCursors = new Set();
  const initialCursor = continuation.endCursor.trim();
  seenReturnedCursors.add(initialCursor);

  let cPageInfo = {
    hasNextPage: true,
    endCursor: initialCursor
  };
  let cPagesFetched = continuation.pagesFetched;
  let additionalPagesFetched = 0;
  let constraintsComplete = false;
  let constraintError = null;
  let constraintContinuation = { ...continuation };

  const startTimeMs = Date.now();

  while (cPageInfo.hasNextPage && additionalPagesFetched < boundedExtraPages) {
    const elapsedMs = Date.now() - startTimeMs;
    const remainingBudgetMs = boundedBudgetMs - elapsedMs;

    if (remainingBudgetMs <= 0) {
      constraintsComplete = false;
      constraintContinuation = {
        hasNextPage: true,
        endCursor: cPageInfo.endCursor ?? null,
        pagesFetched: cPagesFetched,
        stopReason: "time_budget_reached"
      };
      break;
    }

    const requestedCursor =
      typeof cPageInfo.endCursor === "string" ? cPageInfo.endCursor.trim() : "";
    if (!requestedCursor) {
      constraintsComplete = false;
      constraintContinuation = {
        hasNextPage: true,
        endCursor: cPageInfo.endCursor ?? null,
        pagesFetched: cPagesFetched,
        stopReason: "missing_end_cursor"
      };
      constraintError = `Constraint value pagination stopped on ${destination}: hasNextPage is true after page ${cPagesFetched}, but endCursor is missing or blank.`;
      break;
    }

    if (seenRequestedCursors.has(requestedCursor)) {
      constraintsComplete = false;
      constraintContinuation = {
        hasNextPage: true,
        endCursor: requestedCursor,
        pagesFetched: cPagesFetched,
        stopReason: "repeated_requested_cursor"
      };
      constraintError = `Constraint value pagination stopped on ${destination}: cursor "${requestedCursor}" was already requested (page ${cPagesFetched}).`;
      break;
    }

    seenRequestedCursors.add(requestedCursor);
    cPagesFetched++;
    additionalPagesFetched++;

    let timeoutHandle = null;
    try {
      const graphqlPromise = admin.graphql(
        `
                      query getMetafieldDefConstraintValues($id: ID!, $cursor: String!) {
                        metafieldDefinition(id: $id) {
                          id
                          constraints {
                            key
                            values(first: 250, after: $cursor) {
                              nodes { value }
                              pageInfo { hasNextPage endCursor }
                            }
                          }
                        }
                      }
                    `,
        { variables: { id: defId, cursor: requestedCursor } }
      );

      const timeoutPromise = new Promise((_, reject) => {
        timeoutHandle = setTimeout(() => {
          const timeoutErr = new Error(
            `Constraint continuation query timed out after ${remainingBudgetMs}ms on ${destination} (page ${cPagesFetched}).`
          );
          timeoutErr.isContinuationTimeout = true;
          reject(timeoutErr);
        }, remainingBudgetMs);
      });

      const moreRes = await Promise.race([graphqlPromise, timeoutPromise]);
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }

      const moreJson = await moreRes.json();
      if (moreJson.errors?.length) {
        throw new Error(moreJson.errors.map((e) => e.message).join("; "));
      }

      const moreDefNode = moreJson?.data?.metafieldDefinition;
      const moreConstraints = moreDefNode?.constraints;
      const moreConn = moreConstraints?.values;
      if (
        !moreDefNode ||
        moreDefNode.id !== defId ||
        !moreConstraints ||
        typeof moreConstraints !== "object" ||
        Array.isArray(moreConstraints) ||
        !moreConn ||
        !Array.isArray(moreConn.nodes) ||
        typeof moreConn.pageInfo?.hasNextPage !== "boolean"
      ) {
        throw new Error(`Malformed paginated constraint values response for ${destination}.`);
      }

      const pagedConstraintKey =
        typeof moreConstraints.key === "string" ? moreConstraints.key : null;
      if (pagedConstraintKey !== constraintInfo.key) {
        throw new Error(
          `Constraint key mismatch during pagination on ${destination} (expected "${String(constraintInfo.key)}", got "${String(pagedConstraintKey)}").`
        );
      }

      let newUniqueValuesOnPage = 0;
      let matchedCategoryOnPage = null;

      for (const vNode of moreConn.nodes) {
        if (!vNode || typeof vNode.value !== "string" || vNode.value.trim() === "") {
          throw new Error(`Malformed constraint value node on ${destination} (page ${cPagesFetched}).`);
        }
        const trimmedVal = vNode.value.trim();
        if (!seenConstraintValues.has(trimmedVal)) {
          seenConstraintValues.add(trimmedVal);
          constraintValues.push(trimmedVal);
          newUniqueValuesOnPage++;
        }
        if (!matchedCategoryOnPage && doesCategoryMatchConstraintValue(catId, trimmedVal)) {
          matchedCategoryOnPage = trimmedVal;
        }
      }

      const nextPageInfo = moreConn.pageInfo;
      const returnedCursor =
        typeof nextPageInfo.endCursor === "string" ? nextPageInfo.endCursor.trim() : "";

      if (nextPageInfo.hasNextPage) {
        if (!returnedCursor) {
          constraintsComplete = false;
          constraintContinuation = {
            hasNextPage: true,
            requestedCursor,
            endCursor: nextPageInfo.endCursor ?? null,
            pagesFetched: cPagesFetched,
            stopReason: "missing_returned_cursor"
          };
          constraintError = `Constraint value pagination stopped on ${destination}: page ${cPagesFetched} reported hasNextPage:true with a missing endCursor.`;
          break;
        }

        if (
          returnedCursor === requestedCursor ||
          seenReturnedCursors.has(returnedCursor) ||
          seenRequestedCursors.has(returnedCursor)
        ) {
          constraintsComplete = false;
          constraintContinuation = {
            hasNextPage: true,
            requestedCursor,
            endCursor: returnedCursor,
            pagesFetched: cPagesFetched,
            stopReason: "repeated_returned_cursor"
          };
          constraintError = `Constraint value pagination stopped on ${destination}: page ${cPagesFetched} returned repeated cursor "${returnedCursor}" while hasNextPage:true.`;
          break;
        }

        if (newUniqueValuesOnPage === 0) {
          constraintsComplete = false;
          constraintContinuation = {
            hasNextPage: true,
            requestedCursor,
            endCursor: returnedCursor,
            pagesFetched: cPagesFetched,
            stopReason: "no_new_values_with_has_next_page"
          };
          constraintError = `Constraint value pagination stopped on ${destination}: page ${cPagesFetched} returned hasNextPage:true (cursor "${returnedCursor}") but yielded zero new constraint values.`;
          break;
        }

        seenReturnedCursors.add(returnedCursor);

        if (matchedCategoryOnPage) {
          cPageInfo = nextPageInfo;
          constraintsComplete = false;
          constraintContinuation = {
            hasNextPage: true,
            endCursor: returnedCursor,
            pagesFetched: cPagesFetched,
            stopReason: "matched_product_category_early"
          };
          break;
        }
      } else {
        cPageInfo = nextPageInfo;
        constraintsComplete = true;
        constraintContinuation = null;
        break;
      }

      cPageInfo = nextPageInfo;
    } catch (cErr) {
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      constraintsComplete = false;
      const isTimeout = Boolean(cErr && cErr.isContinuationTimeout === true);
      constraintContinuation = {
        hasNextPage: true,
        requestedCursor,
        endCursor: cPageInfo.endCursor ?? null,
        pagesFetched: cPagesFetched,
        stopReason: isTimeout ? "query_timeout" : "query_error"
      };
      constraintError = `Constraint value pagination failed for ${destination} on page ${cPagesFetched}: ${cErr.message}`;
      break;
    }
  }

  if (
    cPageInfo.hasNextPage &&
    !constraintError &&
    constraintContinuation?.stopReason !== "matched_product_category_early" &&
    constraintContinuation?.stopReason !== "time_budget_reached"
  ) {
    constraintsComplete = false;
    constraintContinuation = {
      hasNextPage: true,
      endCursor: cPageInfo.endCursor ?? null,
      pagesFetched: cPagesFetched,
      stopReason: "max_pages_reached"
    };
  }

  liveDef.constraints = {
    hasConstraints: Boolean(constraintInfo.key !== null || constraintValues.length > 0),
    key: constraintInfo.key,
    values: constraintValues,
    isComplete: constraintsComplete,
    continuation: constraintContinuation,
    error: constraintError
  };

  return evaluateStandardizedCategoryEligibility({
    productId,
    destination,
    liveDef,
    defsReadComplete,
    productCategory,
    productCategoryReadComplete
  });
}

/**
 * Shared read-only helper that enumerates live metafieldDefinitions for a specified
 * ownerType ("PRODUCT" or "PRODUCTVARIANT") and paginates their constraint values
 * with cursor/loop/budget guards.
 */
export async function readMetafieldDefinitionsByOwnerTypeWithConstraints(admin, ownerType = "PRODUCT") {
  const normalizedOwnerType =
    ownerType === "PRODUCTVARIANT" ? "PRODUCTVARIANT" : "PRODUCT";

  if (!admin || typeof admin.graphql !== "function") {
    return {
      defs: {},
      defsReadComplete: false,
      errors: ["Authenticated Shopify admin GraphQL client is required."],
      constraintErrorsByDestination: {}
    };
  }

  const defs = {};
  let defsReadComplete = true;
  const errors = [];
  const constraintErrorsByDestination = {};
  let defPageInfo = { hasNextPage: true, endCursor: null };
  let defPagesFetched = 0;
  const seenDefRequestedCursors = new Set();
  const seenDefReturnedCursors = new Set();

  try {
    while (defPageInfo.hasNextPage && defPagesFetched < MAX_DEF_PAGES) {
      const requestedDefCursor =
        typeof defPageInfo.endCursor === "string" && defPageInfo.endCursor.trim() !== ""
          ? defPageInfo.endCursor.trim()
          : null;

      if (defPagesFetched > 0) {
        if (!requestedDefCursor) {
          defsReadComplete = false;
          errors.push(
            `${normalizedOwnerType} metafield definitions pagination stopped after page ${defPagesFetched}: hasNextPage is true but endCursor is missing.`
          );
          break;
        }
        if (seenDefRequestedCursors.has(requestedDefCursor)) {
          defsReadComplete = false;
          errors.push(
            `${normalizedOwnerType} metafield definitions pagination stopped at page ${defPagesFetched}: repeated cursor "${requestedDefCursor}".`
          );
          break;
        }
        seenDefRequestedCursors.add(requestedDefCursor);
      }

      defPagesFetched++;

      const defRes = await admin.graphql(
        `
        query getMetafieldDefsByOwnerWithConstraints($ownerType: MetafieldOwnerType!, $cursor: String) {
          metafieldDefinitions(first: 250, ownerType: $ownerType, after: $cursor) {
            nodes {
              id
              name
              namespace
              key
              type { name }
              validations { name value }
              constraints {
                key
                values(first: 250) {
                  nodes { value }
                  pageInfo { hasNextPage endCursor }
                }
              }
            }
            pageInfo { hasNextPage endCursor }
          }
        }
      `,
        { variables: { ownerType: normalizedOwnerType, cursor: requestedDefCursor } }
      );

      const defJson = await defRes.json();
      if (defJson.errors?.length) {
        throw new Error(defJson.errors.map((e) => e.message).join("; "));
      }

      const defConn = defJson?.data?.metafieldDefinitions;
      if (
        !defConn ||
        !Array.isArray(defConn.nodes) ||
        typeof defConn.pageInfo?.hasNextPage !== "boolean"
      ) {
        throw new Error(`Malformed ${normalizedOwnerType} metafieldDefinitions connection response.`);
      }

      for (const node of defConn.nodes) {
        if (!node || !node.namespace || !node.key) continue;
        const fullKey = `${node.namespace}.${node.key}`;
        const validation = Array.isArray(node.validations)
          ? node.validations.find((v) => v.name === "metaobject_definition_id")
          : null;

        let constraintKey = null;
        const constraintValues = [];
        const seenConstraintValues = new Set();
        let constraintsComplete = true;
        let constraintError = null;
        let constraintContinuation = null;

        const rawConstraints = node.constraints;
        if (rawConstraints !== null && rawConstraints !== undefined) {
          if (typeof rawConstraints !== "object" || Array.isArray(rawConstraints)) {
            constraintsComplete = false;
            constraintError = `Malformed constraints object on ${fullKey}.`;
            constraintErrorsByDestination[fullKey] = constraintError;
          } else {
            constraintKey = typeof rawConstraints.key === "string" ? rawConstraints.key : null;
            const valConn = rawConstraints.values;
            if (
              !valConn ||
              !Array.isArray(valConn.nodes) ||
              typeof valConn.pageInfo?.hasNextPage !== "boolean"
            ) {
              constraintsComplete = false;
              constraintError = `Malformed constraint values connection on ${fullKey}.`;
              constraintErrorsByDestination[fullKey] = constraintError;
            } else {
              let hasMalformedConstraintValueNode = false;
              for (const vNode of valConn.nodes) {
                if (!vNode || typeof vNode.value !== "string" || vNode.value.trim() === "") {
                  hasMalformedConstraintValueNode = true;
                  break;
                }
                const trimmedVal = vNode.value.trim();
                if (!seenConstraintValues.has(trimmedVal)) {
                  seenConstraintValues.add(trimmedVal);
                  constraintValues.push(trimmedVal);
                }
              }

              if (hasMalformedConstraintValueNode) {
                constraintsComplete = false;
                constraintError = `Malformed constraint value node on ${fullKey} (page 1).`;
                constraintErrorsByDestination[fullKey] = constraintError;
              } else {
                let cPageInfo = valConn.pageInfo;
                let cPagesFetched = 1;
                const seenRequestedCursors = new Set();
                const seenReturnedCursors = new Set();
                if (typeof cPageInfo.endCursor === "string" && cPageInfo.endCursor.trim() !== "") {
                  seenReturnedCursors.add(cPageInfo.endCursor.trim());
                }

                while (cPageInfo.hasNextPage && cPagesFetched < MAX_CONSTRAINT_PAGES) {
                  if (!node.id) {
                    constraintsComplete = false;
                    constraintContinuation = {
                      hasNextPage: true,
                      endCursor: cPageInfo.endCursor ?? null,
                      pagesFetched: cPagesFetched,
                      stopReason: "missing_definition_id"
                    };
                    constraintError = `Constraint value pagination stopped on ${fullKey}: missing definition ID at page ${cPagesFetched}.`;
                    constraintErrorsByDestination[fullKey] = constraintError;
                    break;
                  }

                  const requestedCursor =
                    typeof cPageInfo.endCursor === "string" ? cPageInfo.endCursor.trim() : "";
                  if (!requestedCursor) {
                    constraintsComplete = false;
                    constraintContinuation = {
                      hasNextPage: true,
                      endCursor: cPageInfo.endCursor ?? null,
                      pagesFetched: cPagesFetched,
                      stopReason: "missing_end_cursor"
                    };
                    constraintError = `Constraint value pagination stopped on ${fullKey}: hasNextPage is true after page ${cPagesFetched}, but endCursor is missing or blank.`;
                    constraintErrorsByDestination[fullKey] = constraintError;
                    break;
                  }

                  if (seenRequestedCursors.has(requestedCursor)) {
                    constraintsComplete = false;
                    constraintContinuation = {
                      hasNextPage: true,
                      endCursor: requestedCursor,
                      pagesFetched: cPagesFetched,
                      stopReason: "repeated_requested_cursor"
                    };
                    constraintError = `Constraint value pagination stopped on ${fullKey}: cursor "${requestedCursor}" was already requested (page ${cPagesFetched}).`;
                    constraintErrorsByDestination[fullKey] = constraintError;
                    break;
                  }

                  seenRequestedCursors.add(requestedCursor);
                  cPagesFetched++;

                  try {
                    const moreRes = await admin.graphql(
                      `
                      query getMetafieldDefConstraintValues($id: ID!, $cursor: String!) {
                        metafieldDefinition(id: $id) {
                          id
                          constraints {
                            key
                            values(first: 250, after: $cursor) {
                              nodes { value }
                              pageInfo { hasNextPage endCursor }
                            }
                          }
                        }
                      }
                    `,
                      { variables: { id: node.id, cursor: requestedCursor } }
                    );

                    const moreJson = await moreRes.json();
                    if (moreJson.errors?.length) {
                      throw new Error(moreJson.errors.map((e) => e.message).join("; "));
                    }

                    const moreDefNode = moreJson?.data?.metafieldDefinition;
                    const moreConstraints = moreDefNode?.constraints;
                    const moreConn = moreConstraints?.values;
                    if (
                      !moreDefNode ||
                      moreDefNode.id !== node.id ||
                      !moreConstraints ||
                      typeof moreConstraints !== "object" ||
                      Array.isArray(moreConstraints) ||
                      !moreConn ||
                      !Array.isArray(moreConn.nodes) ||
                      typeof moreConn.pageInfo?.hasNextPage !== "boolean"
                    ) {
                      throw new Error(`Malformed paginated constraint values response for ${fullKey}.`);
                    }

                    const pagedConstraintKey =
                      typeof moreConstraints.key === "string" ? moreConstraints.key : null;
                    if (pagedConstraintKey !== constraintKey) {
                      throw new Error(
                        `Constraint key mismatch during pagination on ${fullKey} (expected "${String(constraintKey)}", got "${String(pagedConstraintKey)}").`
                      );
                    }

                    let newUniqueValuesOnPage = 0;
                    for (const vNode of moreConn.nodes) {
                      if (!vNode || typeof vNode.value !== "string" || vNode.value.trim() === "") {
                        throw new Error(`Malformed constraint value node on ${fullKey} (page ${cPagesFetched}).`);
                      }
                      const trimmedVal = vNode.value.trim();
                      if (!seenConstraintValues.has(trimmedVal)) {
                        seenConstraintValues.add(trimmedVal);
                        constraintValues.push(trimmedVal);
                        newUniqueValuesOnPage++;
                      }
                    }

                    const nextPageInfo = moreConn.pageInfo;
                    const returnedCursor =
                      typeof nextPageInfo.endCursor === "string" ? nextPageInfo.endCursor.trim() : "";

                    if (nextPageInfo.hasNextPage) {
                      if (!returnedCursor) {
                        constraintsComplete = false;
                        constraintContinuation = {
                          hasNextPage: true,
                          requestedCursor,
                          endCursor: nextPageInfo.endCursor ?? null,
                          pagesFetched: cPagesFetched,
                          stopReason: "missing_returned_cursor"
                        };
                        constraintError = `Constraint value pagination stopped on ${fullKey}: page ${cPagesFetched} reported hasNextPage:true with a missing endCursor.`;
                        constraintErrorsByDestination[fullKey] = constraintError;
                        break;
                      }

                      if (
                        returnedCursor === requestedCursor ||
                        seenReturnedCursors.has(returnedCursor) ||
                        seenRequestedCursors.has(returnedCursor)
                      ) {
                        constraintsComplete = false;
                        constraintContinuation = {
                          hasNextPage: true,
                          requestedCursor,
                          endCursor: returnedCursor,
                          pagesFetched: cPagesFetched,
                          stopReason: "repeated_returned_cursor"
                        };
                        constraintError = `Constraint value pagination stopped on ${fullKey}: page ${cPagesFetched} returned repeated cursor "${returnedCursor}" while hasNextPage:true.`;
                        constraintErrorsByDestination[fullKey] = constraintError;
                        break;
                      }

                      if (newUniqueValuesOnPage === 0) {
                        constraintsComplete = false;
                        constraintContinuation = {
                          hasNextPage: true,
                          requestedCursor,
                          endCursor: returnedCursor,
                          pagesFetched: cPagesFetched,
                          stopReason: "no_new_values_with_has_next_page"
                        };
                        constraintError = `Constraint value pagination stopped on ${fullKey}: page ${cPagesFetched} returned hasNextPage:true (cursor "${returnedCursor}") but yielded zero new constraint values.`;
                        constraintErrorsByDestination[fullKey] = constraintError;
                        break;
                      }

                      seenReturnedCursors.add(returnedCursor);
                    }

                    cPageInfo = nextPageInfo;
                  } catch (cErr) {
                    constraintsComplete = false;
                    constraintContinuation = {
                      hasNextPage: true,
                      requestedCursor,
                      endCursor: cPageInfo.endCursor ?? null,
                      pagesFetched: cPagesFetched,
                      stopReason: "query_error"
                    };
                    constraintError = `Constraint value pagination failed for ${fullKey} on page ${cPagesFetched}: ${cErr.message}`;
                    constraintErrorsByDestination[fullKey] = constraintError;
                    break;
                  }
                }

                if (cPageInfo.hasNextPage && !constraintError) {
                  constraintsComplete = false;
                  constraintContinuation = {
                    hasNextPage: true,
                    endCursor: cPageInfo.endCursor ?? null,
                    pagesFetched: cPagesFetched,
                    stopReason: "max_pages_reached"
                  };
                  if (normalizedOwnerType !== "PRODUCT") {
                    constraintError = `Constraint values pagination for ${fullKey} reached bounded limit (${MAX_CONSTRAINT_PAGES} pages; endCursor: ${cPageInfo.endCursor || "none"}).`;
                    constraintErrorsByDestination[fullKey] = constraintError;
                  }
                }
              }
            }
          }
        }

        const typeName =
          node.type && typeof node.type === "object" ? node.type.name : node.type;
        defs[fullKey] = {
          id: node.id || null,
          name: node.name || null,
          namespace: node.namespace,
          key: node.key,
          ownerType: normalizedOwnerType,
          type: typeName || null,
          requiredDefinitionId: validation?.value || null,
          restrictedMetaobjectDefinitionId: validation?.value || null,
          validations: node.validations || [],
          constraints: {
            hasConstraints: Boolean(constraintKey !== null || constraintValues.length > 0),
            key: constraintKey,
            values: constraintValues,
            isComplete: constraintsComplete,
            continuation: constraintContinuation,
            error: constraintError
          }
        };
      }

      const nextDefPageInfo = defConn.pageInfo;
      const returnedDefCursor =
        typeof nextDefPageInfo.endCursor === "string" ? nextDefPageInfo.endCursor.trim() : "";

      if (nextDefPageInfo.hasNextPage) {
        if (!returnedDefCursor) {
          defsReadComplete = false;
          errors.push(
            `${normalizedOwnerType} metafield definitions pagination stopped on page ${defPagesFetched}: hasNextPage is true with a missing endCursor.`
          );
          break;
        }
        if (
          returnedDefCursor === requestedDefCursor ||
          seenDefReturnedCursors.has(returnedDefCursor) ||
          seenDefRequestedCursors.has(returnedDefCursor)
        ) {
          defsReadComplete = false;
          errors.push(
            `${normalizedOwnerType} metafield definitions pagination stopped on page ${defPagesFetched}: repeated cursor "${returnedDefCursor}" while hasNextPage:true.`
          );
          break;
        }
        seenDefReturnedCursors.add(returnedDefCursor);
      }

      defPageInfo = nextDefPageInfo;
    }

    if (defPageInfo.hasNextPage && defsReadComplete) {
      defsReadComplete = false;
      errors.push(
        `${normalizedOwnerType} metafield definitions pagination exceeded bounded limit (${MAX_DEF_PAGES} pages). endCursor: ${defPageInfo.endCursor}`
      );
    }
  } catch (err) {
    defsReadComplete = false;
    errors.push(`Failed reading live ${normalizedOwnerType} metafield definitions: ${err.message}`);
  }

  return {
    defs,
    defsReadComplete,
    errors,
    constraintErrorsByDestination
  };
}

export async function readProductMetafieldDefinitionsWithConstraints(admin) {
  return readMetafieldDefinitionsByOwnerTypeWithConstraints(admin, "PRODUCT");
}

export async function readVariantMetafieldDefinitionsWithConstraints(admin) {
  return readMetafieldDefinitionsByOwnerTypeWithConstraints(admin, "PRODUCTVARIANT");
}

/**
 * Paginates remaining connection edges on a single owner GID with strict
 * cursor-loop and page-budget guards.
 */
export async function paginateProductConnection({
  admin,
  productGid,
  connectionName,
  initialEdges,
  initialPageInfo,
  maxPages = MAX_METAFIELD_PAGES,
  buildPageQuery,
  extractConnection
}) {
  const edges = Array.isArray(initialEdges) ? [...initialEdges] : [];
  let pageInfo =
    initialPageInfo && typeof initialPageInfo.hasNextPage === "boolean"
      ? {
          hasNextPage: initialPageInfo.hasNextPage,
          endCursor: initialPageInfo.endCursor ?? null
        }
      : { hasNextPage: true, endCursor: null };

  if (
    !initialPageInfo ||
    typeof initialPageInfo.hasNextPage !== "boolean" ||
    !Array.isArray(initialEdges)
  ) {
    return {
      edges,
      pageInfo,
      isComplete: false,
      error: `Initial ${connectionName} connection or pageInfo was missing or malformed.`
    };
  }

  let pagesFetched = 1;
  const seenRequestedCursors = new Set();
  const seenReturnedCursors = new Set();
  if (typeof pageInfo.endCursor === "string" && pageInfo.endCursor.trim() !== "") {
    seenReturnedCursors.add(pageInfo.endCursor.trim());
  }

  while (pageInfo.hasNextPage && pagesFetched < maxPages) {
    const requestedCursor =
      typeof pageInfo.endCursor === "string" ? pageInfo.endCursor.trim() : "";

    if (!requestedCursor) {
      return {
        edges,
        pageInfo: { hasNextPage: true, endCursor: pageInfo.endCursor ?? null },
        isComplete: false,
        error: `${connectionName} pagination stopped after page ${pagesFetched}: hasNextPage is true, but endCursor is missing or blank.`
      };
    }

    if (seenRequestedCursors.has(requestedCursor)) {
      return {
        edges,
        pageInfo: { hasNextPage: true, endCursor: requestedCursor },
        isComplete: false,
        error: `${connectionName} pagination stopped on page ${pagesFetched}: cursor "${requestedCursor}" was already requested.`
      };
    }

    seenRequestedCursors.add(requestedCursor);
    pagesFetched++;

    try {
      const res = await admin.graphql(buildPageQuery(), {
        variables: { id: productGid, cursor: requestedCursor }
      });
      const json = await res.json();
      if (json.errors?.length) {
        throw new Error(json.errors.map((e) => e.message).join("; "));
      }

      const conn = extractConnection(json);
      if (!conn || !Array.isArray(conn.edges) || typeof conn.pageInfo?.hasNextPage !== "boolean") {
        throw new Error(`Malformed paginated ${connectionName} response on page ${pagesFetched}.`);
      }

      edges.push(...conn.edges);

      const nextPageInfo = conn.pageInfo;
      const returnedCursor =
        typeof nextPageInfo.endCursor === "string" ? nextPageInfo.endCursor.trim() : "";

      if (nextPageInfo.hasNextPage) {
        if (!returnedCursor) {
          return {
            edges,
            pageInfo: { hasNextPage: true, endCursor: nextPageInfo.endCursor ?? null },
            isComplete: false,
            error: `${connectionName} pagination stopped on page ${pagesFetched}: hasNextPage is true with a missing endCursor.`
          };
        }

        if (
          returnedCursor === requestedCursor ||
          seenReturnedCursors.has(returnedCursor) ||
          seenRequestedCursors.has(returnedCursor)
        ) {
          return {
            edges,
            pageInfo: { hasNextPage: true, endCursor: returnedCursor },
            isComplete: false,
            error: `${connectionName} pagination stopped on page ${pagesFetched}: repeated cursor "${returnedCursor}" while hasNextPage:true.`
          };
        }

        if (conn.edges.length === 0) {
          return {
            edges,
            pageInfo: { hasNextPage: true, endCursor: returnedCursor },
            isComplete: false,
            error: `${connectionName} pagination stopped on page ${pagesFetched}: returned 0 edges while hasNextPage:true.`
          };
        }

        seenReturnedCursors.add(returnedCursor);
      }

      pageInfo = {
        hasNextPage: nextPageInfo.hasNextPage,
        endCursor: nextPageInfo.endCursor ?? null
      };
    } catch (err) {
      return {
        edges,
        pageInfo: { hasNextPage: true, endCursor: requestedCursor },
        isComplete: false,
        error: `${connectionName} pagination failed on page ${pagesFetched}: ${err.message}`
      };
    }
  }

  if (pageInfo.hasNextPage) {
    return {
      edges,
      pageInfo,
      isComplete: false,
      error: `${connectionName} pagination reached bounded limit (${maxPages} pages; endCursor: ${pageInfo.endCursor || "none"}).`
    };
  }

  return {
    edges,
    pageInfo,
    isComplete: true,
    error: null
  };
}

/**
 * Exact caller-signature adapter for app/routes/app.meta-injector-api.jsx
 * (`ownerGid` -> `productGid`, `connectionLabel` -> `connectionName`).
 */
export async function paginateOwnerMetafieldsConnection({
  admin,
  ownerGid,
  connectionLabel,
  initialEdges,
  initialPageInfo,
  maxPages = MAX_METAFIELD_PAGES,
  buildPageQuery,
  extractConnection
}) {
  return paginateProductConnection({
    admin,
    productGid: ownerGid,
    connectionName: connectionLabel,
    initialEdges,
    initialPageInfo,
    maxPages,
    buildPageQuery,
    extractConnection
  });
}

/**
 * Fetches and paginates metafields for a single verified ProductVariant GID
 * bound to expectedProductId.
 * - Never nests 250 metafields under 250 variants.
 * - Verifies that the returned ProductVariant node matches variantId and
 *   belongs to expectedProductId.
 * - Preserves raw values, types, and IDs verbatim.
 */
export async function readSingleVariantMetafields(admin, expectedProductId, variantId) {
  if (!admin || typeof admin.graphql !== "function") {
    return {
      metafields: null,
      metafieldTypes: null,
      metafieldIds: null,
      isComplete: false,
      error: "Authenticated Shopify admin GraphQL client is required."
    };
  }

  if (!isExactProductGid(expectedProductId) || !isExactProductVariantGid(variantId)) {
    return {
      metafields: null,
      metafieldTypes: null,
      metafieldIds: null,
      isComplete: false,
      error: `Invalid productId ("${String(expectedProductId ?? "")}") or variantId ("${String(variantId ?? "")}") for single-variant metafield read.`
    };
  }

  let initialVariantJson;
  try {
    const res = await admin.graphql(
      `
      query getSingleVariantMetafields($id: ID!) {
        productVariant(id: $id) {
          id
          product {
            id
          }
          metafields(first: 250) {
            pageInfo {
              hasNextPage
              endCursor
            }
            edges {
              node {
                id
                namespace
                key
                value
                type
              }
            }
          }
        }
      }
    `,
      { variables: { id: variantId } }
    );
    initialVariantJson = await res.json();
    if (initialVariantJson.errors?.length) {
      throw new Error(initialVariantJson.errors.map((e) => e.message).join("; "));
    }
  } catch (err) {
    return {
      metafields: null,
      metafieldTypes: null,
      metafieldIds: null,
      isComplete: false,
      error: `Failed to query variant metafields for ${variantId}: ${err.message}`
    };
  }

  const variantNode = initialVariantJson?.data?.productVariant;
  if (!variantNode || variantNode.id !== variantId) {
    return {
      metafields: null,
      metafieldTypes: null,
      metafieldIds: null,
      isComplete: false,
      error: `ProductVariant not found or ID mismatch for ${variantId}.`
    };
  }

  if (!variantNode.product?.id || variantNode.product.id !== expectedProductId) {
    return {
      metafields: null,
      metafieldTypes: null,
      metafieldIds: null,
      isComplete: false,
      error: `ProductVariant ${variantId} product owner mismatch (expected ${expectedProductId}, got ${String(variantNode.product?.id ?? "none")}).`
    };
  }

  const varMfPaginated = await paginateProductConnection({
    admin,
    productGid: variantId,
    connectionName: "Variant metafields",
    initialEdges: variantNode.metafields?.edges,
    initialPageInfo: variantNode.metafields?.pageInfo,
    maxPages: MAX_METAFIELD_PAGES,
    buildPageQuery: () => `
      query getMoreSingleVariantMetafields($id: ID!, $cursor: String!) {
        productVariant(id: $id) {
          id
          metafields(first: 250, after: $cursor) {
            pageInfo { hasNextPage endCursor }
            edges {
              node {
                id
                namespace
                key
                value
                type
              }
            }
          }
        }
      }
    `,
    extractConnection: (json) => json?.data?.productVariant?.metafields
  });

  const currentVariantMetafields = {};
  const currentVariantMetafieldTypes = {};
  const currentVariantMetafieldIds = {};

  for (const edge of varMfPaginated.edges) {
    const node = edge?.node;
    if (!node || typeof node.namespace !== "string" || typeof node.key !== "string") {
      continue;
    }
    const fullKey = `${node.namespace}.${node.key}`;
    currentVariantMetafields[fullKey] = node.value;
    currentVariantMetafieldTypes[fullKey] = typeof node.type === "string" ? node.type : null;
    currentVariantMetafieldIds[fullKey] = node.id || null;
  }

  return {
    metafields: currentVariantMetafields,
    metafieldTypes: currentVariantMetafieldTypes,
    metafieldIds: currentVariantMetafieldIds,
    isComplete: varMfPaginated.isComplete === true,
    error: varMfPaginated.error || null
  };
}

const SINGLE_PRODUCT_BASELINE_GRAPHQL_QUERY = `
  query getSingleProductBaseline($id: ID!) {
    product(id: $id) {
      id
      title
      handle
      vendor
      status
      templateSuffix
      updatedAt
      totalInventory
      tracksInventory
      descriptionHtml
      seo {
        title
        description
      }
      category {
        id
        fullName
      }
      metafields(first: 250) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            namespace
            key
            value
            type
          }
        }
      }
      variants(first: 250) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            id
            title
            price
            sku
            barcode
            availableForSale
            inventoryQuantity
            inventoryItem {
              measurement {
                weight {
                  value
                  unit
                }
              }
            }
          }
        }
      }
      media(first: 250) {
        pageInfo {
          hasNextPage
          endCursor
        }
        edges {
          node {
            ... on MediaImage {
              id
              alt
              mediaContentType
              image {
                url
                width
                height
              }
              preview {
                image {
                  url
                }
              }
            }
          }
        }
      }
    }
  }
`;

function buildNormalizedMediaItems(uniqueMediaEdges) {
  if (!Array.isArray(uniqueMediaEdges)) return [];
  return uniqueMediaEdges.map((edge, idx) => {
    const node = edge?.node || {};
    const directImageUrl =
      typeof node.image?.url === "string" && node.image.url.trim() !== ""
        ? node.image.url.trim()
        : null;
    const previewImageUrl =
      typeof node.preview?.image?.url === "string" && node.preview.image.url.trim() !== ""
        ? node.preview.image.url.trim()
        : null;
    const width =
      typeof node.image?.width === "number" && Number.isFinite(node.image.width)
        ? node.image.width
        : null;
    const height =
      typeof node.image?.height === "number" && Number.isFinite(node.image.height)
        ? node.image.height
        : null;
    return {
      index: idx,
      id: typeof node.id === "string" ? node.id : null,
      mediaContentType:
        typeof node.mediaContentType === "string" && node.mediaContentType.trim() !== ""
          ? node.mediaContentType.trim()
          : null,
      alt: typeof node.alt === "string" ? node.alt : null,
      url: directImageUrl || previewImageUrl || null,
      imageUrl: directImageUrl,
      previewUrl: previewImageUrl,
      width,
      height,
      dimensionsReadComplete: width !== null && height !== null
    };
  });
}

function buildNormalizedVariantsSummary(uniqueVariantEdges) {
  if (!Array.isArray(uniqueVariantEdges)) return [];
  return uniqueVariantEdges.map((edge, idx) => {
    const node = edge?.node || {};
    const weightObj = node.inventoryItem?.measurement?.weight || null;
    const shippingWeight =
      weightObj &&
      typeof weightObj.value === "number" &&
      typeof weightObj.unit === "string"
        ? { value: weightObj.value, unit: weightObj.unit }
        : null;
    return {
      index: idx,
      id: typeof node.id === "string" ? node.id : null,
      title: typeof node.title === "string" ? node.title : null,
      price: typeof node.price === "string" ? node.price : null,
      sku:
        typeof node.sku === "string" || node.sku === null
          ? node.sku
          : null,
      barcode:
        typeof node.barcode === "string" || node.barcode === null
          ? node.barcode
          : null,
      availableForSale:
        typeof node.availableForSale === "boolean"
          ? node.availableForSale
          : null,
      inventoryQuantity:
        typeof node.inventoryQuantity === "number" &&
        Number.isFinite(node.inventoryQuantity)
          ? node.inventoryQuantity
          : null,
      shippingWeight
    };
  });
}

/**
 * Computes a deterministic `brev_<sha256>` baseline revision token over the
 * complete product, variant, media, product-metafield, and single-variant-metafield
 * state. Returns `null` fail-closed whenever any required read is incomplete so
 * partial reads are never mistaken for unchanged complete baselines.
 *
 * Intentionally excludes shop-wide `liveDefinitions` / `liveVariantDefinitions` so
 * `loadSingleProductBaselineSnapshot` and `readProductBaselineFreshnessProbe`
 * produce byte-identical revision tokens without enumerating 500 definitions on probes.
 */
export function computeBaselineRevisionToken(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    return null;
  }

  const productId =
    typeof snapshot.productId === "string" ? snapshot.productId.trim() : "";
  if (!isExactProductGid(productId)) {
    return null;
  }

  const nt =
    snapshot.nativeTargets &&
    typeof snapshot.nativeTargets === "object" &&
    !Array.isArray(snapshot.nativeTargets)
      ? snapshot.nativeTargets
      : null;

  if (!nt || nt.isComplete !== true || Boolean(nt.loadError)) {
    return null;
  }

  if (Array.isArray(nt.unverifiedFields) && nt.unverifiedFields.length > 0) {
    return null;
  }

  if (
    snapshot.productCategoryReadComplete !== true ||
    snapshot.metafieldsReadComplete !== true ||
    snapshot.variantsReadComplete !== true ||
    snapshot.mediaReadComplete !== true
  ) {
    return null;
  }

  if (
    !snapshot.currentMetafields ||
    typeof snapshot.currentMetafields !== "object" ||
    Array.isArray(snapshot.currentMetafields)
  ) {
    return null;
  }

  const variantTargetStatus = snapshot.variantTargetStatus || "unknown";
  if (
    variantTargetStatus !== "single_variant_verified" &&
    variantTargetStatus !== "zero_variants" &&
    variantTargetStatus !== "multiple_variants_ambiguous"
  ) {
    return null;
  }

  if (variantTargetStatus === "single_variant_verified") {
    if (
      !isExactProductVariantGid(snapshot.primaryVariantId) ||
      snapshot.variantMetafieldsReadComplete !== true ||
      !snapshot.currentVariantMetafields ||
      typeof snapshot.currentVariantMetafields !== "object" ||
      Array.isArray(snapshot.currentVariantMetafields)
    ) {
      return null;
    }
  }

  const sortedProductMfKeys = Object.keys(snapshot.currentMetafields).sort();
  const canonicalProductMetafields = sortedProductMfKeys.map((k) => [
    k,
    snapshot.currentMetafieldTypes?.[k] ?? null,
    snapshot.currentMetafields[k] ?? null
  ]);

  const canonicalVariantMetafields =
    variantTargetStatus === "single_variant_verified" && snapshot.currentVariantMetafields
      ? Object.keys(snapshot.currentVariantMetafields)
          .sort()
          .map((k) => [
            k,
            snapshot.currentVariantMetafieldTypes?.[k] ?? null,
            snapshot.currentVariantMetafields[k] ?? null
          ])
      : null;

  const rawVariantEdges = Array.isArray(nt.variants?.edges) ? nt.variants.edges : [];
  const canonicalVariants = buildNormalizedVariantsSummary(rawVariantEdges)
    .map((v) => ({
      id: v.id,
      title: v.title,
      price: v.price,
      sku: v.sku,
      barcode: v.barcode,
      availableForSale: v.availableForSale,
      inventoryQuantity: v.inventoryQuantity,
      shippingWeight: v.shippingWeight
    }))
    .sort((a, b) => String(a.id || "").localeCompare(String(b.id || "")));

  const rawMediaEdges = Array.isArray(nt.media?.edges) ? nt.media.edges : [];
  const canonicalMediaInOrder = buildNormalizedMediaItems(rawMediaEdges).map((m) => ({
    index: m.index,
    id: m.id,
    mediaContentType: m.mediaContentType,
    alt: m.alt,
    imageUrl: m.imageUrl,
    previewUrl: m.previewUrl,
    width: m.width,
    height: m.height
  }));

  const resolvedUpdatedAt =
    snapshot.updatedAtReadComplete === true && typeof snapshot.productUpdatedAt === "string"
      ? snapshot.productUpdatedAt
      : typeof nt.updatedAt === "string"
        ? nt.updatedAt
        : null;

  const resolvedHandle =
    snapshot.handleReadComplete === true
      ? snapshot.productHandle ?? null
      : typeof nt.handle === "string"
        ? nt.handle
        : null;

  const resolvedVendor =
    snapshot.vendorReadComplete === true
      ? snapshot.productVendor ?? null
      : nt.vendor !== undefined
        ? nt.vendor
        : null;

  const resolvedStatus =
    snapshot.statusReadComplete === true
      ? snapshot.productStatus ?? null
      : typeof nt.status === "string"
        ? nt.status
        : null;

  const resolvedTemplateSuffix =
    snapshot.templateSuffixReadComplete === true
      ? snapshot.productTemplateSuffix ?? null
      : nt.templateSuffix !== undefined
        ? nt.templateSuffix
        : null;

  const resolvedTotalInventory =
    snapshot.totalInventory !== undefined
      ? snapshot.totalInventory
      : nt.totalInventory !== undefined
        ? nt.totalInventory
        : null;

  const resolvedTracksInventory =
    snapshot.tracksInventory !== undefined
      ? snapshot.tracksInventory
      : nt.tracksInventory !== undefined
        ? nt.tracksInventory
        : null;

  const canonicalPayload = {
    schemaVersion: 1,
    productId,
    productUpdatedAt: resolvedUpdatedAt,
    productTitle: typeof nt.productTitle === "string" ? nt.productTitle : "",
    productHandle: resolvedHandle,
    productVendor: resolvedVendor,
    productStatus: resolvedStatus,
    productTemplateSuffix: resolvedTemplateSuffix,
    descriptionHtml: typeof nt.descriptionHtml === "string" ? nt.descriptionHtml : "",
    seoTitle: nt.seo?.title ?? null,
    seoDescription: nt.seo?.description ?? null,
    categoryId: snapshot.productCategory?.id ?? null,
    categoryFullName: snapshot.productCategory?.fullName ?? null,
    totalInventory: resolvedTotalInventory,
    tracksInventory: resolvedTracksInventory,
    variantTargetStatus,
    primaryVariantId:
      variantTargetStatus === "single_variant_verified" ? snapshot.primaryVariantId : null,
    variants: canonicalVariants,
    media: canonicalMediaInOrder,
    productMetafields: canonicalProductMetafields,
    variantMetafields: canonicalVariantMetafields
  };

  const digest = createHash("sha256")
    .update(JSON.stringify(canonicalPayload), "utf8")
    .digest("hex");

  return `brev_${digest}`;
}

async function fetchAndPaginateProductOwnedCore(admin, productId) {
  let initialProductJson;
  try {
    const productRes = await admin.graphql(SINGLE_PRODUCT_BASELINE_GRAPHQL_QUERY, {
      variables: { id: productId }
    });
    initialProductJson = await productRes.json();
    if (initialProductJson.errors?.length) {
      throw new Error(initialProductJson.errors.map((e) => e.message).join("; "));
    }
  } catch (err) {
    return {
      ok: false,
      error: `Failed to query product baseline for ${productId}: ${err.message}`,
      product: null
    };
  }

  const product = initialProductJson?.data?.product;
  if (!product || product.id !== productId) {
    return {
      ok: false,
      error: `Product not found or ID mismatch for ${productId}.`,
      product: null
    };
  }

  // 1. Paginate product metafields
  const mfPaginated = await paginateProductConnection({
    admin,
    productGid: productId,
    connectionName: "Product metafields",
    initialEdges: product.metafields?.edges,
    initialPageInfo: product.metafields?.pageInfo,
    maxPages: MAX_METAFIELD_PAGES,
    buildPageQuery: () => `
      query getMoreProductMetafields($id: ID!, $cursor: String!) {
        product(id: $id) {
          metafields(first: 250, after: $cursor) {
            pageInfo { hasNextPage endCursor }
            edges {
              node {
                id
                namespace
                key
                value
                type
              }
            }
          }
        }
      }
    `,
    extractConnection: (json) => json?.data?.product?.metafields
  });

  const currentMetafields = {};
  const currentMetafieldTypes = {};
  const currentMetafieldIds = {};

  for (const edge of mfPaginated.edges) {
    const node = edge?.node;
    if (!node || typeof node.namespace !== "string" || typeof node.key !== "string") {
      continue;
    }
    const fullKey = `${node.namespace}.${node.key}`;
    currentMetafields[fullKey] = node.value;
    currentMetafieldTypes[fullKey] = typeof node.type === "string" ? node.type : null;
    currentMetafieldIds[fullKey] = node.id || null;
  }

  // 2. Paginate product variants (without nesting metafields inside the 250-variant query)
  const variantsPaginated = await paginateProductConnection({
    admin,
    productGid: productId,
    connectionName: "Product variants",
    initialEdges: product.variants?.edges,
    initialPageInfo: product.variants?.pageInfo,
    maxPages: MAX_VARIANT_PAGES,
    buildPageQuery: () => `
      query getMoreProductVariants($id: ID!, $cursor: String!) {
        product(id: $id) {
          variants(first: 250, after: $cursor) {
            pageInfo { hasNextPage endCursor }
            edges {
              node {
                id
                title
                price
                sku
                barcode
                availableForSale
                inventoryQuantity
                inventoryItem {
                  measurement {
                    weight {
                      value
                      unit
                    }
                  }
                }
              }
            }
          }
        }
      }
    `,
    extractConnection: (json) => json?.data?.product?.variants
  });

  // 3. Paginate product media
  const mediaPaginated = await paginateProductConnection({
    admin,
    productGid: productId,
    connectionName: "Product media",
    initialEdges: product.media?.edges,
    initialPageInfo: product.media?.pageInfo,
    maxPages: MAX_MEDIA_PAGES,
    buildPageQuery: () => `
      query getMoreProductMedia($id: ID!, $cursor: String!) {
        product(id: $id) {
          media(first: 250, after: $cursor) {
            pageInfo { hasNextPage endCursor }
            edges {
              node {
                ... on MediaImage {
                  id
                  alt
                  mediaContentType
                  image {
                    url
                    width
                    height
                  }
                  preview {
                    image {
                      url
                    }
                  }
                }
              }
            }
          }
        }
      }
    `,
    extractConnection: (json) => json?.data?.product?.media
  });

  const uniqueVariants = Array.from(
    new Map(
      variantsPaginated.edges
        .filter((e) => e?.node?.id)
        .map((e) => [e.node.id, e])
    ).values()
  );

  const uniqueMedia = Array.from(
    new Map(
      mediaPaginated.edges
        .filter((e) => e?.node?.id)
        .map((e) => [e.node.id, e])
    ).values()
  );

  const mediaItems = buildNormalizedMediaItems(uniqueMedia);
  const variantsSummary = buildNormalizedVariantsSummary(uniqueVariants);

  const hasProductCategoryField = Object.prototype.hasOwnProperty.call(product, "category");
  const productCategory =
    hasProductCategoryField && product.category
      ? {
          id: product.category.id || null,
          fullName: product.category.fullName || null
        }
      : null;
  const productCategoryReadComplete = hasProductCategoryField;

  const unverifiedNativeFields = [];
  const hasNativeTitle = typeof product.title === "string";
  const hasNativeDescriptionHtml = typeof product.descriptionHtml === "string";
  const hasNativeSeo =
    product.seo !== null &&
    product.seo !== undefined &&
    typeof product.seo === "object" &&
    !Array.isArray(product.seo) &&
    Object.prototype.hasOwnProperty.call(product.seo, "title") &&
    Object.prototype.hasOwnProperty.call(product.seo, "description");

  if (!hasNativeTitle) unverifiedNativeFields.push("productTitle");
  if (!hasNativeDescriptionHtml) unverifiedNativeFields.push("descriptionHtml");
  if (!hasNativeSeo) unverifiedNativeFields.push("seo");
  if (!variantsPaginated.isComplete) unverifiedNativeFields.push("variants");
  if (!mediaPaginated.isComplete) unverifiedNativeFields.push("media");

  const nativeLoadErrors = [variantsPaginated.error, mediaPaginated.error].filter(Boolean);
  const nativeIsComplete =
    unverifiedNativeFields.length === 0 && nativeLoadErrors.length === 0;

  // Read-only product & variant channel/presentation inspection fields.
  // Tracked in `unverifiedReadOnlyInspectionFields` so missing optional inspection
  // fields remain UNKNOWN in channel/theme evaluators without fabricating defaults
  // or destabilizing `nativeIsComplete` / `buildBaselineObservation` signatures.
  const unverifiedReadOnlyInspectionFields = [];
  const hasNativeHandle =
    Object.prototype.hasOwnProperty.call(product, "handle") &&
    typeof product.handle === "string";
  const hasNativeVendor =
    Object.prototype.hasOwnProperty.call(product, "vendor") &&
    (typeof product.vendor === "string" || product.vendor === null);
  const hasNativeStatus =
    Object.prototype.hasOwnProperty.call(product, "status") &&
    typeof product.status === "string";
  const hasNativeTemplateSuffix =
    Object.prototype.hasOwnProperty.call(product, "templateSuffix") &&
    (typeof product.templateSuffix === "string" || product.templateSuffix === null);
  const hasProductUpdatedAt =
    Object.prototype.hasOwnProperty.call(product, "updatedAt") &&
    typeof product.updatedAt === "string" &&
    product.updatedAt.trim() !== "";
  const hasTotalInventory =
    Object.prototype.hasOwnProperty.call(product, "totalInventory") &&
    (typeof product.totalInventory === "number" || product.totalInventory === null);
  const hasTracksInventory =
    Object.prototype.hasOwnProperty.call(product, "tracksInventory") &&
    typeof product.tracksInventory === "boolean";

  if (!hasNativeHandle) unverifiedReadOnlyInspectionFields.push("handle");
  if (!hasNativeVendor) unverifiedReadOnlyInspectionFields.push("vendor");
  if (!hasNativeStatus) unverifiedReadOnlyInspectionFields.push("status");
  if (!hasNativeTemplateSuffix) unverifiedReadOnlyInspectionFields.push("templateSuffix");
  if (!hasProductUpdatedAt) unverifiedReadOnlyInspectionFields.push("updatedAt");
  if (!hasTotalInventory) unverifiedReadOnlyInspectionFields.push("totalInventory");
  if (!hasTracksInventory) unverifiedReadOnlyInspectionFields.push("tracksInventory");

  const normalizedTemplateSuffix =
    hasNativeTemplateSuffix &&
    typeof product.templateSuffix === "string" &&
    product.templateSuffix.trim() !== ""
      ? product.templateSuffix.trim()
      : null;

  const resolvedTemplateAssetKey = hasNativeTemplateSuffix
    ? normalizedTemplateSuffix
      ? `templates/product.${normalizedTemplateSuffix}.json`
      : "templates/product.json"
    : null;

  const productUpdatedAt = hasProductUpdatedAt ? product.updatedAt.trim() : null;
  const totalInventory =
    hasTotalInventory && typeof product.totalInventory === "number"
      ? product.totalInventory
      : null;
  const tracksInventory = hasTracksInventory ? product.tracksInventory : null;
  const productInventoryReadComplete = hasTotalInventory && hasTracksInventory;

  const variantCount = variantsPaginated.isComplete ? uniqueVariants.length : null;
  const candidateSingleVariantId =
    variantsPaginated.isComplete && uniqueVariants.length === 1
      ? String(uniqueVariants[0]?.node?.id || "").trim()
      : null;
  const hasVerifiedSingleVariant =
    variantsPaginated.isComplete &&
    uniqueVariants.length === 1 &&
    isExactProductVariantGid(candidateSingleVariantId);

  let variantTargetStatus = "unknown";
  if (!variantsPaginated.isComplete) {
    variantTargetStatus = "variants_read_incomplete";
  } else if (uniqueVariants.length === 0) {
    variantTargetStatus = "zero_variants";
  } else if (uniqueVariants.length > 1) {
    variantTargetStatus = "multiple_variants_ambiguous";
  } else if (hasVerifiedSingleVariant) {
    variantTargetStatus = "single_variant_verified";
  } else {
    variantTargetStatus = "invalid_or_missing_variant_gid";
  }

  const primaryVariantId = hasVerifiedSingleVariant ? candidateSingleVariantId : null;
  const primaryVariantNode = hasVerifiedSingleVariant ? uniqueVariants[0].node : null;
  const primaryVariantPrice =
    primaryVariantNode && typeof primaryVariantNode.price === "string"
      ? primaryVariantNode.price
      : undefined;
  const hasPrimaryVariantSku = Boolean(
    primaryVariantNode &&
      Object.prototype.hasOwnProperty.call(primaryVariantNode, "sku") &&
      (typeof primaryVariantNode.sku === "string" || primaryVariantNode.sku === null)
  );
  const hasPrimaryVariantBarcode = Boolean(
    primaryVariantNode &&
      Object.prototype.hasOwnProperty.call(primaryVariantNode, "barcode") &&
      (typeof primaryVariantNode.barcode === "string" || primaryVariantNode.barcode === null)
  );
  const hasPrimaryVariantAvailableForSale = Boolean(
    primaryVariantNode &&
      Object.prototype.hasOwnProperty.call(primaryVariantNode, "availableForSale") &&
      typeof primaryVariantNode.availableForSale === "boolean"
  );
  const hasPrimaryVariantInventoryQuantity = Boolean(
    primaryVariantNode &&
      Object.prototype.hasOwnProperty.call(primaryVariantNode, "inventoryQuantity") &&
      (typeof primaryVariantNode.inventoryQuantity === "number" ||
        primaryVariantNode.inventoryQuantity === null)
  );

  if (!hasPrimaryVariantSku) unverifiedReadOnlyInspectionFields.push("sku");
  if (!hasPrimaryVariantBarcode) unverifiedReadOnlyInspectionFields.push("barcode");
  if (!hasPrimaryVariantAvailableForSale) {
    unverifiedReadOnlyInspectionFields.push("availableForSale");
  }
  if (!hasPrimaryVariantInventoryQuantity) {
    unverifiedReadOnlyInspectionFields.push("inventoryQuantity");
  }

  const primaryVariantAvailableForSale = hasPrimaryVariantAvailableForSale
    ? primaryVariantNode.availableForSale
    : null;
  const primaryVariantInventoryQuantity =
    hasPrimaryVariantInventoryQuantity &&
    typeof primaryVariantNode.inventoryQuantity === "number"
      ? primaryVariantNode.inventoryQuantity
      : null;

  const allVariantsAvailabilityReadComplete =
    variantsPaginated.isComplete &&
    uniqueVariants.every(
      (e) =>
        e?.node &&
        Object.prototype.hasOwnProperty.call(e.node, "availableForSale") &&
        typeof e.node.availableForSale === "boolean"
    );
  const anyVariantAvailableForSale = allVariantsAvailabilityReadComplete
    ? uniqueVariants.some((e) => e.node.availableForSale === true)
    : null;

  const primaryVariantWeightObj =
    primaryVariantNode?.inventoryItem?.measurement?.weight || null;
  const primaryVariantShippingWeight =
    primaryVariantWeightObj &&
    typeof primaryVariantWeightObj.value === "number" &&
    typeof primaryVariantWeightObj.unit === "string"
      ? {
          value: primaryVariantWeightObj.value,
          unit: primaryVariantWeightObj.unit
        }
      : undefined;

  const nativeTargets = {
    productId: product.id,
    productTitle: hasNativeTitle ? product.title : undefined,
    ...(hasNativeHandle ? { handle: product.handle } : {}),
    ...(hasNativeVendor ? { vendor: product.vendor } : {}),
    ...(hasNativeStatus ? { status: product.status } : {}),
    ...(hasNativeTemplateSuffix
      ? {
          templateSuffix: normalizedTemplateSuffix,
          resolvedTemplateAssetKey
        }
      : {}),
    ...(hasProductUpdatedAt ? { updatedAt: productUpdatedAt } : {}),
    ...(hasTotalInventory ? { totalInventory } : {}),
    ...(hasTracksInventory ? { tracksInventory } : {}),
    descriptionHtml: hasNativeDescriptionHtml ? product.descriptionHtml : undefined,
    seo: hasNativeSeo
      ? {
          title: product.seo.title,
          description: product.seo.description
        }
      : undefined,
    price: primaryVariantPrice,
    ...(hasPrimaryVariantSku ? { sku: primaryVariantNode.sku } : {}),
    ...(hasPrimaryVariantBarcode ? { barcode: primaryVariantNode.barcode } : {}),
    ...(hasPrimaryVariantAvailableForSale
      ? { availableForSale: primaryVariantAvailableForSale }
      : {}),
    ...(hasPrimaryVariantInventoryQuantity
      ? { inventoryQuantity: primaryVariantInventoryQuantity }
      : {}),
    shippingWeight: primaryVariantShippingWeight,
    category: productCategory,
    isComplete: nativeIsComplete,
    loadError: nativeLoadErrors.length > 0 ? nativeLoadErrors.join(" | ") : null,
    unverifiedFields: unverifiedNativeFields,
    unverifiedInspectionFields: unverifiedReadOnlyInspectionFields,
    variants: {
      edges: uniqueVariants,
      pageInfo: variantsPaginated.pageInfo
    },
    media: {
      edges: uniqueMedia,
      pageInfo: mediaPaginated.pageInfo
    }
  };

  return {
    ok: true,
    error: null,
    product,
    mfPaginated,
    currentMetafields,
    currentMetafieldTypes,
    currentMetafieldIds,
    variantsPaginated,
    mediaPaginated,
    uniqueVariants,
    uniqueMedia,
    mediaItems,
    variantsSummary,
    productCategory,
    productCategoryReadComplete,
    hasNativeTitle,
    hasNativeHandle,
    hasNativeVendor,
    hasNativeStatus,
    hasNativeTemplateSuffix,
    normalizedTemplateSuffix,
    resolvedTemplateAssetKey,
    hasProductUpdatedAt,
    productUpdatedAt,
    totalInventory,
    tracksInventory,
    productInventoryReadComplete,
    nativeLoadErrors,
    nativeIsComplete,
    variantCount,
    hasVerifiedSingleVariant,
    variantTargetStatus,
    primaryVariantId,
    primaryVariantNode,
    hasPrimaryVariantSku,
    hasPrimaryVariantBarcode,
    hasPrimaryVariantAvailableForSale,
    hasPrimaryVariantInventoryQuantity,
    primaryVariantAvailableForSale,
    primaryVariantInventoryQuantity,
    allVariantsAvailabilityReadComplete,
    anyVariantAvailableForSale,
    nativeTargets
  };
}

function buildExplicitCloneCategoryBypassMetadata(
  productId,
  categoryEligibilityByDestination,
  currentMetafields
) {
  const isBypassProduct = isCategoryMismatchTestBypassProduct(productId);
  const safeEligMap =
    categoryEligibilityByDestination &&
    typeof categoryEligibilityByDestination === "object"
      ? categoryEligibilityByDestination
      : {};
  const safeMetafields =
    currentMetafields && typeof currentMetafields === "object"
      ? currentMetafields
      : {};

  const activeBypassDestinations = Object.keys(safeEligMap)
    .filter(
      (destKey) =>
        safeEligMap[destKey]?.categoryMismatchTestBypass === true ||
        safeEligMap[destKey]?.status === "category_mismatch_test_bypass"
    )
    .sort();

  const presentFixtureRemnantDestinations = isBypassProduct
    ? BENCH_V2_CLONE_FIXTURE_REMNANT_LIST.filter((destKey) => {
        const rawVal = safeMetafields[destKey];
        if (rawVal === undefined || rawVal === null) return false;
        const trimmed = String(rawVal).trim();
        return trimmed !== "" && trimmed !== "[]";
      })
    : [];

  return {
    isBypassProduct,
    bypassTestProductGid: BENCH_V2_CATEGORY_BYPASS_TEST_PRODUCT_GID,
    activeBypassCount: activeBypassDestinations.length,
    activeBypassDestinations,
    apiWritePermissionVerified: false,
    presentFixtureRemnantDestinations,
    note: isBypassProduct
      ? activeBypassDestinations.length > 0
        ? `Test-fixture category-mismatch bypass is active on ${activeBypassDestinations.length} destination(s) (${activeBypassDestinations.join(", ")}) for ${BENCH_V2_CATEGORY_BYPASS_TEST_PRODUCT_GID}. Local precheck bypass does NOT prove Shopify Admin API write permission or live catalog category eligibility.`
        : `Product ${BENCH_V2_CATEGORY_BYPASS_TEST_PRODUCT_GID} is the Stage Test clone; 0 destinations required category-mismatch bypass on this read.`
      : null
  };
}

/**
 * Reads the complete single-product baseline and live PRODUCT + PRODUCTVARIANT
 * metafield definitions required by app/utils/bench-v2.contract.jsx.
 */
export async function loadSingleProductBaselineSnapshot(admin, productId) {
  if (!admin || typeof admin.graphql !== "function") {
    return {
      success: false,
      error: "Authenticated Shopify admin GraphQL client is required.",
      baselineSnapshot: null
    };
  }

  if (!isExactProductGid(productId)) {
    return {
      success: false,
      error: `Invalid productId "${String(productId ?? "")}": exact Shopify Product GID (gid://shopify/Product/<id>) is required.`,
      baselineSnapshot: null
    };
  }

  const core = await fetchAndPaginateProductOwnedCore(admin, productId);
  if (!core.ok || !core.product) {
    return {
      success: false,
      error: core.error || `Failed to load product baseline for ${productId}.`,
      baselineSnapshot: null
    };
  }

  const {
    product,
    mfPaginated,
    currentMetafields,
    currentMetafieldTypes,
    currentMetafieldIds,
    variantsPaginated,
    mediaPaginated,
    uniqueVariants,
    mediaItems,
    variantsSummary,
    productCategory,
    productCategoryReadComplete,
    hasNativeTitle,
    hasNativeHandle,
    hasNativeVendor,
    hasNativeStatus,
    hasNativeTemplateSuffix,
    normalizedTemplateSuffix,
    resolvedTemplateAssetKey,
    hasProductUpdatedAt,
    productUpdatedAt,
    totalInventory,
    tracksInventory,
    productInventoryReadComplete,
    nativeLoadErrors,
    nativeIsComplete,
    variantCount,
    hasVerifiedSingleVariant,
    variantTargetStatus,
    primaryVariantId,
    primaryVariantNode,
    hasPrimaryVariantSku,
    hasPrimaryVariantBarcode,
    hasPrimaryVariantAvailableForSale,
    hasPrimaryVariantInventoryQuantity,
    primaryVariantAvailableForSale,
    primaryVariantInventoryQuantity,
    allVariantsAvailabilityReadComplete,
    anyVariantAvailableForSale,
    nativeTargets
  } = core;

  // 4. Read live PRODUCT metafield definitions + paginated constraint values
  const defReadResult = await readProductMetafieldDefinitionsWithConstraints(admin);

  const constraintErrorsByDestination = {
    ...(defReadResult.constraintErrorsByDestination || {})
  };

  const categoryEligibilityByDestination = {};
  for (const [destKey, liveDef] of Object.entries(defReadResult.defs || {})) {
    const hasConstraints = Boolean(
      liveDef?.constraints &&
        (liveDef.constraints.hasConstraints ||
          liveDef.constraints.key ||
          (Array.isArray(liveDef.constraints.values) && liveDef.constraints.values.length > 0) ||
          liveDef.constraints.isComplete !== true ||
          liveDef.constraints.error)
    );
    if (destKey.startsWith("shopify.") || hasConstraints) {
      let elig = evaluateStandardizedCategoryEligibility({
        productId: product.id,
        destination: destKey,
        liveDef,
        defsReadComplete: defReadResult.defsReadComplete,
        productCategory,
        productCategoryReadComplete
      });
      if (
        elig.status === "incomplete_constraints" &&
        !liveDef?.constraints?.error &&
        liveDef?.constraints?.continuation?.stopReason === "max_pages_reached"
      ) {
        elig = await continueProductDefinitionCategoryConstraintMatch({
          admin,
          productId: product.id,
          destination: destKey,
          liveDef,
          defsReadComplete: defReadResult.defsReadComplete,
          productCategory,
          productCategoryReadComplete
        });
      }
      categoryEligibilityByDestination[destKey] = elig;
      if (liveDef?.constraints?.error) {
        constraintErrorsByDestination[destKey] = liveDef.constraints.error;
      } else if ((!elig.isComplete || !elig.isEligible) && !constraintErrorsByDestination[destKey]) {
        constraintErrorsByDestination[destKey] = elig.reason;
      }
    }
  }

  // 5. Read single-variant metafields (ONLY when single-variant identity is verified)
  // and live PRODUCTVARIANT metafieldDefinitions in isolated try/catch blocks so
  // variant-stage errors NEVER fail the product baseline load or disable product drawers.
  let currentVariantMetafields = null;
  let currentVariantMetafieldTypes = null;
  let currentVariantMetafieldIds = null;
  let variantMetafieldsReadComplete = false;
  let variantMetafieldsReadError = null;

  if (hasVerifiedSingleVariant && primaryVariantId) {
    try {
      const varMfResult = await readSingleVariantMetafields(
        admin,
        product.id,
        primaryVariantId
      );
      currentVariantMetafields = varMfResult.metafields;
      currentVariantMetafieldTypes = varMfResult.metafieldTypes;
      currentVariantMetafieldIds = varMfResult.metafieldIds;
      variantMetafieldsReadComplete = varMfResult.isComplete === true;
      variantMetafieldsReadError = varMfResult.error || null;
    } catch (varErr) {
      currentVariantMetafields = null;
      currentVariantMetafieldTypes = null;
      currentVariantMetafieldIds = null;
      variantMetafieldsReadComplete = false;
      variantMetafieldsReadError = `Unexpected error reading variant metafields for ${primaryVariantId}: ${varErr.message}`;
    }
  } else if (variantTargetStatus === "zero_variants") {
    variantMetafieldsReadError = "Product has zero variants; variant metafields cannot be loaded.";
  } else if (variantTargetStatus === "multiple_variants_ambiguous") {
    variantMetafieldsReadError = `Product has ${uniqueVariants.length} variants; single-variant metafields are held read-only to prevent ambiguous variant targeting.`;
  } else if (variantTargetStatus === "variants_read_incomplete") {
    variantMetafieldsReadError =
      variantsPaginated.error || "Product variant enumeration did not complete.";
  } else {
    variantMetafieldsReadError = "Single-variant ProductVariant GID could not be verified.";
  }

  let liveVariantDefinitions = {};
  let variantDefsReadComplete = false;
  let variantDefReadErrors = [];
  let variantConstraintErrorsByDestination = {};

  try {
    const varDefReadResult = await readVariantMetafieldDefinitionsWithConstraints(admin);
    liveVariantDefinitions = varDefReadResult.defs || {};
    variantDefsReadComplete = varDefReadResult.defsReadComplete === true;
    variantDefReadErrors = Array.isArray(varDefReadResult.errors)
      ? varDefReadResult.errors
      : [];
    variantConstraintErrorsByDestination = {
      ...(varDefReadResult.constraintErrorsByDestination || {})
    };
  } catch (varDefErr) {
    liveVariantDefinitions = {};
    variantDefsReadComplete = false;
    variantDefReadErrors = [
      `Unexpected error reading live PRODUCTVARIANT metafield definitions: ${varDefErr.message}`
    ];
    variantConstraintErrorsByDestination = {};
  }

  const allErrors = [
    mfPaginated.error,
    ...nativeLoadErrors,
    ...(defReadResult.errors || [])
  ].filter(Boolean);

  const categoryMismatchTestBypass = buildExplicitCloneCategoryBypassMetadata(
    product.id,
    categoryEligibilityByDestination,
    currentMetafields
  );

  const baselineSnapshot = {
    productId: product.id,
    productTitle: hasNativeTitle ? product.title : "",
    productHandle: hasNativeHandle ? product.handle : null,
    productVendor: hasNativeVendor ? product.vendor : null,
    productStatus: hasNativeStatus ? product.status : null,
    productTemplateSuffix: normalizedTemplateSuffix,
    templateSuffix: normalizedTemplateSuffix,
    resolvedTemplateAssetKey,
    productUpdatedAt,
    updatedAt: productUpdatedAt,
    totalInventory,
    tracksInventory,
    handleReadComplete: hasNativeHandle,
    vendorReadComplete: hasNativeVendor,
    statusReadComplete: hasNativeStatus,
    templateSuffixReadComplete: hasNativeTemplateSuffix,
    updatedAtReadComplete: hasProductUpdatedAt,
    productInventoryReadComplete,
    productCategory,
    productCategoryReadComplete,
    nativeTargets,
    currentMetafields,
    currentMetafieldTypes,
    currentMetafieldIds,
    metafieldsReadComplete: mfPaginated.isComplete === true,
    metafieldsReadError: mfPaginated.error || null,
    variantsReadComplete: variantsPaginated.isComplete === true,
    mediaReadComplete: mediaPaginated.isComplete === true,
    mediaCount: mediaItems.length,
    mediaItems,
    variantsSummary,
    anyVariantAvailableForSale,
    primaryVariantId,
    primaryVariantSku: hasPrimaryVariantSku ? primaryVariantNode.sku : null,
    primaryVariantBarcode: hasPrimaryVariantBarcode ? primaryVariantNode.barcode : null,
    primaryVariantAvailableForSale,
    primaryVariantInventoryQuantity,
    skuReadComplete: hasPrimaryVariantSku,
    barcodeReadComplete: hasPrimaryVariantBarcode,
    variantAvailabilityReadComplete: hasVerifiedSingleVariant
      ? hasPrimaryVariantAvailableForSale
      : allVariantsAvailabilityReadComplete,
    variantInventoryReadComplete: hasVerifiedSingleVariant
      ? hasPrimaryVariantInventoryQuantity
      : false,
    variantCount,
    variantTargetStatus,
    currentVariantMetafields,
    currentVariantMetafieldTypes,
    currentVariantMetafieldIds,
    variantMetafieldsReadComplete,
    variantMetafieldsReadError,
    liveDefinitions: defReadResult.defs,
    defsReadComplete: defReadResult.defsReadComplete === true,
    defReadErrors: defReadResult.errors || [],
    constraintErrorsByDestination,
    categoryEligibilityByDestination,
    categoryMismatchTestBypass,
    liveVariantDefinitions,
    variantDefsReadComplete,
    variantDefReadErrors,
    variantConstraintErrorsByDestination,
    baselineRevisionToken: null,
    errors: allErrors,
    loadedAt: new Date().toISOString()
  };

  baselineSnapshot.baselineRevisionToken =
    computeBaselineRevisionToken(baselineSnapshot);

  return {
    success:
      baselineSnapshot.metafieldsReadComplete === true &&
      baselineSnapshot.defsReadComplete === true &&
      nativeIsComplete,
    error: allErrors.length > 0 ? allErrors.join(" | ") : null,
    baselineSnapshot
  };
}

/**
 * Lightweight read-only product baseline freshness probe.
 *
 * Scope & Honest Boundaries:
 * - Detects whether live saved Shopify product/variant/media/metafield state
 *   has changed relative to `knownRevisionToken` and/or `knownProductUpdatedAt`
 *   without running shop-wide 250-definition + category-constraint enumerations.
 * - Detection only: this helper NEVER reloads browser drafts, NEVER clears
 *   working state, NEVER writes to Shopify, and NEVER publishes Sidekick telemetry.
 * - Fails closed (`hasChanged: null`, `baselineRevisionToken: null`) if any
 *   required product or single-variant metafield page read is incomplete.
 */
export async function readProductBaselineFreshnessProbe(
  admin,
  productId,
  {
    knownRevisionToken = null,
    knownProductUpdatedAt = null,
    fastUpdatedAtOnly = false
  } = {}
) {
  const cleanKnownToken =
    typeof knownRevisionToken === "string" && knownRevisionToken.trim() !== ""
      ? knownRevisionToken.trim()
      : null;
  const cleanKnownUpdatedAt =
    typeof knownProductUpdatedAt === "string" && knownProductUpdatedAt.trim() !== ""
      ? knownProductUpdatedAt.trim()
      : null;

  if (!admin || typeof admin.graphql !== "function") {
    return Object.freeze({
      ok: false,
      probeComplete: false,
      probeNature: "read_only_freshness_detection_only",
      doesNotReloadDraftsOrPublishTelemetry: true,
      productId: typeof productId === "string" ? productId.trim() : null,
      productTitle: "",
      productStatus: null,
      productTemplateSuffix: null,
      resolvedTemplateAssetKey: null,
      productUpdatedAt: null,
      updatedAtReadComplete: false,
      baselineRevisionToken: null,
      knownRevisionToken: cleanKnownToken,
      knownProductUpdatedAt: cleanKnownUpdatedAt,
      comparisonBasis: "probe_failed",
      revisionTokenChanged: null,
      updatedAtChanged: null,
      hasChanged: null,
      probedAt: new Date().toISOString(),
      error: "Authenticated Shopify admin GraphQL client is required.",
      errors: Object.freeze(["Authenticated Shopify admin GraphQL client is required."])
    });
  }

  if (!isExactProductGid(productId)) {
    const gidErr = `Invalid productId "${String(productId ?? "")}": exact Shopify Product GID (gid://shopify/Product/<id>) is required.`;
    return Object.freeze({
      ok: false,
      probeComplete: false,
      probeNature: "read_only_freshness_detection_only",
      doesNotReloadDraftsOrPublishTelemetry: true,
      productId: typeof productId === "string" ? productId.trim() : null,
      productTitle: "",
      productStatus: null,
      productTemplateSuffix: null,
      resolvedTemplateAssetKey: null,
      productUpdatedAt: null,
      updatedAtReadComplete: false,
      baselineRevisionToken: null,
      knownRevisionToken: cleanKnownToken,
      knownProductUpdatedAt: cleanKnownUpdatedAt,
      comparisonBasis: "invalid_product_gid",
      revisionTokenChanged: null,
      updatedAtChanged: null,
      hasChanged: null,
      probedAt: new Date().toISOString(),
      error: gidErr,
      errors: Object.freeze([gidErr])
    });
  }

  if (fastUpdatedAtOnly === true) {
    try {
      const fastRes = await admin.graphql(
        `
        query getProductFreshnessTimestampOnly($id: ID!) {
          product(id: $id) {
            id
            title
            status
            templateSuffix
            updatedAt
          }
        }
      `,
        { variables: { id: productId } }
      );
      const fastJson = await fastRes.json();
      if (fastJson.errors?.length) {
        throw new Error(fastJson.errors.map((e) => e.message).join("; "));
      }
      const pNode = fastJson?.data?.product;
      if (!pNode || pNode.id !== productId) {
        throw new Error(`Product not found or ID mismatch for ${productId}.`);
      }

      const hasUpdatedAt =
        typeof pNode.updatedAt === "string" && pNode.updatedAt.trim() !== "";
      const fastUpdatedAt = hasUpdatedAt ? pNode.updatedAt.trim() : null;
      const hasSuffix =
        Object.prototype.hasOwnProperty.call(pNode, "templateSuffix") &&
        (typeof pNode.templateSuffix === "string" || pNode.templateSuffix === null);
      const normSuffix =
        hasSuffix && typeof pNode.templateSuffix === "string" && pNode.templateSuffix.trim() !== ""
          ? pNode.templateSuffix.trim()
          : null;
      const updatedAtChanged =
        hasUpdatedAt && cleanKnownUpdatedAt !== null
          ? fastUpdatedAt !== cleanKnownUpdatedAt
          : null;

      return Object.freeze({
        ok: hasUpdatedAt,
        probeComplete: hasUpdatedAt,
        probeNature: "read_only_freshness_detection_only",
        doesNotReloadDraftsOrPublishTelemetry: true,
        productId: pNode.id,
        productTitle: typeof pNode.title === "string" ? pNode.title : "",
        productStatus: typeof pNode.status === "string" ? pNode.status : null,
        productTemplateSuffix: normSuffix,
        resolvedTemplateAssetKey: hasSuffix
          ? normSuffix
            ? `templates/product.${normSuffix}.json`
            : "templates/product.json"
          : null,
        productUpdatedAt: fastUpdatedAt,
        updatedAtReadComplete: hasUpdatedAt,
        baselineRevisionToken: null,
        knownRevisionToken: cleanKnownToken,
        knownProductUpdatedAt: cleanKnownUpdatedAt,
        comparisonBasis: !hasUpdatedAt
          ? "probe_incomplete"
          : updatedAtChanged !== null
            ? "product_updated_at_only"
            : "no_prior_baseline_reference",
        revisionTokenChanged: null,
        updatedAtChanged,
        hasChanged: updatedAtChanged,
        probedAt: new Date().toISOString(),
        error: hasUpdatedAt ? null : "Product updatedAt was missing in Shopify response.",
        errors: hasUpdatedAt
          ? Object.freeze([])
          : Object.freeze(["Product updatedAt was missing in Shopify response."])
      });
    } catch (fastErr) {
      const msg = `Failed fast product updatedAt freshness probe for ${productId}: ${fastErr.message}`;
      return Object.freeze({
        ok: false,
        probeComplete: false,
        probeNature: "read_only_freshness_detection_only",
        doesNotReloadDraftsOrPublishTelemetry: true,
        productId,
        productTitle: "",
        productStatus: null,
        productTemplateSuffix: null,
        resolvedTemplateAssetKey: null,
        productUpdatedAt: null,
        updatedAtReadComplete: false,
        baselineRevisionToken: null,
        knownRevisionToken: cleanKnownToken,
        knownProductUpdatedAt: cleanKnownUpdatedAt,
        comparisonBasis: "probe_failed",
        revisionTokenChanged: null,
        updatedAtChanged: null,
        hasChanged: null,
        probedAt: new Date().toISOString(),
        error: msg,
        errors: Object.freeze([msg])
      });
    }
  }

  const core = await fetchAndPaginateProductOwnedCore(admin, productId);
  if (!core.ok || !core.product) {
    const errMsg = core.error || `Failed to probe baseline freshness for ${productId}.`;
    return Object.freeze({
      ok: false,
      probeComplete: false,
      probeNature: "read_only_freshness_detection_only",
      doesNotReloadDraftsOrPublishTelemetry: true,
      productId,
      productTitle: "",
      productStatus: null,
      productTemplateSuffix: null,
      resolvedTemplateAssetKey: null,
      productUpdatedAt: null,
      updatedAtReadComplete: false,
      baselineRevisionToken: null,
      knownRevisionToken: cleanKnownToken,
      knownProductUpdatedAt: cleanKnownUpdatedAt,
      comparisonBasis: "probe_failed",
      revisionTokenChanged: null,
      updatedAtChanged: null,
      hasChanged: null,
      probedAt: new Date().toISOString(),
      error: errMsg,
      errors: Object.freeze([errMsg])
    });
  }

  let currentVariantMetafields = null;
  let currentVariantMetafieldTypes = null;
  let variantMetafieldsReadComplete = false;
  let variantMetafieldsReadError = null;

  if (core.hasVerifiedSingleVariant && core.primaryVariantId) {
    try {
      const varMfResult = await readSingleVariantMetafields(
        admin,
        core.product.id,
        core.primaryVariantId
      );
      currentVariantMetafields = varMfResult.metafields;
      currentVariantMetafieldTypes = varMfResult.metafieldTypes;
      variantMetafieldsReadComplete = varMfResult.isComplete === true;
      variantMetafieldsReadError = varMfResult.error || null;
    } catch (varErr) {
      currentVariantMetafields = null;
      currentVariantMetafieldTypes = null;
      variantMetafieldsReadComplete = false;
      variantMetafieldsReadError = `Unexpected error reading variant metafields for ${core.primaryVariantId}: ${varErr.message}`;
    }
  }

  const probeErrors = [
    core.mfPaginated.error,
    ...core.nativeLoadErrors,
    ...(core.variantTargetStatus === "single_variant_verified" && variantMetafieldsReadError
      ? [variantMetafieldsReadError]
      : [])
  ].filter(Boolean);

  const probeSnapshotCandidate = {
    productId: core.product.id,
    productTitle: core.hasNativeTitle ? core.product.title : "",
    productHandle: core.hasNativeHandle ? core.product.handle : null,
    productVendor: core.hasNativeVendor ? core.product.vendor : null,
    productStatus: core.hasNativeStatus ? core.product.status : null,
    productTemplateSuffix: core.normalizedTemplateSuffix,
    productUpdatedAt: core.productUpdatedAt,
    totalInventory: core.totalInventory,
    tracksInventory: core.tracksInventory,
    handleReadComplete: core.hasNativeHandle,
    vendorReadComplete: core.hasNativeVendor,
    statusReadComplete: core.hasNativeStatus,
    templateSuffixReadComplete: core.hasNativeTemplateSuffix,
    updatedAtReadComplete: core.hasProductUpdatedAt,
    productCategory: core.productCategory,
    productCategoryReadComplete: core.productCategoryReadComplete,
    nativeTargets: core.nativeTargets,
    currentMetafields: core.currentMetafields,
    currentMetafieldTypes: core.currentMetafieldTypes,
    metafieldsReadComplete: core.mfPaginated.isComplete === true,
    variantsReadComplete: core.variantsPaginated.isComplete === true,
    mediaReadComplete: core.mediaPaginated.isComplete === true,
    primaryVariantId: core.primaryVariantId,
    variantCount: core.variantCount,
    variantTargetStatus: core.variantTargetStatus,
    currentVariantMetafields,
    currentVariantMetafieldTypes,
    variantMetafieldsReadComplete
  };

  const baselineRevisionToken =
    computeBaselineRevisionToken(probeSnapshotCandidate);

  const probeComplete = Boolean(
    baselineRevisionToken !== null && probeErrors.length === 0
  );

  const revisionTokenChanged =
    probeComplete && cleanKnownToken !== null
      ? baselineRevisionToken !== cleanKnownToken
      : null;

  const updatedAtChanged =
    probeComplete &&
    core.hasProductUpdatedAt &&
    cleanKnownUpdatedAt !== null
      ? core.productUpdatedAt !== cleanKnownUpdatedAt
      : null;

  let hasChanged = null;
  let comparisonBasis = "no_prior_baseline_reference";

  if (!probeComplete) {
    hasChanged = null;
    comparisonBasis = "probe_incomplete";
  } else if (revisionTokenChanged !== null && updatedAtChanged !== null) {
    hasChanged = Boolean(revisionTokenChanged || updatedAtChanged);
    comparisonBasis = "revision_token_and_updated_at";
  } else if (revisionTokenChanged !== null) {
    hasChanged = revisionTokenChanged;
    comparisonBasis = "revision_token";
  } else if (updatedAtChanged !== null) {
    hasChanged = updatedAtChanged;
    comparisonBasis = "product_updated_at";
  }

  return Object.freeze({
    ok: probeComplete,
    probeComplete,
    probeNature: "read_only_freshness_detection_only",
    doesNotReloadDraftsOrPublishTelemetry: true,
    productId: core.product.id,
    productTitle: core.hasNativeTitle ? core.product.title : "",
    productStatus: core.hasNativeStatus ? core.product.status : null,
    productTemplateSuffix: core.normalizedTemplateSuffix,
    resolvedTemplateAssetKey: core.resolvedTemplateAssetKey,
    productUpdatedAt: core.productUpdatedAt,
    updatedAtReadComplete: core.hasProductUpdatedAt,
    baselineRevisionToken,
    knownRevisionToken: cleanKnownToken,
    knownProductUpdatedAt: cleanKnownUpdatedAt,
    comparisonBasis,
    revisionTokenChanged,
    updatedAtChanged,
    hasChanged,
    primaryVariantId: core.primaryVariantId,
    variantCount: core.variantCount,
    variantTargetStatus: core.variantTargetStatus,
    mediaCount: core.mediaItems.length,
    metafieldCount: Object.keys(core.currentMetafields).length,
    variantMetafieldCount:
      currentVariantMetafields && typeof currentVariantMetafields === "object"
        ? Object.keys(currentVariantMetafields).length
        : null,
    completeness: Object.freeze({
      nativeIsComplete: core.nativeIsComplete,
      productCategoryReadComplete: core.productCategoryReadComplete,
      metafieldsReadComplete: core.mfPaginated.isComplete === true,
      variantsReadComplete: core.variantsPaginated.isComplete === true,
      mediaReadComplete: core.mediaPaginated.isComplete === true,
      variantMetafieldsReadComplete:
        core.variantTargetStatus === "single_variant_verified"
          ? variantMetafieldsReadComplete
          : null
    }),
    probedAt: new Date().toISOString(),
    error: probeErrors.length > 0 ? probeErrors.join(" | ") : null,
    errors: Object.freeze(probeErrors)
  });
}