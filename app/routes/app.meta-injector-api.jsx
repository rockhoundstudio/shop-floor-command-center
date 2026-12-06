import { authenticate } from "../shopify.server";
import { executeAutofill } from "../utils/meta-injector.autofill.server.jsx";
import { action as loaderAction } from "../utils/meta-injector.loader.jsx";
import {
  ALLOWED_VISION_CANDIDATE_KEYS as ALLOWED_STANDARDIZED_CANDIDATE_KEYS,
  isExactMetaobjectGid
} from "../utils/meta-injector.standardized.jsx";
import {
  CATALOG_STANDARDIZED_META_KEYS,
  executeLoadProductData,
  executeResolveStandardizedCandidates
} from "../utils/meta-injector.read-actions.server.jsx";
import {
  BENCH_V2_WRITER_OPT_IN_FIELD,
  BENCH_V2_WRITER_OPT_IN_VALUE,
  BENCH_V2_CONNECTED_VARIANT_DESTINATIONS as BENCH_V2_OPT_IN_VARIANT_DESTINATIONS,
  BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS as BENCH_V2_OPT_IN_STANDARDIZED_DESTINATIONS,
  REVIEWED_EXACT_DESTINATION_TYPE_CONTRACTS,
  BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
  BENCH_V2_TEST_CONTEXT_FIELD,
  BENCH_V2_APPROVAL_PRECONDITIONS_FIELD,
  BENCH_V2_EXECUTION_MODE_FIELD,
  BENCH_V2_EXECUTION_MODES,
  BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
  buildContractPolicyContext,
  isExactProductGid,
  isExactProductVariantGid,
  isExactMediaImageGid,
  serializeVerifiedInventoryShippingWeightOunces,
  inspectAndSerializeBaselineMediaAltCollection,
  inspectAndValidateProposedMediaAltCollectionJson,
  inspectStoredReferenceListRawValue,
  buildBaselineObservation,
  isPlainTextProposalRejectedForContract,
  evaluateBenchV2OptInCustomProductWrite,
  canonicalizeSubmittedRepairKey,
  collectSubmittedRepairDestinations,
  parseTestExecutionContext,
  evaluateBoundedCloneTestFence,
  buildServerBaselineSnapshotForPreconditions,
  validateServerApprovalPreconditions,
  buildRepairOutcomeReceiptSummary
} from "../utils/bench-v2.contract.jsx";
import {
  evaluateStandardizedCategoryEligibility,
  continueProductDefinitionCategoryConstraintMatch,
  readProductMetafieldDefinitionsWithConstraints as fetchProductMetafieldDefinitionsWithConstraints,
  readVariantMetafieldDefinitionsWithConstraints as fetchVariantMetafieldDefinitionsWithConstraints,
  paginateOwnerMetafieldsConnection,
  readSingleVariantMetafields as fetchSingleVariantMetafieldsForWriter
} from "../utils/bench-v2.baseline.server.jsx";
import {
  ALLOWED_TAB3_KEYS,
  STRICT_CUSTOM_KEYS,
  BENCH_V2_OPT_IN_SUPPORTED_STANDARDIZED_KEY_SET,
  CANONICAL_DECIMAL_NUMBER_REGEX,
  CANONICAL_USD_TWO_DECIMAL_MONEY_REGEX,
  isRetiredProductMetafieldDestination,
  normalizeMetafieldValue,
  sanitizeDescription,
  parsePriceToCentsBigInt,
  stageNativeAndShippingAndMediaChanges,
  evaluateBenchV2VariantDestinationWrite
} from "../utils/meta-injector.repair-helpers.server.jsx";
import {
  executeStagedRepairMutationsAndReadBack
} from "../utils/meta-injector.repair-mutations.server.jsx";
import {
  storeTelemetryReport
} from "../utils/meta-injector.sidekick-report-cache.server.js";

// 🟢 Structural Engine — No Prisma Import Here
// Note: Non-framework exports (BENCH_V2_WRITER_OPT_IN_FIELD, BENCH_V2_WRITER_OPT_IN_VALUE,
// BENCH_V2_OPT_IN_VARIANT_DESTINATIONS) are kept module-private here (and owned/exported
// by browser-safe ../utils/bench-v2.contract.jsx) so React Router treats this route as a
// pure server resource route (exporting only `action`) without generating a client chunk
// that fails on `../utils/bench-v2.baseline.server.jsx`.

