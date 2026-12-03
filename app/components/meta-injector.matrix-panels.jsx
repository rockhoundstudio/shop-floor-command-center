// ==========================================================================
// ROCKHOUND STUDIO — MATRIX ORCHESTRATOR & DIAGNOSTIC PRESENTATIONAL PANELS
// File: app/components/meta-injector.matrix-panels.jsx
// Pure browser-safe presentational components extracted from
// app/routes/app.meta-injector.matrix.jsx (Panels 1–5).
// Zero server/DB/network imports, zero automatic fetches, zero writes.
// ==========================================================================

import React from "react";
import { BlockStack, Card, Text, Banner, Button, InlineStack, Box, Badge } from "@shopify/polaris";
import {
  CHANNEL_FLOW_CONSUMERS,
  CHANNEL_FLOW_EPISTEMIC_STAGES,
  CHANNEL_FLOW_SOURCE_STATES,
  INITIAL_CHANNEL_MAPPING_SNAPSHOT_REGISTRY,
  evaluateProductChannelAndCategoryFlow
} from "../utils/meta-injector.constants.jsx";
import {
  buildCanonicalCandidateBundle,
  evaluateProductReferenceMatchReadiness,
  validArray,
  validObj
} from "../utils/meta-injector.standardized.jsx";

const MATRIX_EXACT_PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;

function isMatrixExactProductGid(rawVal) {
  return typeof rawVal === "string" && MATRIX_EXACT_PRODUCT_GID_REGEX.test(rawVal.trim());
}

/**
- Pure adapter that converts a loaded Matrix `manifestData[productId]` record
- (plus optional validated `referenceMatchResultsByProduct[productId]`) into
- the exact snapshot contract consumed by `evaluateProductChannelAndCategoryFlow`
- without inventing completeness flags, variant metafields, or unqueried definitions.
 *
- Why explicit flags matter for Matrix (`executeLoadProductData`):
- - `executeLoadProductData` fetches `metafields(first: 250)` WITHOUT `pageInfo.hasNextPage`,
-   does NOT read `PRODUCT` or `PRODUCTVARIANT` `metafieldDefinitions` (unless a fresh,
-   complete `resolveStandardizedCandidates` record is present for `shopify.*`), and
-   does NOT read `currentVariantMetafields`, `vendor`, `handle`, `status`, `sku`, or `barcode`.
- - Setting `metafieldsReadComplete: false`, `defsReadComplete: false`,
-   `variantMetafieldsReadComplete: false`, and `variantDefsReadComplete: false`
-   guarantees that positive saved `custom.*` / `shopify.*` values present in
-   `currentMetafields` ARE reported accurately, while any absent/unpaginated
-   metafield, variant attribute, or uninspected definition constraint remains
-   honestly `UNKNOWN` (`UNREAD_OR_INCOMPLETE`), NEVER converted to absent,
-   intentional blank, category-ineligible, or failed sync.
 */
export function adaptMatrixManifestForChannelFlow({
  productId,
  manifest,
  productState = null,
  baselineMeta = null,
  RepairHistoryEntry = null,
  rawStandardizedCandidates = null,
  refMatchResult = null,
  refMatchStatus = null,
  pendingReferenceMatch = null
} = {}) {
  const cleanProductId = typeof productId === "string" ? productId.trim() : "";
  if (!isMatrixExactProductGid(cleanProductId) || !manifest || typeof manifest !== "object") {
    return {
      usable: false,
      readHealth: "unloaded",
      readHealthTone: "new",
      readHealthReason: "Manifest baseline is not loaded in browser state.",
      revisionSignature: `unloaded::${cleanProductId || "none"}`,
      adaptedSnapshot: null,
      hasFreshRefMatch: false
    };
  }

  const nt = manifest.nativeTargets && typeof manifest.nativeTargets === "object"
    ? manifest.nativeTargets
    : null;
  const manifestProductId =
    (typeof nt?.productId === "string" && nt.productId.trim()) ||
    (typeof manifest.productId === "string" && manifest.productId.trim()) ||
    null;

  if (!manifestProductId || manifestProductId !== cleanProductId) {
    return {
      usable: false,
      readHealth: "identity_mismatch",
      readHealthTone: "critical",
      readHealthReason: `Manifest productId (${manifestProductId || "missing"}) does not match row product GID (${cleanProductId}).`,
      revisionSignature: `mismatch::${cleanProductId}::${manifestProductId || "none"}`,
      adaptedSnapshot: null,
      hasFreshRefMatch: false
    };
  }

  const diag = validObj(manifest.diagnostics);
  const hasExplicitReadFailure =
    manifest.success === false ||
    manifest.readBackVerified === false ||
    diag.shopifyRead === "Failed" ||
    Boolean(nt?.loadError);
  const hasPartialNativeRead = Boolean(nt && nt.isComplete === false);
  const stateLabel = typeof productState?.status === "string" ? productState.status : "";

  const hasCurrentMetafieldsObj = Boolean(
    manifest.currentMetafields &&
      typeof manifest.currentMetafields === "object" &&
      !Array.isArray(manifest.currentMetafields)
  );

  if (!hasCurrentMetafieldsObj && !nt) {
    return {
      usable: false,
      readHealth: "failed_read",
      readHealthTone: "critical",
      readHealthReason:
        nt?.loadError ||
        diag.error ||
        "Manifest lacks both nativeTargets and currentMetafields.",
      revisionSignature: `failed::${cleanProductId}`,
      adaptedSnapshot: null,
      hasFreshRefMatch: false
    };
  }

  // Check whether `refMatchResult` is bound, complete, and fresh for this exact product & category
  const baselineCatObj =
    manifest.productCategory !== undefined
      ? manifest.productCategory
      : nt?.category !== undefined
        ? nt.category
        : undefined;
  const hasCategoryProperty =
    Object.prototype.hasOwnProperty.call(manifest, "productCategory") ||
    Boolean(nt && Object.prototype.hasOwnProperty.call(nt, "category"));
  const productCategoryReadComplete = Boolean(
    hasCategoryProperty && !hasExplicitReadFailure
  );

  let effectiveRefMatchEnvelope = null;
  let hasFreshRefMatch = false;

  if (
    refMatchResult &&
    typeof refMatchResult === "object" &&
    refMatchResult.pieceId === cleanProductId &&
    refMatchResult.intent === "resolveStandardizedCandidates" &&
    refMatchResult.readOnly === true &&
    refMatchResult.success === true &&
    refMatchResult.isComplete === true
  ) {
    const candidateBundle = buildCanonicalCandidateBundle(rawStandardizedCandidates || {});
    const readiness = evaluateProductReferenceMatchReadiness({
      productId: cleanProductId,
      data: manifest,
      rawCandidates: rawStandardizedCandidates || {},
      refMatchResult,
      refMatchStatus,
      pendingReferenceMatch
    });
    const baselineCatId = baselineCatObj?.id || null;
    const matchCatId = refMatchResult.productCategory?.id || null;
    const categoryConsistent =
      refMatchResult.productCategory === undefined || baselineCatId === matchCatId;

    const statusSupersedesMatch = Boolean(
      refMatchStatus &&
        ((refMatchStatus.state === "submitting" ||
          refMatchStatus.state === "awaiting_response" ||
          refMatchStatus.state === "failed" ||
          refMatchStatus.state === "cancelled" ||
          refMatchStatus.state === "discarded_stale") &&
          (!refMatchStatus.requestId ||
            refMatchStatus.requestId !== refMatchResult.requestId))
    );

    if (
      categoryConsistent &&
      !statusSupersedesMatch &&
      (!candidateBundle.hasSupported || readiness.state === "matched_complete")
    ) {
      hasFreshRefMatch = true;
      effectiveRefMatchEnvelope = {
        ...refMatchResult,
        defsReadComplete:
          typeof refMatchResult.defsReadComplete === "boolean"
            ? refMatchResult.defsReadComplete
            : true
      };
    }
  }

  // Only treat metafieldsReadComplete as true if an explicit boolean true was supplied on the manifest
  // (executeLoadProductData does not paginate metafields beyond 250, so default is false -> unread blanks stay UNKNOWN).
  const metafieldsReadComplete =
    manifest.metafieldsReadComplete === true && !hasExplicitReadFailure;
  const defsReadComplete =
    manifest.defsReadComplete === true && !hasExplicitReadFailure;

  const mfKeysCount = hasCurrentMetafieldsObj
    ? Object.keys(manifest.currentMetafields).length
    : 0;
  const loadedAtStamp =
    (typeof baselineMeta?.loadedAt === "string" && baselineMeta.loadedAt) ||
    (typeof manifest.loadedAt === "string" && manifest.loadedAt) ||
    (typeof RepairHistoryEntry?.completedAt === "string" && RepairHistoryEntry.completedAt) ||
    null;

  let readHealth = "partial_matrix_read";
  let readHealthTone = "info";
  let readHealthReason =
    "Matrix loadProductData snapshot: observed saved product metafields & category inspected; unpaginated product metafield absence, variant metafields, and full live definition constraints remain UNKNOWN until opened in Bench V2.";

  if (hasExplicitReadFailure) {
    readHealth = "degraded_or_failed_read";
    readHealthTone = "critical";
    readHealthReason =
      nt?.loadError ||
      diag.error ||
      (manifest.readBackVerified === false
        ? "Last repair read-back verification reported a mismatch or incomplete read."
        : "Product load reported an error; unobserved fields remain UNKNOWN.");
  } else if (hasPartialNativeRead) {
    readHealth = "incomplete_native_pagination";
    readHealthTone = "warning";
    readHealthReason =
      "Variants or media pagination did not complete in Matrix loadProductData; variant/media-dependent checks remain UNKNOWN.";
  } else if (refMatchStatus?.state === "discarded_stale") {
    readHealth = "stale_ref_match_discarded";
    readHealthTone = "warning";
    readHealthReason =
      "Stale standardized reference match was ignored; open in Bench V2 or re-run Match Reference Choices.";
  }

  const revisionSignature = [
    cleanProductId,
    loadedAtStamp || "session_load",
    baselineCatObj?.id || "unassigned",
    readHealth,
    stateLabel || "no_state",
    String(mfKeysCount),
    hasFreshRefMatch ? (refMatchResult?.requestId || "ref_fresh") : "no_ref_match"
  ].join("::");

  const adaptedSnapshot = {
    productId: cleanProductId,
    productTitle:
      typeof nt?.productTitle === "string"
        ? nt.productTitle
        : typeof manifest.productTitle === "string"
          ? manifest.productTitle
          : "",
    descriptionHtml:
      typeof nt?.descriptionHtml === "string"
        ? nt.descriptionHtml
        : typeof manifest.descriptionHtml === "string"
          ? manifest.descriptionHtml
          : undefined,
    productCategory: productCategoryReadComplete ? (baselineCatObj || null) : undefined,
    productCategoryReadComplete,
    nativeTargets: nt || undefined,
    currentMetafields: hasCurrentMetafieldsObj ? manifest.currentMetafields : null,
    currentMetafieldTypes: validObj(manifest.currentMetafieldTypes),
    metafieldsReadComplete,
    currentVariantMetafields:
      manifest.currentVariantMetafields &&
      typeof manifest.currentVariantMetafields === "object" &&
      !Array.isArray(manifest.currentVariantMetafields)
        ? manifest.currentVariantMetafields
        : null,
    variantMetafieldsReadComplete:
      manifest.variantMetafieldsReadComplete === true && !hasExplicitReadFailure,
    liveDefinitions:
      manifest.liveDefinitions &&
      typeof manifest.liveDefinitions === "object" &&
      !Array.isArray(manifest.liveDefinitions)
        ? manifest.liveDefinitions
        : null,
    defsReadComplete,
    categoryEligibilityByDestination: hasFreshRefMatch
      ? validObj(effectiveRefMatchEnvelope?.categoryEligibility)
      : validObj(manifest.categoryEligibilityByDestination),
    liveVariantDefinitions: null,
    variantDefsReadComplete: false,
    standardizedReferenceResolutions: effectiveRefMatchEnvelope
  };

  return {
    usable: true,
    readHealth,
    readHealthTone,
    readHealthReason,
    loadedAtStamp,
    revisionSignature,
    adaptedSnapshot,
    hasFreshRefMatch
  };
}

function formatCohortBadgeLabel(cohortId) {
  if (cohortId === "gemstones_finished_stone_artwork") {
    return "Gemstones Stone Art";
  }
  if (cohortId === "jewelry_making_material_exception") {
    return "BQH / Jewelry-Making Material Exception";
  }
  if (cohortId === "purchased_hardware_accessory_exception") {
    return "Standalone Hardware / Accessory Exception";
  }
  if (cohortId === "unassigned_category") {
    return "Unassigned Category";
  }
  if (cohortId === "unknown_category_unread") {
    return "UNKNOWN (Category Unread)";
  }
  return cohortId || "Other Assigned Category";
}

function resolveCohortBadgeTone(cohortId) {
  if (cohortId === "gemstones_finished_stone_artwork") return "success";
  if (
    cohortId === "jewelry_making_material_exception" ||
    cohortId === "purchased_hardware_accessory_exception"
  ) {
    return "info";
  }
  if (cohortId === "unknown_category_unread" || cohortId === "unassigned_category") {
    return "warning";
  }
  return "new";
}

/**
- Collapsible READ-ONLY Loaded-Stock Channel & Category Flow Summary Panel
- for `app/routes/app.meta-injector.matrix.jsx` (Step 5 integration caller).
 *
- Explicit Props Contract for Step 5 Caller (`OperationsMatrixTab`):
- - `totalCatalogProductCount`: number (`safeProducts.length` — distinguishes loaded subset from total catalog)
- - `queueIds`: string[] (ordered selected product GIDs)
- - `manifestData`: Record<productGid, manifestObj> (observed loaded Matrix baselines)
- - `productStates`: Record<productGid, { status, logs }> (optional observed per-product load/exec status)
- - `baselineMetaByProduct`: Record<productGid, { loadedAt }> (optional observed load timestamps)
- - `repairHistory`: Record<productGid, historyObj> (optional post-repair verification records)
- - `standardizedCandidatesByProduct`: Record<productGid, candidatesObj> (optional staged Vision candidates)
- - `referenceMatchResultsByProduct`: Record<productGid, matchRecord> (optional read-only reference match records)
- - `referenceMatchStatusByProduct`: Record<productGid, statusRecord> (optional match status records)
- - `pendingReferenceMatch`: object | null (optional in-flight match lock)
- - `selectedBenchId`: string | null (optional currently focused bench GID)
- - `isLoadingData`: boolean
- - `isExecuting`: boolean
- - `onSelectBenchItem`: optional `(productGid: string) => void` (focuses loaded item in Matrix without writing)
 *
- Verified Deep-Link Contract to Bench V2 (`app/routes/app.bench-v2.jsx` lines 162–188):
- - `BenchV2Route` loader reads `url.searchParams.get("productId")` and accepts any exact
-   `gid://shopify/Product/<digits>` string (`/app/bench-v2?productId=${encodeURIComponent(productId)}`).
- - Rendered strictly as a user-clicked link (`target="_self"` or new tab via browser choice; never auto-navigated).
 */