function isPlainRecordObject(val) {
  if (val === null || typeof val !== "object" || Array.isArray(val)) {
    return false;
  }
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

function resolveTelemetryReceiptProductGid({
  resolvedServerProductId = null,
  productGid = null,
  pieceId = null,
  isTestContextActive = false
} = {}) {
  if (isExactProductGid(resolvedServerProductId)) {
    return resolvedServerProductId;
  }
  if (isExactProductGid(productGid)) {
    return productGid;
  }
  if (typeof pieceId === "string" && isExactProductGid(pieceId.trim())) {
    return pieceId.trim();
  }
  if (isTestContextActive) {
    return BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID;
  }
  return null;
}

/**
- Fail-closed server-side clone/source media isolation check.
- Returns `verified: false` unless actual server-side verification proves a
- non-empty set of verified clone `MediaImage` GIDs with zero overlap against
- the source Canyon Red product's media GIDs and complete enumeration on both.
- Never accepts client assertions, product membership alone, or source-only
- GID disjointness without complete both-side server verification.
 */
async function evaluateServerVerifiedCloneMediaIsolation({
  admin,
  cloneProductId,
  cloneMediaComplete,
  cloneMediaEdges,
  sourceProductId = BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID
}) {
  if (
    !admin ||
    typeof admin.graphql !== "function" ||
    cloneProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID ||
    cloneMediaComplete !== true ||
    !Array.isArray(cloneMediaEdges) ||
    cloneMediaEdges.length === 0
  ) {
    return Object.freeze({
      verified: false,
      reason:
        "Server-side clone/source MediaImage isolation is not verified: clone media enumeration is incomplete or empty."
    });
  }

  const cloneMediaIds = [];
  for (let i = 0; i < cloneMediaEdges.length; i += 1) {
    const mId =
      typeof cloneMediaEdges[i]?.node?.id === "string"
        ? cloneMediaEdges[i].node.id.trim()
        : "";
    if (!isExactMediaImageGid(mId) || cloneMediaIds.includes(mId)) {
      return Object.freeze({
        verified: false,
        reason:
          "Server-side clone/source MediaImage isolation is not verified: clone media edges contain duplicate, missing, or non-MediaImage GIDs."
      });
    }
    cloneMediaIds.push(mId);
  }

  if (!isExactProductGid(sourceProductId) || sourceProductId === cloneProductId) {
    return Object.freeze({
      verified: false,
      reason:
        "Server-side clone/source MediaImage isolation is not verified: invalid or self-matching source product GID."
    });
  }

  try {
    const sourceRes = await admin.graphql(
      `
        query getSourceProductMediaForIsolationCheck($id: ID!) {
          product(id: $id) {
            id
            media(first: 250) {
              pageInfo { hasNextPage endCursor }
              edges {
                node {
                  ... on MediaImage { id }
                }
              }
            }
          }
        }
      `,
      { variables: { id: sourceProductId } }
    );
    const sourceJson = await sourceRes.json();
    if (sourceJson?.errors?.length) {
      return Object.freeze({
        verified: false,
        reason: `Server-side clone/source MediaImage isolation unverified: failed querying source product media (${sourceJson.errors.map((e) => e.message).join("; ")}).`
      });
    }

    const srcProduct = sourceJson?.data?.product;
    const srcMediaConn = srcProduct?.media;
    if (
      !srcProduct ||
      srcProduct.id !== sourceProductId ||
      !srcMediaConn ||
      !Array.isArray(srcMediaConn.edges) ||
      srcMediaConn.pageInfo?.hasNextPage !== false
    ) {
      return Object.freeze({
        verified: false,
        reason:
          "Server-side clone/source MediaImage isolation unverified: source product media read was incomplete or paginated."
      });
    }

    const sourceMediaSet = new Set();
    for (let i = 0; i < srcMediaConn.edges.length; i += 1) {
      const sId =
        typeof srcMediaConn.edges[i]?.node?.id === "string"
          ? srcMediaConn.edges[i].node.id.trim()
          : "";
      if (isExactMediaImageGid(sId)) {
        sourceMediaSet.add(sId);
      }
    }

    const sharedIds = cloneMediaIds.filter((cId) => sourceMediaSet.has(cId));
    if (sharedIds.length > 0) {
      return Object.freeze({
        verified: false,
        reason: `Server-side clone/source MediaImage isolation failed: clone shares MediaImage ID(s) [${sharedIds.join(", ")}] with source product ${sourceProductId}.`
      });
    }

    // Fail closed until a dedicated clone-only isolated media asset set is confirmed on server.
    return Object.freeze({
      verified: false,
      reason:
        "Server-side clone/source MediaImage isolation is not verified for clone media assets; actual media alt writes remain fail-closed."
    });
  } catch (isoErr) {
    return Object.freeze({
      verified: false,
      reason: `Server-side clone/source MediaImage isolation check failed: ${isoErr?.message || "unknown error"}.`
    });
  }
}

function buildBeforeValuesByDestinationSnapshot({
  trackedDestinations = [],
  hasNativeTitleBaseline = false,
  currentNativeTitle = undefined,
  hasNativeBodyBaseline = false,
  currentNativeBodyHtml = undefined,
  hasNativeSeoTitleBaseline = false,
  rawNativeSeoTitle = undefined,
  hasNativeSeoDescriptionBaseline = false,
  rawNativeSeoDescription = undefined,
  variantsEnumerationComplete = false,
  variantCount = null,
  rawPrimaryVariantPrice = undefined,
  hasPrimaryVariantInventoryItemBaseline = false,
  rawPrimaryVariantShippingWeight = undefined,
  hasMetafieldsBaseline = false,
  currentMetafields = {},
  variantMetafieldsReadComplete = false,
  currentVariantMetafields = null,
  mediaEdges = [],
  hasMediaBaseline = false,
  mediaPaginationComplete = false
} = {}) {
  const out = {};
  const safeTracked = Array.isArray(trackedDestinations) ? trackedDestinations : [];
  for (let i = 0; i < safeTracked.length; i += 1) {
    const rawKey = safeTracked[i];
    const destKey = canonicalizeSubmittedRepairKey(rawKey);
    if (!destKey) continue;

    if (destKey === "native_title") {
      out[destKey] = hasNativeTitleBaseline ? currentNativeTitle : undefined;
    } else if (destKey === "native_description") {
      out[destKey] = hasNativeBodyBaseline ? currentNativeBodyHtml : undefined;
    } else if (destKey === "native_seo_title") {
      out[destKey] = hasNativeSeoTitleBaseline ? rawNativeSeoTitle : undefined;
    } else if (destKey === "native_seo_description") {
      out[destKey] = hasNativeSeoDescriptionBaseline ? rawNativeSeoDescription : undefined;
    } else if (destKey === "native_price" || destKey === "price") {
      out[destKey] =
        variantsEnumerationComplete &&
        variantCount === 1 &&
        typeof rawPrimaryVariantPrice === "string"
          ? rawPrimaryVariantPrice
          : undefined;
    } else if (destKey === "native_image_alt") {
      if (!hasMediaBaseline || !mediaPaginationComplete || !Array.isArray(mediaEdges)) {
        out[destKey] = undefined;
      } else if (mediaEdges.length === 0) {
        out[destKey] = null;
      } else {
        const serializedEntries = [];
        let allValid = true;
        for (let mIdx = 0; mIdx < mediaEdges.length; mIdx += 1) {
          const mNode = mediaEdges[mIdx]?.node;
          const mId = typeof mNode?.id === "string" ? mNode.id.trim() : "";
          if (!isExactMediaImageGid(mId) || (typeof mNode?.alt !== "string" && mNode?.alt !== null)) {
            allValid = false;
            break;
          }
          serializedEntries.push({
            imageId: mId,
            altText: mNode.alt === null ? "" : mNode.alt
          });
        }
        out[destKey] = allValid ? JSON.stringify(serializedEntries) : undefined;
      }
    } else if (destKey.startsWith("native_image_alts_")) {
      if (!hasMediaBaseline || !mediaPaginationComplete || !Array.isArray(mediaEdges)) {
        out[destKey] = undefined;
      } else {
        const mediaGid = destKey.slice("native_image_alts_".length);
        const foundEdge = mediaEdges.find((e) => e?.node?.id === mediaGid);
        out[destKey] = foundEdge ? (foundEdge.node.alt ?? "") : undefined;
      }
    } else if (BENCH_V2_OPT_IN_VARIANT_DESTINATIONS.has(destKey)) {
      if (!variantMetafieldsReadComplete || !currentVariantMetafields) {
        out[destKey] = undefined;
      } else if (Object.prototype.hasOwnProperty.call(currentVariantMetafields, destKey)) {
        out[destKey] = currentVariantMetafields[destKey];
      } else {
        out[destKey] = null;
      }
    } else if (destKey === "native_shipping_weight") {
      if (
        !variantsEnumerationComplete ||
        variantCount !== 1 ||
        !hasPrimaryVariantInventoryItemBaseline
      ) {
        out[destKey] = undefined;
      } else if (
        rawPrimaryVariantShippingWeight &&
        typeof rawPrimaryVariantShippingWeight === "object"
      ) {
        const ser = serializeVerifiedInventoryShippingWeightOunces(
          rawPrimaryVariantShippingWeight
        );
        out[destKey] = ser.valid ? ser.canonicalOuncesString : undefined;
      } else {
        out[destKey] = rawPrimaryVariantShippingWeight === null ? null : undefined;
      }
    } else {
      if (!hasMetafieldsBaseline || !currentMetafields) {
        out[destKey] = undefined;
      } else if (Object.prototype.hasOwnProperty.call(currentMetafields, destKey)) {
        out[destKey] = currentMetafields[destKey];
      } else {
        out[destKey] = null;
      }
    }
  }
  return out;
}

function buildAfterValuesByDestinationSnapshot({
  trackedDestinations = [],
  writerPayload = null
} = {}) {
  const out = {};
  if (!isPlainRecordObject(writerPayload)) {
    return out;
  }
  const nt = isPlainRecordObject(writerPayload.nativeTargets)
    ? writerPayload.nativeTargets
    : null;
  const unverifiedNative = Array.isArray(nt?.unverifiedFields)
    ? nt.unverifiedFields
    : [];
  const mfComplete = writerPayload.metafieldsReadComplete === true;
  const prodMetafields = isPlainRecordObject(writerPayload.currentMetafields)
    ? writerPayload.currentMetafields
    : null;
  const varMfComplete = writerPayload.variantMetafieldsReadComplete === true;
  const varMetafields = isPlainRecordObject(writerPayload.currentVariantMetafields)
    ? writerPayload.currentVariantMetafields
    : null;
  const mediaEdges = Array.isArray(nt?.media?.edges) ? nt.media.edges : null;
  const mediaComplete = Boolean(
    nt &&
      !unverifiedNative.includes("media") &&
      nt.media?.pageInfo?.hasNextPage !== true &&
      mediaEdges
  );

  const safeTracked = Array.isArray(trackedDestinations) ? trackedDestinations : [];
  for (let i = 0; i < safeTracked.length; i += 1) {
    const rawKey = safeTracked[i];
    const destKey = canonicalizeSubmittedRepairKey(rawKey);
    if (!destKey) continue;

    if (destKey === "native_title") {
      out[destKey] =
        nt && !unverifiedNative.includes("productTitle") && typeof nt.productTitle === "string"
          ? nt.productTitle
          : undefined;
    } else if (destKey === "native_description") {
      out[destKey] =
        nt &&
        !unverifiedNative.includes("descriptionHtml") &&
        typeof nt.descriptionHtml === "string"
          ? nt.descriptionHtml
          : undefined;
    } else if (destKey === "native_seo_title") {
      out[destKey] =
        nt && !unverifiedNative.includes("seo") && nt.seo && nt.seo.title !== undefined
          ? nt.seo.title
          : undefined;
    } else if (destKey === "native_seo_description") {
      out[destKey] =
        nt && !unverifiedNative.includes("seo") && nt.seo && nt.seo.description !== undefined
          ? nt.seo.description
          : undefined;
    } else if (destKey === "native_price" || destKey === "price") {
      out[destKey] =
        nt && !unverifiedNative.includes("price") && typeof nt.price === "string"
          ? nt.price
          : undefined;
    } else if (destKey === "native_image_alt") {
      if (!mediaComplete) {
        out[destKey] = undefined;
      } else if (mediaEdges.length === 0) {
        out[destKey] = null;
      } else {
        const serializedEntries = [];
        let allValid = true;
        for (let mIdx = 0; mIdx < mediaEdges.length; mIdx += 1) {
          const mNode = mediaEdges[mIdx]?.node;
          const mId = typeof mNode?.id === "string" ? mNode.id.trim() : "";
          if (!isExactMediaImageGid(mId) || (typeof mNode?.alt !== "string" && mNode?.alt !== null)) {
            allValid = false;
            break;
          }
          serializedEntries.push({
            imageId: mId,
            altText: mNode.alt === null ? "" : mNode.alt
          });
        }
        out[destKey] = allValid ? JSON.stringify(serializedEntries) : undefined;
      }
    } else if (destKey.startsWith("native_image_alts_")) {
      if (!mediaComplete) {
        out[destKey] = undefined;
      } else {
        const mediaGid = destKey.slice("native_image_alts_".length);
        const foundEdge = mediaEdges.find((e) => e?.node?.id === mediaGid);
        out[destKey] = foundEdge ? (foundEdge.node.alt ?? "") : undefined;
      }
    } else if (BENCH_V2_OPT_IN_VARIANT_DESTINATIONS.has(destKey)) {
      if (!varMfComplete || !varMetafields) {
        out[destKey] = undefined;
      } else if (Object.prototype.hasOwnProperty.call(varMetafields, destKey)) {
        out[destKey] = varMetafields[destKey];
      } else {
        out[destKey] = null;
      }
    } else if (destKey === "native_shipping_weight") {
      const verifiedSet = Array.isArray(writerPayload.verifiedDestinations)
        ? writerPayload.verifiedDestinations
        : [];
      const propEntry = writerPayload.proposedChanges?.["native_shipping_weight"];
      out[destKey] =
        verifiedSet.includes("native_shipping_weight") && propEntry?.to !== undefined
          ? propEntry.to
          : undefined;
    } else {
      if (!mfComplete || !prodMetafields) {
        out[destKey] = undefined;
      } else if (Object.prototype.hasOwnProperty.call(prodMetafields, destKey)) {
        out[destKey] = prodMetafields[destKey];
      } else {
        out[destKey] = null;
      }
    }
  }
  return out;
}

/**
- Best-effort non-fatal receipt publisher into the authenticated shop-scoped
- Sidekick report cache. Cache publication errors NEVER throw, NEVER trigger
- mutation retries, and NEVER alter or downgrade committed Shopify write status.
 */
function publishRepairReceiptToTelemetrySafe({
  authenticatedShop = "",
  telemetryProductGid = null,
  productTitle = null,
  submissionId = null,
  receiptSummary
} = {}) {
  const cleanShop =
    typeof authenticatedShop === "string" ? authenticatedShop.trim() : "";
  if (!cleanShop || !isExactProductGid(telemetryProductGid) || !receiptSummary) {
    return {
      published: false,
      reportId: null,
      mode: BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
      expiresAt: null,
      code: !cleanShop ? "missing_authenticated_shop" : "missing_product_gid_for_cache",
      note: "Save receipt returned inline in response; telemetry cache publication skipped."
    };
  }

  try {
    const capturedAt =
      typeof receiptSummary.completedAt === "string" &&
      receiptSummary.completedAt.trim() !== ""
        ? receiptSummary.completedAt.trim()
        : new Date().toISOString();

    const safeTitle =
      typeof productTitle === "string" && productTitle.trim() !== ""
        ? productTitle.trim().slice(0, 240)
        : null;

    const cleanSubId =
      typeof submissionId === "string" && submissionId.trim() !== ""
        ? submissionId.trim().slice(0, 120)
        : `srv_rec_${Date.now()}`;

    const runIdentity = `repair:${cleanSubId}|outcome:${receiptSummary.outcomeClass}`.slice(
      0,
      200
    );
    const sectionLabel =
      `BENCH2 RECEIPT | ${receiptSummary.outcomeClass} | saved:${receiptSummary.counts?.saved ?? 0} blocked:${receiptSummary.counts?.blockedOrFailed ?? 0}`.slice(
        0,
        180
      );

    const storeRes = storeTelemetryReport({
      shop: cleanShop,
      packet: {
        productId: telemetryProductGid,
        productTitle: safeTitle,
        mode: BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
        sectionKey: BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
        sectionLabel,
        runIdentity,
        runTimestamp: capturedAt,
        capturedAt,
        fullText: JSON.stringify(receiptSummary)
      },
      uiAudit: null,
      liveState: null
    });

    if (storeRes && storeRes.ok === true && storeRes.report?.reportId) {
      return {
        published: true,
        reportId: storeRes.report.reportId,
        mode: BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
        deduplicated: Boolean(storeRes.deduplicated),
        expiresAt: storeRes.report.expiresAt || null,
        code: null,
        note: null
      };
    }

    return {
      published: false,
      reportId: null,
      mode: BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
      expiresAt: null,
      code: storeRes?.code || "cache_store_rejected",
      note:
        storeRes?.message ||
        "Telemetry cache rejected receipt packet; Shopify write outcome is unaffected."
    };
  } catch (cacheErr) {
    return {
      published: false,
      reportId: null,
      mode: BENCH_V2_REPAIR_RECEIPT_TELEMETRY_MODE,
      expiresAt: null,
      code: "cache_publish_exception",
      note: `Telemetry cache publication failed (${cacheErr?.message || "unknown error"}); Shopify write outcome is unaffected.`
    };
  }
}

export const action = async ({ request }) => {
  let matchingContext = null;
  try {
    const unconsumedRequestClone = request.clone();
    const { admin, session } = await authenticate.admin(request);
    const authenticatedShop =
      typeof session?.shop === "string" ? session.shop.trim() : "";
    const body = await request.formData();
    const intent = body.get("intent");

    // ── EARLY FAIL-CLOSED TEST-CONTEXT & EXECUTION-MODE GUARD ACROSS ALL INTENTS ──
    const rawTestExecutionContext = body.get(BENCH_V2_TEST_CONTEXT_FIELD);
    const rawExecutionMode = body.get(BENCH_V2_EXECUTION_MODE_FIELD);
    const rawApprovalPreconditions = body.get(BENCH_V2_APPROVAL_PRECONDITIONS_FIELD);
    const rawCallerSubmissionId = body.get("submissionId");
    const callerSubmissionId =
      typeof rawCallerSubmissionId === "string" && rawCallerSubmissionId.trim() !== ""
        ? rawCallerSubmissionId.trim().slice(0, 120)
        : null;

    const earlyContextParse = parseTestExecutionContext(
      rawTestExecutionContext,
      rawExecutionMode
    );

    if (!earlyContextParse.contextValid) {
      const targetCandidate = body.get("pieceId") || body.get("productId") || null;
      const telemetryProductGid = resolveTelemetryReceiptProductGid({
        pieceId: targetCandidate,
        isTestContextActive: earlyContextParse.isTestContextActive
      });
      const invalidFenceSummary = Object.freeze({
        isTestContextActive: earlyContextParse.isTestContextActive,
        executionMode: earlyContextParse.executionMode,
        isNoWritePreflight: false,
        allowed: false,
        status: earlyContextParse.isTestContextActive
          ? "FENCE_REJECTED"
          : "INVALID_EXECUTION_MODE",
        code: earlyContextParse.errorCode,
        reason: earlyContextParse.errorMessage,
        violations: Object.freeze([
          Object.freeze({
            code: earlyContextParse.errorCode,
            message: earlyContextParse.errorMessage
          })
        ])
      });
      const receiptSummary = buildRepairOutcomeReceiptSummary({
        productId: telemetryProductGid,
        executionMode: earlyContextParse.executionMode,
        isTestContextActive: earlyContextParse.isTestContextActive,
        fenceEvaluation: invalidFenceSummary
      });
      const telemetryReceiptMeta = publishRepairReceiptToTelemetrySafe({
        authenticatedShop,
        telemetryProductGid,
        submissionId: callerSubmissionId,
        receiptSummary
      });
      return Response.json({
        intent: intent || "unknown",
        pieceId: targetCandidate,
        productId: targetCandidate,
        success: false,
        status: invalidFenceSummary.status,
        code: earlyContextParse.errorCode,
        message: earlyContextParse.errorMessage,
        error: earlyContextParse.errorMessage,
        errors: [{ code: earlyContextParse.errorCode, message: earlyContextParse.errorMessage }],
        readBackVerified: true,
        fenceEvaluation: invalidFenceSummary,
        outcomeReceipt: receiptSummary,
        telemetryReceiptMeta
      });
    }

    // Never allow non-executeRepairPlan intents (paid AI autofill, legacy saveProduct,
    // etc.) to execute when an explicit testExecutionContext is active, nor allow
    // no_write_preflight on unsupported intents.
    if (
      intent !== "executeRepairPlan" &&
      (earlyContextParse.isTestContextActive ||
        earlyContextParse.executionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT)
    ) {
      const targetCandidate = body.get("pieceId") || body.get("productId") || null;
      const nonRepairFenceEval = evaluateBoundedCloneTestFence({
        rawTestExecutionContext,
        rawExecutionMode,
        intent: intent || "unknown",
        isBenchV2OptIn:
          body.get(BENCH_V2_WRITER_OPT_IN_FIELD) === BENCH_V2_WRITER_OPT_IN_VALUE,
        rawPieceId: typeof targetCandidate === "string" ? targetCandidate : null,
        requireLiveServerProductRead: false
      });
      const rejectMsg =
        nonRepairFenceEval.reason ||
        `Intent "${String(intent ?? "unknown")}" does not support executionMode="${earlyContextParse.executionMode}".`;
      const rejectCode = nonRepairFenceEval.code || "unsupported_intent_execution_mode";
      const telemetryProductGid = resolveTelemetryReceiptProductGid({
        pieceId: targetCandidate,
        isTestContextActive: earlyContextParse.isTestContextActive
      });
      const receiptSummary = buildRepairOutcomeReceiptSummary({
        productId: telemetryProductGid,
        executionMode: earlyContextParse.executionMode,
        isTestContextActive: earlyContextParse.isTestContextActive,
        fenceEvaluation: nonRepairFenceEval.allowed
          ? { allowed: false, code: rejectCode, reason: rejectMsg }
          : nonRepairFenceEval
      });
      const telemetryReceiptMeta = publishRepairReceiptToTelemetrySafe({
        authenticatedShop,
        telemetryProductGid,
        submissionId: callerSubmissionId,
        receiptSummary
      });
      return Response.json({
        intent: intent || "unknown",
        pieceId: targetCandidate,
        productId: targetCandidate,
        success: false,
        status: earlyContextParse.isTestContextActive
          ? "FENCE_REJECTED"
          : "UNSUPPORTED_EXECUTION_MODE",
        code: rejectCode,
        message: rejectMsg,
        error: rejectMsg,
        errors: [{ code: rejectCode, message: rejectMsg }],
        readBackVerified: true,
        fenceEvaluation: nonRepairFenceEval,
        outcomeReceipt: receiptSummary,
        telemetryReceiptMeta
      });
    }

    if (intent === "loadProductData") {
      return await executeLoadProductData({ admin, body });
    }

    if (intent === "resolveStandardizedCandidates") {
      return await executeResolveStandardizedCandidates({
        admin,
        body,
        onMatchingContext: (ctx) => {
          matchingContext = ctx;
        }
      });
    }

    if (intent === "executeRepairPlan") {
      const rawPieceIdEntry = body.get("pieceId");
      const pieceId = typeof rawPieceIdEntry === "string" ? rawPieceIdEntry.trim() : "";
      const rawTargetOwnerTypeEntry = body.get("targetOwnerType");
      const targetOwnerType =
        typeof rawTargetOwnerTypeEntry === "string" &&
        rawTargetOwnerTypeEntry.trim() !== ""
          ? rawTargetOwnerTypeEntry.trim()
          : "PRODUCT";
      const rawPlan = body.get("repairPlan");
      const rawLegacy = body.get("legacyKeysToRemove");
      const rawNativeChanges = body.get("nativeChanges");
      const rawExplicitReferenceReplacements = body.get("explicitReferenceReplacements");
      const isBenchV2OptIn = body.get(BENCH_V2_WRITER_OPT_IN_FIELD) === BENCH_V2_WRITER_OPT_IN_VALUE;
      const rawCallerVariantTargetId = body.get("variantTargetId");
      const callerVariantTargetId =
        typeof rawCallerVariantTargetId === "string" && rawCallerVariantTargetId.trim() !== ""
          ? rawCallerVariantTargetId.trim()
          : null;

      if (!pieceId || typeof rawPlan !== "string" || rawPlan.trim() === "") {
        return Response.json({
          intent: "executeRepairPlan",
          pieceId: pieceId || null,
          success: false,
          status: "REPAIR_FAILED",
          message: "Missing pieceId or repairPlan payload."
        });
      }

      let repairPlan = null;
      let legacyKeysToRemove = [];
      let nativeChanges = {};
      try {
        const parsedPlan = JSON.parse(rawPlan);
        if (!isPlainRecordObject(parsedPlan)) {
          throw new Error("repairPlan must be a plain JSON object.");
        }
        repairPlan = parsedPlan;

        if (typeof rawLegacy === "string" && rawLegacy.trim() !== "") {
          const parsedLegacy = JSON.parse(rawLegacy);
          if (!Array.isArray(parsedLegacy)) {
            throw new Error("legacyKeysToRemove must be a JSON array.");
          }
          legacyKeysToRemove = parsedLegacy;
        }

        if (typeof rawNativeChanges === "string" && rawNativeChanges.trim() !== "") {
          const parsedNative = JSON.parse(rawNativeChanges);
          if (!isPlainRecordObject(parsedNative)) {
            throw new Error("nativeChanges must be a plain JSON object.");
          }
          nativeChanges = parsedNative;
        }
      } catch (jsonErr) {
        const parseErrMsg = `Invalid executeRepairPlan JSON payload: ${jsonErr.message}`;
        return Response.json({
          intent: "executeRepairPlan",
          pieceId,
          success: false,
          status: "REPAIR_FAILED",
          message: parseErrMsg,
          error: parseErrMsg,
          errors: [{ message: parseErrMsg }],
          readBackVerified: true
        });
      }

      let explicitReferenceReplacements = {};
      let explicitReferenceReplacementsParseError = null;
      if (
        typeof rawExplicitReferenceReplacements === "string" &&
        rawExplicitReferenceReplacements.trim() !== ""
      ) {
        try {
          const parsedExplicitReplacements = JSON.parse(rawExplicitReferenceReplacements);
          if (isPlainRecordObject(parsedExplicitReplacements)) {
            explicitReferenceReplacements = parsedExplicitReplacements;
          } else {
            explicitReferenceReplacementsParseError =
              "explicitReferenceReplacements payload must be a plain JSON object.";
          }
        } catch (repParseErr) {
          explicitReferenceReplacementsParseError =
            `Malformed explicitReferenceReplacements JSON: ${repParseErr.message}`;
        }
      }

      const collectedSubmission = collectSubmittedRepairDestinations({
        repairPlan,
        nativeChanges,
        legacyKeysToRemove
      });

      const isTestContextActive = earlyContextParse.isTestContextActive;
      const executionMode = earlyContextParse.executionMode;
      const isNoWritePreflight =
        executionMode === BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT;

      // ── STAGE A: STATIC PRE-LOOKUP CLONE TEST FENCE CHECK (ZERO STORE QUERIES ON WRONG TARGETS) ──
      if (isTestContextActive) {
        const preLookupFence = evaluateBoundedCloneTestFence({
          rawTestExecutionContext,
          rawExecutionMode,
          intent: "executeRepairPlan",
          isBenchV2OptIn,
          targetOwnerType,
          rawPieceId: pieceId,
          repairPlan,
          nativeChanges,
          legacyKeysToRemove,
          rawApprovalPreconditions,
          requireLiveServerProductRead: false,
          serverVerifiedCloneMediaIsolation: false
        });

        if (!preLookupFence.allowed) {
          const blockedFieldsFromFence = {};
          for (let i = 0; i < collectedSubmission.submittedDestinations.length; i += 1) {
            blockedFieldsFromFence[collectedSubmission.submittedDestinations[i]] =
              preLookupFence.reason;
          }
          for (
            let i = 0;
            i < collectedSubmission.normalizedDeleteDestinations.length;
            i += 1
          ) {
            const delDest = collectedSubmission.normalizedDeleteDestinations[i];
            if (!blockedFieldsFromFence[delDest]) {
              blockedFieldsFromFence[delDest] = preLookupFence.reason;
            }
          }

          const telemetryProductGid = resolveTelemetryReceiptProductGid({
            pieceId,
            isTestContextActive: true
          });
          const receiptSummary = buildRepairOutcomeReceiptSummary({
            productId: isExactProductGid(pieceId) ? pieceId : null,
            variantTargetId: callerVariantTargetId,
            executionMode,
            isTestContextActive: true,
            fenceEvaluation: preLookupFence,
            submittedDestinations: collectedSubmission.submittedDestinations,
            submittedValuesByDestination: collectedSubmission.submittedValuesByDestination,
            blockedFields: blockedFieldsFromFence,
            readBackVerified: true
          });
          const telemetryReceiptMeta = publishRepairReceiptToTelemetrySafe({
            authenticatedShop,
            telemetryProductGid,
            submissionId: callerSubmissionId,
            receiptSummary
          });

          return Response.json({
            intent: "executeRepairPlan",
            pieceId,
            success: false,
            status: "FENCE_REJECTED",
            code: preLookupFence.code,
            message: preLookupFence.reason,
            fieldsUpdated: 0,
            legacyKeysRemoved: 0,
            repairPlan,
            proposedChanges: {},
            conflicts: {},
            blockedFields: blockedFieldsFromFence,
            skippedKeys: [],
            unsupportedKeys: [],
            unchanged: [],
            attemptedDestinations: [],
            verifiedDestinations: [],
            unresolvedChanges: {},
            errors: preLookupFence.violations.map((v) => ({
              code: v.code,
              message: v.message
            })),
            missingFields: [],
            unknownFields: [],
            readBackVerified: true,
            fenceEvaluation: preLookupFence,
            outcomeReceipt: receiptSummary,
            telemetryReceiptMeta
          });
        }
      }

      const productGid = pieceId.startsWith("gid://")
        ? pieceId
        : `gid://shopify/Product/${pieceId.split("/").pop()}`;

      let lookupData = null;
      let productLookupComplete = false;
      try {
        const lookupResponse = await admin.graphql(`
          query getProductAndMetafields($id: ID!) {
            product(id: $id) { 
              id
              title 
              status
              handle
              templateSuffix
              updatedAt
              descriptionHtml 
              seo { title description }
              category { id fullName }
              variants(first: 2) {
                pageInfo { hasNextPage }
                edges {
                  node {
                    id
                    price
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
                pageInfo { hasNextPage endCursor }
                edges {
                  node {
                    ... on MediaImage { id alt }
                  }
                }
              }
              metafields(first: 250) {
                pageInfo { hasNextPage endCursor }
                edges { node { namespace key value type id } }
              } 
            }
          }
        `, { variables: { id: productGid } });
        lookupData = await lookupResponse.json();
        if (
          !lookupData?.errors?.length &&
          lookupData?.data?.product &&
          lookupData.data.product.id === productGid
        ) {
          productLookupComplete = true;
        }
      } catch (lookupErr) {
        productLookupComplete = false;
      }

      const productNode = lookupData?.data?.product || null;
      const resolvedServerProductId =
        productLookupComplete && productNode?.id === productGid ? productNode.id : null;
      const liveProductStatus =
        productLookupComplete && typeof productNode?.status === "string"
          ? productNode.status
          : null;
      const productCategory = productNode?.category
        ? { id: productNode.category.id || null, fullName: productNode.category.fullName || null }
        : null;

      // Server-side clone policy-held exception context: active ONLY when the live
      // server-verified product GID is exact `gid://shopify/Product/15455045550331`
      // AND parsed `testExecutionContext.context.allowClonePolicyHeldFields === true`
      // AND `isBenchV2OptIn === true`. Client flags alone never authorize policy exceptions.
      const serverClonePolicyContext =
        isBenchV2OptIn &&
        earlyContextParse.isTestContextActive &&
        earlyContextParse.contextValid &&
        earlyContextParse.context?.allowClonePolicyHeldFields === true &&
        resolvedServerProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
          ? buildContractPolicyContext(
              BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
              null,
              true
            )
          : null;

      const mediaConn = productNode?.media;
      const mediaPaginationComplete = Boolean(
        productLookupComplete &&
          mediaConn &&
          Array.isArray(mediaConn.edges) &&
          typeof mediaConn.pageInfo?.hasNextPage === "boolean" &&
          mediaConn.pageInfo.hasNextPage === false
      );
      const mediaEdges = Array.isArray(mediaConn?.edges) ? mediaConn.edges : [];

      const hasMediaAltSubmitted = collectedSubmission.mediaAltDestinations.length > 0;
      const cloneMediaIsolationCheck =
        hasMediaAltSubmitted && resolvedServerProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
          ? await evaluateServerVerifiedCloneMediaIsolation({
              admin,
              cloneProductId: resolvedServerProductId,
              cloneMediaComplete: mediaPaginationComplete,
              cloneMediaEdges: mediaEdges,
              sourceProductId: BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID
            })
          : Object.freeze({
              verified: false,
              reason:
                "Server-side clone/source MediaImage isolation is not verified."
            });

      // ── STAGE B: AUTHORITATIVE LIVE CLONE FENCE CHECK (VERIFIES LIVE SERVER ID & DRAFT STATUS) ──
      const liveFenceEvaluation = evaluateBoundedCloneTestFence({
        rawTestExecutionContext,
        rawExecutionMode,
        intent: "executeRepairPlan",
        isBenchV2OptIn,
        targetOwnerType,
        rawPieceId: pieceId,
        resolvedProductGid: productGid,
        productLookupComplete,
        resolvedServerProductId,
        liveProductStatus,
        repairPlan,
        nativeChanges,
        legacyKeysToRemove,
        rawApprovalPreconditions,
        requireLiveServerProductRead: true,
        serverVerifiedCloneMediaIsolation: cloneMediaIsolationCheck.verified === true
      });

      if (!liveFenceEvaluation.allowed) {
        const blockedFieldsFromLiveFence = {};
        for (let i = 0; i < collectedSubmission.submittedDestinations.length; i += 1) {
          blockedFieldsFromLiveFence[collectedSubmission.submittedDestinations[i]] =
            liveFenceEvaluation.reason;
        }
        for (
          let i = 0;
          i < collectedSubmission.normalizedDeleteDestinations.length;
          i += 1
        ) {
          const delDest = collectedSubmission.normalizedDeleteDestinations[i];
          if (!blockedFieldsFromLiveFence[delDest]) {
            blockedFieldsFromLiveFence[delDest] = liveFenceEvaluation.reason;
          }
        }

        const telemetryProductGid = resolveTelemetryReceiptProductGid({
          resolvedServerProductId,
          productGid,
          pieceId,
          isTestContextActive
        });
        const receiptSummary = buildRepairOutcomeReceiptSummary({
          productId: resolvedServerProductId || (isExactProductGid(productGid) ? productGid : null),
          variantTargetId: callerVariantTargetId,
          executionMode,
          isTestContextActive,
          fenceEvaluation: liveFenceEvaluation,
          submittedDestinations: collectedSubmission.submittedDestinations,
          submittedValuesByDestination: collectedSubmission.submittedValuesByDestination,
          blockedFields: blockedFieldsFromLiveFence,
          readBackVerified: true
        });
        const telemetryReceiptMeta = publishRepairReceiptToTelemetrySafe({
          authenticatedShop,
          telemetryProductGid,
          productTitle: typeof productNode?.title === "string" ? productNode.title : null,
          submissionId: callerSubmissionId,
          receiptSummary
        });

        return Response.json({
          intent: "executeRepairPlan",
          pieceId,
          success: false,
          status: liveFenceEvaluation.status || "FENCE_REJECTED",
          code: liveFenceEvaluation.code,
          message: liveFenceEvaluation.reason,
          fieldsUpdated: 0,
          legacyKeysRemoved: 0,
          repairPlan,
          proposedChanges: {},
          conflicts: {},
          blockedFields: blockedFieldsFromLiveFence,
          skippedKeys: [],
          unsupportedKeys: [],
          unchanged: [],
          attemptedDestinations: [],
          verifiedDestinations: [],
          unresolvedChanges: {},
          errors: liveFenceEvaluation.violations.map((v) => ({
            code: v.code,
            message: v.message
          })),
          missingFields: [],
          unknownFields: [],
          readBackVerified: true,
          fenceEvaluation: liveFenceEvaluation,
          outcomeReceipt: receiptSummary,
          telemetryReceiptMeta
        });
      }

      const hasNativeTitleBaseline = productLookupComplete && typeof productNode?.title === "string";
      const hasNativeBodyBaseline = productLookupComplete && typeof productNode?.descriptionHtml === "string";
      const hasNativeSeoObject =
        productLookupComplete &&
        productNode?.seo !== null &&
        productNode?.seo !== undefined &&
        typeof productNode.seo === "object" &&
        !Array.isArray(productNode.seo);
      const hasNativeSeoTitleBaseline =
        hasNativeSeoObject &&
        Object.prototype.hasOwnProperty.call(productNode.seo, "title") &&
        (typeof productNode.seo.title === "string" || productNode.seo.title === null);
      const hasNativeSeoDescriptionBaseline =
        hasNativeSeoObject &&
        Object.prototype.hasOwnProperty.call(productNode.seo, "description") &&
        (typeof productNode.seo.description === "string" || productNode.seo.description === null);
      const hasMediaBaseline =
        productLookupComplete && Array.isArray(productNode?.media?.edges);

      let currentMetaList = [];
      let hasMetafieldsBaseline = false;
      if (productLookupComplete && Array.isArray(productNode?.metafields?.edges)) {
        const mfPageInfo = productNode.metafields?.pageInfo;
        if (mfPageInfo && mfPageInfo.hasNextPage === true) {
          const mfPaginated = await paginateOwnerMetafieldsConnection({
            admin,
            ownerGid: productGid,
            connectionLabel: "Product metafields",
            initialEdges: productNode.metafields.edges,
            initialPageInfo: mfPageInfo,
            maxPages: 10,
            buildPageQuery: () => `
              query getMoreProductMetafieldsForWriter($id: ID!, $cursor: String!) {
                product(id: $id) {
                  metafields(first: 250, after: $cursor) {
                    pageInfo { hasNextPage endCursor }
                    edges { node { namespace key value type id } }
                  }
                }
              }
            `,
            extractConnection: (json) => json?.data?.product?.metafields
          });
          currentMetaList = mfPaginated.edges;
          hasMetafieldsBaseline = mfPaginated.isComplete === true;
        } else if (!mfPageInfo || mfPageInfo.hasNextPage === false) {
          currentMetaList = productNode.metafields.edges;
          hasMetafieldsBaseline = true;
        }
      }

      const rawNativeSeoTitle = hasNativeSeoTitleBaseline ? productNode.seo.title : undefined;
      const rawNativeSeoDescription = hasNativeSeoDescriptionBaseline
        ? productNode.seo.description
        : undefined;
      const currentNativeTitle = hasNativeTitleBaseline ? productNode.title : undefined;
      const currentNativeBodyHtml = hasNativeBodyBaseline ? productNode.descriptionHtml : undefined;
      const currentNativeSeoTitle = hasNativeSeoTitleBaseline ? (productNode.seo.title ?? "") : undefined;
      const currentNativeSeoDescription = hasNativeSeoDescriptionBaseline ? (productNode.seo.description ?? "") : undefined;

      const currentMetafields = {};
      const currentMetafieldsTypes = {};
      currentMetaList.forEach(e => {
        if (!e?.node?.namespace || !e?.node?.key) return;
        const fullKey = `${e.node.namespace}.${e.node.key}`;
        currentMetafields[fullKey] = e.node.value;
        currentMetafieldsTypes[fullKey] = e.node.type;
      });

      const variantsConn = productNode?.variants;
      const variantsEnumerationComplete = Boolean(
        productLookupComplete &&
        variantsConn &&
        Array.isArray(variantsConn.edges) &&
        typeof variantsConn.pageInfo?.hasNextPage === "boolean" &&
        variantsConn.pageInfo.hasNextPage === false
      );
      const variantCount =
        productLookupComplete && Array.isArray(variantsConn?.edges)
          ? variantsConn.edges.length
          : null;
      const candidateSingleVariantGid =
        variantsEnumerationComplete && variantsConn.edges.length === 1
          ? String(variantsConn.edges[0]?.node?.id || "").trim()
          : null;
      const hasVerifiedSingleVariantGid = Boolean(
        candidateSingleVariantGid && isExactProductVariantGid(candidateSingleVariantGid)
      );
      const verifiedSingleVariantGid = hasVerifiedSingleVariantGid
        ? candidateSingleVariantGid
        : null;
      const singleVariantNode =
        variantsEnumerationComplete && variantCount === 1
          ? variantsConn.edges[0]?.node || null
          : null;
      const rawPrimaryVariantPrice =
        singleVariantNode && typeof singleVariantNode.price === "string"
          ? singleVariantNode.price
          : undefined;
      const hasPrimaryVariantInventoryItemBaseline = Boolean(
        singleVariantNode &&
          singleVariantNode.inventoryItem &&
          typeof singleVariantNode.inventoryItem === "object" &&
          singleVariantNode.inventoryItem.measurement &&
          typeof singleVariantNode.inventoryItem.measurement === "object" &&
          Object.prototype.hasOwnProperty.call(
            singleVariantNode.inventoryItem.measurement,
            "weight"
          )
      );
      const rawPrimaryVariantWeight = hasPrimaryVariantInventoryItemBaseline
        ? singleVariantNode.inventoryItem.measurement.weight
        : undefined;
      const rawPrimaryVariantShippingWeight =
        rawPrimaryVariantWeight &&
        typeof rawPrimaryVariantWeight === "object" &&
        typeof rawPrimaryVariantWeight.value === "number" &&
        typeof rawPrimaryVariantWeight.unit === "string"
          ? {
              value: rawPrimaryVariantWeight.value,
              unit: rawPrimaryVariantWeight.unit
            }
          : rawPrimaryVariantWeight === null
            ? null
            : undefined;

      let variantTargetStatus = "unknown";
      if (!productLookupComplete || !variantsConn || typeof variantsConn.pageInfo?.hasNextPage !== "boolean") {
        variantTargetStatus = "variants_read_incomplete";
      } else if (variantsConn.pageInfo.hasNextPage === true || (variantCount !== null && variantCount > 1)) {
        variantTargetStatus = "multiple_variants_ambiguous";
      } else if (variantCount === 0) {
        variantTargetStatus = "zero_variants";
      } else if (hasVerifiedSingleVariantGid) {
        variantTargetStatus = "single_variant_verified";
      } else {
        variantTargetStatus = "invalid_or_missing_variant_gid";
      }

      const defReadResult = await fetchProductMetafieldDefinitionsWithConstraints(admin);
      const defs = defReadResult.defs;
      const defsReadComplete = defReadResult.defsReadComplete;
      const defConstraintErrorsByDestination = {
        ...(defReadResult.constraintErrorsByDestination || {})
      };

      const hasBenchV2VariantEntryInPlan = Boolean(
        isBenchV2OptIn &&
        collectedSubmission.submittedDestinations.some((destK) =>
          BENCH_V2_OPT_IN_VARIANT_DESTINATIONS.has(destK)
        )
      );

      let currentVariantMetafields = null;
      let currentVariantMetafieldTypes = null;
      let currentVariantMetafieldIds = null;
      let variantMetafieldsReadComplete = false;
      let variantMetafieldsReadError = null;
      let variantDefs = {};
      let variantDefsReadComplete = false;
      let variantDefReadErrors = [];
      let variantConstraintErrorsByDestination = {};

      if (hasBenchV2VariantEntryInPlan) {
        const varDefResult = await fetchVariantMetafieldDefinitionsWithConstraints(admin);
        variantDefs = varDefResult.defs || {};
        variantDefsReadComplete = varDefResult.defsReadComplete === true;
        variantDefReadErrors = Array.isArray(varDefResult.errors) ? varDefResult.errors : [];
        variantConstraintErrorsByDestination = {
          ...(varDefResult.constraintErrorsByDestination || {})
        };

        if (
          variantTargetStatus === "single_variant_verified" &&
          verifiedSingleVariantGid &&
          callerVariantTargetId &&
          callerVariantTargetId === verifiedSingleVariantGid
        ) {
          const varMfResult = await fetchSingleVariantMetafieldsForWriter(
            admin,
            productGid,
            verifiedSingleVariantGid
          );
          currentVariantMetafields = varMfResult.metafields;
          currentVariantMetafieldTypes = varMfResult.metafieldTypes;
          currentVariantMetafieldIds = varMfResult.metafieldIds;
          variantMetafieldsReadComplete = varMfResult.isComplete === true;
          variantMetafieldsReadError = varMfResult.error || null;
        }
      }

      // Precompute category eligibility for submitted `shopify.*` and constrained `custom.*`
      // destinations so both `validateServerApprovalPreconditions` and the staging loop share
      // identical authoritative eligibility evaluations.
      const categoryEligibilityByDestination = {};
      for (let i = 0; i < collectedSubmission.submittedDestinations.length; i += 1) {
        const destKey = collectedSubmission.submittedDestinations[i];
        const defForDest = defs?.[destKey] || null;
        const hasConstraintsOnDef = Boolean(
          defForDest?.constraints &&
            (defForDest.constraints.hasConstraints ||
              defForDest.constraints.key ||
              (Array.isArray(defForDest.constraints.values) &&
                defForDest.constraints.values.length > 0) ||
              defForDest.constraints.isComplete !== true ||
              defForDest.constraints.error)
        );
        if (destKey.startsWith("shopify.") || hasConstraintsOnDef) {
          let elig = evaluateStandardizedCategoryEligibility({
            productId: resolvedServerProductId,
            destination: destKey,
            liveDef: defForDest,
            defsReadComplete,
            productCategory,
            productCategoryReadComplete: productLookupComplete
          });
          if (
            elig.status === "incomplete_constraints" &&
            !defForDest?.constraints?.error &&
            defForDest?.constraints?.continuation?.stopReason === "max_pages_reached"
          ) {
            elig = await continueProductDefinitionCategoryConstraintMatch({
              admin,
              productId: resolvedServerProductId,
              destination: destKey,
              liveDef: defForDest,
              defsReadComplete,
              productCategory,
              productCategoryReadComplete: productLookupComplete
            });
          }
          categoryEligibilityByDestination[destKey] = elig;
          if (defForDest?.constraints?.error) {
            defConstraintErrorsByDestination[destKey] = defForDest.constraints.error;
          } else if (
            (!elig.isComplete || !elig.isEligible) &&
            !defConstraintErrorsByDestination[destKey]
          ) {
            defConstraintErrorsByDestination[destKey] = elig.reason;
          }
        }
      }

      const allTrackedDestinationsForReceipt = Array.from(
        new Set([
          ...collectedSubmission.submittedDestinations,
          ...collectedSubmission.normalizedDeleteDestinations
        ])
      );

      const beforeValuesByDestination = buildBeforeValuesByDestinationSnapshot({
        trackedDestinations: allTrackedDestinationsForReceipt,
        hasNativeTitleBaseline,
        currentNativeTitle,
        hasNativeBodyBaseline,
        currentNativeBodyHtml,
        hasNativeSeoTitleBaseline,
        rawNativeSeoTitle,
        hasNativeSeoDescriptionBaseline,
        rawNativeSeoDescription,
        variantsEnumerationComplete,
        variantCount,
        rawPrimaryVariantPrice,
        hasPrimaryVariantInventoryItemBaseline,
        rawPrimaryVariantShippingWeight,
        hasMetafieldsBaseline,
        currentMetafields,
        variantMetafieldsReadComplete,
        currentVariantMetafields,
        mediaEdges,
        hasMediaBaseline,
        mediaPaginationComplete
      });

      const activeCategoryBypassDestinations = Object.keys(
        categoryEligibilityByDestination
      ).filter(
        (dKey) =>
          categoryEligibilityByDestination[dKey]?.status ===
            "category_mismatch_test_bypass" ||
          categoryEligibilityByDestination[dKey]?.categoryMismatchTestBypass === true
      );

      // ── STAGE C: CALLER-SAFE SERVER APPROVAL-PRECONDITION VERIFICATION BEFORE STAGING ──
      const serverBaselineSnapshotForPreconditions =
        buildServerBaselineSnapshotForPreconditions({
          productId: resolvedServerProductId || productGid,
          productLookupComplete,
          hasNativeTitleBaseline,
          rawNativeTitle: currentNativeTitle,
          hasNativeBodyBaseline,
          rawNativeDescriptionHtml: currentNativeBodyHtml,
          hasNativeSeoTitleBaseline,
          rawNativeSeoTitle,
          hasNativeSeoDescriptionBaseline,
          rawNativeSeoDescription,
          productCategory,
          productCategoryReadComplete: productLookupComplete,
          hasMetafieldsBaseline,
          currentMetafields,
          currentMetafieldTypes: currentMetafieldsTypes,
          defsReadComplete,
          defs,
          defReadErrors: defReadResult.errors || [],
          defConstraintErrorsByDestination,
          categoryEligibilityByDestination,
          variantsEnumerationComplete,
          variantCount,
          variantTargetStatus,
          verifiedSingleVariantGid,
          rawPrimaryVariantPrice,
          hasPrimaryVariantInventoryItemBaseline,
          rawPrimaryVariantShippingWeight,
          mediaEnumerationComplete: hasMediaBaseline ? mediaPaginationComplete : undefined,
          mediaEdges: hasMediaBaseline ? mediaEdges : undefined,
          variantMetafieldsReadComplete,
          variantMetafieldsReadError,
          currentVariantMetafields,
          currentVariantMetafieldTypes,
          variantDefsReadComplete,
          variantDefs,
          variantDefReadErrors,
          variantConstraintErrorsByDestination
        });

      const preconditionEvaluation = validateServerApprovalPreconditions({
        isBenchV2OptIn,
        requirePreconditions: Boolean(liveFenceEvaluation.requireApprovalPreconditions),
        productId: resolvedServerProductId || productGid,
        submittedValuesByDestination: collectedSubmission.submittedValuesByDestination,
        rawApprovalPreconditions,
        serverBaselineSnapshot: productLookupComplete
          ? serverBaselineSnapshotForPreconditions
          : null,
        policyContext: serverClonePolicyContext
      });

      if (preconditionEvaluation.enforced && !preconditionEvaluation.ok) {
        const precondBlockedFields = { ...preconditionEvaluation.blockedByDestination };
        const telemetryProductGid = resolveTelemetryReceiptProductGid({
          resolvedServerProductId,
          productGid,
          pieceId,
          isTestContextActive
        });
        const receiptSummary = buildRepairOutcomeReceiptSummary({
          productId: resolvedServerProductId || productGid,
          variantTargetId: callerVariantTargetId || verifiedSingleVariantGid,
          executionMode,
          isTestContextActive,
          fenceEvaluation: liveFenceEvaluation,
          preconditionEvaluation,
          submittedDestinations: collectedSubmission.submittedDestinations,
          beforeValuesByDestination,
          submittedValuesByDestination: collectedSubmission.submittedValuesByDestination,
          blockedFields: precondBlockedFields,
          readBackVerified: true,
          categoryBypassDestinations: activeCategoryBypassDestinations
        });
        const telemetryReceiptMeta = publishRepairReceiptToTelemetrySafe({
          authenticatedShop,
          telemetryProductGid,
          productTitle: hasNativeTitleBaseline ? currentNativeTitle : null,
          submissionId: callerSubmissionId,
          receiptSummary
        });

        return Response.json({
          intent: "executeRepairPlan",
          pieceId,
          success: false,
          status: "PRECONDITION_BLOCKED",
          code: preconditionEvaluation.globalErrorCode,
          message:
            preconditionEvaluation.globalErrorMessage ||
            "No changes executed: server approval-precondition verification failed.",
          fieldsUpdated: 0,
          legacyKeysRemoved: 0,
          currentMetafields,
          currentMetafieldTypes: currentMetafieldsTypes,
          metafieldsReadComplete: hasMetafieldsBaseline,
          primaryVariantId: verifiedSingleVariantGid,
          variantCount,
          variantTargetStatus,
          currentVariantMetafields,
          currentVariantMetafieldTypes,
          currentVariantMetafieldIds,
          variantMetafieldsReadComplete,
          variantMetafieldsReadError,
          repairPlan,
          proposedChanges: {},
          conflicts: {},
          blockedFields: precondBlockedFields,
          skippedKeys: [],
          unsupportedKeys: [],
          unchanged: [],
          attemptedDestinations: [],
          verifiedDestinations: [],
          unresolvedChanges: {},
          errors: Object.entries(precondBlockedFields).map(([dest, msg]) => ({
            destination: dest,
            message: msg
          })),
          missingFields: [],
          unknownFields: [],
          readBackVerified: true,
          variantTarget: callerVariantTargetId || verifiedSingleVariantGid || null,
          fenceEvaluation: liveFenceEvaluation,
          preconditionEvaluation,
          outcomeReceipt: receiptSummary,
          telemetryReceiptMeta
        });
      }

      // ── STAGE D: GENUINE NO-WRITE PREFLIGHT (RETURNS BEFORE ANY MUTATION STAGING OR EXECUTION) ──
      if (isNoWritePreflight) {
        const preflightBlockedFields = {};
        const preflightUnsupportedKeys = [];
        const preflightUnchanged = [];
        const preflightSkippedKeys = [];
        const preflightValidDestinations = [];
        const moPreflightCache = new Map();

        for (const [conflictDest, conflictMsg] of Object.entries(
          collectedSubmission.conflictingNativeEntries
        )) {
          preflightBlockedFields[conflictDest] = conflictMsg;
        }

        if (collectedSubmission.unsupportedNativeChangeKeys.length > 0) {
          for (
            let i = 0;
            i < collectedSubmission.unsupportedNativeChangeKeys.length;
            i += 1
          ) {
            preflightUnsupportedKeys.push(
              collectedSubmission.unsupportedNativeChangeKeys[i]
            );
          }
        }

        for (let i = 0; i < collectedSubmission.submittedDestinations.length; i += 1) {
          const destKey = collectedSubmission.submittedDestinations[i];
          if (Object.prototype.hasOwnProperty.call(preflightBlockedFields, destKey)) {
            continue;
          }
          const rawVal = collectedSubmission.submittedValuesByDestination[destKey];

          if (destKey === "native_title") {
            const titleStr = String(rawVal ?? "").trim();
            if (!hasNativeTitleBaseline) {
              preflightBlockedFields["native_title"] =
                "Native product title baseline could not be loaded from Shopify; reload product data before saving.";
            } else if (titleStr === "") {
              preflightBlockedFields["native_title"] =
                "Native product title cannot be empty.";
            } else if (isBenchV2OptIn && (typeof rawVal !== "string" || titleStr !== rawVal)) {
              preflightBlockedFields["native_title"] =
                "Proposal for native_title contains leading or trailing whitespace that would alter the exact approved value.";
            } else if (titleStr.length > 255) {
              preflightBlockedFields["native_title"] =
                "Native product title exceeds 255 characters limit.";
            } else if (titleStr === currentNativeTitle) {
              preflightUnchanged.push("native_title");
            } else {
              preflightValidDestinations.push("native_title");
            }
            continue;
          }

          if (destKey === "native_description") {
            const rawDescStr = String(rawVal ?? "").trim();
            const sanitizedDescStr = sanitizeDescription(rawDescStr);
            if (!hasNativeBodyBaseline) {
              preflightBlockedFields["native_description"] =
                "Native product description baseline could not be loaded from Shopify; reload product data before saving.";
            } else if (rawDescStr === "") {
              preflightBlockedFields["native_description"] =
                "Native product description cannot be empty.";
            } else if (isBenchV2OptIn && (typeof rawVal !== "string" || rawDescStr !== rawVal)) {
              preflightBlockedFields["native_description"] =
                "Proposal for native_description contains leading or trailing whitespace that would alter the exact approved value.";
            } else if (sanitizedDescStr !== rawDescStr) {
              preflightBlockedFields["native_description"] =
                "Native product description contains disallowed anchor links that alter approved content; remove disallowed links and re-approve before saving.";
            } else if (sanitizedDescStr.length > 10000) {
              preflightBlockedFields["native_description"] =
                "Native product description exceeds 10,000 characters limit.";
            } else if (sanitizedDescStr === currentNativeBodyHtml) {
              preflightUnchanged.push("native_description");
            } else {
              preflightValidDestinations.push("native_description");
            }
            continue;
          }

          if (destKey === "native_seo_title") {
            const rawSeoTitleStr = String(rawVal ?? "").trim();
            const normalizedSeoTitleStr = normalizeMetafieldValue(
              "seo_title",
              rawSeoTitleStr
            ).trim();
            if (!hasNativeSeoTitleBaseline) {
              preflightBlockedFields["native_seo_title"] =
                "Native SEO title baseline could not be loaded from Shopify; reload product data before saving.";
            } else if (normalizedSeoTitleStr === "") {
              preflightBlockedFields["native_seo_title"] =
                "Native SEO title cannot be empty.";
            } else if (
              normalizedSeoTitleStr !== rawSeoTitleStr ||
              (isBenchV2OptIn && (typeof rawVal !== "string" || normalizedSeoTitleStr !== rawVal))
            ) {
              preflightBlockedFields["native_seo_title"] =
                "Native SEO title contains leading/trailing whitespace or warning prefixes that alter approved content.";
            } else if (normalizedSeoTitleStr.length > 70) {
              preflightBlockedFields["native_seo_title"] =
                "Native SEO title exceeds 70 characters limit.";
            } else if (normalizedSeoTitleStr === currentNativeSeoTitle) {
              preflightUnchanged.push("native_seo_title");
            } else {
              preflightValidDestinations.push("native_seo_title");
            }
            continue;
          }

          if (destKey === "native_seo_description") {
            const seoDescStr = String(rawVal ?? "").trim();
            if (!hasNativeSeoDescriptionBaseline) {
              preflightBlockedFields["native_seo_description"] =
                "Native SEO description baseline could not be loaded from Shopify; reload product data before saving.";
            } else if (seoDescStr === "") {
              preflightBlockedFields["native_seo_description"] =
                "Native SEO description cannot be empty.";
            } else if (isBenchV2OptIn && (typeof rawVal !== "string" || seoDescStr !== rawVal)) {
              preflightBlockedFields["native_seo_description"] =
                "Proposal for native_seo_description contains leading or trailing whitespace that would alter the exact approved value.";
            } else if (seoDescStr.length > 160) {
              preflightBlockedFields["native_seo_description"] =
                "SEO description exceeds 160 characters limit.";
            } else if (seoDescStr === currentNativeSeoDescription) {
              preflightUnchanged.push("native_seo_description");
            } else {
              preflightValidDestinations.push("native_seo_description");
            }
            continue;
          }

          if (destKey === "native_price") {
            if (!isBenchV2OptIn) {
              preflightUnsupportedKeys.push(destKey);
              continue;
            }
            if (typeof rawVal !== "string" || rawVal.trim() === "" || rawVal.trim() !== rawVal) {
              preflightBlockedFields["native_price"] =
                "Proposal for native_price must be an exact non-empty untrimmed USD two-decimal string.";
            } else if (!CANONICAL_USD_TWO_DECIMAL_MONEY_REGEX.test(rawVal)) {
              preflightBlockedFields["native_price"] =
                `Malformed price for native_price (received "${rawVal}").`;
            } else if (!callerVariantTargetId || !isExactProductVariantGid(callerVariantTargetId)) {
              preflightBlockedFields["native_price"] =
                "Missing or invalid caller variantTargetId for native_price.";
            } else if (
              variantTargetStatus !== "single_variant_verified" ||
              !verifiedSingleVariantGid ||
              callerVariantTargetId !== verifiedSingleVariantGid ||
              typeof rawPrimaryVariantPrice !== "string"
            ) {
              preflightBlockedFields["native_price"] =
                "Single-variant price target or baseline is not verified on Shopify.";
            } else if (
              parsePriceToCentsBigInt(rawVal) ===
              parsePriceToCentsBigInt(rawPrimaryVariantPrice.trim())
            ) {
              preflightUnchanged.push("native_price");
            } else {
              preflightValidDestinations.push("native_price");
            }
            continue;
          }

          if (destKey === "native_shipping_weight") {
            if (!serverClonePolicyContext) {
              preflightBlockedFields["native_shipping_weight"] =
                "Shipping weight changes are task-restricted read-only unless authorized on Stage Test clone with allowClonePolicyHeldFields === true.";
              continue;
            }
            const shipObs = buildBaselineObservation(
              serverBaselineSnapshotForPreconditions,
              "native_shipping_weight",
              serverClonePolicyContext
            );
            if (!shipObs.evidenceAvailable) {
              preflightBlockedFields["native_shipping_weight"] =
                shipObs.destinationDefError ||
                `Single-variant shipping weight baseline is unavailable or incomplete (${shipObs.presence}).`;
              continue;
            }
            if (!callerVariantTargetId || !isExactProductVariantGid(callerVariantTargetId)) {
              preflightBlockedFields["native_shipping_weight"] =
                "Missing or invalid caller variantTargetId for native_shipping_weight.";
              continue;
            }
            if (
              shipObs.variantTargetStatus !== "single_variant_verified" ||
              !verifiedSingleVariantGid ||
              shipObs.variantId !== verifiedSingleVariantGid ||
              callerVariantTargetId !== verifiedSingleVariantGid
            ) {
              preflightBlockedFields["native_shipping_weight"] =
                "Single-variant / inventory ownership is not verified for native_shipping_weight.";
              continue;
            }
            if (typeof rawVal !== "string" || !CANONICAL_DECIMAL_NUMBER_REGEX.test(rawVal)) {
              preflightBlockedFields["native_shipping_weight"] =
                `Proposal for native_shipping_weight must be a canonical non-negative OUNCES decimal string (received "${String(rawVal ?? "")}").`;
              continue;
            }
            const weightSer = serializeVerifiedInventoryShippingWeightOunces({
              value: Number(rawVal),
              unit: "OUNCES"
            });
            if (!weightSer.valid || weightSer.canonicalOuncesString !== rawVal) {
              preflightBlockedFields["native_shipping_weight"] =
                weightSer.error ||
                `Proposal for native_shipping_weight ("${rawVal}") is not in canonical OUNCES decimal form.`;
              continue;
            }
            if (
              shipObs.presence === "present" &&
              shipObs.shippingWeightUnit === "OUNCES" &&
              shipObs.rawValue === rawVal
            ) {
              preflightUnchanged.push("native_shipping_weight");
            } else {
              preflightValidDestinations.push("native_shipping_weight");
            }
            continue;
          }

          if (destKey === "native_image_alt" || destKey.startsWith("native_image_alts_")) {
            if (!serverClonePolicyContext || destKey !== "native_image_alt") {
              preflightBlockedFields[destKey] =
                destKey !== "native_image_alt"
                  ? `Direct per-image destination "${destKey}" is not supported; use canonical collection destination "native_image_alt".`
                  : "Media alt collection is read-only unless authorized on Stage Test clone with allowClonePolicyHeldFields === true.";
              continue;
            }
            const mediaObs = buildBaselineObservation(
              serverBaselineSnapshotForPreconditions,
              "native_image_alt",
              serverClonePolicyContext
            );
            if (!mediaObs.evidenceAvailable || mediaObs.mediaReadCompleteState !== "complete") {
              preflightBlockedFields["native_image_alt"] =
                mediaObs.destinationDefError ||
                "Complete per-photo MediaImage baseline is required before validating native_image_alt.";
              continue;
            }
            if (typeof rawVal !== "string") {
              preflightBlockedFields["native_image_alt"] =
                "Proposal for native_image_alt must be a canonical JSON string.";
              continue;
            }
            const mediaVal = inspectAndValidateProposedMediaAltCollectionJson(
              rawVal,
              mediaObs
            );
            if (!mediaVal.valid) {
              preflightBlockedFields["native_image_alt"] = mediaVal.reason;
              continue;
            }
            if (mediaVal.isUnchangedFromStored) {
              preflightUnchanged.push("native_image_alt");
            } else {
              preflightValidDestinations.push("native_image_alt");
            }
            continue;
          }

          if (BENCH_V2_OPT_IN_VARIANT_DESTINATIONS.has(destKey)) {
            const parts = destKey.split(".");
            const scratchSet = [];
            const scratchProposed = {};
            const scratchAttempted = [];
            evaluateBenchV2VariantDestinationWrite({
              isBenchV2OptIn,
              fullKey: destKey,
              ns: parts[0],
              key: parts.slice(1).join("."),
              canonicalDestinationKey: destKey,
              val: rawVal,
              productGid,
              callerVariantTargetId,
              productLookupComplete,
              variantTargetStatus,
              verifiedSingleVariantGid,
              variantMetafieldsReadComplete,
              currentVariantMetafields,
              variantMetafieldsReadError,
              variantDefsReadComplete,
              variantDefReadErrors,
              variantDefs,
              currentVariantMetafieldTypes,
              unsupportedKeys: preflightUnsupportedKeys,
              blockedFields: preflightBlockedFields,
              unchanged: preflightUnchanged,
              setToShopify: scratchSet,
              proposedChanges: scratchProposed,
              attemptedDestinations: scratchAttempted
            });
            if (scratchAttempted.length > 0) {
              preflightValidDestinations.push(destKey);
            }
            continue;
          }

          if (destKey.startsWith("shopify.")) {
            const key = destKey.slice("shopify.".length);
            const def = defs?.[destKey] || null;
            const storedType = currentMetafieldsTypes?.[destKey] || null;
            const catElig = categoryEligibilityByDestination[destKey] || null;
            const currentVal = currentMetafields?.[destKey] ?? null;

            if (
              !isBenchV2OptIn ||
              !BENCH_V2_OPT_IN_SUPPORTED_STANDARDIZED_KEY_SET.has(key) ||
              !BENCH_V2_OPT_IN_STANDARDIZED_DESTINATIONS.has(destKey)
            ) {
              preflightBlockedFields[destKey] =
                `Destination "${destKey}" is not an enabled Bench V2 standardized reference destination.`;
              continue;
            }
            if (!hasMetafieldsBaseline || !defsReadComplete) {
              preflightBlockedFields[destKey] =
                `Baseline or live definitions read did not complete for "${destKey}".`;
              continue;
            }
            if (!def?.type || def.type !== "list.metaobject_reference") {
              preflightBlockedFields[destKey] =
                `Live PRODUCT definition for "${destKey}" is missing or not list.metaobject_reference.`;
              continue;
            }
            if (storedType && storedType !== "list.metaobject_reference") {
              preflightBlockedFields[destKey] =
                `Stored metafield type conflict on "${destKey}" (${storedType}).`;
              continue;
            }
            if (!catElig || !catElig.isComplete || !catElig.isEligible) {
              preflightBlockedFields[destKey] =
                catElig?.reason || `Category constraint check failed on "${destKey}".`;
              continue;
            }
            if (typeof rawVal !== "string") {
              preflightBlockedFields[destKey] =
                `Rejected non-string proposal for "${destKey}".`;
              continue;
            }
            let parsedArr = null;
            try {
              parsedArr = JSON.parse(rawVal);
            } catch {
              parsedArr = null;
            }
            if (
              !Array.isArray(parsedArr) ||
              parsedArr.length === 0 ||
              JSON.stringify(parsedArr) !== rawVal ||
              !parsedArr.every((g) => typeof g === "string" && isExactMetaobjectGid(g))
            ) {
              preflightBlockedFields[destKey] =
                `Destination "${destKey}" requires a canonical non-empty JSON array of exact Metaobject GIDs.`;
              continue;
            }

            const storedCheck = inspectStoredReferenceListRawValue(currentVal);
            if (!storedCheck.valid) {
              preflightBlockedFields[destKey] =
                storedCheck.error || `Stored reference list on "${destKey}" is malformed.`;
              continue;
            }

            const seenGids = new Set(parsedArr);
            if (seenGids.size !== parsedArr.length) {
              preflightBlockedFields[destKey] =
                `Duplicate Metaobject GID in proposal for "${destKey}".`;
              continue;
            }

            const missingSaved = storedCheck.gids.filter((g) => !seenGids.has(g));
            if (missingSaved.length > 0) {
              const repRec = explicitReferenceReplacements?.[destKey];
              const serverObs = buildBaselineObservation(
                serverBaselineSnapshotForPreconditions,
                destKey
              );
              const requiredDefCheck =
                def.restrictedMetaobjectDefinitionId || def.requiredDefinitionId || null;
              const repOk = Boolean(
                !explicitReferenceReplacementsParseError &&
                  repRec &&
                  repRec.allowExplicitReferenceListReplacement === true &&
                  repRec.productId === productGid &&
                  repRec.destinationKey === destKey &&
                  repRec.approvedValue === rawVal &&
                  repRec.restrictedMetaobjectDefinitionId === requiredDefCheck &&
                  repRec.baselineSignature === serverObs.signature
              );
              if (!repOk) {
                preflightBlockedFields[destKey] =
                  `Proposal for "${destKey}" omits existing assigned Metaobject ${missingSaved[0]} without a valid explicit replacement approval.`;
                continue;
              }
            }

            const requiredDefId = def?.requiredDefinitionId;
            if (!requiredDefId) {
              preflightBlockedFields[destKey] =
                `Destination "${destKey}" lacks a required metaobject definition ID restriction.`;
              continue;
            }

            let allMoVerified = true;
            for (const moId of parsedArr) {
              let actualDefId = moPreflightCache.get(moId) || null;
              if (!actualDefId) {
                try {
                  const moRes = await admin.graphql(
                    `
                      query getMetaobject($id: ID!) {
                        metaobject(id: $id) {
                          definition { id }
                        }
                      }
                    `,
                    { variables: { id: moId } }
                  );
                  const moJson = await moRes.json();
                  actualDefId = moJson?.data?.metaobject?.definition?.id || null;
                  if (actualDefId) {
                    moPreflightCache.set(moId, actualDefId);
                  }
                } catch (moErr) {
                  preflightBlockedFields[destKey] =
                    `Validation lookup failed for ${moId}: ${moErr.message}`;
                  allMoVerified = false;
                  break;
                }
              }
              if (!actualDefId || actualDefId !== requiredDefId) {
                preflightBlockedFields[destKey] = !actualDefId
                  ? `Metaobject ${moId} not found or missing definition.`
                  : `Reference ${moId} belongs to def ${actualDefId}, but "${destKey}" requires ${requiredDefId}.`;
                allMoVerified = false;
                break;
              }
            }
            if (!allMoVerified) continue;

            if (currentVal === rawVal) {
              preflightUnchanged.push(destKey);
            } else {
              preflightValidDestinations.push(destKey);
            }
            continue;
          }

          if (isBenchV2OptIn) {
            const customEval = evaluateBenchV2OptInCustomProductWrite({
              fullKey: destKey,
              rawVal,
              productLookupComplete,
              hasMetafieldsBaseline,
              defsReadComplete,
              currentMetafields,
              currentMetafieldsTypes,
              defs,
              defConstraintErrorsByDestination,
              evaluateCategoryEligibility: (liveDefForDest) =>
                categoryEligibilityByDestination[destKey] ||
                evaluateStandardizedCategoryEligibility({
                  productId: resolvedServerProductId,
                  destination: destKey,
                  liveDef: liveDefForDest,
                  defsReadComplete,
                  productCategory,
                  productCategoryReadComplete: productLookupComplete
                }),
              productId: resolvedServerProductId,
              policyContext: serverClonePolicyContext
            });
            if (customEval.outcome === "unsupported") {
              preflightUnsupportedKeys.push(destKey);
            } else if (customEval.outcome === "skipped") {
              preflightSkippedKeys.push(destKey);
            } else if (customEval.outcome === "unchanged") {
              preflightUnchanged.push(destKey);
            } else if (customEval.outcome === "blocked") {
              preflightBlockedFields[destKey] = customEval.reason;
            } else if (customEval.outcome === "stage_write") {
              preflightValidDestinations.push(destKey);
            }
            continue;
          }

          preflightUnsupportedKeys.push(destKey);
        }

        const hasPreflightFailures =
          Object.keys(preflightBlockedFields).length > 0 ||
          preflightUnsupportedKeys.length > 0 ||
          preflightSkippedKeys.length > 0;

        const preflightReceipt = buildRepairOutcomeReceiptSummary({
          productId: resolvedServerProductId || productGid,
          variantTargetId: callerVariantTargetId || verifiedSingleVariantGid,
          executionMode: BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT,
          isTestContextActive,
          fenceEvaluation: liveFenceEvaluation,
          preconditionEvaluation,
          submittedDestinations: collectedSubmission.submittedDestinations,
          beforeValuesByDestination,
          submittedValuesByDestination: collectedSubmission.submittedValuesByDestination,
          unchangedDestinations: preflightUnchanged,
          blockedFields: preflightBlockedFields,
          skippedKeys: preflightSkippedKeys,
          unsupportedKeys: preflightUnsupportedKeys,
          readBackVerified: false,
          categoryBypassDestinations: activeCategoryBypassDestinations
        });

        const telemetryProductGid = resolveTelemetryReceiptProductGid({
          resolvedServerProductId,
          productGid,
          pieceId,
          isTestContextActive
        });
        const telemetryReceiptMeta = publishRepairReceiptToTelemetrySafe({
          authenticatedShop,
          telemetryProductGid,
          productTitle: hasNativeTitleBaseline ? currentNativeTitle : null,
          submissionId: callerSubmissionId,
          receiptSummary: preflightReceipt
        });

        return Response.json({
          intent: "executeRepairPlan",
          pieceId,
          executionMode: BENCH_V2_EXECUTION_MODES.NO_WRITE_PREFLIGHT,
          noWritePreflight: true,
          writesExecuted: false,
          success: !hasPreflightFailures,
          status: hasPreflightFailures
            ? "PREFLIGHT_BLOCKED_NO_WRITE"
            : "NO_WRITE_PREFLIGHT_PASSED",
          message: hasPreflightFailures
            ? "No-write preflight completed with blocked or unsupported fields; zero Shopify writes were staged or executed."
            : `No-write preflight passed (${preflightValidDestinations.length} valid change(s), ${preflightUnchanged.length} unchanged); zero Shopify writes were staged or executed.`,
          fieldsUpdated: 0,
          legacyKeysRemoved: 0,
          currentMetafields,
          currentMetafieldTypes: currentMetafieldsTypes,
          metafieldsReadComplete: hasMetafieldsBaseline,
          primaryVariantId: verifiedSingleVariantGid,
          variantCount,
          variantTargetStatus,
          currentVariantMetafields,
          currentVariantMetafieldTypes,
          currentVariantMetafieldIds,
          variantMetafieldsReadComplete,
          variantMetafieldsReadError,
          repairPlan,
          proposedChanges: {},
          conflicts: {},
          blockedFields: preflightBlockedFields,
          skippedKeys: preflightSkippedKeys,
          unsupportedKeys: preflightUnsupportedKeys,
          unchanged: preflightUnchanged,
          attemptedDestinations: [],
          preflightValidatedDestinations: preflightValidDestinations,
          verifiedDestinations: [],
          unresolvedChanges: {},
          errors: Object.entries(preflightBlockedFields).map(([dest, msg]) => ({
            destination: dest,
            message: msg
          })),
          missingFields: [],
          unknownFields: [],
          readBackVerified: false,
          variantTarget: callerVariantTargetId || verifiedSingleVariantGid || null,
          fenceEvaluation: liveFenceEvaluation,
          preconditionEvaluation,
          outcomeReceipt: preflightReceipt,
          telemetryReceiptMeta
        });
      }

      // ── STAGE E: EXISTING SUPPORTED MUTATION STAGING & EXECUTION (PRESERVED VERBATIM) ──
      const proposedChanges = {};
      const setToShopify = [];
      const deleteFromShopify = [];
      const blockedFields = {};
      const skippedKeys = [];
      const unsupportedKeys = [];
      const unchanged = [];
      const attemptedDestinations = [];
      const verifiedDestinations = [];
      const unresolvedChanges = {};

      const nativeInput = { id: productGid };

      let doPriceUpdate = false;
      let priceDestinationKey = "price";
      let priceVariantGid = null;
      let newPriceString = null;
      let attemptedVariantMetafieldWrite = false;

      // `native_shipping_weight` and `native_image_alt` / `nativeChanges.imageAlts`
      // are evaluated with strict server ownership/isolation/type checks rather than
      // routed through generic `stageNativeAndShippingAndMediaChanges` (which lacks
      // single-variant/OUNCES/collection/media-isolation guards). Own supplied
      // `nativeChanges.shippingWeight` or `nativeChanges.imageAlts` without a valid
      // corresponding `repairPlan` entry are explicitly recorded in `blockedFields`
      // below so they never disappear silently into `NO_CHANGES_REQUIRED`.
      const hasOwnNativeShippingWeightKey = Boolean(
        isPlainRecordObject(nativeChanges) &&
          Object.prototype.hasOwnProperty.call(nativeChanges, "shippingWeight")
      );
      const hasSuppliedNativeShippingWeight = Boolean(
        hasOwnNativeShippingWeightKey &&
          nativeChanges.shippingWeight !== undefined &&
          nativeChanges.shippingWeight !== null
      );
      const hasValidRepairPlanShippingWeight = Boolean(
        isPlainRecordObject(repairPlan) &&
          Object.prototype.hasOwnProperty.call(repairPlan, "native_shipping_weight") &&
          typeof repairPlan["native_shipping_weight"] === "string" &&
          repairPlan["native_shipping_weight"].trim() !== ""
      );

      const hasOwnNativeImageAltsKey = Boolean(
        isPlainRecordObject(nativeChanges) &&
          Object.prototype.hasOwnProperty.call(nativeChanges, "imageAlts")
      );
      const hasSuppliedNativeImageAlts = Boolean(
        hasOwnNativeImageAltsKey &&
          nativeChanges.imageAlts !== undefined &&
          nativeChanges.imageAlts !== null &&
          (!Array.isArray(nativeChanges.imageAlts) || nativeChanges.imageAlts.length > 0)
      );
      const hasValidRepairPlanMediaAltCollection = Boolean(
        isPlainRecordObject(repairPlan) &&
          Object.prototype.hasOwnProperty.call(repairPlan, "native_image_alt") &&
          typeof repairPlan["native_image_alt"] === "string" &&
          repairPlan["native_image_alt"].trim() !== ""
      );

      const sanitizedNativeChangesForExistingHelper =
        isPlainRecordObject(nativeChanges)
          ? (() => {
              const copy = { ...nativeChanges };
              if (hasOwnNativeShippingWeightKey) delete copy.shippingWeight;
              if (hasOwnNativeImageAltsKey) delete copy.imageAlts;
              return copy;
            })()
          : nativeChanges;

      const stagedNativeAndMedia = await stageNativeAndShippingAndMediaChanges({
        admin,
        nativeChanges: sanitizedNativeChangesForExistingHelper,
        lookupData,
        hasNativeTitleBaseline,
        hasNativeBodyBaseline,
        hasNativeSeoTitleBaseline,
        hasNativeSeoDescriptionBaseline,
        currentNativeTitle,
        currentNativeBodyHtml,
        currentNativeSeoTitle,
        currentNativeSeoDescription,
        nativeInput,
        blockedFields,
        proposedChanges,
        attemptedDestinations,
        unchanged
      });

      const {
        getDoNativeUpdate,
        getNativeTitleUpdated,
        getNativeDescriptionUpdated,
        getNativeSeoTitleUpdated,
        getNativeSeoDescriptionUpdated,
        evaluateAndStageNativeDescription,
        evaluateAndStageNativeSeoTitle,
        evaluateAndStageNativeSeoDescription
      } = stagedNativeAndMedia;

      // Shipping weight and native media alt writes remain fail-closed unless
      // server-verified ownership and server-verified clone/source media isolation
      // are established (currently false).
      const doShippingWeightUpdate = false;
      const shippingWeightInput = null;
      const doImageAltUpdates = false;
      const imageAltInputs = [];

      const evaluateFailClosedNativeShippingWeight = (rawShippingVal) => {
        if (
          Object.prototype.hasOwnProperty.call(
            collectedSubmission.conflictingNativeEntries,
            "native_shipping_weight"
          )
        ) {
          blockedFields["native_shipping_weight"] =
            collectedSubmission.conflictingNativeEntries["native_shipping_weight"];
          return;
        }
        if (!serverClonePolicyContext) {
          blockedFields["native_shipping_weight"] =
            "Shipping weight changes are task-restricted read-only unless authorized on Stage Test clone with allowClonePolicyHeldFields === true.";
          return;
        }
        const shipObs = buildBaselineObservation(
          serverBaselineSnapshotForPreconditions,
          "native_shipping_weight",
          serverClonePolicyContext
        );
        if (!shipObs.evidenceAvailable) {
          blockedFields["native_shipping_weight"] =
            shipObs.destinationDefError ||
            `Single-variant shipping weight baseline is unavailable or incomplete (${shipObs.presence}).`;
          return;
        }
        if (!callerVariantTargetId || !isExactProductVariantGid(callerVariantTargetId)) {
          blockedFields["native_shipping_weight"] =
            "Missing or invalid caller variantTargetId for native_shipping_weight.";
          return;
        }
        if (
          shipObs.variantTargetStatus !== "single_variant_verified" ||
          !verifiedSingleVariantGid ||
          shipObs.variantId !== verifiedSingleVariantGid ||
          callerVariantTargetId !== verifiedSingleVariantGid
        ) {
          blockedFields["native_shipping_weight"] =
            "Single-variant / inventory ownership is not verified for native_shipping_weight.";
          return;
        }
        if (typeof rawShippingVal !== "string" || !CANONICAL_DECIMAL_NUMBER_REGEX.test(rawShippingVal)) {
          blockedFields["native_shipping_weight"] =
            `Proposal for native_shipping_weight must be a canonical non-negative OUNCES decimal string (received "${String(rawShippingVal ?? "")}").`;
          return;
        }
        const weightSer = serializeVerifiedInventoryShippingWeightOunces({
          value: Number(rawShippingVal),
          unit: "OUNCES"
        });
        if (!weightSer.valid || weightSer.canonicalOuncesString !== rawShippingVal) {
          blockedFields["native_shipping_weight"] =
            weightSer.error ||
            `Proposal for native_shipping_weight ("${rawShippingVal}") is not in canonical OUNCES decimal form.`;
          return;
        }
        if (
          shipObs.presence === "present" &&
          shipObs.shippingWeightUnit === "OUNCES" &&
          shipObs.rawValue === rawShippingVal
        ) {
          unchanged.push("native_shipping_weight");
          return;
        }
        // Existing `executeStagedRepairMutationsAndReadBack` only accepts
        // `shippingWeightInput` as `{ value: Number, unit: "OUNCES" }` or
        // `null`, without a verified single-variant inventoryItemId write contract;
        // block cleanly without manufacturing a parallel mutation.
        blockedFields["native_shipping_weight"] =
          "Unsupported writer adapter for single-variant native_shipping_weight write execution; no parallel or unverified inventory mutation is authored.";
      };

      const moValidationCache = new Map();
      const hasBothPriceAndNativePriceInPlan = Boolean(
        repairPlan &&
        typeof repairPlan === "object" &&
        Object.prototype.hasOwnProperty.call(repairPlan, "price") &&
        Object.prototype.hasOwnProperty.call(repairPlan, "native_price")
      );
      let priceSlotEvaluated = false;

      for (const [fullKey, val] of Object.entries(repairPlan)) {
        if (fullKey === "shopify_title" || fullKey === "native_title") {
           if (!getNativeTitleUpdated() && sanitizedNativeChangesForExistingHelper.title === undefined) {
               skippedKeys.push(fullKey);
           }
           continue;
        }

        if (fullKey === "native_description") {
           const rawDescStr = String(val !== null && val !== undefined ? val : "").trim();
           if (!getNativeDescriptionUpdated() && sanitizedNativeChangesForExistingHelper.description === undefined && rawDescStr !== "") {
              evaluateAndStageNativeDescription(rawDescStr, false);
           } else if (!getNativeDescriptionUpdated()) {
              skippedKeys.push(fullKey);
           }
           continue;
        }

        if (fullKey === "native_seo_title") {
           const rawSeoTitleStr = String(val !== null && val !== undefined ? val : "").trim();
           if (!getNativeSeoTitleUpdated() && sanitizedNativeChangesForExistingHelper.seoTitle === undefined && rawSeoTitleStr !== "") {
              evaluateAndStageNativeSeoTitle(rawSeoTitleStr, false);
           } else if (!getNativeSeoTitleUpdated()) {
              skippedKeys.push(fullKey);
           }
           continue;
        }

        if (fullKey === "native_seo_description") {
           const valStr = String(val !== null && val !== undefined ? val : "").trim();
           if (!getNativeSeoDescriptionUpdated() && sanitizedNativeChangesForExistingHelper.seoDescription === undefined && valStr !== "") {
              evaluateAndStageNativeSeoDescription(valStr, false);
           } else if (!getNativeSeoDescriptionUpdated()) {
              skippedKeys.push(fullKey);
           }
           continue;
        }

        if (fullKey === "native_shipping_weight") {
          evaluateFailClosedNativeShippingWeight(val);
          continue;
        }

        if (fullKey === "native_image_alt" || fullKey.startsWith("native_image_alts_")) {
          if (
            fullKey === "native_image_alt" &&
            Object.prototype.hasOwnProperty.call(
              collectedSubmission.conflictingNativeEntries,
              "native_image_alt"
            )
          ) {
            blockedFields["native_image_alt"] =
              collectedSubmission.conflictingNativeEntries["native_image_alt"];
            continue;
          }
          if (!serverClonePolicyContext || fullKey !== "native_image_alt") {
            blockedFields[fullKey] =
              fullKey !== "native_image_alt"
                ? `Direct per-image destination "${fullKey}" is not supported; use canonical collection destination "native_image_alt".`
                : "Media alt collection is read-only unless authorized on Stage Test clone with allowClonePolicyHeldFields === true.";
            continue;
          }
          const mediaObs = buildBaselineObservation(
            serverBaselineSnapshotForPreconditions,
            "native_image_alt",
            serverClonePolicyContext
          );
          if (!mediaObs.evidenceAvailable || mediaObs.mediaReadCompleteState !== "complete") {
            blockedFields["native_image_alt"] =
              mediaObs.destinationDefError ||
              "Complete per-photo MediaImage baseline is required before validating native_image_alt.";
            continue;
          }
          if (typeof val !== "string") {
            blockedFields["native_image_alt"] =
              "Proposal for native_image_alt must be a canonical JSON string.";
            continue;
          }
          const mediaVal = inspectAndValidateProposedMediaAltCollectionJson(
            val,
            mediaObs
          );
          if (!mediaVal.valid) {
            blockedFields["native_image_alt"] = mediaVal.reason;
            continue;
          }
          if (mediaVal.isUnchangedFromStored) {
            unchanged.push("native_image_alt");
            continue;
          }
          blockedFields["native_image_alt"] =
            cloneMediaIsolationCheck.reason ||
            "Blocked native_image_alt write: server-side clone/source MediaImage isolation is not verified.";
          continue;
        }

        if (fullKey === "price" || fullKey === "native_price") {
           const isNativePriceKey = fullKey === "native_price";
           const priceDestKey = isNativePriceKey ? "native_price" : "price";

           if (hasBothPriceAndNativePriceInPlan) {
              blockedFields[priceDestKey] = "Ambiguous price submission: both 'price' and 'native_price' were included in repairPlan; submit only one canonical destination.";
              continue;
           }

           if (priceSlotEvaluated) {
              blockedFields[priceDestKey] = `Duplicate price entry for ${priceDestKey} in repairPlan.`;
              continue;
           }
           priceSlotEvaluated = true;

           if (isNativePriceKey) {
              if (!isBenchV2OptIn) {
                 unsupportedKeys.push(fullKey);
                 continue;
              }
              if (typeof val !== "string") {
                 blockedFields["native_price"] = "Rejected non-string proposal for native_price (no implicit coercion).";
                 continue;
              }
              const rawUntrimmedPrice = val;
              const trimmedPrice = rawUntrimmedPrice.trim();
              if (trimmedPrice === "") {
                 blockedFields["native_price"] = "Blank or whitespace-only proposals are forbidden for native_price.";
                 continue;
              }
              if (rawUntrimmedPrice !== trimmedPrice) {
                 blockedFields["native_price"] = "Proposal for native_price contains leading or trailing whitespace that would alter the exact approved value.";
                 continue;
              }
              if (!CANONICAL_USD_TWO_DECIMAL_MONEY_REGEX.test(rawUntrimmedPrice)) {
                 blockedFields["native_price"] = `Malformed price for native_price: requires canonical non-negative USD two-decimal text without currency symbols, commas, spaces, signs, exponent notation, or leading zeros (e.g. "45.00" or "0.00"; received "${rawUntrimmedPrice}").`;
                 continue;
              }
              if (!callerVariantTargetId || !isExactProductVariantGid(callerVariantTargetId)) {
                 blockedFields["native_price"] = "Missing or invalid caller variantTargetId for variant-owned destination native_price; exact Shopify ProductVariant GID is required.";
                 continue;
              }
              if (!productLookupComplete || !variantsConn || !variantsConn.edges || typeof variantsConn.pageInfo?.hasNextPage !== "boolean") {
                 blockedFields["native_price"] = "Missing variant or pagination data from Shopify for native_price.";
                 continue;
              }
              if (variantTargetStatus === "zero_variants" || variantsConn.edges.length === 0) {
                 blockedFields["native_price"] = "Ambiguous destination on native_price: Product has zero variants.";
                 continue;
              }
              if (variantTargetStatus === "multiple_variants_ambiguous" || variantsConn.edges.length > 1 || variantsConn.pageInfo.hasNextPage === true) {
                 blockedFields["native_price"] = "Ambiguous destination on native_price: Product has multiple variants; single-variant target is required.";
                 continue;
              }
              if (variantTargetStatus !== "single_variant_verified" || !verifiedSingleVariantGid) {
                 blockedFields["native_price"] = `Single-variant target could not be verified on native_price (status: ${variantTargetStatus}).`;
                 continue;
              }
              if (callerVariantTargetId !== verifiedSingleVariantGid) {
                 blockedFields["native_price"] = `Caller variantTargetId (${callerVariantTargetId}) does not match the product's verified single variant (${verifiedSingleVariantGid}) for native_price.`;
                 continue;
              }

              const currentPriceStr = variantsConn.edges[0]?.node?.price;
              if (typeof currentPriceStr !== "string" || currentPriceStr.trim() === "") {
                 blockedFields["native_price"] = "Missing current price data from Shopify for native_price.";
                 continue;
              }

              if (parsePriceToCentsBigInt(rawUntrimmedPrice) !== parsePriceToCentsBigInt(currentPriceStr.trim())) {
                 doPriceUpdate = true;
                 priceDestinationKey = "native_price";
                 priceVariantGid = verifiedSingleVariantGid;
                 newPriceString = rawUntrimmedPrice;
                 proposedChanges["native_price"] = {
                   owner: "PRODUCTVARIANT",
                   variantId: verifiedSingleVariantGid,
                   from: currentPriceStr,
                   to: rawUntrimmedPrice
                 };
                 attemptedDestinations.push("native_price");
              } else {
                 unchanged.push("native_price");
              }
              continue;
           }

           const valStr = String(val !== null && val !== undefined ? val : "").trim();
           if (valStr === "") continue;

           const validPrice = /^(0|[1-9]\d*)(\.\d{1,2})?$/;
           if (!validPrice.test(valStr)) {
              blockedFields["price"] = "Malformed price: must be a non-negative number with up to two decimals.";
              continue;
           }

           if (!variantsConn || !variantsConn.edges || typeof variantsConn.pageInfo?.hasNextPage !== "boolean") {
              blockedFields["price"] = "Missing variant or pagination data from Shopify.";
              continue;
           }
           if (variantsConn.edges.length === 0) {
              blockedFields["price"] = "Ambiguous destination: Product has zero variants.";
              continue;
           }
           if (variantsConn.edges.length > 1 || variantsConn.pageInfo.hasNextPage === true) {
              blockedFields["price"] = "Ambiguous destination: Product has multiple variants. Edit price manually.";
              continue;
           }

           const targetVariantId = variantsConn.edges[0].node.id;
           const currentPriceStr = variantsConn.edges[0].node.price;

           if (!targetVariantId || !isExactProductVariantGid(targetVariantId)) {
              blockedFields["price"] = "Invalid variant ID retrieved.";
              continue;
           }
           if (typeof currentPriceStr !== "string") {
              blockedFields["price"] = "Missing current price data from Shopify.";
              continue;
           }

           if (parsePriceToCentsBigInt(valStr) !== parsePriceToCentsBigInt(currentPriceStr)) {
              doPriceUpdate = true;
              priceDestinationKey = "price";
              priceVariantGid = targetVariantId;
              newPriceString = valStr;
              proposedChanges["price"] = { from: currentPriceStr, to: valStr };
              attemptedDestinations.push("price");
           } else {
              unchanged.push("price");
           }
           continue;
        }

        let ns = "custom";
        let key = fullKey;
        if (fullKey.includes(".")) {
            const parts = fullKey.split(".");
            ns = parts[0];
            key = parts.slice(1).join(".");
        }

        const canonicalDestinationKey = `${ns}.${key}`;

        // ====================================================================
        // SCOPED BENCH V2 OPT-IN VARIANT-OWNED DESTINATION PATH
        // ====================================================================
        if (BENCH_V2_OPT_IN_VARIANT_DESTINATIONS.has(canonicalDestinationKey)) {
          const varEval = evaluateBenchV2VariantDestinationWrite({
            isBenchV2OptIn,
            fullKey,
            ns,
            key,
            canonicalDestinationKey,
            val,
            productGid,
            callerVariantTargetId,
            productLookupComplete,
            variantTargetStatus,
            verifiedSingleVariantGid,
            variantMetafieldsReadComplete,
            currentVariantMetafields,
            variantMetafieldsReadError,
            variantDefsReadComplete,
            variantDefReadErrors,
            variantDefs,
            currentVariantMetafieldTypes,
            unsupportedKeys,
            blockedFields,
            unchanged,
            setToShopify,
            proposedChanges,
            attemptedDestinations
          });
          if (varEval.attemptedVariantMetafieldWrite) {
            attemptedVariantMetafieldWrite = true;
          }
          continue;
        }

        // ====================================================================
        // SCOPED BENCH V2 OPT-IN PRODUCT CUSTOM METAFIELD PATH
        // ====================================================================
        if (isBenchV2OptIn) {
          const customEval = evaluateBenchV2OptInCustomProductWrite({
            fullKey,
            rawVal: val,
            productLookupComplete,
            hasMetafieldsBaseline,
            defsReadComplete,
            currentMetafields,
            currentMetafieldsTypes,
            defs,
            defConstraintErrorsByDestination,
            evaluateCategoryEligibility: (liveDefForDest) =>
              categoryEligibilityByDestination[canonicalDestinationKey] ||
              evaluateStandardizedCategoryEligibility({
                productId: resolvedServerProductId,
                destination: canonicalDestinationKey,
                liveDef: liveDefForDest,
                defsReadComplete,
                productCategory,
                productCategoryReadComplete: productLookupComplete
              }),
            productId: resolvedServerProductId,
            policyContext: serverClonePolicyContext
          });

          if (customEval.handled) {
            if (customEval.outcome === "unsupported") {
              unsupportedKeys.push(fullKey);
            } else if (customEval.outcome === "skipped") {
              skippedKeys.push(fullKey);
            } else if (customEval.outcome === "unchanged") {
              unchanged.push(fullKey);
            } else if (customEval.outcome === "blocked") {
              blockedFields[fullKey] = customEval.reason;
            } else if (customEval.outcome === "stage_write") {
              setToShopify.push({
                ownerId: productGid,
                ownerType: "PRODUCT",
                namespace: customEval.ns,
                key: customEval.key,
                type: customEval.resolvedType,
                value: customEval.resolvedValue
              });
              proposedChanges[fullKey] = {
                owner: "PRODUCT",
                from: customEval.currentVal,
                to: customEval.resolvedValue
              };
              attemptedDestinations.push(fullKey);
            }
            continue;
          }
        }

        const isWholeProductWeightGramsTarget =
          ns === "custom" &&
          canonicalDestinationKey === "custom.whole_product_weight_grams";

        if (isRetiredProductMetafieldDestination(ns, key, fullKey, canonicalDestinationKey)) {
            skippedKeys.push(fullKey);
            continue;
        }

        if (
          ns === "custom" &&
          (key === "is_ooak" ||
            key === "stone_family" ||
            key === "primary_medium" ||
            key === "origin_handle")
        ) {
            skippedKeys.push(fullKey);
            continue;
        }

        const isBenchV2OptInStandardizedDestination =
          isBenchV2OptIn &&
          ns === "shopify" &&
          fullKey === canonicalDestinationKey &&
          BENCH_V2_OPT_IN_SUPPORTED_STANDARDIZED_KEY_SET.has(key) &&
          BENCH_V2_OPT_IN_STANDARDIZED_DESTINATIONS.has(canonicalDestinationKey);

        if (STRICT_CUSTOM_KEYS.includes(key) && ns !== "custom" && !isBenchV2OptInStandardizedDestination) {
            unsupportedKeys.push(fullKey);
            continue;
        }

        if (ns === "shopify" && !CATALOG_STANDARDIZED_META_KEYS.has(key)) {
            unsupportedKeys.push(fullKey);
            continue;
        }
        if (key === "construction" && ns !== "shopify") {
            unsupportedKeys.push(fullKey);
            continue;
        }

        if (
          !ALLOWED_TAB3_KEYS.includes(key) &&
          !ALLOWED_TAB3_KEYS.includes(fullKey) &&
          !ALLOWED_TAB3_KEYS.includes(canonicalDestinationKey)
        ) {
            unsupportedKeys.push(fullKey);
            continue;
        }

        if (!hasMetafieldsBaseline) {
            blockedFields[fullKey] = "Product metafields baseline could not be loaded from Shopify; reload product data before saving.";
            continue;
        }

        if ((isBenchV2OptIn || isWholeProductWeightGramsTarget) && !defsReadComplete) {
            blockedFields[fullKey] = `Live PRODUCT metafield definition read did not complete for ${canonicalDestinationKey}; reload product data before saving.`;
            continue;
        }

        const currentVal = currentMetafields[fullKey] !== undefined
          ? currentMetafields[fullKey]
          : (currentMetafields[canonicalDestinationKey] ?? null);
        const valStr = String(val !== null && val !== undefined ? val : "").trim();

        const isAllowedStandardizedDestinationForWrite = isBenchV2OptIn
          ? (
              fullKey === canonicalDestinationKey &&
              BENCH_V2_OPT_IN_SUPPORTED_STANDARDIZED_KEY_SET.has(key) &&
              BENCH_V2_OPT_IN_STANDARDIZED_DESTINATIONS.has(canonicalDestinationKey)
            )
          : ALLOWED_STANDARDIZED_CANDIDATE_KEYS.includes(key);

        if (ns === "shopify" && !isAllowedStandardizedDestinationForWrite) {
            if (!currentVal && valStr === "") {
                unchanged.push(fullKey);
            } else if (currentVal === valStr) {
                unchanged.push(fullKey);
            } else {
                blockedFields[fullKey] = "Standardized attribute read-only (pending_read_only).";
            }
            continue;
        }

        if (valStr === "" || (ns === "custom" && key === "collection_date" && /^(n\/a|none|unknown)$/i.test(valStr))) {
            if (!currentVal) unchanged.push(fullKey);
            else skippedKeys.push(fullKey);
            continue;
        }

        const def = defs[fullKey] || defs[canonicalDestinationKey];
        const storedType = currentMetafieldsTypes[fullKey] || currentMetafieldsTypes[canonicalDestinationKey];
        const destinationDefErr =
          defConstraintErrorsByDestination[fullKey] ||
          defConstraintErrorsByDestination[canonicalDestinationKey] ||
          def?.constraints?.error ||
          def?.error ||
          null;

        if ((isBenchV2OptIn || isWholeProductWeightGramsTarget) && destinationDefErr) {
            blockedFields[fullKey] = `Definition or constraint error on ${canonicalDestinationKey}: ${destinationDefErr}`;
            continue;
        }

        if (isBenchV2OptIn && ns === "shopify") {
            if (!def?.type) {
                blockedFields[fullKey] = `Missing live PRODUCT metafield definition for "${canonicalDestinationKey}". Standardized reference attributes require a live PRODUCT definition.`;
                continue;
            }
            if (def.type !== "list.metaobject_reference") {
                blockedFields[fullKey] = `Type mismatch on "${canonicalDestinationKey}": expected live definition "list.metaobject_reference", but Shopify reports "${def.type}".`;
                continue;
            }
            if (storedType && storedType !== "list.metaobject_reference") {
                blockedFields[fullKey] = `Type conflict on "${canonicalDestinationKey}": live definition is "list.metaobject_reference" but stored metafield is "${storedType}".`;
                continue;
            }
        }

        const reviewedContractType = isWholeProductWeightGramsTarget
          ? "number_decimal"
          : Object.prototype.hasOwnProperty.call(
              REVIEWED_EXACT_DESTINATION_TYPE_CONTRACTS,
              canonicalDestinationKey
            )
            ? REVIEWED_EXACT_DESTINATION_TYPE_CONTRACTS[canonicalDestinationKey]
            : null;

        if (def && storedType && def.type !== storedType) {
            blockedFields[fullKey] = `Type conflict: Definition is ${def.type} but stored is ${storedType}`;
            continue;
        }
        if (reviewedContractType) {
            if (def?.type && def.type !== reviewedContractType) {
                blockedFields[fullKey] = `Type conflict on ${canonicalDestinationKey}: Live definition is ${def.type}, which conflicts with reviewed destination contract ${reviewedContractType}.`;
                continue;
            }
            if (storedType && storedType !== reviewedContractType) {
                blockedFields[fullKey] = `Type conflict on ${canonicalDestinationKey}: Stored metafield type is ${storedType}, which conflicts with reviewed destination contract ${reviewedContractType}.`;
                continue;
            }
        }

        const observedShopifyType = def?.type || storedType || null;
        const intendedContractWriteType = !observedShopifyType ? reviewedContractType : null;
        const resolvedType = observedShopifyType || intendedContractWriteType || null;

        if (!resolvedType) {
            blockedFields[fullKey] = "No exact live definition or stored type available; fallback mappings are strictly forbidden.";
            continue;
        }

        if (isWholeProductWeightGramsTarget && resolvedType !== "number_decimal") {
            blockedFields[fullKey] = `Type conflict on ${canonicalDestinationKey}: observed type is ${resolvedType}, expected number_decimal.`;
            continue;
        }

        let evaluatedCatEligForDest =
          categoryEligibilityByDestination[canonicalDestinationKey] || null;
        if (ns === "shopify" || (def?.constraints && (def.constraints.hasConstraints || !def.constraints.isComplete))) {
            if (!evaluatedCatEligForDest) {
                let catElig = evaluateStandardizedCategoryEligibility({
                    productId: resolvedServerProductId,
                    destination: canonicalDestinationKey,
                    liveDef: def,
                    defsReadComplete,
                    productCategory,
                    productCategoryReadComplete: productLookupComplete
                });
                if (
                    ns === "shopify" &&
                    catElig.status === "incomplete_constraints" &&
                    !def?.constraints?.error &&
                    def?.constraints?.continuation?.stopReason === "max_pages_reached"
                ) {
                    catElig = await continueProductDefinitionCategoryConstraintMatch({
                        admin,
                        productId: resolvedServerProductId,
                        destination: canonicalDestinationKey,
                        liveDef: def,
                        defsReadComplete,
                        productCategory,
                        productCategoryReadComplete: productLookupComplete
                    });
                }
                evaluatedCatEligForDest = catElig;
            }
            if (!evaluatedCatEligForDest.isComplete || !evaluatedCatEligForDest.isEligible) {
                blockedFields[fullKey] = evaluatedCatEligForDest.reason;
                continue;
            }
        }

        let resolvedValue = normalizeMetafieldValue(key, valStr);

        if (isBenchV2OptIn && ns === "shopify") {
            if (typeof val !== "string") {
                blockedFields[fullKey] = `Rejected non-string proposal for ${canonicalDestinationKey} (no implicit coercion).`;
                continue;
            }
            if (resolvedValue !== val) {
                blockedFields[fullKey] = `Proposal for ${canonicalDestinationKey} contains leading/trailing whitespace or warning prefixes that would alter the exact approved value.`;
                continue;
            }
        }

        if (isWholeProductWeightGramsTarget) {
            if (typeof val !== "string") {
                blockedFields[fullKey] = `Rejected non-string proposal for ${canonicalDestinationKey} (no implicit coercion).`;
                continue;
            }
            if (resolvedValue !== val) {
                blockedFields[fullKey] = `Proposal for ${canonicalDestinationKey} contains leading/trailing whitespace or warning prefixes that would alter the exact approved value.`;
                continue;
            }
            if (!CANONICAL_DECIMAL_NUMBER_REGEX.test(resolvedValue)) {
                blockedFields[fullKey] = `Destination "${canonicalDestinationKey}" requires a non-negative decimal number without units, spaces, or leading zeros (e.g. "14.5" or "28"; received "${resolvedValue}").`;
                continue;
            }
            const parsedExactDecimal = Number(resolvedValue);
            const writerSerializedDecimal = String(parseFloat(resolvedValue));
            if (!Number.isFinite(parsedExactDecimal) || parsedExactDecimal < 0) {
                blockedFields[fullKey] = `Destination "${canonicalDestinationKey}" requires a finite non-negative decimal number (received "${resolvedValue}").`;
                continue;
            }
            if (writerSerializedDecimal !== resolvedValue) {
                blockedFields[fullKey] = `Existing writer serializes "${resolvedValue}" as "${writerSerializedDecimal}" on save. Enter "${writerSerializedDecimal}" so your exact approved value is stored without alteration.`;
                continue;
            }
        }

        if (reviewedContractType === "single_line_text_field") {
            if (isPlainTextProposalRejectedForContract(val, resolvedValue)) {
                blockedFields[fullKey] = `Rejected non-text or reference-shaped proposal for plain-text destination ${canonicalDestinationKey}.`;
                continue;
            }
        }

        if (key === "generated_description") {
            const sanitizedDesc = sanitizeDescription(resolvedValue);
            if (sanitizedDesc !== resolvedValue) {
                blockedFields[fullKey] = `Rejected custom.generated_description proposal containing disallowed links that alter approved content.`;
                continue;
            }
            resolvedValue = sanitizedDesc;
        }

        if (key === "seo_title") {
            if (resolvedValue !== valStr) {
                blockedFields[fullKey] = `Rejected custom.seo_title proposal containing warning prefixes that alter approved content.`;
                continue;
            }
            if (resolvedValue.length > 70) {
                blockedFields[fullKey] = `Value exceeds 70 characters limit for custom.seo_title.`;
                continue;
            }
        }

        if (resolvedType === "number_decimal" || resolvedType === "number_integer") {
          const parsedNum = parseFloat(String(resolvedValue).replace(/[^0-9.-]/g, ""));
          if (isNaN(parsedNum)) {
             blockedFields[fullKey] = `Invalid numeric value: ${resolvedValue}`;
             continue;
          }
          resolvedValue = resolvedType === "number_integer" ? String(Math.round(parsedNum)) : String(parsedNum);
        } else if (resolvedType === "boolean") {
          const lower = String(resolvedValue).toLowerCase();
          if (lower === "true" || lower === "false") {
             resolvedValue = lower;
          } else {
             blockedFields[fullKey] = `Invalid boolean value: ${resolvedValue}`;
             continue;
          }
        } else if (resolvedType.includes("metaobject_reference")) {

          let idsToVerify = [];

          if (isBenchV2OptIn && ns === "shopify") {
             let parsedArray;
             try {
                parsedArray = JSON.parse(resolvedValue);
             } catch {
                blockedFields[fullKey] = `Destination "${canonicalDestinationKey}" requires a canonical JSON array of Metaobject GIDs (e.g. ["gid://shopify/Metaobject/123"]).`;
                continue;
             }

             if (!Array.isArray(parsedArray) || parsedArray.length === 0) {
                blockedFields[fullKey] = Array.isArray(parsedArray) && parsedArray.length === 0
                  ? `Clearing the last reference entry to an empty list is not supported by the current app validation and writer for "${canonicalDestinationKey}"; at least one verified Metaobject GID must remain.`
                  : `Destination "${canonicalDestinationKey}" requires a non-empty JSON array of Metaobject GIDs.`;
                continue;
             }

             const seenGids = new Set();
             let elementErr = null;
             for (const item of parsedArray) {
                if (typeof item !== "string" || item.trim() !== item || !isExactMetaobjectGid(item)) {
                   elementErr = `Invalid reference element "${String(item)}" for "${canonicalDestinationKey}": every item must be an exact "gid://shopify/Metaobject/<id>" string.`;
                   break;
                }
                if (seenGids.has(item)) {
                   elementErr = `Duplicate Metaobject GID "${item}" in proposal for "${canonicalDestinationKey}".`;
                   break;
                }
                seenGids.add(item);
                idsToVerify.push(item);
             }

             if (elementErr) {
                blockedFields[fullKey] = elementErr;
                continue;
             }

             const canonicalSerialized = JSON.stringify(parsedArray);
             if (canonicalSerialized !== resolvedValue) {
                blockedFields[fullKey] = `Existing writer serializes this reference list as ${canonicalSerialized}. Use ${canonicalSerialized} so your exact approved value is stored without alteration.`;
                continue;
             }

             const storedCheck = inspectStoredReferenceListRawValue(currentVal);
             if (!storedCheck.valid) {
                blockedFields[fullKey] = `Existing stored reference list on "${canonicalDestinationKey}" could not be parsed safely: ${storedCheck.error}`;
                continue;
             }

             const missingAssignedGids = [];
             for (const existingGid of storedCheck.gids) {
                if (!seenGids.has(existingGid)) {
                   missingAssignedGids.push(existingGid);
                }
             }

             if (missingAssignedGids.length > 0) {
                const firstMissingGid = missingAssignedGids[0];
                if (explicitReferenceReplacementsParseError) {
                   blockedFields[fullKey] = `Explicit reference replacement rejected for "${canonicalDestinationKey}": ${explicitReferenceReplacementsParseError}`;
                   continue;
                }

                const repRecord = explicitReferenceReplacements?.[canonicalDestinationKey];
                const requiredDefIdForCheck =
                  def?.restrictedMetaobjectDefinitionId ||
                  def?.requiredDefinitionId ||
                  null;

                const serverSnapshotForDest = {
                  productId: productGid,
                  metafieldsReadComplete: hasMetafieldsBaseline,
                  defsReadComplete,
                  productCategoryReadComplete: productLookupComplete,
                  productCategory,
                  currentMetafields,
                  currentMetafieldTypes: currentMetafieldsTypes,
                  liveDefinitions: defs,
                  constraintErrorsByDestination: defConstraintErrorsByDestination,
                  categoryEligibilityByDestination: evaluatedCatEligForDest
                    ? { [canonicalDestinationKey]: evaluatedCatEligForDest }
                    : {}
                };
                const serverObs = buildBaselineObservation(
                  serverSnapshotForDest,
                  canonicalDestinationKey
                );

                const isValidExplicitReplacement = Boolean(
                  repRecord &&
                  typeof repRecord === "object" &&
                  !Array.isArray(repRecord) &&
                  repRecord.allowExplicitReferenceListReplacement === true &&
                  repRecord.productId === productGid &&
                  repRecord.destinationKey === canonicalDestinationKey &&
                  repRecord.approvedValue === canonicalSerialized &&
                  typeof requiredDefIdForCheck === "string" &&
                  requiredDefIdForCheck.trim() !== "" &&
                  repRecord.restrictedMetaobjectDefinitionId === requiredDefIdForCheck &&
                  (repRecord.productCategoryId || null) === (productCategory?.id || null) &&
                  (repRecord.categoryEligibilityStatus || null) ===
                    (evaluatedCatEligForDest?.status || null) &&
                  serverObs.evidenceAvailable === true &&
                  typeof repRecord.baselineSignature === "string" &&
                  repRecord.baselineSignature === serverObs.signature
                );

                if (!isValidExplicitReplacement) {
                   let rejectDetail = `Proposal for "${canonicalDestinationKey}" is missing existing assigned Metaobject ${firstMissingGid}. Existing reference assignments are preserved and never silently removed.`;
                   if (repRecord && typeof repRecord === "object") {
                     if (repRecord.baselineSignature !== serverObs.signature) {
                       rejectDetail = `Explicit reference replacement rejected for "${canonicalDestinationKey}": live server baseline signature drifted since approval. Reload product data and re-approve.`;
                     } else if (repRecord.approvedValue !== canonicalSerialized) {
                       rejectDetail = `Explicit reference replacement rejected for "${canonicalDestinationKey}": approved replacement value does not match submitted value.`;
                     } else {
                       rejectDetail = `Explicit reference replacement rejected for "${canonicalDestinationKey}": replacement approval metadata did not match live product/definition/category state.`;
                     }
                   }
                   blockedFields[fullKey] = rejectDetail;
                   continue;
                }
             }

             resolvedValue = canonicalSerialized;
          } else if (resolvedType.includes("list.")) {
             try {
                const parsed = JSON.parse(resolvedValue);
                if (!Array.isArray(parsed)) throw new Error();

                for (const item of parsed) {
                    if (!String(item).startsWith("gid://shopify/Metaobject/")) {
                        throw new Error(`Invalid item: ${item}`);
                    }
                    idsToVerify.push(String(item));
                }
                resolvedValue = JSON.stringify(parsed);
             } catch (e) {
                if (resolvedValue.startsWith("gid://shopify/Metaobject/")) {
                    idsToVerify.push(resolvedValue);
                    resolvedValue = JSON.stringify([resolvedValue]);
                } else {
                    blockedFields[fullKey] = `Requires valid JSON array of metaobject reference IDs, got text instead.`;
                    continue;
                }
             }
          } else {
             if (!String(resolvedValue).startsWith("gid://shopify/Metaobject/")) {
                blockedFields[fullKey] = `Requires metaobject reference ID, got plain text.`;
                continue;
             }
             idsToVerify.push(String(resolvedValue));
          }

          const requiredDefId = def?.requiredDefinitionId;
          if (!requiredDefId) {
             blockedFields[fullKey] = "Destination field lacks a required metaobject definition ID restriction.";
             continue;
          }

          let allValid = true;
          for (const moId of idsToVerify) {
              if (moValidationCache.has(moId)) {
                  const cachedDefId = moValidationCache.get(moId);
                  if (cachedDefId !== requiredDefId) {
                      blockedFields[fullKey] = `Reference ${moId} belongs to def ${cachedDefId}, but field requires ${requiredDefId}`;
                      allValid = false;
                      break;
                  }
              } else {
                  try {
                      const moRes = await admin.graphql(`
                         query getMetaobject($id: ID!) {
                            metaobject(id: $id) {
                               definition { id }
                            }
                         }
                      `, { variables: { id: moId } });
                      const moJson = await moRes.json();
                      const actualDefId = moJson?.data?.metaobject?.definition?.id;

                      if (!actualDefId) {
                          blockedFields[fullKey] = `Metaobject ${moId} not found or missing definition.`;
                          allValid = false;
                          break;
                      }

                      moValidationCache.set(moId, actualDefId);

                      if (actualDefId !== requiredDefId) {
                          blockedFields[fullKey] = `Reference ${moId} belongs to def ${actualDefId}, but field requires ${requiredDefId}`;
                          allValid = false;
                          break;
                      }
                  } catch (e) {
                      blockedFields[fullKey] = `Validation lookup failed for ${moId}: ${e.message}`;
                      allValid = false;
                      break;
                  }
              }
          }

          if (!allValid) continue;

        } else if (resolvedType === "list.single_line_text_field") {
          try {
             const parsed = JSON.parse(resolvedValue);
             if (!Array.isArray(parsed)) throw new Error();
             resolvedValue = JSON.stringify(parsed);
          } catch {
             if (!resolvedValue.startsWith("[")) resolvedValue = JSON.stringify([resolvedValue]);
          }
        } else if (resolvedType === "multi_line_text_field") {
          if (resolvedValue.length > 10000) {
             blockedFields[fullKey] = `Value exceeds 10,000 characters limit`;
             continue;
          }
        } else {
          if (resolvedValue.length > 255) {
             blockedFields[fullKey] = `Value exceeds 255 characters limit`;
             continue;
          }
        }

        if (currentVal !== resolvedValue) {
            setToShopify.push({ ownerId: productGid, ownerType: "PRODUCT", namespace: ns, key: key, type: resolvedType, value: resolvedValue });
            proposedChanges[fullKey] = { owner: "PRODUCT", from: currentVal, to: resolvedValue };
            attemptedDestinations.push(fullKey);
        } else {
            unchanged.push(fullKey);
        }
      }

      // Explicitly block own supplied `nativeChanges.shippingWeight` when not handled
      // by a valid `repairPlan["native_shipping_weight"]` entry so sanitized native
      // shipping changes never vanish into `NO_CHANGES_REQUIRED`.
      if (
        hasSuppliedNativeShippingWeight &&
        !hasValidRepairPlanShippingWeight &&
        !Object.prototype.hasOwnProperty.call(blockedFields, "native_shipping_weight") &&
        !unchanged.includes("native_shipping_weight")
      ) {
        evaluateFailClosedNativeShippingWeight(
          collectedSubmission.submittedValuesByDestination["native_shipping_weight"]
        );
      }

      // Explicitly block own supplied `nativeChanges.imageAlts` when malformed or not
      // handled by a valid `repairPlan["native_image_alt"]` or valid per-image
      // `repairPlan["native_image_alts_<MediaImageGid>"]` entry so sanitized native
      // media alt changes never vanish into `NO_CHANGES_REQUIRED`.
      if (hasSuppliedNativeImageAlts) {
        if (!Array.isArray(nativeChanges.imageAlts)) {
          if (!Object.prototype.hasOwnProperty.call(blockedFields, "native_image_alt")) {
            blockedFields["native_image_alt"] =
              collectedSubmission.conflictingNativeEntries["native_image_alt"] ||
              "nativeChanges.imageAlts must be an array when provided.";
          }
        } else if (
          !hasValidRepairPlanMediaAltCollection &&
          !Object.prototype.hasOwnProperty.call(blockedFields, "native_image_alt")
        ) {
          for (let i = 0; i < nativeChanges.imageAlts.length; i += 1) {
            const imgItem = nativeChanges.imageAlts[i];
            const isValidItemObj = isPlainRecordObject(imgItem);
            const mediaKeySuffix =
              imgItem && typeof imgItem.imageId === "string"
                ? imgItem.imageId.trim()
                : `index_${i}`;
            const hasExactGid = Boolean(
              isValidItemObj &&
                typeof imgItem.imageId === "string" &&
                isExactMediaImageGid(mediaKeySuffix)
            );
            const mediaKey = `native_image_alts_${mediaKeySuffix}`;

            const hasValidPlanEntryForItem = Boolean(
              hasExactGid &&
                isPlainRecordObject(repairPlan) &&
                Object.prototype.hasOwnProperty.call(repairPlan, mediaKey) &&
                typeof repairPlan[mediaKey] === "string"
            );

            if (
              hasValidPlanEntryForItem &&
              Object.prototype.hasOwnProperty.call(blockedFields, mediaKey)
            ) {
              continue;
            }

            if (!Object.prototype.hasOwnProperty.call(blockedFields, mediaKey)) {
              if (!isValidItemObj || !hasExactGid || typeof imgItem.altText !== "string") {
                blockedFields[mediaKey] =
                  `Malformed nativeChanges.imageAlts entry at index ${i}: expected plain object with exact MediaImage GID "imageId" and string "altText".`;
              } else if (!serverClonePolicyContext) {
                blockedFields[mediaKey] =
                  `Blocked nativeChanges.imageAlts write for "${mediaKeySuffix}": media alt writes are read-only unless authorized on Stage Test clone with allowClonePolicyHeldFields === true using canonical destination "native_image_alt".`;
              } else {
                blockedFields[mediaKey] =
                  cloneMediaIsolationCheck.reason ||
                  `Blocked nativeChanges.imageAlts write for "${mediaKeySuffix}": direct per-image writes are not supported and server-side clone/source MediaImage isolation is not verified.`;
              }
            }
          }
        }
      }

      legacyKeysToRemove.forEach(fullKey => {
        let ns = "custom";
        let key = fullKey;
        if (fullKey.includes(".")) {
            const parts = fullKey.split(".");
            ns = parts[0];
            key = parts.slice(1).join(".");
        }

        const canonicalDestinationKey = `${ns}.${key}`;

        const allowExplicitCloneFixtureDelete = Boolean(
          isTestContextActive &&
            liveFenceEvaluation.allowed === true &&
            Array.isArray(liveFenceEvaluation.normalizedDeleteDestinations) &&
            liveFenceEvaluation.normalizedDeleteDestinations.includes(
              canonicalDestinationKey
            )
        );

        if (isRetiredProductMetafieldDestination(ns, key, fullKey, canonicalDestinationKey)) {
            skippedKeys.push(fullKey);
            return;
        }

        if (
          STRICT_CUSTOM_KEYS.includes(key) &&
          ns !== "custom" &&
          !allowExplicitCloneFixtureDelete
        ) {
            unsupportedKeys.push(fullKey);
            return;
        }

        if (
          !allowExplicitCloneFixtureDelete &&
          !ALLOWED_TAB3_KEYS.includes(key) &&
          !ALLOWED_TAB3_KEYS.includes(fullKey) &&
          !ALLOWED_TAB3_KEYS.includes(canonicalDestinationKey)
        ) {
            unsupportedKeys.push(fullKey);
            return;
        }

        if (!hasMetafieldsBaseline) {
            blockedFields[fullKey] = "Product metafields baseline could not be loaded from Shopify; reload product data before deleting.";
            return;
        }

        const existingKeyInMap =
          currentMetafields[fullKey] !== undefined
            ? fullKey
            : currentMetafields[canonicalDestinationKey] !== undefined
              ? canonicalDestinationKey
              : null;

        if (existingKeyInMap !== null) {
           deleteFromShopify.push({ ownerId: productGid, namespace: ns, key: key });
           proposedChanges[canonicalDestinationKey] = {
             from: currentMetafields[existingKeyInMap],
             to: null
           };
           attemptedDestinations.push(canonicalDestinationKey);
        } else {
           unchanged.push(canonicalDestinationKey);
        }
      });

      const resolvedVariantTargetForResponse =
        attemptedVariantMetafieldWrite && verifiedSingleVariantGid
          ? verifiedSingleVariantGid
          : priceVariantGid || verifiedSingleVariantGid || null;

      if (attemptedDestinations.length === 0) {
          const hasIntendedThatFailed = Object.keys(blockedFields).length > 0 || unsupportedKeys.length > 0;
          const zeroAttemptReceipt = buildRepairOutcomeReceiptSummary({
            productId: resolvedServerProductId || productGid,
            variantTargetId: resolvedVariantTargetForResponse,
            executionMode,
            isTestContextActive,
            fenceEvaluation: liveFenceEvaluation,
            preconditionEvaluation,
            submittedDestinations: allTrackedDestinationsForReceipt,
            beforeValuesByDestination,
            submittedValuesByDestination: collectedSubmission.submittedValuesByDestination,
            unchangedDestinations: unchanged,
            blockedFields,
            skippedKeys,
            unsupportedKeys,
            readBackVerified: true,
            categoryBypassDestinations: activeCategoryBypassDestinations
          });
          const telemetryProductGid = resolveTelemetryReceiptProductGid({
            resolvedServerProductId,
            productGid,
            pieceId,
            isTestContextActive
          });
          const telemetryReceiptMeta = publishRepairReceiptToTelemetrySafe({
            authenticatedShop,
            telemetryProductGid,
            productTitle: hasNativeTitleBaseline ? currentNativeTitle : null,
            submissionId: callerSubmissionId,
            receiptSummary: zeroAttemptReceipt
          });

          if (hasIntendedThatFailed) {
              return Response.json({
                  intent: "executeRepairPlan", pieceId, success: false, status: "REPAIR_BLOCKED",
                  message: "No changes executed. Some requested changes were blocked or unsupported.",
                  fieldsUpdated: 0, legacyKeysRemoved: 0,
                  currentMetafields,
                  currentMetafieldTypes: currentMetafieldsTypes,
                  metafieldsReadComplete: hasMetafieldsBaseline,
                  primaryVariantId: verifiedSingleVariantGid,
                  variantCount,
                  variantTargetStatus,
                  currentVariantMetafields,
                  currentVariantMetafieldTypes,
                  currentVariantMetafieldIds,
                  variantMetafieldsReadComplete,
                  variantMetafieldsReadError,
                  repairPlan, proposedChanges, conflicts: {}, blockedFields, skippedKeys, unsupportedKeys, unchanged, attemptedDestinations, verifiedDestinations, unresolvedChanges, missingFields: [], unknownFields: [], readBackVerified: true,
                  variantTarget: resolvedVariantTargetForResponse,
                  fenceEvaluation: liveFenceEvaluation,
                  preconditionEvaluation,
                  outcomeReceipt: zeroAttemptReceipt,
                  telemetryReceiptMeta
              });
          }
          return Response.json({
              intent: "executeRepairPlan", pieceId, success: true, status: "NO_CHANGES_REQUIRED",
              fieldsUpdated: 0, legacyKeysRemoved: 0, message: "No intended changes required.",
              currentMetafields,
              currentMetafieldTypes: currentMetafieldsTypes,
              metafieldsReadComplete: hasMetafieldsBaseline,
              primaryVariantId: verifiedSingleVariantGid,
              variantCount,
              variantTargetStatus,
              currentVariantMetafields,
              currentVariantMetafieldTypes,
              currentVariantMetafieldIds,
              variantMetafieldsReadComplete,
              variantMetafieldsReadError,
              repairPlan, proposedChanges, conflicts: {}, blockedFields, skippedKeys, unsupportedKeys, unchanged, attemptedDestinations, verifiedDestinations, unresolvedChanges, missingFields: [], unknownFields: [], readBackVerified: true,
              variantTarget: resolvedVariantTargetForResponse,
              fenceEvaluation: liveFenceEvaluation,
              preconditionEvaluation,
              outcomeReceipt: zeroAttemptReceipt,
              telemetryReceiptMeta
          });
      }

      const writerResponse = await executeStagedRepairMutationsAndReadBack({
        admin,
        pieceId,
        productGid,
        isBenchV2OptIn,
        repairPlan,
        nativeChanges: sanitizedNativeChangesForExistingHelper,
        nativeInput,
        doNativeUpdate: getDoNativeUpdate(),
        doPriceUpdate,
        priceDestinationKey,
        priceVariantGid,
        newPriceString,
        doShippingWeightUpdate,
        shippingWeightInput,
        doImageAltUpdates,
        imageAltInputs,
        attemptedVariantMetafieldWrite,
        verifiedSingleVariantGid,
        variantCount,
        variantTargetStatus,
        resolvedVariantTargetForResponse,
        productCategory,
        hasMetafieldsBaseline,
        currentMetafields,
        currentMetafieldsTypes,
        currentVariantMetafields,
        currentVariantMetafieldTypes,
        currentVariantMetafieldIds,
        variantMetafieldsReadComplete,
        variantMetafieldsReadError,
        proposedChanges,
        setToShopify,
        deleteFromShopify,
        blockedFields,
        skippedKeys,
        unsupportedKeys,
        unchanged,
        attemptedDestinations,
        verifiedDestinations,
        unresolvedChanges
      });

      // ── STAGE F: POST-WRITE HONEST RECEIPT & NON-FATAL CACHE STAMP ──
      // Never re-invoke `executeStagedRepairMutationsAndReadBack` or downgrade
      // committed write status (`success` / `status` / `verifiedDestinations`) if
      // receipt extraction or in-memory cache publication encounters an issue.
      let writerPayload = null;
      if (writerResponse instanceof Response) {
        try {
          writerPayload = await writerResponse.clone().json();
        } catch {
          return writerResponse;
        }
      } else if (isPlainRecordObject(writerResponse)) {
        writerPayload = writerResponse;
      }

      if (!isPlainRecordObject(writerPayload)) {
        return writerResponse;
      }

      const afterValuesByDestination = buildAfterValuesByDestinationSnapshot({
        trackedDestinations: allTrackedDestinationsForReceipt,
        writerPayload
      });

      const returnedVerified = Array.isArray(writerPayload.verifiedDestinations)
        ? writerPayload.verifiedDestinations
        : [];
      const returnedBlocked = isPlainRecordObject(writerPayload.blockedFields)
        ? writerPayload.blockedFields
        : {};
      const returnedUnresolved = isPlainRecordObject(writerPayload.unresolvedChanges)
        ? writerPayload.unresolvedChanges
        : {};
      const returnedConflicts = isPlainRecordObject(writerPayload.conflicts)
        ? writerPayload.conflicts
        : {};
      const returnedSkipped = Array.isArray(writerPayload.skippedKeys)
        ? writerPayload.skippedKeys
        : [];
      const returnedUnsupported = Array.isArray(writerPayload.unsupportedKeys)
        ? writerPayload.unsupportedKeys
        : [];
      const returnedUnchanged = Array.isArray(writerPayload.unchanged)
        ? writerPayload.unchanged
        : [];

      const derivedUnconfirmedDestinations = attemptedDestinations.filter((dest) => {
        if (returnedVerified.includes(dest)) return false;
        if (Object.prototype.hasOwnProperty.call(returnedBlocked, dest)) return false;
        if (returnedUnsupported.includes(dest)) return false;
        if (returnedSkipped.includes(dest)) return false;
        if (returnedUnchanged.includes(dest)) return false;

        const unresEntry = returnedUnresolved[dest] ?? returnedConflicts[dest] ?? null;
        if (!unresEntry) {
          return true;
        }
        const reasonStr =
          typeof unresEntry === "object" && typeof unresEntry.reason === "string"
            ? unresEntry.reason
            : JSON.stringify(unresEntry);
        return /unverified|missing from read-back|unknown|transport error|api error/i.test(
          reasonStr
        );
      });

      const submittedValuesWithDeletes = {
        ...collectedSubmission.submittedValuesByDestination
      };
      for (
        let i = 0;
        i < collectedSubmission.normalizedDeleteDestinations.length;
        i += 1
      ) {
        const delDest = collectedSubmission.normalizedDeleteDestinations[i];
        if (!Object.prototype.hasOwnProperty.call(submittedValuesWithDeletes, delDest)) {
          submittedValuesWithDeletes[delDest] = null;
        }
      }

      const postWriteReceipt = buildRepairOutcomeReceiptSummary({
        productId: resolvedServerProductId || productGid,
        variantTargetId: writerPayload.variantTarget || resolvedVariantTargetForResponse,
        executionMode,
        isTestContextActive,
        fenceEvaluation: liveFenceEvaluation,
        preconditionEvaluation,
        submittedDestinations: allTrackedDestinationsForReceipt,
        beforeValuesByDestination,
        afterValuesByDestination,
        submittedValuesByDestination: submittedValuesWithDeletes,
        verifiedDestinations: returnedVerified,
        unchangedDestinations: returnedUnchanged,
        blockedFields: returnedBlocked,
        skippedKeys: returnedSkipped,
        unsupportedKeys: returnedUnsupported,
        unresolvedChanges: returnedUnresolved,
        conflicts: returnedConflicts,
        unconfirmedDestinations: derivedUnconfirmedDestinations,
        readBackVerified: writerPayload.readBackVerified === true,
        categoryBypassDestinations: activeCategoryBypassDestinations
      });

      const resolvedTitleAfterWrite =
        typeof writerPayload.nativeTargets?.productTitle === "string"
          ? writerPayload.nativeTargets.productTitle
          : hasNativeTitleBaseline
            ? currentNativeTitle
            : null;

      const telemetryProductGid = resolveTelemetryReceiptProductGid({
        resolvedServerProductId,
        productGid,
        pieceId,
        isTestContextActive
      });

      const telemetryReceiptMeta = publishRepairReceiptToTelemetrySafe({
        authenticatedShop,
        telemetryProductGid,
        productTitle: resolvedTitleAfterWrite,
        submissionId: callerSubmissionId,
        receiptSummary: postWriteReceipt
      });

      return Response.json(
        {
          ...writerPayload,
          fenceEvaluation: liveFenceEvaluation,
          preconditionEvaluation,
          outcomeReceipt: postWriteReceipt,
          telemetryReceiptMeta
        },
        {
          status:
            writerResponse instanceof Response ? writerResponse.status : 200
        }
      );
    }

    if (intent === "saveMetafields" || intent === "saveProduct") {
      const loaderRes = await loaderAction({ request: unconsumedRequestClone });
      if (loaderRes instanceof Response) {
        return loaderRes;
      }
      return Response.json(loaderRes);
    }

    if (intent === "geoLookup" || intent === "tab2AutoFill" || intent === "titleParse" || intent === "visionScan" || intent === "fullRescan" || intent === "tab3FullRescan" || intent === "generateDescription") {
      const autofillRes = await executeAutofill(intent, body, admin);
      if (autofillRes instanceof Response) {
        return autofillRes;
      }
      return Response.json(autofillRes);
    }

    const targetId = body.get("pieceId") || body.get("productId") || null;
    const unsupportedErrMsg = `Unsupported action intent "${intent || "unknown"}" on /app/meta-injector-api: no writer handler is implemented for this operation.`;
    return Response.json({
      intent: intent || "unknown",
      pieceId: targetId,
      productId: targetId,
      success: false,
      status: "UNSUPPORTED_INTENT",
      message: unsupportedErrMsg,
      error: unsupportedErrMsg,
      errors: [{ message: unsupportedErrMsg }]
    });
  } catch (error) {
    if (error instanceof Response) {
      throw error;
    }
    if (matchingContext) {
      return Response.json({
        intent: matchingContext.intent,
        readOnly: true,
        requestId: matchingContext.requestId,
        pieceId: matchingContext.pieceId,
        success: false,
        isComplete: false,
        error: error.message,
        errors: [error.message]
      }, { status: 500 });
    }
    return Response.json({ success: false, intent: "unknown", error: error.message }, { status: 500 });
  }
};