export function LoadedStockChannelFlowSummaryPanel({
  totalCatalogProductCount = 0,
  queueIds = [],
  manifestData = {},
  productStates = {},
  baselineMetaByProduct = {},
  repairHistory = {},
  standardizedCandidatesByProduct = {},
  referenceMatchResultsByProduct = {},
  referenceMatchStatusByProduct = {},
  pendingReferenceMatch = null,
  selectedBenchId = null,
  isLoadingData = false,
  isExecuting = false,
  onSelectBenchItem = null
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [cohortFilter, setCohortFilter] = React.useState("ALL");
  const [expandedProductIds, setExpandedProductIds] = React.useState({});

  const safeManifestMap = validObj(manifestData);
  const safeQueueIds = validArray(queueIds);
  const safeStatesMap = validObj(productStates);
  const safeBaselineMetaMap = validObj(baselineMetaByProduct);
  const safeHistoryMap = validObj(repairHistory);
  const safeCandidatesMap = validObj(standardizedCandidatesByProduct);
  const safeRefResultsMap = validObj(referenceMatchResultsByProduct);
  const safeRefStatusMap = validObj(referenceMatchStatusByProduct);

  // Build ordered list of loaded product GIDs (queue order first, then any other loaded manifest GID)
  const orderedLoadedProductIds = React.useMemo(() => {
    const seen = new Set();
    const ordered = [];
    safeQueueIds.forEach((rawId) => {
      if (isMatrixExactProductGid(rawId)) {
        const clean = rawId.trim();
        if (safeManifestMap[clean] && !seen.has(clean)) {
          seen.add(clean);
          ordered.push(clean);
        }
      }
    });
    Object.keys(safeManifestMap).forEach((rawId) => {
      if (isMatrixExactProductGid(rawId)) {
        const clean = rawId.trim();
        if (safeManifestMap[clean] && !seen.has(clean)) {
          seen.add(clean);
          ordered.push(clean);
        }
      }
    });
    return ordered;
  }, [safeQueueIds, safeManifestMap]);

  const loadedCount = orderedLoadedProductIds.length;
  const safeTotalCatalog =
    typeof totalCatalogProductCount === "number" && Number.isFinite(totalCatalogProductCount) && totalCatalogProductCount >= 0
      ? Math.floor(totalCatalogProductCount)
      : 0;
  const unloadedCatalogCount =
    safeTotalCatalog > loadedCount ? safeTotalCatalog - loadedCount : 0;

  // Evaluate ONLY when panel is expanded so collapsed rendering costs zero work and triggers zero side effects
  const evaluatedStockSummary = React.useMemo(() => {
    if (!isOpen || loadedCount === 0) {
      return null;
    }

    const rows = [];
    const cohortCounts = {
      gemstones_finished_stone_artwork: 0,
      jewelry_making_material_exception: 0,
      purchased_hardware_accessory_exception: 0,
      other_assigned_category: 0,
      unassigned_category: 0,
      unknown_category_unread: 0,
      unusable_or_failed: 0
    };

    for (let i = 0; i < orderedLoadedProductIds.length; i += 1) {
      const pid = orderedLoadedProductIds[i];
      const manifest = safeManifestMap[pid];
      const adapted = adaptMatrixManifestForChannelFlow({
        productId: pid,
        manifest,
        productState: safeStatesMap[pid] || null,
        baselineMeta: safeBaselineMetaMap[pid] || null,
        RepairHistoryEntry: safeHistoryMap[pid] || null,
        rawStandardizedCandidates: safeCandidatesMap[pid] || null,
        refMatchResult: safeRefResultsMap[pid] || null,
        refMatchStatus: safeRefStatusMap[pid] || null,
        pendingReferenceMatch
      });

      if (!adapted.usable || !adapted.adaptedSnapshot) {
        cohortCounts.unusable_or_failed += 1;
        rows.push({
          productId: pid,
          productTitle:
            manifest?.nativeTargets?.productTitle ||
            manifest?.productTitle ||
            pid,
          usable: false,
          adapted,
          evaluation: null,
          geologyPopulatedCount: 0,
          geologyTotalCount: 0,
          wearablePopulatedCount: 0,
          retainedShopifyRefCount: 0,
          qualifiedValueCount: 0,
          metaProseMatchedCount: 0,
          deepLinkHref: isMatrixExactProductGid(pid)
            ? `/app/bench-v2?productId=${encodeURIComponent(pid)}`
            : null
        });
        continue;
      }

      const evaluation = evaluateProductChannelAndCategoryFlow({
        snapshot: adapted.adaptedSnapshot
      });

      const cid = evaluation.cohort.cohortId;
      if (Object.prototype.hasOwnProperty.call(cohortCounts, cid)) {
        cohortCounts[cid] += 1;
      } else {
        cohortCounts.other_assigned_category += 1;
      }

      const geoFacts = evaluation.factEvaluations.filter(
        (f) => f.groupId === "geology_custom_and_references"
      );
      const geoPopulated = geoFacts.filter(
        (f) =>
          f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT ||
          f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION ||
          f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED ||
          f.sourceState === CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA
      ).length;

      const wearableFacts = evaluation.factEvaluations.filter(
        (f) => f.groupId === "wearable_setting_and_measurements"
      );
      const wearablePopulated = wearableFacts.filter(
        (f) =>
          f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT ||
          f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION ||
          f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED ||
          f.sourceState === CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA
      ).length;

      const retainedShopifyRefCount = evaluation.factEvaluations.filter(
        (f) =>
          f.namespace === "shopify" &&
          Array.isArray(f.savedReferenceGids) &&
          f.savedReferenceGids.length > 0
      ).length;

      const qualifiedValueCount = evaluation.factEvaluations.filter(
        (f) => Array.isArray(f.qualifications) && f.qualifications.length > 0
      ).length;

      const metaProseMatchedCount = evaluation.factEvaluations.filter(
        (f) =>
          f.byConsumer?.meta_facebook_instagram?.epistemicStage ===
          CHANNEL_FLOW_EPISTEMIC_STAGES.PRESENT_IN_MAPPED_SOURCE
      ).length;

      rows.push({
        productId: pid,
        productTitle: evaluation.productTitle || pid,
        usable: true,
        adapted,
        evaluation,
        geologyPopulatedCount: geoPopulated,
        geologyTotalCount: geoFacts.length,
        wearablePopulatedCount: wearablePopulated,
        wearableTotalCount: wearableFacts.length,
        retainedShopifyRefCount,
        qualifiedValueCount,
        metaProseMatchedCount,
        deepLinkHref: isMatrixExactProductGid(pid)
          ? `/app/bench-v2?productId=${encodeURIComponent(pid)}`
          : null
      });
    }

    return {
      rows,
      cohortCounts
    };
  }, [
    isOpen,
    loadedCount,
    orderedLoadedProductIds,
    safeManifestMap,
    safeStatesMap,
    safeBaselineMetaMap,
    safeHistoryMap,
    safeCandidatesMap,
    safeRefResultsMap,
    safeRefStatusMap,
    pendingReferenceMatch
  ]);

  const toggleProductDetails = (productId) => {
    setExpandedProductIds((prev) => ({
      ...prev,
      [productId]: !prev[productId]
    }));
  };

  const filteredRows = React.useMemo(() => {
    if (!evaluatedStockSummary?.rows) return [];
    if (cohortFilter === "ALL") return evaluatedStockSummary.rows;
    return evaluatedStockSummary.rows.filter((r) => {
      if (cohortFilter === "UNUSABLE_OR_FAILED") return !r.usable;
      return r.evaluation?.cohort?.cohortId === cohortFilter;
    });
  }, [evaluatedStockSummary, cohortFilter]);

  return (
    <Box padding="300" background="bg-surface-secondary" borderRadius="200" borderColor="border" borderWidth="1">
      <BlockStack gap="200">
        <InlineStack align="space-between" blockAlign="center" wrap>
          <InlineStack gap="200" blockAlign="center" wrap>
            <Badge tone="info">Read-Only Channel Flow Audit</Badge>
            <Text as="h4" variant="headingSm" fontWeight="bold">
              Loaded-Stock Category, Geology/Wearable &amp; Multi-Consumer Flow Summary
            </Text>
            <Badge tone={loadedCount > 0 ? "success" : "new"}>
              {safeTotalCatalog > 0
                ? `Loaded: ${loadedCount} of ${safeTotalCatalog} catalog product(s)`
                : `Loaded: ${loadedCount} product(s)`}
            </Badge>
            {unloadedCatalogCount > 0 && (
              <Badge tone="warning">
                {`Not Loaded (UNKNOWN): ${unloadedCatalogCount}`}
              </Badge>
            )}
          </InlineStack>

          <Button
            size="slim"
            variant={isOpen ? "primary" : "secondary"}
            onClick={() => setIsOpen((prev) => !prev)}
            ariaExpanded={isOpen}
          >
            {isOpen ? "Hide Channel Flow Summary" : `Inspect Loaded Stock Flow (${loadedCount})`}
          </Button>
        </InlineStack>

        <Text as="p" variant="bodySm" tone="subdued">
          Read-only summary of <strong>currently loaded Matrix baselines only</strong> (zero bulk reads, zero writes, zero category flips). Unloaded catalog items, unpaginated metafield absence beyond 250, variant <code>mm-google-shopping.*</code> metafields, unqueried live <code>MetafieldDefinition</code> constraints, and external channel receipt/approval/display remain explicitly <strong>UNKNOWN</strong> until inspected in Bench V2 or external channel consoles.
        </Text>

        {isOpen && (
          <Box padding="300" background="bg-surface" borderRadius="200" borderColor="border" borderWidth="1">
            <BlockStack gap="300">
              {(isLoadingData || isExecuting) && (
                <Banner tone="warning" title="Matrix operation currently in flight">
                  <Text as="p" variant="bodySm">
                    {isLoadingData
                      ? "Product baselines are actively loading; counts below reflect only manifests received so far."
                      : "An execution pipeline is currently running; wait for completion before relying on final revision states."}
                  </Text>
                </Banner>
              )}

              {loadedCount === 0 || !evaluatedStockSummary ? (
                <Banner tone="info" title="No product baselines loaded into Matrix state yet">
                  <Text as="p" variant="bodySm">
                    Select products in Column 1 and click <strong>GENERATE REPAIR PLAN (LOAD DATA)</strong> above to inspect loaded category/geology/wearable flow here, or open any product directly in <strong>Bench V2</strong> for full single-product variant + live definition constraint verification.
                  </Text>
                </Banner>
              ) : (
                <>
                  {/* Dynamic Loaded-Cohort Breakdown & Filter Bar (Never Hardcoded 44/4/2) */}
                  <Box padding="200" background="bg-surface-secondary" borderRadius="150" borderColor="border" borderWidth="1">
                    <BlockStack gap="200">
                      <InlineStack align="space-between" blockAlign="center" wrap>
                        <InlineStack gap="150" wrap>
                          <Badge tone="success">
                            {`Gemstones Stone Art: ${evaluatedStockSummary.cohortCounts.gemstones_finished_stone_artwork}`}
                          </Badge>
                          <Badge tone="info">
                            {`BQH / Material Exceptions: ${evaluatedStockSummary.cohortCounts.jewelry_making_material_exception}`}
                          </Badge>
                          <Badge tone="info">
                            {`Hardware / Accessory Exceptions: ${evaluatedStockSummary.cohortCounts.purchased_hardware_accessory_exception}`}
                          </Badge>
                          {evaluatedStockSummary.cohortCounts.other_assigned_category > 0 && (
                            <Badge>
                              {`Other Category: ${evaluatedStockSummary.cohortCounts.other_assigned_category}`}
                            </Badge>
                          )}
                          {evaluatedStockSummary.cohortCounts.unassigned_category > 0 && (
                            <Badge tone="warning">
                              {`Unassigned Category: ${evaluatedStockSummary.cohortCounts.unassigned_category}`}
                            </Badge>
                          )}
                          {evaluatedStockSummary.cohortCounts.unknown_category_unread > 0 && (
                            <Badge tone="warning">
                              {`Category Unread (UNKNOWN): ${evaluatedStockSummary.cohortCounts.unknown_category_unread}`}
                            </Badge>
                          )}
                          {evaluatedStockSummary.cohortCounts.unusable_or_failed > 0 && (
                            <Badge tone="critical">
                              {`Failed / Mismatched Load: ${evaluatedStockSummary.cohortCounts.unusable_or_failed}`}
                            </Badge>
                          )}
                        </InlineStack>

                        <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12px" }}>
                          <label htmlFor="matrix-flow-cohort-filter" style={{ fontWeight: 600, color: "#334155" }}>
                            Filter Loaded Cohort:
                          </label>
                          <select
                            id="matrix-flow-cohort-filter"
                            value={cohortFilter}
                            onChange={(e) => setCohortFilter(e.target.value)}
                            style={{
                              padding: "4px 8px",
                              borderRadius: "6px",
                              border: "1px solid #cbd5e1",
                              fontSize: "12px",
                              backgroundColor: "#ffffff"
                            }}
                          >
                            <option value="ALL">{`All Loaded (${evaluatedStockSummary.rows.length})`}</option>
                            <option value="gemstones_finished_stone_artwork">
                              {`Gemstones Stone Art (${evaluatedStockSummary.cohortCounts.gemstones_finished_stone_artwork})`}
                            </option>
                            <option value="jewelry_making_material_exception">
                              {`BQH / Material Exceptions (${evaluatedStockSummary.cohortCounts.jewelry_making_material_exception})`}
                            </option>
                            <option value="purchased_hardware_accessory_exception">
                              {`Hardware / Accessory Exceptions (${evaluatedStockSummary.cohortCounts.purchased_hardware_accessory_exception})`}
                            </option>
                            <option value="other_assigned_category">
                              {`Other Assigned Category (${evaluatedStockSummary.cohortCounts.other_assigned_category})`}
                            </option>
                            <option value="unassigned_category">
                              {`Unassigned Category (${evaluatedStockSummary.cohortCounts.unassigned_category})`}
                            </option>
                            <option value="unknown_category_unread">
                              {`Category Unread (${evaluatedStockSummary.cohortCounts.unknown_category_unread})`}
                            </option>
                            {evaluatedStockSummary.cohortCounts.unusable_or_failed > 0 && (
                              <option value="UNUSABLE_OR_FAILED">
                                {`Failed / Mismatched (${evaluatedStockSummary.cohortCounts.unusable_or_failed})`}
                              </option>
                            )}
                          </select>
                        </div>
                      </InlineStack>

                      <details style={{ fontSize: "12px", color: "#475569" }}>
                        <summary style={{ cursor: "pointer", fontWeight: "600" }}>
                          8-Consumer Evidence Boundaries &amp; Matrix Read Limits (Click to expand)
                        </summary>
                        <div style={{ marginTop: "6px", lineHeight: 1.5 }}>
                          <div>
                            {"\u2022"} <strong>Separate Consumers ({CHANNEL_FLOW_CONSUMERS.length}):</strong>{" "}
                            {CHANNEL_FLOW_CONSUMERS.map((c) => `${c.label} [${INITIAL_CHANNEL_MAPPING_SNAPSHOT_REGISTRY[c.consumerId]?.mappingStatus || "unknown"}]`).join(" | ")}.
                          </div>
                          <div>
                            {"\u2022"} <strong>Matrix vs. Bench V2 Boundary:</strong> Legacy Matrix{" "}
                            <code>loadProductData</code> does not load <code>PRODUCTVARIANT</code>{" "}
                            <code>mm-google-shopping.*</code> metafields, full paginated{" "}
                            <code>MetafieldDefinition</code> category constraints, or{" "}
                            <code>vendor</code>/<code>handle</code>/<code>status</code>/<code>sku</code>/<code>barcode</code>. Those fields stay{" "}
                            <strong>UNKNOWN</strong> here (never reported as blank, ineligible, or failed). Click{" "}
                            <strong>Open in Bench V2</strong> on any row for full single-product verification and exact-approval review.
                          </div>
                        </div>
                      </details>
                    </BlockStack>
                  </Box>

                  {/* Loaded Products Flow Table */}
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", backgroundColor: "#ffffff" }}>
                      <thead>
                        <tr style={{ backgroundColor: "#f1f5f9", borderBottom: "2px solid #cbd5e1", textAlign: "left" }}>
                          <th style={{ padding: "8px" }}>Loaded Product &amp; Revision</th>
                          <th style={{ padding: "8px" }}>Shopify Category &amp; Cohort</th>
                          <th style={{ padding: "8px" }}>Observed Geology</th>
                          <th style={{ padding: "8px" }}>Observed Wearable / Hardware</th>
                          <th style={{ padding: "8px" }}>Retained Refs &amp; Qualifications</th>
                          <th style={{ padding: "8px" }}>Consumer Snapshot Boundary</th>
                          <th style={{ padding: "8px" }}>Inspect / Deep Link</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredRows.map((row) => {
                          const isSelectedOnMatrixBench = Boolean(
                            selectedBenchId && selectedBenchId === row.productId
                          );
                          const isExpanded = Boolean(expandedProductIds[row.productId]);

                          if (!row.usable || !row.evaluation) {
                            return (
                              <tr
                                key={row.productId}
                                style={{
                                  borderBottom: "1px solid #e2e8f0",
                                  backgroundColor: "#fff5f5",
                                  verticalAlign: "top"
                                }}
                              >
                                <td style={{ padding: "8px", wordBreak: "break-word" }}>
                                  <div style={{ fontWeight: 700, color: "#991b1b" }}>{row.productTitle}</div>
                                  <div style={{ fontFamily: "monospace", fontSize: "11px", color: "#475569" }}>
                                    {row.productId}
                                  </div>
                                </td>
                                <td colSpan={5} style={{ padding: "8px", color: "#991b1b" }}>
                                  <Badge tone="critical">{row.adapted.readHealth}</Badge>{" "}
                                  <span>{row.adapted.readHealthReason}</span>
                                </td>
                                <td style={{ padding: "8px" }}>
                                  {row.deepLinkHref && (
                                    <a
                                      href={row.deepLinkHref}
                                      style={{
                                        display: "inline-block",
                                        padding: "4px 8px",
                                        borderRadius: "4px",
                                        border: "1px solid #0f172a",
                                        color: "#0f172a",
                                        textDecoration: "none",
                                        fontWeight: 600,
                                        fontSize: "11px"
                                      }}
                                    >
                                      Open in Bench V2
                                    </a>
                                  )}
                                </td>
                              </tr>
                            );
                          }

                          const ev = row.evaluation;
                          const cohortObj = ev.cohort;
                          const wc = ev.wearableContext;

                          return (
                            <React.Fragment key={row.productId}>
                              <tr
                                style={{
                                  borderBottom: isExpanded ? "none" : "1px solid #e2e8f0",
                                  backgroundColor: isSelectedOnMatrixBench ? "#f0fdf4" : "#ffffff",
                                  verticalAlign: "top"
                                }}
                              >
                                <td style={{ padding: "8px", minWidth: "200px", wordBreak: "break-word" }}>
                                  <div style={{ fontWeight: 700, color: "#0f172a" }}>
                                    {row.productTitle}
                                    {isSelectedOnMatrixBench ? " (Active on Matrix)" : ""}
                                  </div>
                                  <div style={{ fontFamily: "monospace", fontSize: "11px", color: "#475569" }}>
                                    {row.productId}
                                  </div>
                                  <div style={{ marginTop: "4px", display: "flex", flexWrap: "wrap", gap: "4px" }}>
                                    <Badge tone={row.adapted.readHealthTone}>
                                      {row.adapted.readHealth}
                                    </Badge>
                                    {row.adapted.loadedAtStamp && (
                                      <span style={{ fontSize: "11px", color: "#64748b" }}>
                                        {`Loaded: ${row.adapted.loadedAtStamp}`}
                                      </span>
                                    )}
                                  </div>
                                </td>

                                <td style={{ padding: "8px", minWidth: "190px", wordBreak: "break-word" }}>
                                  <Badge tone={resolveCohortBadgeTone(cohortObj.cohortId)}>
                                    {formatCohortBadgeLabel(cohortObj.cohortId)}
                                  </Badge>
                                  <div style={{ fontSize: "11px", color: "#334155", marginTop: "4px" }}>
                                    {ev.productCategoryReadComplete
                                      ? ev.productCategory?.fullName || "Unassigned"
                                      : "UNKNOWN (Category Unread)"}
                                  </div>
                                </td>

                                <td style={{ padding: "8px", minWidth: "155px" }}>
                                  <div style={{ fontWeight: 600, color: "#0f172a" }}>
                                    {`Observed Saved: ${row.geologyPopulatedCount}/${row.geologyTotalCount}`}
                                  </div>
                                  <div style={{ fontSize: "11px", color: "#475569", marginTop: "2px" }}>
                                    AGE vs. retired ERA kept distinct; unpaginated blanks stay UNKNOWN.
                                  </div>
                                </td>

                                <td style={{ padding: "8px", minWidth: "175px" }}>
                                  <div style={{ fontWeight: 600, color: "#0f172a" }}>
                                    {`Observed Saved: ${row.wearablePopulatedCount}/${row.wearableTotalCount}`}
                                  </div>
                                  <div style={{ fontSize: "11px", color: "#475569", marginTop: "2px" }}>
                                    {wc.hasConfirmedChainOrCord || wc.hasConfirmedBailOrFinding || wc.hasConfirmedWireWrap
                                      ? `Hardware evidenced (${[
                                          wc.hasConfirmedBailOrFinding ? "bail/finding" : null,
                                          wc.hasConfirmedChainOrCord ? "chain/cord" : null,
                                          wc.hasConfirmedWireWrap ? "wire" : null
                                        ]
                                          .filter(Boolean)
                                          .join(", ")})`
                                      : wc.hasExplicitNoChain || wc.hasExplicitNoBail
                                        ? "Explicit None / N/A recorded"
                                        : "No positive hardware token observed (unpaginated = UNKNOWN)"}
                                  </div>
                                </td>

                                <td style={{ padding: "8px", minWidth: "165px" }}>
                                  <div>
                                    <strong>Retained <code>shopify.*</code> Lists:</strong>{" "}
                                    {row.retainedShopifyRefCount}
                                  </div>
                                  <div style={{ fontSize: "11px", color: "#854d0e", marginTop: "2px" }}>
                                    <strong>Qualified/Preserved Values:</strong>{" "}
                                    {row.qualifiedValueCount}
                                  </div>
                                  <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                    {row.adapted.hasFreshRefMatch
                                      ? "Ref match: Fresh (7 candidate keys)"
                                      : "Live def constraints: UNKNOWN in Matrix"}
                                  </div>
                                </td>

                                <td style={{ padding: "8px", minWidth: "195px" }}>
                                  <div>
                                    <strong>Meta (Bounded 8-Field):</strong>{" "}
                                    {`${row.metaProseMatchedCount} mapped/prose match(es)`}
                                  </div>
                                  <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                    Google, Catalog, Shop, Filters, Web JSON-LD, POS, Inbox &amp; External Receipt:{" "}
                                    <strong>UNKNOWN</strong>
                                  </div>
                                </td>

                                <td style={{ padding: "8px", minWidth: "160px" }}>
                                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                                    <button
                                      type="button"
                                      onClick={() => toggleProductDetails(row.productId)}
                                      style={{
                                        padding: "4px 8px",
                                        borderRadius: "4px",
                                        border: "1px solid #cbd5e1",
                                        backgroundColor: isExpanded ? "#e2e8f0" : "#f8fafc",
                                        color: "#0f172a",
                                        fontWeight: 600,
                                        fontSize: "11px",
                                        cursor: "pointer",
                                        textAlign: "center"
                                      }}
                                    >
                                      {isExpanded ? "Hide Observed Facts" : "Show Observed Facts"}
                                    </button>

                                    {typeof onSelectBenchItem === "function" && !isSelectedOnMatrixBench && (
                                      <button
                                        type="button"
                                        onClick={() => onSelectBenchItem(row.productId)}
                                        disabled={isLoadingData || isExecuting}
                                        style={{
                                          padding: "4px 8px",
                                          borderRadius: "4px",
                                          border: "1px solid #94a3b8",
                                          backgroundColor: "#ffffff",
                                          color: "#334155",
                                          fontWeight: 600,
                                          fontSize: "11px",
                                          cursor: isLoadingData || isExecuting ? "not-allowed" : "pointer",
                                          textAlign: "center"
                                        }}
                                      >
                                        Focus in Matrix
                                      </button>
                                    )}

                                    {row.deepLinkHref && (
                                      <a
                                        href={row.deepLinkHref}
                                        style={{
                                          display: "inline-block",
                                          padding: "5px 8px",
                                          borderRadius: "4px",
                                          border: "1px solid #0f766e",
                                          backgroundColor: "#0f766e",
                                          color: "#ffffff",
                                          textDecoration: "none",
                                          fontWeight: 600,
                                          fontSize: "11px",
                                          textAlign: "center"
                                        }}
                                      >
                                        Open in Bench V2 &rarr;
                                      </a>
                                    )}
                                  </div>
                                </td>
                              </tr>

                              {isExpanded && (
                                <tr style={{ borderBottom: "1px solid #cbd5e1", backgroundColor: "#f8fafc" }}>
                                  <td colSpan={7} style={{ padding: "10px 14px" }}>
                                    <div style={{ display: "flex", flexDirection: "column", gap: "8px", fontSize: "12px" }}>
                                      <div style={{ color: "#334155" }}>
                                        <strong>Revision Key:</strong> <code>{row.adapted.revisionSignature}</code> |{" "}
                                        <strong>Read Note:</strong> {row.adapted.readHealthReason}
                                      </div>

                                      <div
                                        style={{
                                          display: "grid",
                                          gridTemplateColumns: "repeat(auto-fit, minmax(250px, 1fr))",
                                          gap: "8px"
                                        }}
                                      >
                                        {ev.factGroups.map((grp) => {
                                          const grpFacts = ev.factEvaluations.filter(
                                            (f) =>
                                              f.groupId === grp.groupId &&
                                              (f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT ||
                                                f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION ||
                                                f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED ||
                                                f.sourceState === CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA ||
                                                f.sourceState === CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE)
                                          );
                                          const unknownCount = ev.factEvaluations.filter(
                                            (f) =>
                                              f.groupId === grp.groupId &&
                                              f.sourceState === CHANNEL_FLOW_SOURCE_STATES.UNREAD_OR_INCOMPLETE
                                          ).length;

                                          return (
                                            <div
                                              key={grp.groupId}
                                              style={{
                                                padding: "8px 10px",
                                                backgroundColor: "#ffffff",
                                                border: "1px solid #e2e8f0",
                                                borderRadius: "6px"
                                              }}
                                            >
                                              <div style={{ fontWeight: 700, color: "#0f172a", marginBottom: "4px" }}>
                                                {grp.label}
                                              </div>
                                              {grpFacts.length === 0 ? (
                                                <div style={{ color: "#64748b", fontSize: "11px" }}>
                                                  No populated facts observed in Matrix snapshot ({unknownCount} unread/UNKNOWN).
                                                </div>
                                              ) : (
                                                <div style={{ display: "flex", flexDirection: "column", gap: "4px", fontSize: "11px" }}>
                                                  {grpFacts.map((f) => (
                                                    <div key={f.destinationKey} style={{ wordBreak: "break-word" }}>
                                                      <code>{f.destinationKey}</code>:{" "}
                                                      <strong>
                                                        {f.namespace === "shopify"
                                                          ? `${f.savedReferenceGids.length} saved ref(s)`
                                                          : f.destinationKey === "native_description"
                                                            ? `HTML (${String(f.rawValue || "").length} chars)`
                                                            : String(f.rawValue ?? "(missing)")}
                                                      </strong>
                                                      {f.qualifications.length > 0 && (
                                                        <span style={{ color: "#854d0e" }}>
                                                          {" "}
                                                          [{f.qualifications[0]}]
                                                        </span>
                                                      )}
                                                      {f.textCoverage?.status === "TEXT_MATCH_OBSERVED" && (
                                                        <span style={{ color: "#166534" }}> [In Prose]</span>
                                                      )}
                                                    </div>
                                                  ))}
                                                  {unknownCount > 0 && (
                                                    <div style={{ color: "#92400e", marginTop: "2px" }}>
                                                      + {unknownCount} field(s) UNKNOWN in Matrix (inspect in Bench V2 for full variant/constraint read).
                                                    </div>
                                                  )}
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </BlockStack>
          </Box>
        )}
      </BlockStack>
    </Box>
  );
}

export function StockBezelCleanupPanel({
  loadedManifestCount,
  selectedBenchId,
  hasActiveBenchData,
  isLoadingData,
  isExecuting,
  stockCleanupPreview,
  stockCleanupSelectedMap,
  stockCleanupOutcomeReport,
  stockCleanupInlineFeedback,
  stockCleanupFeedbackRef,
  onCapturePreview,
  onCancelPreview,
  onToggleCandidateSelection,
  onSelectAllCandidates,
  onStageSelectedCandidates,
  onDismissFeedback
}) {
  const safeSelectedMap = validObj(stockCleanupSelectedMap);
  const totalCleanupCandidateCount = stockCleanupPreview?.candidates?.length || 0;
  const selectedCleanupCandidateCount = stockCleanupPreview?.candidates
    ? stockCleanupPreview.candidates.filter((c) => safeSelectedMap[c.candidateId] === true).length
    : 0;

  return (
    <Box padding="300" background="bg-surface-secondary" borderRadius="200" borderColor="border" borderWidth="1">
      <BlockStack gap="200">
        <InlineStack align="space-between" blockAlign="center">
          <InlineStack gap="200" blockAlign="center">
            <Badge tone="attention">One-Time Stock Cleanup</Badge>
            <Text as="h4" variant="headingSm" fontWeight="bold">
              Current-Stock Bezel Claim Cleanup (Glue-On w/ Loop; Pinch Bails Preserved)
            </Text>
          </InlineStack>
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <Button
              size="slim"
              variant="secondary"
              onClick={() => onCapturePreview("loaded_all")}
              disabled={loadedManifestCount === 0 || isLoadingData || isExecuting}
            >
              {`Preview Loaded Stock (${loadedManifestCount})`}
            </Button>
            <Button
              size="slim"
              variant="secondary"
              onClick={() => onCapturePreview("active_bench")}
              disabled={!selectedBenchId || !hasActiveBenchData || isLoadingData || isExecuting}
            >
              Preview Active Bench Item Only
            </Button>
            {stockCleanupPreview && (
              <Button
                size="slim"
                tone="critical"
                variant="tertiary"
                onClick={onCancelPreview}
                disabled={isLoadingData || isExecuting}
              >
                Cancel / Clear Preview
              </Button>
            )}
          </div>
        </InlineStack>

        <details style={{ fontSize: "12px", color: "#475569" }}>
          <summary style={{ cursor: "pointer", fontWeight: "600" }}>
            Scope &amp; Safety Rules (Click to expand)
          </summary>
          <div style={{ marginTop: "6px", paddingLeft: "8px", lineHeight: "1.45" }}>
            Inspects only the fixed product IDs captured when you click Preview. Never runs on load or rescan, never converts pinch bails (pins through drilled holes) to glue-on, flags ambiguous/contradictory bezel wording instead of guessing, and stages selected replacements as unapproved review proposals. Existing approvals, manual edits, Keep Original choices, and diverging AI proposals are preserved and never overwritten.
          </div>
        </details>

        {/* ACCESSIBLE LIVE FEEDBACK IMMEDIATELY BESIDE CONTROLS */}
        <div
          ref={stockCleanupFeedbackRef}
          role={stockCleanupInlineFeedback?.tone === "critical" ? "alert" : "status"}
          aria-live={stockCleanupInlineFeedback?.tone === "critical" ? "assertive" : "polite"}
          aria-atomic="true"
        >
          {stockCleanupInlineFeedback && (
            <Banner
              tone={stockCleanupInlineFeedback.tone || "info"}
              title={stockCleanupInlineFeedback.title}
              onDismiss={onDismissFeedback}
            >
              <BlockStack gap="150">
                <Text as="p" variant="bodySm">
                  {stockCleanupInlineFeedback.message}
                </Text>
                {stockCleanupOutcomeReport && (
                  <InlineStack gap="200" wrap>
                    <Badge tone={stockCleanupOutcomeReport.stagedEntries.length > 0 ? "success" : "new"}>
                      {`Staged: ${stockCleanupOutcomeReport.stagedEntries.length}`}
                    </Badge>
                    <Badge tone={stockCleanupOutcomeReport.preservedOperatorEntries.length > 0 ? "warning" : "new"}>
                      {`Skipped (Preserved Existing): ${stockCleanupOutcomeReport.preservedOperatorEntries.length}`}
                    </Badge>
                    <Badge tone={stockCleanupOutcomeReport.rejectedStaleEntries.length > 0 ? "critical" : "new"}>
                      {`Rejected (Stale): ${stockCleanupOutcomeReport.rejectedStaleEntries.length}`}
                    </Badge>
                  </InlineStack>
                )}
              </BlockStack>
            </Banner>
          )}
        </div>

        {stockCleanupPreview && (
          <Box padding="300" background="bg-surface" borderRadius="200" borderColor="border" borderWidth="1">
            <BlockStack gap="250">
              {/* COMPACT ACTION BAR & SELECTION STATUS */}
              <InlineStack align="space-between" blockAlign="center" wrap>
                <InlineStack gap="150" blockAlign="center" wrap>
                  <Badge tone="info">
                    {`Captured: ${stockCleanupPreview.summary.capturedProductCount} product(s)`}
                  </Badge>
                  <Badge tone={totalCleanupCandidateCount > 0 ? "success" : "new"}>
                    {`Eligible: ${totalCleanupCandidateCount}`}
                  </Badge>
                  <Badge tone={selectedCleanupCandidateCount > 0 ? "attention" : "critical"}>
                    {selectedCleanupCandidateCount > 0
                      ? `Selected: ${selectedCleanupCandidateCount} of ${totalCleanupCandidateCount}`
                      : `Nothing selected (0 of ${totalCleanupCandidateCount})`}
                  </Badge>
                  {stockCleanupPreview.summary.flaggedCount > 0 && (
                    <Badge tone="warning">
                      {`Flagged: ${stockCleanupPreview.summary.flaggedCount}`}
                    </Badge>
                  )}
                  {stockCleanupPreview.summary.skippedCount > 0 && (
                    <Badge>
                      {`Preserved/Clean: ${stockCleanupPreview.summary.skippedCount}`}
                    </Badge>
                  )}
                </InlineStack>

                {totalCleanupCandidateCount > 0 && (
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
                    <Button
                      size="slim"
                      variant="tertiary"
                      onClick={() => onSelectAllCandidates(true)}
                      disabled={isLoadingData || isExecuting}
                    >
                      Select All Candidates
                    </Button>
                    <Button
                      size="slim"
                      variant="tertiary"
                      onClick={() => onSelectAllCandidates(false)}
                      disabled={isLoadingData || isExecuting}
                    >
                      Deselect All
                    </Button>
                    <Button
                      size="slim"
                      variant="primary"
                      onClick={onStageSelectedCandidates}
                      disabled={selectedCleanupCandidateCount === 0 || isLoadingData || isExecuting}
                    >
                      {`Stage Selected Proposals for Review (${selectedCleanupCandidateCount}/${totalCleanupCandidateCount})`}
                    </Button>
                  </div>
                )}
              </InlineStack>

              {/* EXPANDABLE SKIPPED / STAGED OUTCOME DETAILS RIGHT UNDER THE STAGE BUTTON */}
              {stockCleanupOutcomeReport && (
                <Box padding="200" background="bg-surface-secondary" borderRadius="150" borderColor="border" borderWidth="1">
                  <BlockStack gap="150">
                    {stockCleanupOutcomeReport.stagedEntries.length > 0 && (
                      <details>
                        <summary style={{ cursor: "pointer", fontWeight: "700", fontSize: "12px", color: "#166534" }}>
                          {`Staged for Review (${stockCleanupOutcomeReport.stagedEntries.length}) \u2014 Click to view destinations`}
                        </summary>
                        <div style={{ marginTop: "6px", display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#166534" }}>
                          {stockCleanupOutcomeReport.stagedEntries.map((st, idx) => (
                            <div key={`staged-${idx}`} style={{ wordBreak: "break-word" }}>
                              {"\u2022"} <strong>{st.productTitle}</strong> (<code>{st.destinationKey}</code>) {"\u2014"} Staged for explicit approval below.
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    {stockCleanupOutcomeReport.preservedOperatorEntries.length > 0 && (
                      <details open={stockCleanupOutcomeReport.stagedEntries.length === 0}>
                        <summary style={{ cursor: "pointer", fontWeight: "700", fontSize: "12px", color: "#854d0e" }}>
                          {`Skipped to Preserve Existing Approval / Edit / AI Proposal (${stockCleanupOutcomeReport.preservedOperatorEntries.length}) \u2014 Click to view reasons`}
                        </summary>
                        <div style={{ marginTop: "6px", display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#713f12" }}>
                          {stockCleanupOutcomeReport.preservedOperatorEntries.map((p, idx) => (
                            <div key={`pres-${idx}`} style={{ wordBreak: "break-word" }}>
                              {"\u2022"} <strong>{p.productTitle}</strong> {"\u2014"} <code>{p.destinationKey}</code> ({p.fieldLabel}): {p.reason}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    {stockCleanupOutcomeReport.rejectedStaleEntries.length > 0 && (
                      <details open={stockCleanupOutcomeReport.stagedEntries.length === 0}>
                        <summary style={{ cursor: "pointer", fontWeight: "700", fontSize: "12px", color: "#991b1b" }}>
                          {`Rejected Stale Candidates (${stockCleanupOutcomeReport.rejectedStaleEntries.length}) \u2014 Click to view reasons`}
                        </summary>
                        <div style={{ marginTop: "6px", display: "flex", flexDirection: "column", gap: "4px", fontSize: "12px", color: "#991b1b" }}>
                          {stockCleanupOutcomeReport.rejectedStaleEntries.map((r, idx) => (
                            <div key={`stale-${idx}`} style={{ wordBreak: "break-word" }}>
                              {"\u2022"} <strong>{r.productTitle}</strong> {"\u2014"} <code>{r.destinationKey}</code> ({r.fieldLabel}): {r.reason}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}
                  </BlockStack>
                </Box>
              )}

              {/* 1. EXPANDABLE CANDIDATE SELECTION & FULL BEFORE/AFTER REVIEW TABLE */}
              {totalCleanupCandidateCount > 0 ? (
                <details style={{ border: "1px solid #cbd5e1", borderRadius: "6px", padding: "8px 10px", backgroundColor: "#f8fafc" }}>
                  <summary style={{ cursor: "pointer", fontWeight: "700", fontSize: "13px", color: "#0f172a" }}>
                    {`Review & Select Eligible Replacement Candidates (${selectedCleanupCandidateCount} of ${totalCleanupCandidateCount} selected \u2014 Click to expand Before/After table)`}
                  </summary>
                  <div style={{ marginTop: "10px", overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px", backgroundColor: "#ffffff" }}>
                      <thead>
                        <tr style={{ backgroundColor: "#f1f5f9", borderBottom: "2px solid #cbd5e1", textAlign: "left" }}>
                          <th style={{ padding: "6px 8px" }}>Stage?</th>
                          <th style={{ padding: "6px 8px" }}>Product</th>
                          <th style={{ padding: "6px 8px" }}>Destination</th>
                          <th style={{ padding: "6px 8px" }}>Before (Current Stored)</th>
                          <th style={{ padding: "6px 8px" }}>After (Proposed Replacement)</th>
                          <th style={{ padding: "6px 8px" }}>Rule / Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {stockCleanupPreview.candidates.map((cand) => {
                          const isChecked = safeSelectedMap[cand.candidateId] === true;
                          const isLongBefore = cand.beforeValue.length > 220;
                          const isLongAfter = cand.afterValue.length > 220;
                          return (
                            <tr key={cand.candidateId} style={{ borderBottom: "1px solid #e2e8f0", verticalAlign: "top" }}>
                              <td style={{ padding: "6px 8px" }}>
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  onChange={(e) =>
                                    onToggleCandidateSelection(cand.candidateId, e.target.checked)
                                  }
                                  aria-label={`Select cleanup candidate ${cand.productTitle} ${cand.destinationKey}`}
                                />
                              </td>
                              <td style={{ padding: "6px 8px", wordBreak: "break-word" }}>
                                <div style={{ fontWeight: "600" }}>{cand.productTitle}</div>
                                <div style={{ fontFamily: "monospace", color: "#475569" }}>{cand.productId}</div>
                              </td>
                              <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                <div>{cand.destinationKey}</div>
                                <div style={{ color: "#475569", fontFamily: "sans-serif" }}>{cand.fieldLabel}</div>
                              </td>
                              <td style={{ padding: "6px 8px", whiteSpace: "pre-wrap", wordBreak: "break-word", backgroundColor: "#fff5f5" }}>
                                {isLongBefore ? (
                                  <details>
                                    <summary style={{ cursor: "pointer", fontWeight: "600" }}>
                                      {`${cand.beforeValue.slice(0, 180)}\u2026 (Click for full ${cand.beforeValue.length} chars)`}
                                    </summary>
                                    <div style={{ marginTop: "6px" }}>{cand.beforeValue}</div>
                                  </details>
                                ) : (
                                  cand.beforeValue
                                )}
                              </td>
                              <td style={{ padding: "6px 8px", whiteSpace: "pre-wrap", wordBreak: "break-word", backgroundColor: "#f0fdf4" }}>
                                {isLongAfter ? (
                                  <details>
                                    <summary style={{ cursor: "pointer", fontWeight: "600" }}>
                                      {`${cand.afterValue.slice(0, 180)}\u2026 (Click for full ${cand.afterValue.length} chars)`}
                                    </summary>
                                    <div style={{ marginTop: "6px" }}>{cand.afterValue}</div>
                                  </details>
                                ) : (
                                  cand.afterValue
                                )}
                              </td>
                              <td style={{ padding: "6px 8px", color: "#334155" }}>{cand.reason}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </details>
              ) : (
                <Text as="p" variant="bodySm" tone="subdued">
                  No unambiguous false bezel replacement candidates were found in the captured product baselines.
                </Text>
              )}

              {/* 2. EXPANDABLE FLAGGED ITEMS, STONE-IDENTITY LIMITATIONS & CAPTURED GIDS */}
              {(stockCleanupPreview.flaggedItems.length > 0 ||
                stockCleanupPreview.stoneIdentityDiagnostics.length > 0 ||
                stockCleanupPreview.skippedItems.length > 0 ||
                stockCleanupPreview.unavailableProducts.length > 0 ||
                stockCleanupPreview.capturedProductIds.length > 0) && (
                <details style={{ border: "1px solid #e2e8f0", borderRadius: "6px", padding: "8px 10px", fontSize: "12px" }}>
                  <summary style={{ cursor: "pointer", fontWeight: "600", color: "#334155" }}>
                    {`Preview Diagnostics: Flagged (${stockCleanupPreview.flaggedItems.length}) | Stone-Identity Writer Limits (${stockCleanupPreview.stoneIdentityDiagnostics.length}) | Preserved/Clean (${stockCleanupPreview.skippedItems.length}) | Unavailable (${stockCleanupPreview.unavailableProducts.length})`}
                  </summary>
                  <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "8px" }}>
                    <div style={{ color: "#475569", wordBreak: "break-word" }}>
                      <strong>Fixed Captured Product GIDs ({stockCleanupPreview.capturedProductIds.length}):</strong>{" "}
                      <code>{stockCleanupPreview.capturedProductIds.join(", ") || "None"}</code>
                    </div>

                    {stockCleanupPreview.flaggedItems.length > 0 && (
                      <Box padding="200" background="bg-surface-warning" borderRadius="150" borderColor="border" borderWidth="1">
                        <BlockStack gap="100">
                          <Text as="p" variant="bodySm" fontWeight="bold" tone="critical">
                            Flagged Ambiguous or Contradictory Bezel Mentions ({stockCleanupPreview.flaggedItems.length} {"\u2014"} Not Staged; Resolve Manually):
                          </Text>
                          {stockCleanupPreview.flaggedItems.map((flg, idx) => (
                            <div key={`${flg.productId}-${flg.destinationKey}-${idx}`} style={{ fontSize: "12px", wordBreak: "break-word" }}>
                              {"\u2022"} <strong>{flg.productTitle}</strong> (<code>{flg.productId}</code>) {"\u2014"} <code>{flg.destinationKey}</code>: {flg.reason} [Current: &quot;{flg.beforeValue.length > 160 ? `${flg.beforeValue.slice(0, 160)}\u2026` : flg.beforeValue}&quot;]
                            </div>
                          ))}
                        </BlockStack>
                      </Box>
                    )}

                    {stockCleanupPreview.stoneIdentityDiagnostics.length > 0 && (
                      <Box padding="200" background="bg-surface-warning" borderRadius="150" borderColor="border" borderWidth="1">
                        <BlockStack gap="100">
                          <Text as="p" variant="bodySm" fontWeight="bold">
                            Saved Stone-Identity Compatibility Writer Limitation Diagnostics ({stockCleanupPreview.stoneIdentityDiagnostics.length}):
                          </Text>
                          {stockCleanupPreview.stoneIdentityDiagnostics.map((diag) => (
                            <div key={diag.productId} style={{ fontSize: "12px", wordBreak: "break-word" }}>
                              {"\u2022"} <strong>{diag.productTitle}</strong> (<code>{diag.productId}</code>) {"\u2014"} Saved <code>custom.material</code>: <code>{String(diag.savedMaterial ?? "blank")}</code> | Saved <code>custom.primary_medium</code>: <code>{String(diag.savedPrimaryMedium ?? "blank")}</code> | Saved <code>custom.stone_family</code>: <code>{String(diag.savedStoneFamily ?? "blank")}</code>. <strong>Unresolved Writer Limitation:</strong> {diag.compatibilityWriterLimitation}
                            </div>
                          ))}
                        </BlockStack>
                      </Box>
                    )}

                    {stockCleanupPreview.skippedItems.length > 0 && (
                      <div style={{ color: "#475569", wordBreak: "break-word" }}>
                        <strong>Preserved / Clean Products ({stockCleanupPreview.skippedItems.length}):</strong>{" "}
                        {stockCleanupPreview.skippedItems.map((sk) => `${sk.productTitle} (${sk.status}: ${sk.reason})`).join(" | ")}
                      </div>
                    )}

                    {stockCleanupPreview.unavailableProducts.length > 0 && (
                      <div style={{ color: "#991b1b", wordBreak: "break-word" }}>
                        <strong>Unavailable Baselines ({stockCleanupPreview.unavailableProducts.length}):</strong>{" "}
                        {stockCleanupPreview.unavailableProducts.map((un) => `${un.productTitle} (${un.productId}: ${un.reason})`).join(" | ")}
                      </div>
                    )}
                  </div>
                </details>
              )}
            </BlockStack>
          </Box>
        )}
      </BlockStack>
    </Box>
  );
}

export function SidekickLiveSyncStatusBox({
  isBenchSelectedBool,
  selectedBenchId,
  isUnselectedBlankPreviewActive,
  isBaselineLoadedBool,
  activeBaselineMeta,
  activeBenchStats,
  unselectedDraftStats,
  hasSeedOrContext,
  activeManualEditCount,
  activeExplicitApprovalCount,
  activeKeepOriginalCount,
  activeProposedCount,
  activeApprovedWriteCount,
  activeBenchHistory,
  liveBenchSyncStatus,
  benchSessionId,
  lastLiveStateRevision,
  lastLiveStateDigest,
  lastLiveSyncedDigest
}) {
  const safeSyncStatus = validObj(liveBenchSyncStatus);

  let unsavedWorkingChangesWord = "Not available";
  let unsavedWorkingChangesDetail = "No baseline loaded";
  if (isBaselineLoadedBool && activeBenchStats) {
    const hasUnsavedWorking =
      activeProposedCount > 0 ||
      activeManualEditCount > 0 ||
      activeExplicitApprovalCount > 0 ||
      activeKeepOriginalCount > 0;
    unsavedWorkingChangesWord = hasUnsavedWorking ? "Yes" : "No";
    unsavedWorkingChangesDetail = `Proposals: ${activeProposedCount} | Manual edits: ${activeManualEditCount} | Explicit approvals: ${activeExplicitApprovalCount} | Keep original: ${activeKeepOriginalCount} | Approved for write: ${activeApprovedWriteCount}`;
  } else if (isUnselectedBlankPreviewActive && unselectedDraftStats) {
    const hasUnsavedDraftWorking =
      activeProposedCount > 0 ||
      activeManualEditCount > 0 ||
      activeExplicitApprovalCount > 0 ||
      Boolean(hasSeedOrContext);
    unsavedWorkingChangesWord = hasUnsavedDraftWorking ? "Yes (Unsaved Draft)" : "No";
    unsavedWorkingChangesDetail = `Draft proposals: ${activeProposedCount} | Draft manual edits: ${activeManualEditCount} | Draft approvals: ${activeExplicitApprovalCount} (No product selected or saved)`;
  }

  let verifiedSavedWord = "No";
  let verifiedSavedDetail = isBenchSelectedBool
    ? "No repair executed in session"
    : isUnselectedBlankPreviewActive
      ? "Unsaved new-product draft (no product selected or saved)"
      : "No product selected";
  if (isBenchSelectedBool && activeBenchHistory) {
    const verifiedDestCount = validArray(activeBenchHistory.verifiedDestinations).length;
    const attemptedDestCount = validArray(activeBenchHistory.attemptedDestinations).length;
    const blockedDestCount = Object.keys(validObj(activeBenchHistory.blockedFields)).length;
    const conflictDestCount = Object.keys(validObj(activeBenchHistory.conflicts)).length;
    const unresolvedDestCount = Object.keys(validObj(activeBenchHistory.unresolvedChanges)).length;
    const hasPartialOrUnresolved =
      activeBenchHistory.status === "PARTIAL_SUCCESS" ||
      blockedDestCount > 0 ||
      conflictDestCount > 0 ||
      unresolvedDestCount > 0 ||
      (attemptedDestCount > 0 && verifiedDestCount < attemptedDestCount);

    if (activeBenchHistory.readBackVerified === true && verifiedDestCount > 0) {
      verifiedSavedWord = "Yes";
      verifiedSavedDetail = hasPartialOrUnresolved
        ? `Partial (${verifiedDestCount}/${attemptedDestCount || verifiedDestCount} destinations verified at ${activeBenchHistory.completedAt || "Unknown"})`
        : `${verifiedDestCount} destination(s) verified at ${activeBenchHistory.completedAt || "Unknown"}`;
    } else if (activeBenchHistory.readBackVerified === false) {
      verifiedSavedWord = "No";
      verifiedSavedDetail = `Read-back not verified (${activeBenchHistory.status || "Unknown"} at ${activeBenchHistory.completedAt || "Unknown"})`;
    } else {
      verifiedSavedWord = "Unknown";
      verifiedSavedDetail = `Status: ${activeBenchHistory.status || "Unknown"} at ${activeBenchHistory.completedAt || "Unknown"}`;
    }
  }

  const isCurrentProductAckSynced = Boolean(
    isBenchSelectedBool &&
    safeSyncStatus.lifecycle === "acknowledged" &&
    safeSyncStatus.selectionState === "selected" &&
    safeSyncStatus.productId === selectedBenchId &&
    safeSyncStatus.benchSessionId === benchSessionId &&
    safeSyncStatus.benchRevision === lastLiveStateRevision &&
    lastLiveStateDigest !== "" &&
    lastLiveSyncedDigest === lastLiveStateDigest
  );

  const isUnselectedPreviewAckSynced = Boolean(
    isUnselectedBlankPreviewActive &&
    safeSyncStatus.lifecycle === "acknowledged" &&
    safeSyncStatus.selectionState === "unselected_preview" &&
    safeSyncStatus.productId === null &&
    safeSyncStatus.benchSessionId === benchSessionId &&
    safeSyncStatus.benchRevision === lastLiveStateRevision &&
    lastLiveStateDigest !== "" &&
    lastLiveSyncedDigest === lastLiveStateDigest
  );

  const isClearedAckSynced = Boolean(
    !isBenchSelectedBool &&
    !isUnselectedBlankPreviewActive &&
    safeSyncStatus.lifecycle === "cleared" &&
    safeSyncStatus.selectionState === "none" &&
    safeSyncStatus.benchSessionId === benchSessionId &&
    safeSyncStatus.benchRevision === lastLiveStateRevision
  );

  let sidekickLiveSyncWord = "Unknown";
  let sidekickLiveSyncTone = "info";
  let sidekickLiveSyncLifecycleLabel = safeSyncStatus.lifecycle || "unavailable";

  if (isCurrentProductAckSynced) {
    sidekickLiveSyncWord = "Yes";
    sidekickLiveSyncTone = "success";
    sidekickLiveSyncLifecycleLabel = "acknowledged (selected product)";
  } else if (isUnselectedPreviewAckSynced) {
    sidekickLiveSyncWord = "Yes";
    sidekickLiveSyncTone = "success";
    sidekickLiveSyncLifecycleLabel = "acknowledged (unselected draft/preview)";
  } else if (isClearedAckSynced) {
    sidekickLiveSyncWord = "No";
    sidekickLiveSyncTone = "info";
    sidekickLiveSyncLifecycleLabel = "cleared (no product selected)";
  } else if (safeSyncStatus.lifecycle === "pending") {
    sidekickLiveSyncWord = "No";
    sidekickLiveSyncTone = "attention";
    sidekickLiveSyncLifecycleLabel = "pending";
  } else if (safeSyncStatus.lifecycle === "error") {
    sidekickLiveSyncWord = "No";
    sidekickLiveSyncTone = "critical";
    sidekickLiveSyncLifecycleLabel = `error (${safeSyncStatus.errorCode || "unknown"})`;
  } else if (safeSyncStatus.lifecycle === "unavailable") {
    sidekickLiveSyncWord = "No";
    sidekickLiveSyncTone = "info";
    sidekickLiveSyncLifecycleLabel = "unavailable";
  } else {
    sidekickLiveSyncWord = "No";
    sidekickLiveSyncTone = "attention";
    sidekickLiveSyncLifecycleLabel = "superseded / awaiting sync";
  }

  return (
    <Box padding="300" background="bg-surface-secondary" borderRadius="200" borderColor="border" borderWidth="1">
      <BlockStack gap="150">
        <InlineStack align="space-between" blockAlign="center">
          <Text as="h4" variant="headingSm" fontWeight="bold">
            Read-Only Sidekick Live Bench Monitoring Status
          </Text>
          <Badge tone={sidekickLiveSyncTone}>
            {`Sidekick Live Sync: ${sidekickLiveSyncWord} (${sidekickLiveSyncLifecycleLabel})`}
          </Badge>
        </InlineStack>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: "8px 16px", fontSize: "13px", wordBreak: "break-word", overflowWrap: "anywhere" }}>
          <div>
            <strong>Bench Selected:</strong>{" "}
            {isBenchSelectedBool
              ? `Yes (${selectedBenchId})`
              : isUnselectedBlankPreviewActive
                ? "No (Unselected New-Product Draft / Preview)"
                : "No (None)"}
          </div>
          <div>
            <strong>Baseline Loaded:</strong> {isBaselineLoadedBool ? "Yes" : "No"} ({activeBaselineMeta?.loadedAt || "Not available"})
          </div>
          <div>
            <strong>Unsaved Working Changes:</strong> {unsavedWorkingChangesWord} ({unsavedWorkingChangesDetail})
          </div>
          <div>
            <strong>Verified Saved in Session:</strong> {verifiedSavedWord} ({verifiedSavedDetail})
          </div>
        </div>

        <Text as="p" variant="bodySm" tone="subdued">
          <strong>Session:</strong> {safeSyncStatus.benchSessionId || benchSessionId || "Not available"} | <strong>Revision:</strong> {safeSyncStatus.benchRevision !== null && safeSyncStatus.benchRevision !== undefined ? safeSyncStatus.benchRevision : "Not available"} | <strong>Selection State:</strong> {safeSyncStatus.selectionState || "Not available"} | <strong>Synced Product:</strong> {safeSyncStatus.productId || (safeSyncStatus.selectionState === "unselected_preview" ? "None (Unselected Draft)" : "Not available")} | <strong>Report ID:</strong> {safeSyncStatus.reportId || "Not available"}
        </Text>
        <Text as="p" variant="bodySm" tone="subdued">
          <strong>Client State Changed:</strong> {safeSyncStatus.clientStateChangedAt || "Not available"} | <strong>Baseline Loaded At:</strong> {safeSyncStatus.baselineLoadedAt || activeBaselineMeta?.loadedAt || "Not available"} | <strong>Server Received At:</strong> {safeSyncStatus.serverReceivedAt || "Not available"}
          {safeSyncStatus.errorMessage ? ` | Error: ${safeSyncStatus.errorMessage}` : ""}
        </Text>
      </BlockStack>
    </Box>
  );
}

export function DevTemplateAuditCard({
  show,
  isDevUnselectedPreview,
  selectedBenchId,
  activeFilter,
  parkedDrawerHeading,
  templateAuditSummary,
  filteredDescriptorAuditSummary,
  activeSectionMeasurementsMap
}) {
  if (!show || !templateAuditSummary || !filteredDescriptorAuditSummary) {
    return null;
  }

  const safeSectionMap = validObj(activeSectionMeasurementsMap);
  const groupSubtotals = validArray(templateAuditSummary.groupSubtotals);
  const filteredSubtotals = validArray(filteredDescriptorAuditSummary.groupSubtotals);

  return (
    <Card padding="400">
      <BlockStack gap="300">
        <InlineStack align="space-between" blockAlign="center">
          <InlineStack gap="200" blockAlign="center">
            <Badge tone="warning">DEV: Show All Template Fields</Badge>
            <Text as="h3" variant="headingMd" fontWeight="bold">
              Tab 3 Inspectable Inventory &amp; Rendered Row Audit ({isDevUnselectedPreview ? "Unselected New-Product Draft" : `Active Product: ${selectedBenchId}`} | Filter: {activeFilter})
            </Text>
          </InlineStack>
          <Badge tone={templateAuditSummary.measurementStatus === "complete" ? "success" : "attention"}>
            {templateAuditSummary.measurementStatus === "complete"
              ? `Measured (${templateAuditSummary.measuredGroupCount}/${templateAuditSummary.totalGroupCount} groups)`
              : `Measuring (${templateAuditSummary.measuredGroupCount}/${templateAuditSummary.totalGroupCount} groups reported)`}
          </Badge>
        </InlineStack>

        <Text as="p" variant="bodySm" tone="subdued">
          <strong>Scope:</strong> Counts below distinguish the complete 93-slot logical inventory (62 working capabilities + 31 parked/excluded entries across 11 drawers), full inventory rows (including per-image media expansion), filtered row descriptors matching <code>{activeFilter}</code>, bay expansion state, and scoped post-commit mounted DOM row elements. Collapsed drawers mount 0 DOM rows while preserving their full logical inventory.
        </Text>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
            <thead>
              <tr style={{ backgroundColor: "#f1f5f9", borderBottom: "2px solid #cbd5e1", textAlign: "left" }}>
                <th style={{ padding: "8px 10px" }}>Template Group</th>
                <th style={{ padding: "8px 10px" }}>Logical Slots</th>
                <th style={{ padding: "8px 10px" }}>Running Logical Subtotal</th>
                <th style={{ padding: "8px 10px" }}>Full Inventory Rows</th>
                <th style={{ padding: "8px 10px" }}>Filtered Descriptors ({activeFilter})</th>
                <th style={{ padding: "8px 10px" }}>Bay State</th>
                <th style={{ padding: "8px 10px" }}>Mounted DOM Rows</th>
                <th style={{ padding: "8px 10px" }}>Running Mounted DOM Subtotal</th>
                <th style={{ padding: "8px 10px" }}>Notes / Media Expansion</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                let runningLogical = 0;
                let runningMountedDom = 0;
                let allDomMeasuredSoFar = true;

                return groupSubtotals.map((grp, idx) => {
                  runningLogical += grp.logicalCount;
                  const rawSecRec = safeSectionMap[grp.heading] || null;
                  const filteredGrp = filteredSubtotals[idx] || null;
                  const isGrpMeasured = grp.measurementStatus === "measured" && typeof grp.renderedCount === "number";
                  const isFilteredMeasured = filteredGrp && filteredGrp.measurementStatus === "measured" && typeof filteredGrp.renderedCount === "number";
                  const hasDomCount =
                    rawSecRec &&
                    typeof rawSecRec.mountedDomRowCount === "number" &&
                    Number.isFinite(rawSecRec.mountedDomRowCount);

                  if (isGrpMeasured && hasDomCount) {
                    runningMountedDom += rawSecRec.mountedDomRowCount;
                  } else {
                    allDomMeasuredSoFar = false;
                  }

                  const bayStateLabel =
                    !isGrpMeasured || typeof rawSecRec?.isExpanded !== "boolean"
                      ? "Not measured"
                      : rawSecRec.isExpanded
                        ? "Expanded"
                        : "Collapsed";

                  let rowNote = grp.heading === parkedDrawerHeading
                    ? "31 parked/excluded read-only registry slots"
                    : "1:1 canonical working rows";
                  if (!isGrpMeasured) {
                    rowNote = "Not measured";
                  } else if (grp.logicalImageAltCount > 0) {
                    const compatNote =
                      grp.compatibilityRenderedCount > 0
                        ? ` + ${grp.compatibilityRenderedCount} existing custom.alt_text compatibility row`
                        : "";
                    if (templateAuditSummary.mediaControlCount > 0) {
                      rowNote = `Includes ${templateAuditSummary.mediaControlCount} per-image media alt control(s) from 1 logical native_image_alt capability${compatNote}`;
                    } else if (templateAuditSummary.hasZeroImagePlaceholder) {
                      rowNote = `Includes 1 read-only zero-image placeholder row for native_image_alt${compatNote}`;
                    } else if (compatNote) {
                      rowNote = `Includes ${compatNote.slice(3)}`;
                    }
                  } else if (grp.nonMediaDiscrepancy !== null && grp.nonMediaDiscrepancy !== 0) {
                    rowNote = `Non-media row delta: ${grp.nonMediaDiscrepancy > 0 ? `+${grp.nonMediaDiscrepancy}` : grp.nonMediaDiscrepancy}`;
                  }

                  return (
                    <tr key={grp.heading} style={{ borderBottom: "1px solid #e2e8f0" }}>
                      <td style={{ padding: "6px 10px", fontWeight: "600" }}>{grp.heading}</td>
                      <td style={{ padding: "6px 10px", fontFamily: "monospace" }}>{grp.logicalCount}</td>
                      <td style={{ padding: "6px 10px", fontFamily: "monospace", color: "#475569" }}>{runningLogical}</td>
                      <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: "600" }}>
                        {isGrpMeasured ? grp.renderedCount : "Not measured"}
                      </td>
                      <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: "600" }}>
                        {isFilteredMeasured ? filteredGrp.renderedCount : "Not measured"}
                      </td>
                      <td style={{ padding: "6px 10px", color: "#475569" }}>
                        {bayStateLabel}
                      </td>
                      <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: "600" }}>
                        {isGrpMeasured && hasDomCount ? rawSecRec.mountedDomRowCount : "Not measured"}
                      </td>
                      <td style={{ padding: "6px 10px", fontFamily: "monospace", color: "#475569" }}>
                        {allDomMeasuredSoFar ? runningMountedDom : "Not measured (incomplete)"}
                      </td>
                      <td style={{ padding: "6px 10px", color: "#475569" }}>{rowNote}</td>
                    </tr>
                  );
                });
              })()}
            </tbody>
            <tfoot>
              {(() => {
                let totalMountedDom = 0;
                let allGroupsHaveDomCount =
                  templateAuditSummary.measurementStatus === "complete" &&
                  templateAuditSummary.totalGroupCount > 0;
                if (allGroupsHaveDomCount) {
                  for (let i = 0; i < groupSubtotals.length; i += 1) {
                    const gHeading = groupSubtotals[i].heading;
                    const secRec = safeSectionMap[gHeading];
                    if (
                      secRec &&
                      typeof secRec.mountedDomRowCount === "number" &&
                      Number.isFinite(secRec.mountedDomRowCount)
                    ) {
                      totalMountedDom += secRec.mountedDomRowCount;
                    } else {
                      allGroupsHaveDomCount = false;
                      break;
                    }
                  }
                }
                return (
                  <tr style={{ backgroundColor: "#e2e8f0", fontWeight: "700", borderTop: "2px solid #94a3b8" }}>
                    <td style={{ padding: "8px 10px" }}>GRAND TOTAL ({templateAuditSummary.totalGroupCount} Groups)</td>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>{templateAuditSummary.totalLogicalCapabilities}</td>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>{templateAuditSummary.totalLogicalCapabilities}</td>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                      {templateAuditSummary.totalRenderedRows !== null
                        ? templateAuditSummary.totalRenderedRows
                        : `Not measured (${templateAuditSummary.measuredGroupCount}/${templateAuditSummary.totalGroupCount} groups reported)`}
                    </td>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                      {filteredDescriptorAuditSummary.totalRenderedRows !== null
                        ? filteredDescriptorAuditSummary.totalRenderedRows
                        : `Not measured (${filteredDescriptorAuditSummary.measuredGroupCount}/${filteredDescriptorAuditSummary.totalGroupCount} groups reported)`}
                    </td>
                    <td style={{ padding: "8px 10px" }}>
                      {templateAuditSummary.measurementStatus === "complete" ? "Measured" : "Incomplete"}
                    </td>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                      {allGroupsHaveDomCount ? totalMountedDom : "Not measured"}
                    </td>
                    <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                      {allGroupsHaveDomCount ? totalMountedDom : "Not measured"}
                    </td>
                    <td style={{ padding: "8px 10px" }}>
                      {templateAuditSummary.mediaControlCount !== null
                        ? `Per-Image Media Controls: ${templateAuditSummary.mediaControlCount} | Zero-Image Placeholder: ${templateAuditSummary.hasZeroImagePlaceholder ? "1 (Active)" : "0"}${templateAuditSummary.compatibilityRowCount ? ` | Compat Rows: ${templateAuditSummary.compatibilityRowCount}` : ""}`
                        : "Media breakdown: Not measured"}
                    </td>
                  </tr>
                );
              })()}
            </tfoot>
          </table>
        </div>
      </BlockStack>
    </Card>
  );
}

export function CorrectionImportFeedbackBanner({
  correctionImportFeedback,
  correctionImportFeedbackRef,
  onDismiss
}) {
  return (
    <div
      ref={correctionImportFeedbackRef}
      role={correctionImportFeedback?.tone === "critical" ? "alert" : "status"}
      aria-live={correctionImportFeedback?.tone === "critical" ? "assertive" : "polite"}
      aria-atomic="true"
    >
      {correctionImportFeedback && (
        <Banner
          tone={correctionImportFeedback.tone || "info"}
          title={correctionImportFeedback.title}
          onDismiss={onDismiss}
        >
          <BlockStack gap="150">
            <Text as="p" variant="bodySm">
              {correctionImportFeedback.message}
            </Text>

            {Array.isArray(correctionImportFeedback.appliedItems) &&
              correctionImportFeedback.appliedItems.length > 0 && (
                <details open>
                  <summary style={{ cursor: "pointer", fontWeight: "700", fontSize: "12px", color: "#166534" }}>
                    {`Staged Corrections (${correctionImportFeedback.appliedItems.length}) \u2014 Click to inspect field diffs`}
                  </summary>
                  <div style={{ marginTop: "6px", display: "flex", flexDirection: "column", gap: "6px", fontSize: "12px", color: "#14532d" }}>
                    {correctionImportFeedback.appliedItems.map((item, idx) => (
                      <div key={`corr-app-${idx}`} style={{ wordBreak: "break-word" }}>
                        {"\u2022"} <strong>{item.fieldLabel || item.fieldKey}</strong> (<code>{item.fieldKey}</code> &rarr; <code>{item.targetKeyForProposal}</code>):{" "}
                        <strong>Proposed:</strong> &quot;{item.normalizedValue.length > 180 ? `${item.normalizedValue.slice(0, 180)}\u2026` : item.normalizedValue}&quot;{" "}
                        <span style={{ color: "#475569" }}>
                          [Reason: {item.reason}]
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}

            {Array.isArray(correctionImportFeedback.rejectedItems) &&
              correctionImportFeedback.rejectedItems.length > 0 && (
                <details open>
                  <summary style={{ cursor: "pointer", fontWeight: "700", fontSize: "12px", color: "#991b1b" }}>
                    {`Rejected Items (${correctionImportFeedback.rejectedItems.length}) \u2014 Entire file rejected; 0 fields modified`}
                  </summary>
                  <div style={{ marginTop: "6px", display: "flex", flexDirection: "column", gap: "6px", fontSize: "12px", color: "#991b1b" }}>
                    {correctionImportFeedback.rejectedItems.map((rej, idx) => (
                      <div key={`corr-rej-${idx}`} style={{ wordBreak: "break-word" }}>
                        {"\u2022"} <strong>{rej.fieldKey || `Item #${rej.index ?? idx}`}</strong>{" "}
                        (<code>{rej.code}</code>): {rej.reason}
                      </div>
                    ))}
                  </div>
                </details>
              )}
          </BlockStack>
        </Banner>
      )}
    </div>
  );
}