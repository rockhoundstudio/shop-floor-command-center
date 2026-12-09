// ==========================================================================
// ROCKHOUND STUDIO — REPLACEMENT BENCH V2
// File: app/routes/app.bench-v2.jsx
//
// Connects the reorganized Bench V2 workflow drawers (manual measurements &
// manual single-variant USD price first alongside task-restricted shipping
// baselines, manual title & collection date, identity/material/OOAK +
// standardized companions, appearance/color + standardized companion,
// treatment, origin & provenance, setting/hardware + standardized companions,
// SEO & photo alts, substantive descriptions, physical/optical geology,
// composition/formation/deep-time geology, Google channel & demographic
// attributes, and split read-only parked/protected drawers), with per-drawer
// copy controls, atomic JSON draft packet staging, and Sidekick live bench
// snapshot sync.
// ==========================================================================

import React, { useState, useEffect, useRef, useCallback } from "react";
import BenchV2BrowserReviewLauncher from "../utils/bench-v2.browser-review-launcher.jsx";
import { useLoaderData, useFetcher, useNavigation, useRevalidator, useSearchParams } from "react-router";
import { authenticate } from "../shopify.server";
import {
  loadSingleProductBaselineSnapshot,
  readProductBaselineFreshnessProbe
} from "../utils/bench-v2.baseline.server.jsx";
import {
  BENCH_V2_CONTRACT_VERSION,
  BENCH_V2_DRAWER_GROUPS,
  BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS,
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
  BENCH_V2_CLONE_FIXTURE_REMNANT_LIST,
  BENCH_V2_EXECUTION_MODES,
  BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
  buildContractPolicyContext,
  resolveEffectiveFieldContract,
  checkExistingWriterStringFidelity,
  isExactProductGid,
  getFieldContractByDestination,
  inspectStoredReferenceListRawValue,
  buildBaselineObservation,
  evaluateAiHardwareLengthSupport,
  createExactValueApprovalRecord,
  createKeepOriginalRecord,
  canonicalizeSubmittedRepairKey,
  parseTestExecutionContext,
  describeRepairCancellationBounds,
  reconcileWorkingStateAcrossBaselineRefresh
} from "../utils/bench-v2.contract.jsx";
import {
  CHANNEL_FLOW_CONSUMERS,
  CHANNEL_FLOW_EPISTEMIC_STAGES,
  CHANNEL_FLOW_SOURCE_STATES,
  INITIAL_CHANNEL_MAPPING_SNAPSHOT_REGISTRY,
  validateChannelMappingSnapshotRecord,
  evaluateProductChannelAndCategoryFlow
} from "../utils/meta-injector.constants.jsx";
import {
  isExactMetaobjectGid
} from "../utils/meta-injector.standardized.jsx";
import {
  buildStandardizedBaselineContextSignature,
  useBenchV2StandardizedReferenceLoader
} from "../utils/bench-v2.reference-loader.jsx";
import {
  getProposalValueString,
  hasExplicitReferenceReplacementFlag,
  useBenchV2JsonDraftImporter
} from "../utils/bench-v2.json-draft-importer.jsx";
import {
  useBenchV2AiScanController,
  useBenchV2DeferredAiReferenceResolver
} from "../utils/bench-v2.ai-scan-controller.jsx";
import {
  useBenchV2SaveController
} from "../utils/bench-v2.save-controller.jsx";
import {
  measureUtf8BytesClient,
  generateBenchSessionId,
  useBenchV2LiveTelemetryPublisher
} from "../utils/bench-v2.telemetry-sync.jsx";
import {
  useCommandCenterAutoReportScheduler
} from "../utils/command-center.auto-report-scheduler.jsx";
import {
  BENCH_V2_FILTER_OPTIONS,
  PLAIN_DRAWER_TITLES,
  matchesBenchV2Filter,
  evaluateActionableScanProposalMeta,
  evaluateAndFilterBenchV2Drawers
} from "../utils/bench-v2.field-filters.jsx";
import {
  BenchV2HeaderAndBannersView
} from "../utils/bench-v2.header-banners-view.jsx";
import {
  BenchV2DrawersView
} from "../utils/bench-v2.drawers-view.jsx";

export {
  checkExistingWriterStringFidelity,
  BENCH_V2_FILTER_OPTIONS,
  matchesBenchV2Filter
};

export const CANYON_RED_PRODUCT_GID = "gid://shopify/Product/9226849616123";

const POST_SCAN_LIVE_TELEMETRY_HISTORY_MAX_ENTRIES = 64;
const BENCH_V2_AUTO_SYNC_DEBOUNCE_MS = 900;

function pruneClonePolicyExceptionApprovalsFromState(prevApprovalsByProduct) {
  if (
    !prevApprovalsByProduct ||
    typeof prevApprovalsByProduct !== "object" ||
    Array.isArray(prevApprovalsByProduct)
  ) {
    return prevApprovalsByProduct;
  }

  const cloneProdMap =
    prevApprovalsByProduct[BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID];
  if (!cloneProdMap || typeof cloneProdMap !== "object" || Array.isArray(cloneProdMap)) {
    return prevApprovalsByProduct;
  }

  let removedAny = false;
  const nextCloneProdMap = {};
  for (const [destKey, approvalRec] of Object.entries(cloneProdMap)) {
    const isCloneExceptionApproval = Boolean(
      approvalRec &&
        typeof approvalRec === "object" &&
        !Array.isArray(approvalRec) &&
        approvalRec.clonePolicyExceptionRequired === true
    );
    if (isCloneExceptionApproval) {
      removedAny = true;
    } else {
      nextCloneProdMap[destKey] = approvalRec;
    }
  }

  if (!removedAny) {
    return prevApprovalsByProduct;
  }

  return {
    ...prevApprovalsByProduct,
    [BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID]: nextCloneProdMap
  };
}

function recordBoundedPostScanTelemetryHistoryEntry(historyMap, phaseKey, entry) {
  if (!(historyMap instanceof Map) || typeof phaseKey !== "string" || !phaseKey) {
    return;
  }
  if (historyMap.has(phaseKey)) {
    historyMap.delete(phaseKey);
  }
  historyMap.set(phaseKey, entry);
  while (historyMap.size > POST_SCAN_LIVE_TELEMETRY_HISTORY_MAX_ENTRIES) {
    const oldestKey = historyMap.keys().next().value;
    if (oldestKey === undefined) break;
    historyMap.delete(oldestKey);
  }
}

const GET_LIGHTWEIGHT_PRODUCT_PAGE_QUERY = `
  query GetLightweightProductsPage($cursor: String, $searchQuery: String) {
    products(first: 50, after: $cursor, query: $searchQuery) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          title
          pieceName: metafield(namespace: "custom", key: "piece_name") {
            value
          }
        }
      }
    }
  }
`;

function buildShopifyProductTitleSearchQuery(rawSearch) {
  if (typeof rawSearch !== "string") return null;
  const trimmed = rawSearch.trim();
  if (!trimmed) return null;
  const escaped = trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `title:*${escaped}*`;
}

async function loadLightweightProductPage(admin, cursor = null, rawSearch = "") {
  const normalizedCursor =
    typeof cursor === "string" && cursor.trim() !== "" ? cursor.trim() : null;
  const cleanSearch =
    typeof rawSearch === "string" && rawSearch.trim() !== "" ? rawSearch.trim() : "";
  const graphqlSearchQuery = buildShopifyProductTitleSearchQuery(cleanSearch);

  try {
    const res = await admin.graphql(GET_LIGHTWEIGHT_PRODUCT_PAGE_QUERY, {
      variables: {
        cursor: normalizedCursor,
        searchQuery: graphqlSearchQuery
      }
    });
    const json = await res.json();
    if (json.errors?.length) {
      throw new Error(json.errors.map((e) => e.message).join("; "));
    }

    const conn = json?.data?.products;
    if (!conn || !Array.isArray(conn.edges) || typeof conn.pageInfo?.hasNextPage !== "boolean") {
      throw new Error("Malformed products connection response.");
    }

    const items = [];
    for (const edge of conn.edges) {
      const node = edge?.node;
      if (node && isExactProductGid(node.id)) {
        const rawPieceName =
          typeof node.pieceName?.value === "string" && node.pieceName.value.trim() !== ""
            ? node.pieceName.value.trim()
            : null;
        items.push({
          id: node.id,
          title: typeof node.title === "string" && node.title.trim() !== "" ? node.title : node.id,
          pieceName: rawPieceName
        });
      }
    }

    return {
      ok: true,
      items,
      pageInfo: {
        hasNextPage: Boolean(conn.pageInfo.hasNextPage),
        endCursor:
          typeof conn.pageInfo.endCursor === "string" && conn.pageInfo.endCursor.trim() !== ""
            ? conn.pageInfo.endCursor.trim()
            : null
      },
      requestedCursor: normalizedCursor,
      appliedSearch: cleanSearch,
      error: null
    };
  } catch (err) {
    return {
      ok: false,
      items: [],
      pageInfo: {
        hasNextPage: false,
        endCursor: null
      },
      requestedCursor: normalizedCursor,
      appliedSearch: cleanSearch,
      error: `Failed to load product search/picker page: ${err.message}`
    };
  }
}

async function publishServerBaselineChannelFlowReportSafe({
  authenticatedShop = "",
  baselineSnapshot = null
} = {}) {
  const cleanShop =
    typeof authenticatedShop === "string" ? authenticatedShop.trim() : "";
  const productId =
    typeof baselineSnapshot?.productId === "string"
      ? baselineSnapshot.productId.trim()
      : "";

  if (!cleanShop || !isExactProductGid(productId) || !baselineSnapshot) {
    return {
      published: false,
      provenance: "server_baseline_load",
      reportId: null,
      mode: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
      productId: isExactProductGid(productId) ? productId : null,
      baselineRevisionToken: baselineSnapshot?.baselineRevisionToken || null,
      expiresAt: null,
      code: !cleanShop ? "missing_authenticated_shop" : "missing_baseline_snapshot",
      note: "Server Channel Flow cache publication skipped; Bench2 baseline load is unaffected."
    };
  }

  try {
    const { storeTelemetryReport } = await import(
      "../utils/meta-injector.sidekick-report-cache.server.js"
    );
    const flowEvaluation = evaluateProductChannelAndCategoryFlow({
      snapshot: baselineSnapshot,
      channelMappingSnapshots: null,
      customSimulationExpressions: null
    });
    const capturedAt =
      typeof baselineSnapshot.loadedAt === "string" &&
      baselineSnapshot.loadedAt.trim() !== ""
        ? baselineSnapshot.loadedAt.trim()
        : new Date().toISOString();
    const revToken =
      typeof baselineSnapshot.baselineRevisionToken === "string" &&
      baselineSnapshot.baselineRevisionToken.trim() !== ""
        ? baselineSnapshot.baselineRevisionToken.trim()
        : null;
    const safeTitle =
      typeof baselineSnapshot.productTitle === "string" &&
      baselineSnapshot.productTitle.trim() !== ""
        ? baselineSnapshot.productTitle.trim().slice(0, 240)
        : null;

    const reportBody = {
      schemaVersion: 1,
      reportKind: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
      provenance: "server_baseline_load",
      includesSessionLocalInspectorOverrides: false,
      epistemicBoundaryNote:
        "Server baseline evaluation proves SAVED_AT_SOURCE, live definition/category eligibility, and bounded historical/recorded mapping source presence (SIMULATED_SOURCE_OUTPUT). External channel SENT, RECEIVED, APPROVED, and DISPLAYED states remain UNKNOWN unless directly inspected.",
      productId,
      productTitle: safeTitle,
      baselineLoadedAt: baselineSnapshot.loadedAt || capturedAt,
      baselineRevisionToken: revToken,
      productUpdatedAt: baselineSnapshot.productUpdatedAt || null,
      categoryMismatchTestBypass: baselineSnapshot.categoryMismatchTestBypass || null,
      flowEvaluation
    };

    const fullText = JSON.stringify(reportBody);
    const revShort = revToken ? revToken.slice(0, 21) : "unverified_rev";
    const runIdentity = `srv_flow:${productId.split("/").pop()}|${revShort}`.slice(0, 200);
    const savedCount = flowEvaluation?.summaryCounts?.savedOrQualifiedCount ?? 0;
    const totalCount = flowEvaluation?.summaryCounts?.totalFactsInspected ?? 0;
    const sectionLabel =
      `CHANNEL FLOW BASELINE | saved:${savedCount}/${totalCount} | ${revShort}`.slice(
        0,
        180
      );

    const storeRes = storeTelemetryReport({
      shop: cleanShop,
      packet: {
        productId,
        productTitle: safeTitle,
        mode: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
        sectionKey: "server_baseline_channel_flow",
        sectionLabel,
        runIdentity,
        runTimestamp: capturedAt,
        capturedAt,
        fullText
      },
      uiAudit: null,
      liveState: null
    });

    if (storeRes && storeRes.ok === true && storeRes.report?.reportId) {
      return {
        published: true,
        provenance: "server_baseline_load",
        reportId: storeRes.report.reportId,
        mode: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
        deduplicated: Boolean(storeRes.deduplicated),
        productId,
        baselineRevisionToken: revToken,
        capturedAt: storeRes.report.capturedAt || capturedAt,
        storedAt: storeRes.report.storedAt || null,
        expiresAt: storeRes.report.expiresAt || null,
        code: null,
        note:
          "Published server baseline Channel Flow report to shop-isolated volatile cache (read via view='chunk'; excludes unsaved browser Inspector overrides)."
      };
    }

    return {
      published: false,
      provenance: "server_baseline_load",
      reportId: null,
      mode: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
      productId,
      baselineRevisionToken: revToken,
      expiresAt: null,
      code: storeRes?.code || "cache_store_rejected",
      note:
        storeRes?.message ||
        "Telemetry cache rejected server Channel Flow packet; Bench2 baseline load is unaffected."
    };
  } catch (err) {
    return {
      published: false,
      provenance: "server_baseline_load",
      reportId: null,
      mode: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
      productId,
      baselineRevisionToken: baselineSnapshot?.baselineRevisionToken || null,
      expiresAt: null,
      code: "cache_publish_exception",
      note: `Server Channel Flow cache publication failed (${err?.message || "unknown error"}); Bench2 baseline load is unaffected.`
    };
  }
}

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const authenticatedShop =
    typeof session?.shop === "string" ? session.shop.trim() : "";
  const url = new URL(request.url);
  const isPickerOnly = url.searchParams.get("pickerOnly") === "1";
  const isFreshnessProbe = url.searchParams.get("freshnessProbe") === "1";
  const requestedProductId = url.searchParams.get("productId");
  const requestedCursor = url.searchParams.get("cursor");
  const requestedSearch = url.searchParams.get("q") || "";

  if (isFreshnessProbe) {
    const rawProbeProductId =
      typeof requestedProductId === "string" ? requestedProductId.trim() : "";
    const rawKnownRevisionToken = url.searchParams.get("knownRevisionToken");
    const rawKnownUpdatedAt = url.searchParams.get("knownProductUpdatedAt");
    const fastUpdatedAtOnly = url.searchParams.get("fastUpdatedAtOnly") === "1";
    const probeRequestId = url.searchParams.get("probeRequestId") || null;

    const probeResult = await readProductBaselineFreshnessProbe(
      admin,
      rawProbeProductId,
      {
        knownRevisionToken: rawKnownRevisionToken,
        knownProductUpdatedAt: rawKnownUpdatedAt,
        fastUpdatedAtOnly
      }
    );

    return Response.json(
      {
        freshnessProbe: true,
        probeRequestId:
          typeof probeRequestId === "string" && probeRequestId.trim() !== ""
            ? probeRequestId.trim().slice(0, 120)
            : null,
        probe: probeResult,
        loadedAt: new Date().toISOString()
      },
      {
        headers: {
          "Cache-Control": "private, no-store"
        }
      }
    );
  }

  if (isPickerOnly) {
    const selectorPageResult = await loadLightweightProductPage(
      admin,
      requestedCursor,
      requestedSearch
    );
    return Response.json({
      pickerOnly: true,
      selectorPage: selectorPageResult,
      loadedAt: new Date().toISOString()
    });
  }

  let targetProductId = CANYON_RED_PRODUCT_GID;
  let selectionError = null;

  if (requestedProductId !== null && requestedProductId.trim() !== "") {
    const candidateId = requestedProductId.trim();
    if (isExactProductGid(candidateId)) {
      targetProductId = candidateId;
    } else {
      selectionError = `Ignored invalid productId parameter "${candidateId}"; exact Shopify Product GID is required.`;
    }
  }

  const [selectorPageResult, loadResult] = await Promise.all([
    loadLightweightProductPage(admin, requestedCursor, requestedSearch),
    loadSingleProductBaselineSnapshot(admin, targetProductId)
  ]);

  const channelFlowTelemetryMeta = loadResult?.baselineSnapshot
    ? await publishServerBaselineChannelFlowReportSafe({
        authenticatedShop,
        baselineSnapshot: loadResult.baselineSnapshot
      })
    : null;

  return Response.json({
    pickerOnly: false,
    freshnessProbe: false,
    contractVersion: BENCH_V2_CONTRACT_VERSION,
    targetProductId,
    selectionError,
    selectorPage: selectorPageResult,
    loadSuccess: Boolean(loadResult?.success),
    loadError: loadResult?.error || null,
    baselineSnapshot: loadResult?.baselineSnapshot || null,
    channelFlowTelemetryMeta,
    loadedAt: new Date().toISOString()
  });
};

function mergeKnownProductsMap(prevMap, pageItems, snap) {
  const next = { ...prevMap };
  if (Array.isArray(pageItems)) {
    for (const item of pageItems) {
      if (item && isExactProductGid(item.id)) {
        const existing = next[item.id];
        next[item.id] = {
          id: item.id,
          title: typeof item.title === "string" ? item.title : existing?.title || item.id,
          pieceName:
            typeof item.pieceName === "string" && item.pieceName.trim() !== ""
              ? item.pieceName.trim()
              : existing?.pieceName || null
        };
      }
    }
  }
  if (snap && isExactProductGid(snap.productId)) {
    const existing = next[snap.productId];
    const snapPieceName =
      typeof snap.currentMetafields?.["custom.piece_name"] === "string" &&
      snap.currentMetafields["custom.piece_name"].trim() !== ""
        ? snap.currentMetafields["custom.piece_name"].trim()
        : existing?.pieceName || null;
    next[snap.productId] = {
      id: snap.productId,
      title: snap.productTitle || existing?.title || snap.productId,
      pieceName: snapPieceName
    };
  }
  return next;
}

function inspectActiveReferenceListDraft(
  row,
  { requireVerifiedMembers = false } = {}
) {
  const rawDraft = typeof row?.proposedValue === "string" ? row.proposedValue : "";
  let parsedDraft = null;
  try {
    parsedDraft = JSON.parse(rawDraft);
  } catch {
    parsedDraft = null;
  }
  const draftCheck = inspectStoredReferenceListRawValue(rawDraft);
  const verifiedMap =
    requireVerifiedMembers &&
    row?.referenceEvidence?.isComplete &&
    row.referenceEvidence.entriesByGid instanceof Map
      ? row.referenceEvidence.entriesByGid
      : null;
  const allDraftMembersVerified = requireVerifiedMembers
    ? Boolean(
        draftCheck.valid &&
          draftCheck.gids.length > 0 &&
          (!verifiedMap || draftCheck.gids.every((g) => verifiedMap.has(g)))
      )
    : true;
  const valid = Boolean(
    Array.isArray(parsedDraft) &&
      parsedDraft.length > 0 &&
      draftCheck.valid &&
      draftCheck.gids.length === parsedDraft.length &&
      JSON.stringify(parsedDraft) === rawDraft &&
      allDraftMembersVerified &&
      (!row?.validation || row.validation.valid === true)
  );

  return {
    valid,
    gids: draftCheck.gids,
    error: draftCheck.error
  };
}

// ==========================================================================
// BENCH V2 COLLAPSIBLE CHANNEL & CATEGORY FLOW INSPECTOR
// Uses plain semantic HTML + inline styles matching Bench V2's exact UI layer.
// Zero network calls on render, zero eval/Liquid execution, zero auto-approvals.
// ==========================================================================

function formatFlowValuePreview(fact) {
  if (!fact.readComplete) {
    return "UNKNOWN (Unread / Incomplete)";
  }
  if (fact.namespace === "shopify") {
    if (fact.referenceParseError) {
      return `Parse Error (${fact.referenceParseError})`;
    }
    if (Array.isArray(fact.savedReferenceGids) && fact.savedReferenceGids.length > 0) {
      return `${fact.savedReferenceGids.length} saved Metaobject GID(s): ${fact.savedReferenceGids.join(", ")}`;
    }
    return "Unassigned ([])";
  }
  if (fact.rawValue === null || fact.rawValue === undefined || fact.rawValue === "") {
    return "Blank / Absent";
  }
  const str = String(fact.rawValue);
  if (fact.destinationKey === "native_description") {
    return `HTML (${str.length} chars)`;
  }
  return str.length > 140 ? `${str.slice(0, 140)}… (${str.length} chars)` : str;
}

function getSourceStatePillStyle(sourceState) {
  switch (sourceState) {
    case CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT:
      return { bg: "#dcfce7", fg: "#166534", border: "#86efac", label: "SAVED AT SOURCE" };
    case CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION:
      return { bg: "#fef9c3", fg: "#854d0e", border: "#fde047", label: "SAVED (QUALIFIED / PRESERVED)" };
    case CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED:
      return { bg: "#dbeafe", fg: "#1e40af", border: "#93c5fd", label: "SAVED REFS RETAINED" };
    case CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA:
      return { bg: "#f1f5f9", fg: "#334155", border: "#cbd5e1", label: "EXPLICIT NONE / N/A" };
    case CHANNEL_FLOW_SOURCE_STATES.DOCUMENTED_HOLD_OR_PARKED:
      return { bg: "#f3e8ff", fg: "#6b21a8", border: "#d8b4fe", label: "DOCUMENTED HOLD" };
    case CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED:
      return { bg: "#f8fafc", fg: "#475569", border: "#e2e8f0", label: "CONFIRMED INAPPLICABLE" };
    case CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY:
      return { bg: "#fff7ed", fg: "#9a3412", border: "#fed7aa", label: "BLANK (APPLICABILITY UNKNOWN)" };
    case CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE:
      return { bg: "#fee2e2", fg: "#991b1b", border: "#fca5a5", label: "MISSING APPLICABLE FACT" };
    case CHANNEL_FLOW_SOURCE_STATES.UNREAD_OR_INCOMPLETE:
    default:
      return { bg: "#e2e8f0", fg: "#1e293b", border: "#94a3b8", label: "UNKNOWN (UNREAD)" };
  }
}

function getEpistemicStagePillStyle(stage) {
  if (stage === CHANNEL_FLOW_EPISTEMIC_STAGES.PRESENT_IN_MAPPED_SOURCE) {
    return { bg: "#dcfce7", fg: "#166534", border: "#86efac" };
  }
  if (stage === CHANNEL_FLOW_EPISTEMIC_STAGES.SIMULATED_SOURCE_OUTPUT) {
    return { bg: "#e0f2fe", fg: "#075985", border: "#7dd3fc" };
  }
  if (stage === CHANNEL_FLOW_EPISTEMIC_STAGES.SAVED_AT_SOURCE) {
    return { bg: "#f1f5f9", fg: "#334155", border: "#cbd5e1" };
  }
  return { bg: "#fef3c7", fg: "#92400e", border: "#fcd34d" };
}

const CHANNEL_FLOW_TELEMETRY_ENDPOINT = "/api/meta-injector-telemetry";
const CHANNEL_FLOW_TELEMETRY_MAX_CODE_UNITS = 1024 * 1024;
const CHANNEL_FLOW_TELEMETRY_MAX_UTF8_BYTES = 1024 * 1024;
const CHANNEL_FLOW_TELEMETRY_MAX_POST_BYTES = 2 * 1024 * 1024;
const CHANNEL_FLOW_TELEMETRY_TIMEOUT_MS = 8000;

function computeChannelFlowBaselineRevisionKey(baseline) {
  if (!baseline || typeof baseline !== "object" || !isExactProductGid(baseline.productId)) {
    return "no_baseline";
  }
  const revToken =
    typeof baseline.baselineRevisionToken === "string" &&
    baseline.baselineRevisionToken.trim() !== ""
      ? baseline.baselineRevisionToken.trim()
      : "no_rev_token";
  const mfCount =
    baseline.currentMetafields && typeof baseline.currentMetafields === "object"
      ? Object.keys(baseline.currentMetafields).length
      : -1;
  const varMfCount =
    baseline.currentVariantMetafields && typeof baseline.currentVariantMetafields === "object"
      ? Object.keys(baseline.currentVariantMetafields).length
      : -1;
  return [
    baseline.productId,
    revToken,
    baseline.productUpdatedAt || "no_updated_at",
    baseline.loadedAt || "no_loaded_at",
    baseline.productCategory?.id || "unassigned",
    String(Boolean(baseline.metafieldsReadComplete)),
    String(Boolean(baseline.defsReadComplete)),
    String(Boolean(baseline.variantMetafieldsReadComplete)),
    String(mfCount),
    String(varMfCount)
  ].join("::");
}

function BenchV2ChannelFlowInspectorSection({
  activeProductId,
  activeProductHeadline,
  currentBaseline,
  baselineRevisionKey,
  serverChannelFlowTelemetryMeta = null,
  isCurrentRefChoicesBoundAndFresh,
  canRetryRefChoicesForCurrentProduct,
  isRefChoicesBusy,
  isAnyOperationBusy,
  isSwitchingSelectedProduct,
  currentProposedMap,
  currentApprovalsMap,
  currentAiScanReport = null,
  onLoadReferenceChoices,
  onStageVerifiedReferenceRemedy
}) {
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [customMappingSnapshots, setCustomMappingSnapshots] = useState({});
  const [snapshotJsonInput, setSnapshotJsonInput] = useState("");
  const [snapshotFeedback, setSnapshotFeedback] = useState(null);
  const [dryRunExpressionInput, setDryRunExpressionInput] = useState(
    "{{ product.description }} | Material: {{ product.metafields.custom.material }} | Mohs: {{ product.metafields.custom.mohs_hardness }} | Chain: {{ product.metafields.custom.chain_material }}"
  );
  const [remedyActionNotice, setRemedyActionNotice] = useState(null);
  const [sessionFlowPublishState, setSessionFlowPublishState] = useState({
    status: "idle",
    reportId: null,
    productId: null,
    baselineRevisionKey: null,
    publishedFingerprint: null,
    capturedAt: null,
    expiresAt: null,
    message: null
  });
  const [openFactGroups, setOpenFactGroups] = useState({
    core_identity_and_offer: false,
    geology_custom_and_references: false,
    wearable_setting_and_measurements: false,
    channel_demographics_and_holds: false
  });
  const [showFullConsumerMatrix, setShowFullConsumerMatrix] = useState(false);

  const inspectorMountedRef = useRef(true);
  const sessionFlowPublishSeqRef = useRef(0);
  const sessionFlowAbortRef = useRef(null);
  const latestProductIdRef = useRef(activeProductId);
  latestProductIdRef.current = activeProductId;
  const latestRevisionKeyRef = useRef(baselineRevisionKey);
  latestRevisionKeyRef.current = baselineRevisionKey;
  const latestSwitchingRef = useRef(Boolean(isSwitchingSelectedProduct));
  latestSwitchingRef.current = Boolean(isSwitchingSelectedProduct);

  useEffect(() => {
    inspectorMountedRef.current = true;
    return () => {
      inspectorMountedRef.current = false;
      if (sessionFlowAbortRef.current) {
        try {
          sessionFlowAbortRef.current.abort();
        } catch {
          // Ignore abort cleanup error
        }
        sessionFlowAbortRef.current = null;
      }
    };
  }, []);

  // Clear product-bound action notices and abort stale session-flow publishes whenever product or baseline revision changes
  useEffect(() => {
    setRemedyActionNotice(null);
    sessionFlowPublishSeqRef.current += 1;
    if (sessionFlowAbortRef.current) {
      try {
        sessionFlowAbortRef.current.abort();
      } catch {
        // Ignore abort cleanup error
      }
      sessionFlowAbortRef.current = null;
    }
    setSessionFlowPublishState((prev) => {
      if (prev.productId === activeProductId && prev.baselineRevisionKey === baselineRevisionKey) {
        return prev;
      }
      return {
        status: "idle",
        reportId: null,
        productId: activeProductId,
        baselineRevisionKey,
        publishedFingerprint: null,
        capturedAt: null,
        expiresAt: null,
        message: null
      };
    });
  }, [activeProductId, baselineRevisionKey]);

  const effectiveBaselineForEval = React.useMemo(() => {
    if (
      !currentBaseline ||
      typeof currentBaseline !== "object" ||
      currentBaseline.productId !== activeProductId ||
      isSwitchingSelectedProduct
    ) {
      return null;
    }
    // Strip stale standardized reference choice pools unless bound & fresh for the active product/baseline
    if (!isCurrentRefChoicesBoundAndFresh) {
      const stripped = { ...currentBaseline };
      delete stripped.standardizedReferenceResolutions;
      delete stripped.verifiedReferenceEntriesByDestination;
      return stripped;
    }
    return currentBaseline;
  }, [
    currentBaseline,
    activeProductId,
    isSwitchingSelectedProduct,
    isCurrentRefChoicesBoundAndFresh
  ]);

  const flowEvaluation = React.useMemo(() => {
    if (!effectiveBaselineForEval) return null;
    const trimmedDryRun =
      typeof dryRunExpressionInput === "string" ? dryRunExpressionInput.trim() : "";
    return evaluateProductChannelAndCategoryFlow({
      snapshot: effectiveBaselineForEval,
      channelMappingSnapshots: customMappingSnapshots,
      customSimulationExpressions: trimmedDryRun
        ? { operator_dry_run: dryRunExpressionInput }
        : null
    });
  }, [effectiveBaselineForEval, customMappingSnapshots, dryRunExpressionInput]);

  const currentInspectorSessionFingerprint = React.useMemo(() => {
    const trimmedDry = typeof dryRunExpressionInput === "string" ? dryRunExpressionInput.trim() : "";
    return JSON.stringify({
      productId: activeProductId,
      baselineRevisionKey,
      isCurrentRefChoicesBoundAndFresh: Boolean(isCurrentRefChoicesBoundAndFresh),
      customMappingSnapshots,
      dryRunExpression: trimmedDry
    });
  }, [
    activeProductId,
    baselineRevisionKey,
    isCurrentRefChoicesBoundAndFresh,
    customMappingSnapshots,
    dryRunExpressionInput
  ]);

  const hasUnpublishedSessionInspectorChanges = Boolean(
    (Object.keys(customMappingSnapshots).length > 0 ||
      sessionFlowPublishState.publishedFingerprint !== null) &&
      sessionFlowPublishState.publishedFingerprint !== currentInspectorSessionFingerprint
  );

  const publishSessionChannelFlowReport = useCallback(
    async ({
      overrideSnapshots = undefined,
      overrideDryRunExpression = undefined,
      triggerLabel = "manual_inspector_publish"
    } = {}) => {
      if (!effectiveBaselineForEval || latestSwitchingRef.current) {
        return;
      }
      const targetProductId = effectiveBaselineForEval.productId;
      const targetRevKey = computeChannelFlowBaselineRevisionKey(effectiveBaselineForEval);
      if (
        !isExactProductGid(targetProductId) ||
        targetProductId !== latestProductIdRef.current ||
        targetRevKey !== latestRevisionKeyRef.current
      ) {
        return;
      }

      const effectiveSnapshots =
        overrideSnapshots !== undefined ? overrideSnapshots : customMappingSnapshots;
      const effectiveDryExpr =
        overrideDryRunExpression !== undefined
          ? overrideDryRunExpression
          : dryRunExpressionInput;
      const trimmedDry =
        typeof effectiveDryExpr === "string" ? effectiveDryExpr.trim() : "";

      const evalForPublish = evaluateProductChannelAndCategoryFlow({
        snapshot: effectiveBaselineForEval,
        channelMappingSnapshots: effectiveSnapshots,
        customSimulationExpressions: trimmedDry
          ? { operator_dry_run: effectiveDryExpr }
          : null
      });

      const targetFingerprint = JSON.stringify({
        productId: targetProductId,
        baselineRevisionKey: targetRevKey,
        isCurrentRefChoicesBoundAndFresh: Boolean(isCurrentRefChoicesBoundAndFresh),
        customMappingSnapshots: effectiveSnapshots,
        dryRunExpression: trimmedDry
      });

      if (sessionFlowAbortRef.current) {
        try {
          sessionFlowAbortRef.current.abort();
        } catch {
          // Ignore abort error
        }
        sessionFlowAbortRef.current = null;
      }

      sessionFlowPublishSeqRef.current += 1;
      const publishSeq = sessionFlowPublishSeqRef.current;
      const capturedAt = new Date().toISOString();
      const revToken = effectiveBaselineForEval.baselineRevisionToken || null;
      const customConsumerIds = Object.keys(effectiveSnapshots || {});

      const payloadBody = {
        schemaVersion: 1,
        reportKind: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
        provenance: "browser_session_local_inspector",
        triggerLabel,
        includesSessionLocalInspectorOverrides: customConsumerIds.length > 0,
        sessionOverrideConsumerIds: customConsumerIds,
        includesLocalDryRunSimulation: Boolean(trimmedDry),
        referenceChoicesBoundAndFresh: Boolean(isCurrentRefChoicesBoundAndFresh),
        epistemicBoundaryNote:
          "Contains server-loaded SAVED_AT_SOURCE baseline facts plus browser session-local mapping snapshot overrides and local SIMULATED_SOURCE_OUTPUT dry-runs. Never proves Shopify-native PREVIEWED_OUTGOING or external channel SENT, RECEIVED, APPROVED, or DISPLAYED states (all external receipt remains UNKNOWN). Explicit publish only; keystroke edits are not auto-streamed.",
        productId: targetProductId,
        productTitle: activeProductHeadline,
        baselineLoadedAt: effectiveBaselineForEval.loadedAt || null,
        baselineRevisionToken: revToken,
        productUpdatedAt: effectiveBaselineForEval.productUpdatedAt || null,
        categoryMismatchTestBypass:
          effectiveBaselineForEval.categoryMismatchTestBypass || null,
        flowEvaluation: evalForPublish
      };

      const fullText = JSON.stringify(payloadBody);
      const fullTextBytes = measureUtf8BytesClient(fullText);
      if (
        fullText.length > CHANNEL_FLOW_TELEMETRY_MAX_CODE_UNITS ||
        fullTextBytes > CHANNEL_FLOW_TELEMETRY_MAX_UTF8_BYTES
      ) {
        setSessionFlowPublishState({
          status: "error",
          reportId: null,
          productId: targetProductId,
          baselineRevisionKey: targetRevKey,
          publishedFingerprint: null,
          capturedAt,
          expiresAt: null,
          message: `Session Channel Flow report (${fullTextBytes} bytes) exceeds 1 MiB cache limit; refused to truncate.`
        });
        return;
      }

      const revShort = revToken ? revToken.slice(0, 21) : "unverified_rev";
      const postEnvelope = {
        packet: {
          productId: targetProductId,
          productTitle:
            typeof activeProductHeadline === "string" && activeProductHeadline.trim() !== ""
              ? activeProductHeadline.trim().slice(0, 240)
              : null,
          mode: BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
          sectionKey: "browser_session_channel_flow",
          sectionLabel:
            `CHANNEL FLOW SESSION | overrides:${customConsumerIds.length} | ${revShort}`.slice(
              0,
              180
            ),
          runIdentity:
            `ui_flow:${targetProductId.split("/").pop()}|${revShort}|${Date.now()}`.slice(
              0,
              200
            ),
          runTimestamp: capturedAt,
          capturedAt,
          fullText
        },
        uiAudit: null
      };

      const serializedPost = JSON.stringify(postEnvelope);
      if (measureUtf8BytesClient(serializedPost) > CHANNEL_FLOW_TELEMETRY_MAX_POST_BYTES) {
        setSessionFlowPublishState({
          status: "error",
          reportId: null,
          productId: targetProductId,
          baselineRevisionKey: targetRevKey,
          publishedFingerprint: null,
          capturedAt,
          expiresAt: null,
          message: "Session Channel Flow POST body exceeded 2 MiB telemetry endpoint limit."
        });
        return;
      }

      setSessionFlowPublishState((prev) => ({
        ...prev,
        status: "publishing",
        productId: targetProductId,
        baselineRevisionKey: targetRevKey,
        message: "Publishing session-local Channel Flow snapshot to Sidekick cache..."
      }));

      const controller =
        typeof AbortController !== "undefined" ? new AbortController() : null;
      if (controller) {
        sessionFlowAbortRef.current = controller;
      }
      let timedOut = false;
      const timeoutId = setTimeout(() => {
        timedOut = true;
        if (controller) {
          try {
            controller.abort();
          } catch {
            // Ignore timeout abort
          }
        }
      }, CHANNEL_FLOW_TELEMETRY_TIMEOUT_MS);

      try {
        const response = await fetch(CHANNEL_FLOW_TELEMETRY_ENDPOINT, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            Accept: "application/json"
          },
          body: serializedPost,
          ...(controller ? { signal: controller.signal } : {})
        });

        const contentType = response.headers.get("content-type") || "";
        let parsedJson = null;
        if (contentType.toLowerCase().includes("application/json")) {
          try {
            parsedJson = await response.json();
          } catch {
            parsedJson = null;
          }
        }

        if (
          !inspectorMountedRef.current ||
          sessionFlowPublishSeqRef.current !== publishSeq ||
          latestProductIdRef.current !== targetProductId ||
          latestRevisionKeyRef.current !== targetRevKey ||
          latestSwitchingRef.current
        ) {
          return;
        }

        if (
          (response.status === 200 || response.status === 201) &&
          parsedJson?.ok === true &&
          parsedJson?.status === "stored" &&
          typeof parsedJson?.report?.reportId === "string" &&
          parsedJson.report.productId === targetProductId
        ) {
          setSessionFlowPublishState({
            status: "stored",
            reportId: parsedJson.report.reportId,
            productId: targetProductId,
            baselineRevisionKey: targetRevKey,
            publishedFingerprint: targetFingerprint,
            capturedAt: parsedJson.report.capturedAt || capturedAt,
            expiresAt: parsedJson.report.expiresAt || null,
            message: `Published session Channel Flow report (${parsedJson.report.reportId}; read via view="chunk").`
          });
        } else {
          setSessionFlowPublishState({
            status: "error",
            reportId: null,
            productId: targetProductId,
            baselineRevisionKey: targetRevKey,
            publishedFingerprint: null,
            capturedAt,
            expiresAt: null,
            message:
              parsedJson?.message ||
              `Telemetry endpoint returned HTTP ${response.status} (non-fatal; local Inspector remains active).`
          });
        }
      } catch (err) {
        if (
          !inspectorMountedRef.current ||
          sessionFlowPublishSeqRef.current !== publishSeq ||
          latestProductIdRef.current !== targetProductId ||
          latestRevisionKeyRef.current !== targetRevKey
        ) {
          return;
        }
        setSessionFlowPublishState({
          status: "error",
          reportId: null,
          productId: targetProductId,
          baselineRevisionKey: targetRevKey,
          publishedFingerprint: null,
          capturedAt,
          expiresAt: null,
          message: timedOut
            ? "Session Channel Flow publish timed out (non-fatal; local Inspector unaffected)."
            : `Session Channel Flow publish failed (${err?.message || "network error"}; non-fatal).`
        });
      } finally {
        clearTimeout(timeoutId);
        if (sessionFlowAbortRef.current === controller) {
          sessionFlowAbortRef.current = null;
        }
      }
    },
    [
      effectiveBaselineForEval,
      customMappingSnapshots,
      dryRunExpressionInput,
      isCurrentRefChoicesBoundAndFresh,
      activeProductHeadline
    ]
  );

  // Publish session Channel Flow snapshot once per completed AI scan on the active product
  // when the Inspector is open so Inspector visibility reflects post-scan state without loops.
  const publishedScanRequestKeyRef = useRef(null);
  useEffect(() => {
    if (!isInspectorOpen || !effectiveBaselineForEval || isAnyOperationBusy || isSwitchingSelectedProduct) {
      return;
    }
    const scanReqId =
      currentAiScanReport &&
      currentAiScanReport.productId === activeProductId &&
      typeof currentAiScanReport.requestId === "string" &&
      currentAiScanReport.requestId.trim() !== ""
        ? `${activeProductId}::${baselineRevisionKey}::${currentAiScanReport.requestId.trim()}`
        : null;
    if (!scanReqId || publishedScanRequestKeyRef.current === scanReqId) {
      return;
    }
    publishedScanRequestKeyRef.current = scanReqId;
    void publishSessionChannelFlowReport({
      triggerLabel: "post_scan_inspector_visibility"
    });
  }, [
    isInspectorOpen,
    effectiveBaselineForEval,
    isAnyOperationBusy,
    isSwitchingSelectedProduct,
    currentAiScanReport,
    activeProductId,
    baselineRevisionKey,
    publishSessionChannelFlowReport
  ]);

  const handleApplySnapshotJson = (e) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
    const trimmed = snapshotJsonInput.trim();
    if (!trimmed) {
      setSnapshotFeedback({
        tone: "warning",
        text: "Paste a JSON ChannelMappingSnapshot object (with consumerId, mappingStatus, rules, etc.) before applying."
      });
      return;
    }
    if (trimmed.length > 65536) {
      setSnapshotFeedback({
        tone: "error",
        text: "Rejected snapshot JSON exceeding 64 KB safety bound."
      });
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (err) {
      setSnapshotFeedback({
        tone: "error",
        text: `Invalid JSON: ${err.message}`
      });
      return;
    }

    const candidates = Array.isArray(parsed) ? parsed : [parsed];
    const nextUpdates = {};
    for (let i = 0; i < candidates.length; i += 1) {
      const check = validateChannelMappingSnapshotRecord(candidates[i]);
      if (!check.valid || !check.record) {
        setSnapshotFeedback({
          tone: "error",
          text: `Snapshot validation failed${candidates.length > 1 ? ` at index ${i}` : ""}: ${check.error}`
        });
        return;
      }
      nextUpdates[check.record.consumerId] = check.record;
    }

    const mergedSnapshots = {
      ...customMappingSnapshots,
      ...nextUpdates
    };
    setCustomMappingSnapshots(mergedSnapshots);
    setSnapshotFeedback({
      tone: "success",
      text: `Validated and applied ${Object.keys(nextUpdates).length} session-local mapping snapshot(s) (${Object.keys(nextUpdates).join(", ")}). Publishing updated session Channel Flow report to Sidekick cache...`
    });
    void publishSessionChannelFlowReport({
      overrideSnapshots: mergedSnapshots,
      triggerLabel: "apply_mapping_snapshot_json"
    });
  };

  const handleResetSnapshots = () => {
    setCustomMappingSnapshots({});
    setSnapshotFeedback({
      tone: "info",
      text: "Reset channel mapping snapshots to initial bounded baseline (Meta 8-field historical snapshot; all other channels UNKNOWN)."
    });
    void publishSessionChannelFlowReport({
      overrideSnapshots: {},
      triggerLabel: "reset_mapping_snapshots"
    });
  };

  const handleClickStageRemedy = (remedy) => {
    if (!remedy || !effectiveBaselineForEval) return;
    const liveEvalKey = computeChannelFlowBaselineRevisionKey(effectiveBaselineForEval);
    if (
      isAnyOperationBusy ||
      isSwitchingSelectedProduct ||
      remedy.productId !== activeProductId ||
      liveEvalKey !== baselineRevisionKey
    ) {
      setRemedyActionNotice({
        tone: "error",
        text: "Rejected stale remedy action: active product or baseline changed. Re-inspect current baseline first."
      });
      return;
    }
    if (!isCurrentRefChoicesBoundAndFresh) {
      setRemedyActionNotice({
        tone: "warning",
        text: `Verified reference choices are not fresh for ${activeProductHeadline}. Click "Load / Refresh Reference Choices" first.`
      });
      return;
    }

    onStageVerifiedReferenceRemedy(remedy, liveEvalKey);
    setRemedyActionNotice({
      tone: "success",
      text: `Staged UNAPPROVED draft on ${remedy.destinationKey}: "${remedy.matchedCanonicalLabel}" (${remedy.matchedMetaobjectGid}), preserving ${remedy.existingSavedGidsPreserved.length} existing saved reference(s). Open the corresponding drawer below, review, check Approve, and click Save Approved Changes when ready.`
    });
  };

  const toggleFactGroup = (groupId) => {
    setOpenFactGroups((prev) => ({
      ...prev,
      [groupId]: !prev[groupId]
    }));
  };

  const pillBaseStyle = {
    display: "inline-block",
    padding: "2px 8px",
    borderRadius: "999px",
    fontSize: "12px",
    fontWeight: 600,
    lineHeight: 1.4
  };

  const summaryCounts = flowEvaluation?.summaryCounts || null;
  const cohort = flowEvaluation?.cohort || null;
  const completeness = flowEvaluation?.completenessFlags || null;
  const dryRunSim = flowEvaluation?.customSimulations?.operator_dry_run || null;

  return (
    <section
      aria-label="Channel and Category Flow Inspector"
      style={{
        backgroundColor: "#ffffff",
        border: "1px solid #cbd5e1",
        borderRadius: "10px",
        marginBottom: "20px",
        boxShadow: "0 1px 2px rgba(15, 23, 42, 0.05)"
      }}
    >
      {/* Collapsible Header Bar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          padding: "14px 18px",
          backgroundColor: isInspectorOpen ? "#f8fafc" : "#ffffff",
          borderBottom: isInspectorOpen ? "1px solid #e2e8f0" : "none",
          borderRadius: isInspectorOpen ? "10px 10px 0 0" : "10px"
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                ...pillBaseStyle,
                backgroundColor: "#0f766e",
                color: "#ffffff",
                border: "1px solid #0f766e"
              }}
            >
              Stone Art Channel Flow
            </span>
            <strong style={{ fontSize: "16px", color: "#0f172a" }}>
              Category, Constraint &amp; Multi-Consumer Flow Inspector
            </strong>
            {cohort && (
              <span
                style={{
                  ...pillBaseStyle,
                  backgroundColor:
                    cohort.cohortId === "gemstones_finished_stone_artwork"
                      ? "#dcfce7"
                      : cohort.isEvidenceComplete
                        ? "#e0f2fe"
                        : "#fef3c7",
                  color:
                    cohort.cohortId === "gemstones_finished_stone_artwork"
                      ? "#166534"
                      : cohort.isEvidenceComplete
                        ? "#075985"
                        : "#92400e",
                  border: "1px solid #cbd5e1"
                }}
              >
                {`Cohort: ${cohort.cohortId}`}
              </span>
            )}
          </div>
          <div style={{ fontSize: "13px", color: "#475569" }}>
            Traces saved Geology + Wearable/Hardware facts across live PRODUCT/VARIANT constraints, description prose, and 8 separate consumers without category flips, auto-writes, or assumed external receipt.
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
          {summaryCounts && (
            <>
              <span
                style={{
                  ...pillBaseStyle,
                  backgroundColor: "#dcfce7",
                  color: "#166534",
                  border: "1px solid #86efac"
                }}
              >
                {`Saved/Qualified: ${summaryCounts.savedOrQualifiedCount}/${summaryCounts.totalFactsInspected}`}
              </span>
              {summaryCounts.genuinelyMissingApplicableCount > 0 && (
                <span
                  style={{
                    ...pillBaseStyle,
                    backgroundColor: "#fee2e2",
                    color: "#991b1b",
                    border: "1px solid #fca5a5"
                  }}
                >
                  {`Missing Applicable: ${summaryCounts.genuinelyMissingApplicableCount}`}
                </span>
              )}
              {summaryCounts.unreadOrIncompleteCount > 0 && (
                <span
                  style={{
                    ...pillBaseStyle,
                    backgroundColor: "#fef3c7",
                    color: "#92400e",
                    border: "1px solid #fcd34d"
                  }}
                >
                  {`Unread/Unknown: ${summaryCounts.unreadOrIncompleteCount}`}
                </span>
              )}
              {summaryCounts.inertRemedyCandidateCount > 0 && (
                <span
                  style={{
                    ...pillBaseStyle,
                    backgroundColor: "#dbeafe",
                    color: "#1e40af",
                    border: "1px solid #93c5fd"
                  }}
                >
                  {`Verified Ref Candidates: ${summaryCounts.inertRemedyCandidateCount}`}
                </span>
              )}
            </>
          )}

          <button
            type="button"
            onClick={() => setIsInspectorOpen((prev) => !prev)}
            aria-expanded={isInspectorOpen}
            style={{
              padding: "8px 14px",
              borderRadius: "6px",
              border: "1px solid #334155",
              backgroundColor: isInspectorOpen ? "#0f172a" : "#ffffff",
              color: isInspectorOpen ? "#ffffff" : "#0f172a",
              fontWeight: 600,
              fontSize: "13px",
              cursor: "pointer"
            }}
          >
            {isInspectorOpen ? "Hide Channel Flow Inspector" : "Inspect Channel & Category Flow"}
          </button>
        </div>
      </div>

      {/* Collapsible Body */}
      {isInspectorOpen && (
        <div style={{ padding: "18px", display: "flex", flexDirection: "column", gap: "16px" }}>
          {!flowEvaluation || isSwitchingSelectedProduct ? (
            <div
              style={{
                padding: "14px",
                borderRadius: "8px",
                backgroundColor: "#fef3c7",
                border: "1px solid #fcd34d",
                color: "#92400e",
                fontSize: "14px"
              }}
            >
              {isSwitchingSelectedProduct
                ? "Switching active product — holding flow evaluation until the new product baseline finishes loading."
                : `Baseline snapshot is not loaded for ${activeProductId}. Click "Reload Baseline" above to inspect live product, variant, and definition constraints.`}
            </div>
          ) : (
            <>
              {/* 1. Governing Cohort, Category & Baseline Completeness Summary */}
              <div
                style={{
                  padding: "14px",
                  borderRadius: "8px",
                  backgroundColor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px"
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                  <div>
                    <strong style={{ fontSize: "14px", color: "#0f172a" }}>
                      Active Product: {activeProductHeadline} (<code>{flowEvaluation.productId}</code>)
                    </strong>
                    <div style={{ fontSize: "13px", color: "#334155", marginTop: "2px" }}>
                      <strong>Shopify Taxonomy Category:</strong>{" "}
                      {flowEvaluation.productCategoryReadComplete
                        ? flowEvaluation.productCategory?.fullName
                          ? `${flowEvaluation.productCategory.fullName} (${flowEvaluation.productCategory.id || "no-id"})`
                          : "Unassigned"
                        : "UNKNOWN (Category Read Incomplete)"}
                    </div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                    <span
                      style={{
                        ...pillBaseStyle,
                        backgroundColor: isCurrentRefChoicesBoundAndFresh ? "#dcfce7" : "#fef3c7",
                        color: isCurrentRefChoicesBoundAndFresh ? "#166534" : "#92400e",
                        border: "1px solid #cbd5e1"
                      }}
                    >
                      {isCurrentRefChoicesBoundAndFresh
                        ? "Reference Choices: Bound & Fresh"
                        : "Reference Choices: Not Loaded / Stale"}
                    </span>
                    <button
                      type="button"
                      onClick={onLoadReferenceChoices}
                      disabled={!canRetryRefChoicesForCurrentProduct || isAnyOperationBusy}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "6px",
                        border: "1px solid #0284c7",
                        backgroundColor:
                          !canRetryRefChoicesForCurrentProduct || isAnyOperationBusy
                            ? "#e2e8f0"
                            : "#0284c7",
                        color:
                          !canRetryRefChoicesForCurrentProduct || isAnyOperationBusy
                            ? "#64748b"
                            : "#ffffff",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor:
                          !canRetryRefChoicesForCurrentProduct || isAnyOperationBusy
                            ? "not-allowed"
                            : "pointer"
                      }}
                    >
                      {isRefChoicesBusy
                        ? "Loading Reference Choices…"
                        : "Load / Refresh Reference Choices"}
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: "13px", color: "#334155" }}>
                  <strong>Cohort Contract:</strong> {cohort.reason}
                </div>

                {/* Provenance-Separated Channel Flow Telemetry Publication Bar */}
                <div
                  style={{
                    padding: "10px 12px",
                    backgroundColor: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    fontSize: "12px",
                    color: "#334155"
                  }}
                >
                  <div style={{ flex: "1 1 460px", minWidth: 0 }}>
                    <div>
                      <strong>Sidekick Channel Flow Cache (<code>{BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE}</code>, chunk view):</strong>{" "}
                      Server Baseline Report:{" "}
                      {serverChannelFlowTelemetryMeta?.published && serverChannelFlowTelemetryMeta?.productId === activeProductId ? (
                        <code>{serverChannelFlowTelemetryMeta.reportId}</code>
                      ) : (
                        <span>
                          {serverChannelFlowTelemetryMeta?.note || "Not published on this load"}
                        </span>
                      )}
                      {" | "}
                      <strong>Baseline Revision Token:</strong>{" "}
                      <code>{currentBaseline?.baselineRevisionToken || "Unverified / Pending Reload"}</code>
                    </div>
                    <div style={{ marginTop: "3px", color: "#475569" }}>
                      <strong>Provenance Boundary:</strong> Server loader auto-publishes{" "}
                      <code>SAVED_AT_SOURCE</code> baseline facts on load. Session-local mapping JSON overrides and dry-run{" "}
                      <code>SIMULATED_SOURCE_OUTPUT</code> edits publish when you apply snapshots or click{" "}
                      <strong>Publish Session Flow View</strong> (not auto-streamed per keystroke; external channel{" "}
                      <code>SENT/RECEIVED/APPROVED/DISPLAYED</code> remains <strong>UNKNOWN</strong>).
                    </div>
                    {sessionFlowPublishState.productId === activeProductId &&
                      sessionFlowPublishState.message && (
                        <div
                          style={{
                            marginTop: "4px",
                            fontWeight: 600,
                            color:
                              sessionFlowPublishState.status === "error"
                                ? "#991b1b"
                                : sessionFlowPublishState.status === "stored"
                                  ? "#166534"
                                  : "#1e3a8a"
                          }}
                        >
                          {sessionFlowPublishState.message}
                          {hasUnpublishedSessionInspectorChanges &&
                            sessionFlowPublishState.status === "stored" &&
                            " (Local dry-run/override text edited since last session publish.)"}
                        </div>
                      )}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void publishSessionChannelFlowReport({
                        triggerLabel: "explicit_button_publish"
                      })
                    }
                    disabled={
                      isAnyOperationBusy ||
                      sessionFlowPublishState.status === "publishing"
                    }
                    style={{
                      padding: "7px 12px",
                      borderRadius: "6px",
                      border: "1px solid #0f766e",
                      backgroundColor:
                        isAnyOperationBusy || sessionFlowPublishState.status === "publishing"
                          ? "#cbd5e1"
                          : "#0f766e",
                      color:
                        isAnyOperationBusy || sessionFlowPublishState.status === "publishing"
                          ? "#475569"
                          : "#ffffff",
                      fontWeight: 700,
                      fontSize: "12px",
                      cursor:
                        isAnyOperationBusy || sessionFlowPublishState.status === "publishing"
                          ? "not-allowed"
                          : "pointer"
                    }}
                  >
                    {sessionFlowPublishState.status === "publishing"
                      ? "Publishing Flow View…"
                      : "Publish Session Flow View to Sidekick"}
                  </button>
                </div>

                {/* Compact Summary Counts Grid */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))",
                    gap: "8px",
                    fontSize: "12px"
                  }}
                >
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>Saved / Qualified / Retained:</strong> {summaryCounts.savedOrQualifiedCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>Documented Holds / Retired ERA:</strong> {summaryCounts.documentedHoldCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>Confirmed Inapplicable:</strong> {summaryCounts.absentConfirmedInapplicableCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>Blank (Unknown Applicability):</strong> {summaryCounts.absentUnknownApplicabilityCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>Missing Applicable Facts:</strong> {summaryCounts.genuinelyMissingApplicableCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>Unread / Incomplete:</strong> {summaryCounts.unreadOrIncompleteCount}
                  </div>
                </div>

                {/* Expandable Read Completeness & Physical Wearable Signals */}
                <details style={{ fontSize: "12px", color: "#334155" }}>
                  <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                    Baseline Read Completeness, Extra Native Fields &amp; Wearable Evidence Signals (Click to expand)
                  </summary>
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "10px",
                      backgroundColor: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "6px",
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "6px 14px"
                    }}
                  >
                    <div>
                      <strong>Product Metafields Complete:</strong> {String(completeness.metafieldsReadComplete)}
                    </div>
                    <div>
                      <strong>PRODUCT Defs + Constraints Complete:</strong> {String(completeness.defsReadComplete)}
                    </div>
                    <div>
                      <strong>Single Variant Verified:</strong> {String(completeness.singleVariantVerified)}
                    </div>
                    <div>
                      <strong>Variant Metafields Complete:</strong> {String(completeness.variantMetafieldsReadComplete)}
                    </div>
                    <div>
                      <strong>VARIANT Defs Complete:</strong> {String(completeness.variantDefsReadComplete)}
                    </div>
                    <div>
                      <strong>product.handle:</strong>{" "}
                      {completeness.handleReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.handle || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>product.vendor:</strong>{" "}
                      {completeness.vendorReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.vendor || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>product.status:</strong>{" "}
                      {completeness.statusReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.status || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>variant.sku (selected variant):</strong>{" "}
                      {completeness.skuReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.sku || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>variant.barcode (selected variant):</strong>{" "}
                      {completeness.barcodeReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.barcode || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>Confirmed Chain/Cord Present:</strong>{" "}
                      {String(flowEvaluation.wearableContext.hasConfirmedChainOrCord)}
                    </div>
                    <div>
                      <strong>Confirmed Bail/Finding Present:</strong>{" "}
                      {String(flowEvaluation.wearableContext.hasConfirmedBailOrFinding)}
                    </div>
                    <div style={{ gridColumn: "1 / -1", color: "#475569", marginTop: "4px" }}>
                      <strong>Missing-Source Boundary:</strong> <code>product.url</code> (canonical domain + tracking parameters),{" "}
                      <code>variant.image</code> (variant-specific media binding), and multi-asset{" "}
                      <code>product.media</code> gallery payloads remain <strong>UNKNOWN</strong> locally even when{" "}
                      <code>handle</code>, <code>vendor</code>, <code>status</code>, <code>sku</code>, and{" "}
                      <code>barcode</code> are read.
                    </div>
                  </div>
                </details>
              </div>

              {/* 2. Supported Reviewable Reference Remedies (Inert until explicitly staged + approved in Drawer) */}
              <div
                style={{
                  padding: "14px",
                  borderRadius: "8px",
                  backgroundColor:
                    flowEvaluation.inertRemedyCandidates.length > 0 ? "#eff6ff" : "#f8fafc",
                  border:
                    flowEvaluation.inertRemedyCandidates.length > 0
                      ? "1px solid #93c5fd"
                      : "1px solid #e2e8f0"
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <strong style={{ fontSize: "14px", color: "#0f172a" }}>
                    Supported Verified Standardized Reference Remedies ({flowEvaluation.inertRemedyCandidates.length})
                  </strong>
                  {!isCurrentRefChoicesBoundAndFresh && (
                    <span style={{ fontSize: "12px", color: "#92400e", fontWeight: 600 }}>
                      Load Reference Choices above to unlock exact Metaobject entry verification for eligible{" "}
                      <code>shopify.*</code> companions.
                    </span>
                  )}
                </div>

                {remedyActionNotice && (
                  <div
                    role="status"
                    style={{
                      marginTop: "8px",
                      padding: "10px 12px",
                      borderRadius: "6px",
                      fontSize: "13px",
                      backgroundColor:
                        remedyActionNotice.tone === "error"
                          ? "#fee2e2"
                          : remedyActionNotice.tone === "warning"
                            ? "#fef3c7"
                            : "#dcfce7",
                      color:
                        remedyActionNotice.tone === "error"
                          ? "#991b1b"
                          : remedyActionNotice.tone === "warning"
                            ? "#92400e"
                            : "#166534",
                      border: "1px solid #cbd5e1"
                    }}
                  >
                    {remedyActionNotice.text}
                  </div>
                )}

                {flowEvaluation.inertRemedyCandidates.length === 0 ? (
                  <div style={{ fontSize: "13px", color: "#475569", marginTop: "6px" }}>
                    {isCurrentRefChoicesBoundAndFresh
                      ? "No unpopulated category-eligible standardized reference companions with exact verified source matches were detected on this product."
                      : "Once Reference Choices are loaded and fresh for this product, any category-eligible shopify.* companion backed by an exact saved source value will appear here as an optional unapproved draft."}
                  </div>
                ) : (
                  <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
                    {flowEvaluation.inertRemedyCandidates.map((rem) => {
                      const existingDraftVal = getProposalValueString(
                        currentProposedMap?.[rem.destinationKey]
                      );
                      const isAlreadyStagedExact =
                        existingDraftVal === rem.proposedSerializedGidList;
                      const isAlreadyApproved = Boolean(
                        isAlreadyStagedExact && currentApprovalsMap?.[rem.destinationKey]
                      );

                      return (
                        <div
                          key={`${rem.productId}::${rem.destinationKey}`}
                          style={{
                            padding: "10px 12px",
                            backgroundColor: "#ffffff",
                            border: "1px solid #bfdbfe",
                            borderRadius: "6px",
                            display: "flex",
                            flexWrap: "wrap",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "10px",
                            fontSize: "13px"
                          }}
                        >
                          <div style={{ flex: "1 1 420px", minWidth: 0 }}>
                            <div>
                              <strong><code>{rem.destinationKey}</code></strong> &larr;{" "}
                              <code>{rem.sourceCompanionKey}</code> (&quot;{rem.sourceCompanionValue}&quot;)
                            </div>
                            <div style={{ color: "#334155", fontSize: "12px", marginTop: "2px" }}>
                              {rem.rationale}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            {isAlreadyStagedExact ? (
                              <span
                                style={{
                                  ...pillBaseStyle,
                                  backgroundColor: isAlreadyApproved ? "#dcfce7" : "#fef9c3",
                                  color: isAlreadyApproved ? "#166534" : "#854d0e",
                                  border: "1px solid #cbd5e1"
                                }}
                              >
                                {isAlreadyApproved
                                  ? "Staged & Approved in Drawer"
                                  : "Staged in Drawer (Unapproved — Review Below)"}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleClickStageRemedy(rem)}
                                disabled={isAnyOperationBusy || !isCurrentRefChoicesBoundAndFresh}
                                style={{
                                  padding: "6px 12px",
                                  borderRadius: "6px",
                                  border: "1px solid #1d4ed8",
                                  backgroundColor: "#1d4ed8",
                                  color: "#ffffff",
                                  fontSize: "12px",
                                  fontWeight: 600,
                                  cursor:
                                    isAnyOperationBusy || !isCurrentRefChoicesBoundAndFresh
                                      ? "not-allowed"
                                      : "pointer"
                                }}
                              >
                                Stage Unapproved Draft for Review
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Eight Separate Consumers: Snapshot Freshness, Scope & Simulated Source Outputs */}
              <details
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "12px 14px",
                  backgroundColor: "#ffffff"
                }}
              >
                <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: "14px", color: "#0f172a" }}>
                  Consumer Evidence Boundaries, Mapping Snapshots &amp; Local Source Simulation (8 Separate Consumers — Click to expand)
                </summary>

                <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div style={{ fontSize: "12px", color: "#475569" }}>
                    <strong>Epistemic Rule:</strong> Local evaluation only proves{" "}
                    <code>SAVED_AT_SOURCE</code>, <code>PRESENT_IN_MAPPED_SOURCE</code> (against a bounded snapshot), or{" "}
                    <code>SIMULATED_SOURCE_OUTPUT</code>. It <strong>never</strong> proves Shopify-native{" "}
                    <code>PREVIEWED_OUTGOING</code>, <code>SENT</code>, <code>RECEIVED</code>, <code>APPROVED</code>, or{" "}
                    <code>DISPLAYED</code>. Per-product channel overrides and embedded app sync remain{" "}
                    <strong>UNKNOWN</strong> unless explicitly recorded.
                  </div>

                  {/* 8 Consumers Summary Table */}
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                      <thead>
                        <tr style={{ backgroundColor: "#f1f5f9", borderBottom: "2px solid #cbd5e1", textAlign: "left" }}>
                          <th style={{ padding: "6px 8px" }}>Consumer</th>
                          <th style={{ padding: "6px 8px" }}>Mapping Snapshot Status</th>
                          <th style={{ padding: "6px 8px" }}>Inspected At</th>
                          <th style={{ padding: "6px 8px" }}>Per-Product Overrides</th>
                          <th style={{ padding: "6px 8px" }}>Embedded Sync</th>
                          <th style={{ padding: "6px 8px" }}>Downstream Receipt / Display</th>
                        </tr>
                      </thead>
                      <tbody>
                        {CHANNEL_FLOW_CONSUMERS.map((cons) => {
                          const snapRec =
                            flowEvaluation.mappingSnapshotsByConsumer[cons.consumerId] ||
                            INITIAL_CHANNEL_MAPPING_SNAPSHOT_REGISTRY[cons.consumerId];
                          return (
                            <tr key={cons.consumerId} style={{ borderBottom: "1px solid #e2e8f0", verticalAlign: "top" }}>
                              <td style={{ padding: "6px 8px", fontWeight: 600 }}>
                                <div>{cons.label}</div>
                                <code style={{ fontSize: "11px", color: "#64748b" }}>{cons.consumerId}</code>
                              </td>
                              <td style={{ padding: "6px 8px" }}>
                                <div><code>{snapRec.mappingStatus}</code></div>
                                <div style={{ color: "#475569", marginTop: "2px" }}>{snapRec.inspectionContextLabel}</div>
                              </td>
                              <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                {snapRec.inspectedAt || "Not recorded"}
                              </td>
                              <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                {snapRec.perProductOverridesStatus}
                              </td>
                              <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                {snapRec.embeddedChannelSyncStatus}
                              </td>
                              <td style={{ padding: "6px 8px" }}>
                                <span
                                  style={{
                                    ...pillBaseStyle,
                                    backgroundColor: "#fef3c7",
                                    color: "#92400e",
                                    border: "1px solid #fcd34d"
                                  }}
                                >
                                  UNKNOWN
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Meta Historical 8-Field Rule Simulation Breakdown on Current Product */}
                  {flowEvaluation.simulatedMappingOutputsByConsumer?.meta_facebook_instagram && (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: "6px",
                        backgroundColor: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px"
                      }}
                    >
                      <strong>
                        Meta Bounded Historical 8-Field Native Mapping Editor — Local{" "}
                        <code>SIMULATED_SOURCE_OUTPUT</code> on {activeProductHeadline}:
                      </strong>
                      <div
                        style={{
                          marginTop: "8px",
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                          gap: "8px"
                        }}
                      >
                        {Object.entries(
                          flowEvaluation.simulatedMappingOutputsByConsumer.meta_facebook_instagram
                            .ruleSimulations || {}
                        ).map(([channelField, sim]) => {
                          const stageStyle = getEpistemicStagePillStyle(sim.epistemicStage);
                          return (
                            <div
                              key={channelField}
                              style={{
                                padding: "8px",
                                backgroundColor: "#ffffff",
                                border: "1px solid #cbd5e1",
                                borderRadius: "6px"
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", gap: "6px" }}>
                                <strong><code>{channelField}</code></strong>
                                <span
                                  style={{
                                    ...pillBaseStyle,
                                    backgroundColor: stageStyle.bg,
                                    color: stageStyle.fg,
                                    border: `1px solid ${stageStyle.border}`,
                                    fontSize: "11px"
                                  }}
                                >
                                  {sim.epistemicStage}
                                </span>
                              </div>
                              <div style={{ color: "#475569", marginTop: "4px", wordBreak: "break-word" }}>
                                {sim.epistemicStage === CHANNEL_FLOW_EPISTEMIC_STAGES.SIMULATED_SOURCE_OUTPUT
                                  ? sim.simulatedText === ""
                                    ? "(Empty string at source — channel default fallback unverified)"
                                    : channelField === "description"
                                      ? `HTML string (${sim.simulatedText.length} chars)`
                                      : sim.simulatedText
                                  : sim.note}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Local Template Dry-Run Simulator (SIMULATED_SOURCE_OUTPUT ONLY) */}
                  <div
                    style={{
                      padding: "12px",
                      borderRadius: "6px",
                      backgroundColor: "#f0f9ff",
                      border: "1px solid #bae6fd",
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px"
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                      <strong style={{ fontSize: "13px", color: "#0c4a6e" }}>
                        Channel Mapping Template Dry-Run Simulator (<code>SIMULATED_SOURCE_OUTPUT</code> Only — Zero Writes)
                      </strong>
                      <span style={{ fontSize: "12px", color: "#0369a1" }}>
                        Tests combined <code>{"{{ path }}"}</code> expressions against this product (flags dangling labels on loose stones vs. pendants).
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={dryRunExpressionInput}
                      onChange={(e) => setDryRunExpressionInput(e.target.value)}
                      aria-label="Channel mapping dry-run expression"
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "8px",
                        borderRadius: "6px",
                        border: "1px solid #94a3b8",
                        fontFamily: "monospace",
                        fontSize: "12px"
                      }}
                    />
                    {dryRunSim && (
                      <div
                        style={{
                          padding: "8px 10px",
                          backgroundColor: "#ffffff",
                          border: "1px solid #cbd5e1",
                          borderRadius: "6px",
                          fontSize: "12px"
                        }}
                      >
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                          <strong>Result Stage:</strong>{" "}
                          <code>{dryRunSim.epistemicStage}</code> | <strong>Status:</strong>{" "}
                          <code>{dryRunSim.status}</code>
                          {dryRunSim.danglingLiteralRisk && (
                            <span
                              style={{
                                ...pillBaseStyle,
                                backgroundColor: "#fee2e2",
                                color: "#991b1b",
                                border: "1px solid #fca5a5"
                              }}
                            >
                              Dangling Literal Label Warning (Blank Source Field)
                            </span>
                          )}
                        </div>
                        <div style={{ marginTop: "4px", color: "#475569" }}>{dryRunSim.note}</div>
                        {dryRunSim.simulatedText !== null && (
                          <div
                            style={{
                              marginTop: "6px",
                              padding: "6px 8px",
                              backgroundColor: "#f8fafc",
                              border: "1px solid #e2e8f0",
                              borderRadius: "4px",
                              fontFamily: "monospace",
                              whiteSpace: "pre-wrap",
                              wordBreak: "break-word",
                              maxHeight: "120px",
                              overflowY: "auto"
                            }}
                          >
                            {dryRunSim.simulatedText.length > 600
                              ? `${dryRunSim.simulatedText.slice(0, 600)}… (${dryRunSim.simulatedText.length} chars)`
                              : dryRunSim.simulatedText}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Optional Validated Data-Only Mapping Snapshot JSON Importer */}
                  <details style={{ fontSize: "12px" }}>
                    <summary style={{ cursor: "pointer", fontWeight: 600, color: "#334155" }}>
                      Record / Update Inspected Channel Mapping Snapshot JSON (Session Data Only — Validated Schema)
                    </summary>
                    <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "8px" }}>
                      <textarea
                        rows={3}
                        value={snapshotJsonInput}
                        onChange={(e) => setSnapshotJsonInput(e.target.value)}
                        placeholder='{"consumerId":"google_youtube","mappingStatus":"operator_inspected_snapshot","inspectedAt":"2026-12-03T14:00:00Z","perProductOverridesStatus":"unknown_not_inspected","embeddedChannelSyncStatus":"unknown_not_inspected","rules":{"title":"product.title","description":"product.description"}}'
                        aria-label="Validated ChannelMappingSnapshot JSON input"
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: "8px",
                          borderRadius: "6px",
                          border: "1px solid #cbd5e1",
                          fontFamily: "monospace",
                          fontSize: "12px"
                        }}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={handleApplySnapshotJson}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "6px",
                            border: "1px solid #0f172a",
                            backgroundColor: "#0f172a",
                            color: "#ffffff",
                            fontSize: "12px",
                            fontWeight: 600,
                            cursor: "pointer"
                          }}
                        >
                          Validate &amp; Apply Snapshot JSON
                        </button>
                        <button
                          type="button"
                          onClick={handleResetSnapshots}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "6px",
                            border: "1px solid #cbd5e1",
                            backgroundColor: "#ffffff",
                            color: "#334155",
                            fontSize: "12px",
                            fontWeight: 600,
                            cursor: "pointer"
                          }}
                        >
                          Reset to Default Bounded Registry
                        </button>
                      </div>
                      {snapshotFeedback && (
                        <div
                          style={{
                            padding: "8px 10px",
                            borderRadius: "6px",
                            backgroundColor:
                              snapshotFeedback.tone === "error"
                                ? "#fee2e2"
                                : snapshotFeedback.tone === "success"
                                  ? "#dcfce7"
                                  : "#f1f5f9",
                            color:
                              snapshotFeedback.tone === "error"
                                ? "#991b1b"
                                : snapshotFeedback.tone === "success"
                                  ? "#166534"
                                  : "#334155"
                          }}
                        >
                          {snapshotFeedback.text}
                        </div>
                      )}
                    </div>
                  </details>
                </div>
              </details>

              {/* 4. Grouped Geological, Wearable/Hardware, Core Offer & Demographic Fact Accordions (Collapsed by Default) */}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <strong style={{ fontSize: "14px", color: "#0f172a" }}>
                    Fact-by-Fact Source, Live Constraint, Description Prose &amp; Consumer Trace (Click a group to expand)
                  </strong>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#334155", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={showFullConsumerMatrix}
                      onChange={(e) => setShowFullConsumerMatrix(e.target.checked)}
                    />
                    <span>Show all 8 consumer columns inside expanded groups</span>
                  </label>
                </div>

                {flowEvaluation.factGroups.map((grp) => {
                  const groupFacts = flowEvaluation.factEvaluations.filter(
                    (f) => f.groupId === grp.groupId
                  );
                  const isOpen = Boolean(openFactGroups[grp.groupId]);
                  const groupSavedCount = groupFacts.filter(
                    (f) =>
                      f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT ||
                      f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION ||
                      f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED ||
                      f.sourceState === CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA
                  ).length;
                  const groupMissingCount = groupFacts.filter(
                    (f) => f.sourceState === CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE
                  ).length;

                  return (
                    <div
                      key={grp.groupId}
                      style={{
                        border: "1px solid #cbd5e1",
                        borderRadius: "8px",
                        backgroundColor: "#ffffff"
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleFactGroup(grp.groupId)}
                        aria-expanded={isOpen}
                        style={{
                          width: "100%",
                          padding: "10px 14px",
                          backgroundColor: isOpen ? "#f1f5f9" : "#ffffff",
                          border: "none",
                          borderBottom: isOpen ? "1px solid #cbd5e1" : "none",
                          borderRadius: isOpen ? "8px 8px 0 0" : "8px",
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                          cursor: "pointer",
                          textAlign: "left"
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a" }}>
                          {isOpen ? "▼ " : "▶ "}
                          {grp.label}
                        </span>
                        <span style={{ display: "flex", gap: "8px", alignItems: "center", fontSize: "12px" }}>
                          <span
                            style={{
                              ...pillBaseStyle,
                              backgroundColor: "#dcfce7",
                              color: "#166534",
                              border: "1px solid #86efac"
                            }}
                          >
                            {`Populated: ${groupSavedCount}/${groupFacts.length}`}
                          </span>
                          {groupMissingCount > 0 && (
                            <span
                              style={{
                                ...pillBaseStyle,
                                backgroundColor: "#fee2e2",
                                color: "#991b1b",
                                border: "1px solid #fca5a5"
                              }}
                            >
                              {`Missing Applicable: ${groupMissingCount}`}
                            </span>
                          )}
                        </span>
                      </button>

                      {isOpen && (
                        <div style={{ overflowX: "auto", padding: "10px" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                            <thead>
                              <tr style={{ backgroundColor: "#f8fafc", borderBottom: "2px solid #cbd5e1", textAlign: "left" }}>
                                <th style={{ padding: "6px 8px" }}>Destination &amp; Owner</th>
                                <th style={{ padding: "6px 8px" }}>Saved Value &amp; Qualifications</th>
                                <th style={{ padding: "6px 8px" }}>Source State</th>
                                <th style={{ padding: "6px 8px" }}>Live Definition &amp; Category Constraint</th>
                                <th style={{ padding: "6px 8px" }}>Title / Description Prose Match</th>
                                <th style={{ padding: "6px 8px" }}>Meta (Bounded 8-Field)</th>
                                <th style={{ padding: "6px 8px" }}>Google &amp; YouTube</th>
                                {showFullConsumerMatrix &&
                                  CHANNEL_FLOW_CONSUMERS.filter(
                                    (c) =>
                                      c.consumerId !== "meta_facebook_instagram" &&
                                      c.consumerId !== "google_youtube"
                                  ).map((c) => (
                                    <th key={c.consumerId} style={{ padding: "6px 8px" }}>
                                      {c.label}
                                    </th>
                                  ))}
                              </tr>
                            </thead>
                            <tbody>
                              {groupFacts.map((fact) => {
                                const srcPill = getSourceStatePillStyle(fact.sourceState);
                                const defEv = fact.definitionEvaluation;
                                const metaCell = fact.byConsumer?.meta_facebook_instagram;
                                const googleCell = fact.byConsumer?.google_youtube;

                                return (
                                  <tr
                                    key={fact.destinationKey}
                                    style={{ borderBottom: "1px solid #e2e8f0", verticalAlign: "top" }}
                                  >
                                    <td style={{ padding: "6px 8px", minWidth: "180px" }}>
                                      <div style={{ fontWeight: 600, color: "#0f172a" }}>{fact.label}</div>
                                      <div style={{ fontFamily: "monospace", color: "#475569", fontSize: "11px" }}>
                                        {fact.owner}:{fact.destinationKey}
                                      </div>
                                      {fact.temporalMeaning && (
                                        <div style={{ fontSize: "11px", color: "#6b21a8", fontWeight: 600 }}>
                                          {fact.temporalMeaning}
                                        </div>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "200px", wordBreak: "break-word" }}>
                                      <div style={{ fontFamily: "monospace", color: "#0f172a" }}>
                                        {formatFlowValuePreview(fact)}
                                      </div>
                                      {fact.qualifications.length > 0 && (
                                        <div style={{ color: "#854d0e", fontSize: "11px", marginTop: "3px" }}>
                                          {fact.qualifications.join(" ")}
                                        </div>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "170px" }}>
                                      <span
                                        style={{
                                          ...pillBaseStyle,
                                          backgroundColor: srcPill.bg,
                                          color: srcPill.fg,
                                          border: `1px solid ${srcPill.border}`,
                                          fontSize: "11px"
                                        }}
                                      >
                                        {srcPill.label}
                                      </span>
                                      <div style={{ color: "#475569", fontSize: "11px", marginTop: "3px" }}>
                                        {fact.sourceStateNote}
                                      </div>
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "190px" }}>
                                      {!defEv.defsReadComplete ? (
                                        <span style={{ color: "#92400e", fontWeight: 600 }}>
                                          UNKNOWN (Defs Unread)
                                        </span>
                                      ) : defEv.definitionScope === "native_field" ? (
                                        <span style={{ color: "#475569" }}>Native Shopify Field</span>
                                      ) : (
                                        <>
                                          <div>
                                            <strong>Status:</strong> <code>{defEv.constraintStatus}</code>
                                          </div>
                                          {defEv.isCategoryEligible !== null && (
                                            <div
                                              style={{
                                                color: defEv.isCategoryEligible ? "#166534" : "#991b1b",
                                                fontWeight: 600
                                              }}
                                            >
                                              {defEv.isCategoryEligible
                                                ? "Category-Eligible (Live Def)"
                                                : "Category-Ineligible (Live Def)"}
                                            </div>
                                          )}
                                          {fact.savedReferenceGids.length > 0 &&
                                            defEv.isCategoryEligible === false && (
                                              <div style={{ color: "#1e40af", fontWeight: 600, marginTop: "2px" }}>
                                                Saved Reference(s) Retained Separately
                                              </div>
                                            )}
                                          {defEv.reason && (
                                            <div style={{ color: "#64748b", fontSize: "11px", marginTop: "2px" }}>
                                              {defEv.reason}
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "190px", wordBreak: "break-word" }}>
                                      {!fact.textCoverage ? (
                                        <span style={{ color: "#94a3b8" }}>N/A</span>
                                      ) : (
                                        <>
                                          <div>
                                            <code>{fact.textCoverage.status}</code>
                                          </div>
                                          {fact.textCoverage.snippet && (
                                            <div
                                              style={{
                                                color: "#334155",
                                                fontSize: "11px",
                                                marginTop: "2px",
                                                fontStyle: "italic"
                                              }}
                                            >
                                              &ldquo;{fact.textCoverage.snippet}&rdquo;
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "155px" }}>
                                      {metaCell && (
                                        <>
                                          <span
                                            style={{
                                              ...pillBaseStyle,
                                              backgroundColor: getEpistemicStagePillStyle(metaCell.epistemicStage).bg,
                                              color: getEpistemicStagePillStyle(metaCell.epistemicStage).fg,
                                              border: `1px solid ${getEpistemicStagePillStyle(metaCell.epistemicStage).border}`,
                                              fontSize: "11px"
                                            }}
                                          >
                                            {metaCell.epistemicStage}
                                          </span>
                                          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                            Receipt: UNKNOWN
                                          </div>
                                        </>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "155px" }}>
                                      {googleCell && (
                                        <>
                                          <span
                                            style={{
                                              ...pillBaseStyle,
                                              backgroundColor: getEpistemicStagePillStyle(googleCell.epistemicStage).bg,
                                              color: getEpistemicStagePillStyle(googleCell.epistemicStage).fg,
                                              border: `1px solid ${getEpistemicStagePillStyle(googleCell.epistemicStage).border}`,
                                              fontSize: "11px"
                                            }}
                                          >
                                            {googleCell.epistemicStage}
                                          </span>
                                          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                            Mapping/GMC: {googleCell.mappingState === "unknown_not_inspected" ? "UNKNOWN" : googleCell.mappingState}
                                          </div>
                                        </>
                                      )}
                                    </td>

                                    {showFullConsumerMatrix &&
                                      CHANNEL_FLOW_CONSUMERS.filter(
                                        (c) =>
                                          c.consumerId !== "meta_facebook_instagram" &&
                                          c.consumerId !== "google_youtube"
                                      ).map((c) => {
                                        const cell = fact.byConsumer?.[c.consumerId];
                                        const st = getEpistemicStagePillStyle(cell?.epistemicStage);
                                        return (
                                          <td key={c.consumerId} style={{ padding: "6px 8px", minWidth: "145px" }}>
                                            {cell && (
                                              <>
                                                <span
                                                  style={{
                                                    ...pillBaseStyle,
                                                    backgroundColor: st.bg,
                                                    color: st.fg,
                                                    border: `1px solid ${st.border}`,
                                                    fontSize: "11px"
                                                  }}
                                                >
                                                  {cell.epistemicStage}
                                                </span>
                                                <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                                  Downstream: UNKNOWN
                                                </div>
                                              </>
                                            )}
                                          </td>
                                        );
                                      })}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export default function BenchV2Route() {
  const loaderData = useLoaderData();
  const navigation = useNavigation();
  const revalidator = useRevalidator();
  const pickerFetcher = useFetcher();
  const freshnessFetcher = useFetcher();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawUrlProductId = searchParams.get("productId");
  const requestedUrlProductId =
    rawUrlProductId && isExactProductGid(rawUrlProductId.trim())
      ? rawUrlProductId.trim()
      : null;

  const activeProductId = isExactProductGid(loaderData?.targetProductId)
    ? loaderData.targetProductId
    : CANYON_RED_PRODUCT_GID;

  const isSwitchingSelectedProduct = Boolean(
    requestedUrlProductId && requestedUrlProductId !== activeProductId
  );

  const pendingNavigationProductId = React.useMemo(() => {
    if (navigation.state === "idle" || !navigation.location) {
      return null;
    }
    const navParams = new URLSearchParams(navigation.location.search || "");
    if (navParams.get("pickerOnly") === "1") {
      return null;
    }
    const rawNavProductId = navParams.get("productId");
    return rawNavProductId && isExactProductGid(rawNavProductId.trim())
      ? rawNavProductId.trim()
      : null;
  }, [navigation.state, navigation.location]);

  const isForegroundProductSwitchLoading = Boolean(
    navigation.state !== "idle" &&
      ((pendingNavigationProductId && pendingNavigationProductId !== activeProductId) ||
        isSwitchingSelectedProduct)
  );

  // 1. Authoritative Baseline State (Strictly separated from proposals, keyed by Product GID)
  const [baselineByProduct, setBaselineByProduct] = useState(() => {
    const initialSnap = loaderData?.baselineSnapshot;
    if (initialSnap && isExactProductGid(initialSnap.productId)) {
      return { [initialSnap.productId]: initialSnap };
    }
    return {};
  });

  // 2. Known Product Metadata Cache
  const [knownProductsById, setKnownProductsById] = useState(() =>
    mergeKnownProductsMap(
      {
        [CANYON_RED_PRODUCT_GID]: {
          id: CANYON_RED_PRODUCT_GID,
          title: "Canyon Red",
          pieceName: null
        }
      },
      loaderData?.selectorPage?.items,
      loaderData?.baselineSnapshot
    )
  );

  // 3. Dedicated Product Search & Paginated Picker State
  const [pickerPageState, setPickerPageState] = useState(() => {
    return (
      loaderData?.selectorPage || {
        ok: false,
        items: [],
        pageInfo: { hasNextPage: false, endCursor: null },
        requestedCursor: null,
        appliedSearch: "",
        error: null
      }
    );
  });
  const [searchInputText, setSearchInputText] = useState(
    () => loaderData?.selectorPage?.appliedSearch || ""
  );
  const [committedSearchQuery, setCommittedSearchQuery] = useState(
    () => loaderData?.selectorPage?.appliedSearch || ""
  );
  const [pickerCursorHistory, setPickerCursorHistory] = useState([]);
  const [currentPickerCursor, setCurrentPickerCursor] = useState(null);
  const [isProductPickerOpen, setIsProductPickerOpen] = useState(false);

  // 4. Staged Proposals State (Never pre-seeded from baseline, preserved per productId)
  const [proposedByProduct, setProposedByProduct] = useState({});

  // 6. Exact-Value Approval Records State
  const [approvalsByProduct, setApprovalsByProduct] = useState({});

  // 7. Keep Original Decision Records State
  const [keepOriginalByProduct, setKeepOriginalByProduct] = useState({});

  // 8. Client Prevalidation Notice Banner State
  const [clientPrevalidationBanner, setClientPrevalidationBanner] = useState(null);

  // 10. Presentation-Only State: All drawers initially collapsed + View-Only Drawer Filter
  const [openDrawersById, setOpenDrawersById] = useState(() =>
    BENCH_V2_DRAWER_GROUPS.reduce((acc, drawer) => {
      acc[drawer.drawerId] = false;
      return acc;
    }, {})
  );
  const [activeFilter, setActiveFilter] = useState("All");

  // 11. Focus Retention State for Filtered Views
  const [retainedFieldEditorsByProduct, setRetainedFieldEditorsByProduct] = useState({});
  const blurClearTimersRef = useRef(new Map());
  const isMountedRef = useRef(true);

  // 12. Shared Bench Session Identity (Owned by Bench, shared by Reference Loader, Importer, AI Controller & Telemetry)
  const benchSessionIdRef = useRef(null);
  if (!benchSessionIdRef.current) {
    benchSessionIdRef.current = generateBenchSessionId();
  }

  // 13. Explicit Operator-Controlled Clone Test Mode State (Default OFF; NEVER inferred from title)
  const [isCloneTestModeEnabled, setIsCloneTestModeEnabled] = useState(false);
  const [allowClonePolicyHeldFieldsFlag, setAllowClonePolicyHeldFieldsFlag] = useState(false);
  const [allowCloneTestTitleUpdate, setAllowCloneTestTitleUpdate] = useState(false);
  const [cloneTestJobIdInput, setCloneTestJobIdInput] = useState("");
  const [cloneTestAllowedDestinationsInput, setCloneTestAllowedDestinationsInput] = useState("");

  // 14. On-Demand Freshness Probe & Dirty-Draft Reconciliation State
  const [freshnessStatusByProduct, setFreshnessStatusByProduct] = useState({});
  const [reconciliationNoticeByProduct, setReconciliationNoticeByProduct] = useState({});
  const activeFreshnessProbeMetaRef = useRef(null);
  const processedFreshnessProbeIdRef = useRef(null);
  const deferredLoaderSnapshotByProductRef = useRef(new Map());
  const lastAppliedBaselineIdentityByProductRef = useRef(new Map());
  const isWriterBusyBridgeRef = useRef(false);
  const activeSaveProductIdBridgeRef = useRef(null);

  const effectiveClonePolicyContext = React.useMemo(
    () =>
      buildContractPolicyContext(
        activeProductId,
        null,
        isCloneTestModeEnabled && allowClonePolicyHeldFieldsFlag === true
          ? true
          : false
      ),
    [activeProductId, isCloneTestModeEnabled, allowClonePolicyHeldFieldsFlag]
  );

  const effectiveAllowClonePolicyHeldFields = Boolean(effectiveClonePolicyContext);

  const cloneTestAllowedDestinationsValidation = React.useMemo(() => {
    if (!isCloneTestModeEnabled) {
      return Object.freeze({
        hasNonBlankInput: false,
        valid: true,
        allowedDestinations: null,
        invalidTokens: Object.freeze([]),
        errorMessage: null
      });
    }
    const rawInput =
      typeof cloneTestAllowedDestinationsInput === "string"
        ? cloneTestAllowedDestinationsInput
        : "";
    if (rawInput.trim() === "") {
      return Object.freeze({
        hasNonBlankInput: false,
        valid: true,
        allowedDestinations: null,
        invalidTokens: Object.freeze([]),
        errorMessage: null
      });
    }

    const rawSegments = rawInput.split(",");
    const canonicalScopedList = [];
    const invalidTokens = [];

    for (let i = 0; i < rawSegments.length; i += 1) {
      const segment = rawSegments[i].trim();
      if (!segment) {
        invalidTokens.push("(empty comma-separated entry)");
        continue;
      }
      const canon = canonicalizeSubmittedRepairKey(segment);
      const contract = canon
        ? resolveEffectiveFieldContract(canon, effectiveClonePolicyContext)
        : null;
      const isWritableInCloneCtx = Boolean(
        contract &&
          contract.isWritableInBatch1 === true &&
          (BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS.has(canon) ||
            (effectiveClonePolicyContext &&
              contract.isClonePolicyExceptionActive === true))
      );
      if (!canon || !isWritableInCloneCtx) {
        invalidTokens.push(
          canon && canon !== segment ? `${segment} (-> ${canon})` : segment
        );
        continue;
      }
      if (!canonicalScopedList.includes(canon)) {
        canonicalScopedList.push(canon);
      }
    }

    if (invalidTokens.length > 0) {
      return Object.freeze({
        hasNonBlankInput: true,
        valid: false,
        allowedDestinations: Object.freeze([]),
        invalidTokens: Object.freeze(invalidTokens),
        errorMessage: `Blocked by Clone Test Destination Filter: invalid, empty, or non-writable destination entry [${invalidTokens.join(", ")}]. Fix or clear the Allowed Destinations filter before running preflight or save.`
      });
    }

    if (canonicalScopedList.length === 0) {
      return Object.freeze({
        hasNonBlankInput: true,
        valid: false,
        allowedDestinations: Object.freeze([]),
        invalidTokens: Object.freeze([rawInput.trim()]),
        errorMessage:
          "Blocked by Clone Test Destination Filter: non-blank Allowed Destinations input resolved to zero valid Batch 1 writable clone destinations."
      });
    }

    return Object.freeze({
      hasNonBlankInput: true,
      valid: true,
      allowedDestinations: Object.freeze(canonicalScopedList),
      invalidTokens: Object.freeze([]),
      errorMessage: null
    });
  }, [
    isCloneTestModeEnabled,
    cloneTestAllowedDestinationsInput,
    effectiveClonePolicyContext
  ]);

  const activeTestExecutionContext = React.useMemo(() => {
    if (!isCloneTestModeEnabled) {
      return null;
    }
    const cleanJobId = cloneTestJobIdInput.trim();
    // Fail-closed contract binding: when non-blank filter input is invalid or resolves to 0 valid
    // destinations, pass `allowedDestinations: []` (never `null`) so `parseTestExecutionContext`
    // and `evaluateBoundedCloneTestFence` reject with `isTestContextActive: true`,
    // `contextValid: false`, `errorCode: "invalid_test_allowed_destinations"` and NEVER broaden
    // scope or fall back to ordinary mode.
    const resolvedAllowedDestinations =
      !cloneTestAllowedDestinationsValidation.hasNonBlankInput
        ? null
        : cloneTestAllowedDestinationsValidation.valid
          ? cloneTestAllowedDestinationsValidation.allowedDestinations
          : Object.freeze([]);

    return Object.freeze({
      enabled: true,
      mode: "clone_stage_test",
      allowedProductId: BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
      allowedDestinations: resolvedAllowedDestinations,
      allowCloneTitleUpdate: Boolean(allowCloneTestTitleUpdate),
      [BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD]: Boolean(
        activeProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID &&
          allowClonePolicyHeldFieldsFlag === true
      ),
      allowExplicitFixtureRemnantRemoval: false,
      approvedFixtureRemnantRemovals: [],
      jobId: cleanJobId ? cleanJobId.slice(0, 120) : null
    });
  }, [
    isCloneTestModeEnabled,
    allowCloneTestTitleUpdate,
    allowClonePolicyHeldFieldsFlag,
    activeProductId,
    cloneTestJobIdInput,
    cloneTestAllowedDestinationsValidation
  ]);

  const parsedActiveCloneTestContext = React.useMemo(
    () => parseTestExecutionContext(activeTestExecutionContext, null),
    [activeTestExecutionContext]
  );

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      for (const timerId of blurClearTimersRef.current.values()) {
        clearTimeout(timerId);
      }
      blurClearTimersRef.current.clear();
    };
  }, []);

  const handleFieldEditorFocus = useCallback(
    (destinationKey) => {
      if (typeof destinationKey !== "string" || !destinationKey.trim()) return;
      const timerKey = `${activeProductId}::${destinationKey}`;
      const existingTimer = blurClearTimersRef.current.get(timerKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
        blurClearTimersRef.current.delete(timerKey);
      }
      setRetainedFieldEditorsByProduct((prev) => {
        const prodMap = prev[activeProductId] || {};
        if (prodMap[destinationKey] === true) return prev;
        return {
          ...prev,
          [activeProductId]: {
            ...prodMap,
            [destinationKey]: true
          }
        };
      });
    },
    [activeProductId]
  );

  const handleFieldEditorBlur = useCallback(
    (destinationKey) => {
      if (typeof destinationKey !== "string" || !destinationKey.trim()) return;
      const timerKey = `${activeProductId}::${destinationKey}`;
      const existingTimer = blurClearTimersRef.current.get(timerKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
      }
      const timerId = setTimeout(() => {
        blurClearTimersRef.current.delete(timerKey);
        if (!isMountedRef.current) return;
        setRetainedFieldEditorsByProduct((prev) => {
          const prodMap = prev[activeProductId];
          if (!prodMap || prodMap[destinationKey] === undefined) return prev;
          const nextProdMap = { ...prodMap };
          delete nextProdMap[destinationKey];
          return {
            ...prev,
            [activeProductId]: nextProdMap
          };
        });
      }, 200);
      blurClearTimersRef.current.set(timerKey, timerId);
    },
    [activeProductId]
  );

  const releaseRetainedFieldEditor = useCallback(
    (productId, destinationKey) => {
      if (!productId || !destinationKey) return;
      const timerKey = `${productId}::${destinationKey}`;
      const existingTimer = blurClearTimersRef.current.get(timerKey);
      if (existingTimer) {
        clearTimeout(existingTimer);
        blurClearTimersRef.current.delete(timerKey);
      }
      setRetainedFieldEditorsByProduct((prev) => {
        const prodMap = prev[productId];
        if (!prodMap || prodMap[destinationKey] === undefined) return prev;
        const nextProdMap = { ...prodMap };
        delete nextProdMap[destinationKey];
        return {
          ...prev,
          [productId]: nextProdMap
        };
      });
    },
    []
  );

  const clearDecisionForDestination = useCallback((setter, productId, destinationKey) => {
    if (setter === setProposedByProduct) {
      const prevProd = proposedByProductRef.current?.[productId];
      if (prevProd && Object.prototype.hasOwnProperty.call(prevProd, destinationKey)) {
        const nextProd = { ...prevProd };
        delete nextProd[destinationKey];
        proposedByProductRef.current = {
          ...proposedByProductRef.current,
          [productId]: nextProd
        };
      }
    } else if (setter === setApprovalsByProduct) {
      const prevProd = approvalsByProductRef.current?.[productId];
      if (prevProd && prevProd[destinationKey]) {
        const nextProd = { ...prevProd };
        delete nextProd[destinationKey];
        approvalsByProductRef.current = {
          ...approvalsByProductRef.current,
          [productId]: nextProd
        };
      }
    } else if (setter === setKeepOriginalByProduct) {
      const prevProd = keepOriginalByProductRef.current?.[productId];
      if (prevProd && prevProd[destinationKey]) {
        const nextProd = { ...prevProd };
        delete nextProd[destinationKey];
        keepOriginalByProductRef.current = {
          ...keepOriginalByProductRef.current,
          [productId]: nextProd
        };
      }
    }

    setter((prev) => {
      const prodMap = prev[productId];
      if (!prodMap || !Object.prototype.hasOwnProperty.call(prodMap, destinationKey)) {
        return prev;
      }
      const nextMap = { ...prodMap };
      delete nextMap[destinationKey];
      return { ...prev, [productId]: nextMap };
    });
  }, []);

  const handleToggleDrawer = (drawerId) => {
    setOpenDrawersById((prev) => ({
      ...prev,
      [drawerId]: !prev[drawerId]
    }));
  };

  const handleSetAllDrawers = (isOpen) => {
    setOpenDrawersById(
      BENCH_V2_DRAWER_GROUPS.reduce((acc, drawer) => {
        acc[drawer.drawerId] = Boolean(isOpen);
        return acc;
      }, {})
    );
  };

  const baselineByProductRef = useRef(baselineByProduct);
  useEffect(() => {
    baselineByProductRef.current = baselineByProduct;
  }, [baselineByProduct]);

  const proposedByProductRef = useRef(proposedByProduct);
  useEffect(() => {
    proposedByProductRef.current = proposedByProduct;
  }, [proposedByProduct]);

  const approvalsByProductRef = useRef(approvalsByProduct);
  useEffect(() => {
    approvalsByProductRef.current = approvalsByProduct;
  }, [approvalsByProduct]);

  const keepOriginalByProductRef = useRef(keepOriginalByProduct);
  useEffect(() => {
    keepOriginalByProductRef.current = keepOriginalByProduct;
  }, [keepOriginalByProduct]);

  const pruneCloneExceptionApprovalsOnly = useCallback(() => {
    const prunedRefSnapshot = pruneClonePolicyExceptionApprovalsFromState(
      approvalsByProductRef.current
    );
    if (prunedRefSnapshot !== approvalsByProductRef.current) {
      approvalsByProductRef.current = prunedRefSnapshot;
    }

    setApprovalsByProduct((prev) => {
      const next = pruneClonePolicyExceptionApprovalsFromState(prev);
      if (next === prev) {
        return prev;
      }
      approvalsByProductRef.current = next;
      return next;
    });
  }, []);

  // F10.2: Whenever effective clone policy-held permission is inactive (Clone Test Mode OFF,
  // Allow 10 Clone Policy-Held Fields OFF, explicit product switch away, URL/browser navigation
  // away from 15455045550331, or pending URL transition away), synchronize allowClonePolicyHeldFieldsFlag
  // and retire ONLY approval records explicitly carrying `clonePolicyExceptionRequired === true`
  // under `gid://shopify/Product/15455045550331`. Preserves ALL dirty drafts in `proposedByProduct`,
  // ALL `KeepOriginal` decisions, and ALL ordinary approvals with zero effect loops.
  useEffect(() => {
    const isNavigatingAwayFromClone = Boolean(
      (requestedUrlProductId &&
        requestedUrlProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID) ||
        (pendingNavigationProductId &&
          pendingNavigationProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID)
    );
    const hasEffectiveCloneExceptionPermission = Boolean(
      effectiveClonePolicyContext && !isNavigatingAwayFromClone
    );

    if (
      activeProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID &&
      allowClonePolicyHeldFieldsFlag
    ) {
      setAllowClonePolicyHeldFieldsFlag(false);
    }

    if (!hasEffectiveCloneExceptionPermission) {
      pruneCloneExceptionApprovalsOnly();
    }
  }, [
    activeProductId,
    requestedUrlProductId,
    pendingNavigationProductId,
    effectiveClonePolicyContext,
    allowClonePolicyHeldFieldsFlag,
    pruneCloneExceptionApprovalsOnly
  ]);

  const applyIncomingBaselineSnapshotReconciled = useCallback(
    (snap, sourceLabel = "loader") => {
      if (!snap || typeof snap !== "object" || !isExactProductGid(snap.productId)) {
        return;
      }
      const pid = snap.productId;
      const incomingIdentity = `${snap.baselineRevisionToken || "no_rev"}::${snap.loadedAt || "no_ts"}`;
      if (lastAppliedBaselineIdentityByProductRef.current.get(pid) === incomingIdentity) {
        return;
      }

      const previousSnap = baselineByProductRef.current?.[pid] || null;
      lastAppliedBaselineIdentityByProductRef.current.set(pid, incomingIdentity);

      const reconcilePolicyContext = buildContractPolicyContext(
        pid,
        null,
        isCloneTestModeEnabled && allowClonePolicyHeldFieldsFlag === true
          ? true
          : false
      );

      if (previousSnap && previousSnap.productId === pid) {
        const prevToken = previousSnap.baselineRevisionToken || null;
        const nextToken = snap.baselineRevisionToken || null;
        const shouldReconcileWorkingState =
          prevToken === null || nextToken === null || prevToken !== nextToken;

        if (shouldReconcileWorkingState) {
          const currentProdProposals = proposedByProductRef.current?.[pid] || {};
          const currentProdApprovals = approvalsByProductRef.current?.[pid] || {};
          const currentProdKeepOrig = keepOriginalByProductRef.current?.[pid] || {};

          const reconciled = reconcileWorkingStateAcrossBaselineRefresh({
            productId: pid,
            previousBaselineSnapshot: previousSnap,
            nextBaselineSnapshot: snap,
            proposedMapForProduct: currentProdProposals,
            approvalsMapForProduct: currentProdApprovals,
            keepOriginalMapForProduct: currentProdKeepOrig,
            policyContext: reconcilePolicyContext
          });

          // Strictly preserve all dirty drafts in proposedByProduct; retire ONLY drifted approvals/keepOriginal
          proposedByProductRef.current = {
            ...proposedByProductRef.current,
            [pid]: reconciled.preservedProposedMap
          };
          setProposedByProduct((prev) => ({
            ...prev,
            [pid]: reconciled.preservedProposedMap
          }));

          if (reconciled.invalidatedApprovalDestinations.length > 0) {
            approvalsByProductRef.current = {
              ...approvalsByProductRef.current,
              [pid]: reconciled.nextApprovalsMap
            };
            setApprovalsByProduct((prev) => ({
              ...prev,
              [pid]: reconciled.nextApprovalsMap
            }));
          }

          if (reconciled.invalidatedKeepOriginalDestinations.length > 0) {
            keepOriginalByProductRef.current = {
              ...keepOriginalByProductRef.current,
              [pid]: reconciled.nextKeepOriginalMap
            };
            setKeepOriginalByProduct((prev) => ({
              ...prev,
              [pid]: reconciled.nextKeepOriginalMap
            }));
          }

          if (
            reconciled.externallyChangedDestinations.length > 0 ||
            reconciled.invalidatedApprovalDestinations.length > 0 ||
            reconciled.invalidatedKeepOriginalDestinations.length > 0 ||
            reconciled.draftsNowMatchingSavedDestinations.length > 0
          ) {
            setReconciliationNoticeByProduct((prev) => ({
              ...prev,
              [pid]: {
                reconciledAt: new Date().toISOString(),
                sourceLabel,
                baselineRevisionToken: nextToken,
                preservedDraftCount: Object.keys(reconciled.preservedProposedMap).length,
                externallyChangedDestinations: reconciled.externallyChangedDestinations,
                invalidatedApprovalDestinations: reconciled.invalidatedApprovalDestinations,
                invalidatedKeepOriginalDestinations: reconciled.invalidatedKeepOriginalDestinations,
                draftsNowMatchingSavedDestinations: reconciled.draftsNowMatchingSavedDestinations
              }
            }));
          }
        }
      }

      baselineByProductRef.current = {
        ...baselineByProductRef.current,
        [pid]: snap
      };
      setBaselineByProduct((prev) => ({
        ...prev,
        [pid]: snap
      }));

      // Clear stale out-of-date probe warning once a fresh baseline carrying the probed revision token lands
      setFreshnessStatusByProduct((prev) => {
        const existingProbe = prev[pid];
        if (!existingProbe) return prev;
        if (
          snap.baselineRevisionToken &&
          existingProbe.latestRevisionToken &&
          snap.baselineRevisionToken === existingProbe.latestRevisionToken
        ) {
          return {
            ...prev,
            [pid]: {
              ...existingProbe,
              state: "fresh_reconciled",
              hasChanged: false,
              knownRevisionToken: snap.baselineRevisionToken,
              reconciledAt: new Date().toISOString(),
              summary:
                "Baseline reloaded and reconciled with latest Shopify revision token. Dirty drafts were preserved."
            }
          };
        }
        return prev;
      });
    },
    [isCloneTestModeEnabled, allowClonePolicyHeldFieldsFlag]
  );

  useEffect(() => {
    const snap = loaderData?.baselineSnapshot;
    if (snap && isExactProductGid(snap.productId)) {
      // Save-race protection: if a save is actively in flight for this exact product,
      // queue the incoming loader snapshot instead of dropping it or clobbering the in-flight save;
      // replay and reconcile immediately once the save settles.
      if (
        isWriterBusyBridgeRef.current &&
        (!activeSaveProductIdBridgeRef.current ||
          activeSaveProductIdBridgeRef.current === snap.productId)
      ) {
        deferredLoaderSnapshotByProductRef.current.set(snap.productId, snap);
      } else {
        deferredLoaderSnapshotByProductRef.current.delete(snap.productId);
        applyIncomingBaselineSnapshotReconciled(snap, "loader_navigation_or_revalidate");
      }
    }

    if (loaderData?.selectorPage && !loaderData?.pickerOnly && !loaderData?.freshnessProbe) {
      setPickerPageState((prev) => {
        if (
          prev.appliedSearch === (loaderData.selectorPage.appliedSearch || "") &&
          prev.requestedCursor === (loaderData.selectorPage.requestedCursor || null)
        ) {
          return loaderData.selectorPage;
        }
        return prev;
      });
    }

    setKnownProductsById((prev) =>
      mergeKnownProductsMap(prev, loaderData?.selectorPage?.items, snap)
    );
  }, [
    loaderData?.baselineSnapshot,
    loaderData?.selectorPage,
    loaderData?.loadedAt,
    loaderData?.pickerOnly,
    loaderData?.freshnessProbe,
    applyIncomingBaselineSnapshotReconciled
  ]);

  useEffect(() => {
    if (pickerFetcher.state !== "idle" || !pickerFetcher.data) return;
    const fetchedPage = pickerFetcher.data.selectorPage;
    if (!fetchedPage || typeof fetchedPage !== "object") return;

    setPickerPageState(fetchedPage);
    if (Array.isArray(fetchedPage.items) && fetchedPage.items.length > 0) {
      setKnownProductsById((prev) =>
        mergeKnownProductsMap(prev, fetchedPage.items, null)
      );
    }
  }, [pickerFetcher.state, pickerFetcher.data]);

  const rawCurrentBaseline =
    baselineByProduct[activeProductId] &&
    baselineByProduct[activeProductId].productId === activeProductId
      ? baselineByProduct[activeProductId]
      : loaderData?.baselineSnapshot?.productId === activeProductId
        ? loaderData.baselineSnapshot
        : null;

  const isBaselineReloading = revalidator.state !== "idle";
  const isPickerLoading = pickerFetcher.state !== "idle";

  const activeProductKnownEntry = knownProductsById[activeProductId] || null;
  const activeProductTitle =
    rawCurrentBaseline?.productTitle ||
    activeProductKnownEntry?.title ||
    (activeProductId === CANYON_RED_PRODUCT_GID ? "Canyon Red" : activeProductId);

  // Declare shared live-state refs prior to hooks and synchronize immediately after
  // each hook so neither hook experiences temporal-dead-zone reads or circular busy state.
  const activeProductIdRef = useRef(activeProductId);
  activeProductIdRef.current = activeProductId;
  const isSwitchingSelectedProductRef = useRef(isSwitchingSelectedProduct);
  isSwitchingSelectedProductRef.current = isSwitchingSelectedProduct;
  const rawCurrentBaselineRef = useRef(rawCurrentBaseline);
  rawCurrentBaselineRef.current = rawCurrentBaseline;
  const currentBaselineRef = useRef(rawCurrentBaseline);
  const currentRefChoicesRecordRef = useRef(null);
  const isCurrentRefChoicesBoundAndFreshRef = useRef(false);
  const isAiScanBusyRef = useRef(false);
  const isRefChoicesBusyRef = useRef(false);
  const isAnyOperationBusyRef = useRef(false);
  const isScanBlockingBusyRef = useRef(false);
  const ensureStandardizedReferenceChoicesLoadedOrInFlightRef = useRef(null);

  const effectiveClonePolicyContextRef = useRef(effectiveClonePolicyContext);
  effectiveClonePolicyContextRef.current = effectiveClonePolicyContext;
  const effectiveAllowClonePolicyHeldFieldsRef = useRef(
    effectiveAllowClonePolicyHeldFields
  );
  effectiveAllowClonePolicyHeldFieldsRef.current =
    effectiveAllowClonePolicyHeldFields;
  const activeTestExecutionContextRef = useRef(activeTestExecutionContext);
  activeTestExecutionContextRef.current = activeTestExecutionContext;

  // 9D. Atomic JSON Draft Importer Hook & Replay Protection
  const {
    isJsonImportPanelOpen,
    setIsJsonImportPanelOpen,
    jsonImportPasteText,
    setJsonImportPasteText,
    isJsonImportBusy,
    currentJsonImportReport,
    handleJsonDraftFileSelect,
    handleApplyPastedJsonDraftPacket,
    handleClearJsonImportPasteText,
    handleDismissJsonImportReport
  } = useBenchV2JsonDraftImporter({
    activeProductId,
    activeProductIdRef,
    benchSessionIdRef,
    baselineByProductRef,
    rawCurrentBaselineRef,
    currentBaselineRef,
    isCurrentRefChoicesBoundAndFreshRef,
    isSwitchingSelectedProductRef,
    isAnyOperationBusyRef,
    proposedByProductRef,
    setProposedByProduct,
    approvalsByProductRef,
    keepOriginalByProductRef,
    setClientPrevalidationBanner,
    activeTestExecutionContext,
    activeTestExecutionContextRef,
    policyContext: effectiveClonePolicyContext,
    policyContextRef: effectiveClonePolicyContextRef,
    allowClonePolicyHeldFields: effectiveAllowClonePolicyHeldFields,
    allowClonePolicyHeldFieldsRef: effectiveAllowClonePolicyHeldFieldsRef
  });

  // 8. Save Request Tracking, Prevalidation, No-Write Preflight & Verified-Only Readback Controller Hook
  const {
    isWriterBusy,
    activeSaveSubmission,
    lastSaveReport,
    setLastSaveReport,
    handleExplicitSaveApprovedChanges,
    handleExplicitNoWritePreflightApprovedChanges,
    inspectSaveCancellationBounds
  } = useBenchV2SaveController({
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
    setOpenDrawersById,
    activeTestExecutionContext
  });

  isWriterBusyBridgeRef.current = Boolean(isWriterBusy);
  activeSaveProductIdBridgeRef.current = activeSaveSubmission?.productId || null;

  // Replay any loader baseline refresh that arrived during an in-flight save so it is never silently dropped,
  // and trigger a clean revalidation if the save mutated state after that queued snapshot was captured.
  useEffect(() => {
    if (isWriterBusy) return;
    if (deferredLoaderSnapshotByProductRef.current.size === 0) return;
    const entries = Array.from(deferredLoaderSnapshotByProductRef.current.entries());
    deferredLoaderSnapshotByProductRef.current.clear();
    for (let i = 0; i < entries.length; i += 1) {
      const [pid, queuedSnap] = entries[i];
      const currentSnap = baselineByProductRef.current?.[pid] || null;
      const currentLoadedMs = currentSnap?.loadedAt ? Date.parse(currentSnap.loadedAt) : NaN;
      const queuedLoadedMs = queuedSnap?.loadedAt ? Date.parse(queuedSnap.loadedAt) : NaN;
      if (
        Number.isFinite(currentLoadedMs) &&
        Number.isFinite(queuedLoadedMs) &&
        queuedLoadedMs < currentLoadedMs
      ) {
        if (revalidator.state === "idle") {
          revalidator.revalidate();
        }
      } else {
        applyIncomingBaselineSnapshotReconciled(queuedSnap, "deferred_post_save_replay");
      }
    }
  }, [isWriterBusy, revalidator, applyIncomingBaselineSnapshotReconciled]);

  const isFreshnessProbeBusy = freshnessFetcher.state !== "idle";

  const handleCheckProductFreshness = useCallback(() => {
    if (
      isFreshnessProbeBusy ||
      isWriterBusy ||
      isBaselineReloading ||
      isSwitchingSelectedProductRef.current
    ) {
      return;
    }
    const targetPid = activeProductIdRef.current;
    const snap = currentBaselineRef.current;
    if (!isExactProductGid(targetPid) || !snap || snap.productId !== targetPid) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: "Cannot check freshness: baseline not loaded",
        reasons: ["Load or reload the selected product baseline first."]
      });
      return;
    }

    const probeRequestId = `fprobe_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const knownRevToken =
      typeof snap.baselineRevisionToken === "string" && snap.baselineRevisionToken.trim() !== ""
        ? snap.baselineRevisionToken.trim()
        : null;
    const knownUpdatedAt =
      typeof snap.productUpdatedAt === "string" && snap.productUpdatedAt.trim() !== ""
        ? snap.productUpdatedAt.trim()
        : typeof snap.nativeTargets?.updatedAt === "string" &&
            snap.nativeTargets.updatedAt.trim() !== ""
          ? snap.nativeTargets.updatedAt.trim()
          : null;

    activeFreshnessProbeMetaRef.current = {
      probeRequestId,
      productId: targetPid,
      knownRevisionToken: knownRevToken,
      knownProductUpdatedAt: knownUpdatedAt,
      startedAt: new Date().toISOString()
    };

    setFreshnessStatusByProduct((prev) => ({
      ...prev,
      [targetPid]: {
        state: "probing",
        probeRequestId,
        productId: targetPid,
        knownRevisionToken: knownRevToken,
        latestRevisionToken: null,
        hasChanged: null,
        probedAt: null,
        summary: "Checking live Shopify product, variant, media, and metafield freshness..."
      }
    }));

    const params = new URLSearchParams();
    params.set("freshnessProbe", "1");
    params.set("productId", targetPid);
    params.set("probeRequestId", probeRequestId);
    if (knownRevToken) {
      params.set("knownRevisionToken", knownRevToken);
    }
    if (knownUpdatedAt) {
      params.set("knownProductUpdatedAt", knownUpdatedAt);
    }
    freshnessFetcher.load(`/app/bench-v2?${params.toString()}`);
  }, [freshnessFetcher, isFreshnessProbeBusy, isWriterBusy, isBaselineReloading, setClientPrevalidationBanner]);

  useEffect(() => {
    if (freshnessFetcher.state !== "idle" || !freshnessFetcher.data) return;
    const rawData = freshnessFetcher.data;
    if (rawData.freshnessProbe !== true || !rawData.probe) return;

    const expectedMeta = activeFreshnessProbeMetaRef.current;
    if (!expectedMeta) return;
    if (processedFreshnessProbeIdRef.current === expectedMeta.probeRequestId) return;
    if (rawData.probeRequestId && rawData.probeRequestId !== expectedMeta.probeRequestId) {
      return;
    }
    processedFreshnessProbeIdRef.current = expectedMeta.probeRequestId;

    const probe = rawData.probe;
    const targetPid = expectedMeta.productId;

    // Guard against stale product responses or baseline/save races while probe was in flight
    if (
      probe.productId !== targetPid ||
      activeProductIdRef.current !== targetPid ||
      isSwitchingSelectedProductRef.current ||
      isWriterBusyBridgeRef.current
    ) {
      return;
    }

    const latestSnapForPid = baselineByProductRef.current?.[targetPid] || null;
    const currentSnapRevToken = latestSnapForPid?.baselineRevisionToken || null;
    if (
      expectedMeta.knownRevisionToken &&
      currentSnapRevToken &&
      expectedMeta.knownRevisionToken !== currentSnapRevToken
    ) {
      // Local baseline already updated while probe was in flight; ignore stale probe comparison
      return;
    }

    if (!probe.ok || !probe.probeComplete) {
      setFreshnessStatusByProduct((prev) => ({
        ...prev,
        [targetPid]: {
          state: "incomplete_or_error",
          probeRequestId: expectedMeta.probeRequestId,
          productId: targetPid,
          knownRevisionToken: expectedMeta.knownRevisionToken,
          latestRevisionToken: probe.baselineRevisionToken || null,
          productStatus: probe.productStatus || null,
          hasChanged: null,
          probedAt: probe.probedAt || rawData.loadedAt || new Date().toISOString(),
          summary:
            probe.error ||
            "Freshness probe was incomplete; live change status could not be confirmed."
        }
      }));
      return;
    }

    if (probe.hasChanged === true) {
      setFreshnessStatusByProduct((prev) => ({
        ...prev,
        [targetPid]: {
          state: "drift_detected",
          probeRequestId: expectedMeta.probeRequestId,
          productId: targetPid,
          knownRevisionToken: expectedMeta.knownRevisionToken,
          latestRevisionToken: probe.baselineRevisionToken,
          latestProductUpdatedAt: probe.productUpdatedAt || null,
          productStatus: probe.productStatus || null,
          comparisonBasis: probe.comparisonBasis,
          hasChanged: true,
          probedAt: probe.probedAt || rawData.loadedAt || new Date().toISOString(),
          summary:
            "Live Shopify baseline changed since your current Bench load. Click 'Reload & Reconcile Baseline' to preserve your dirty drafts and revalidate approvals."
        }
      }));
      return;
    }

    if (probe.hasChanged === false) {
      setFreshnessStatusByProduct((prev) => ({
        ...prev,
        [targetPid]: {
          state: "up_to_date",
          probeRequestId: expectedMeta.probeRequestId,
          productId: targetPid,
          knownRevisionToken: expectedMeta.knownRevisionToken,
          latestRevisionToken: probe.baselineRevisionToken,
          latestProductUpdatedAt: probe.productUpdatedAt || null,
          productStatus: probe.productStatus || null,
          comparisonBasis: probe.comparisonBasis,
          hasChanged: false,
          probedAt: probe.probedAt || rawData.loadedAt || new Date().toISOString(),
          summary: `Verified up to date with Shopify (${probe.comparisonBasis}; token ${probe.baselineRevisionToken?.slice(0, 18) || "verified"}…).`
        }
      }));
      return;
    }

    setFreshnessStatusByProduct((prev) => ({
      ...prev,
      [targetPid]: {
        state: "reference_token_missing",
        probeRequestId: expectedMeta.probeRequestId,
        productId: targetPid,
        knownRevisionToken: expectedMeta.knownRevisionToken,
        latestRevisionToken: probe.baselineRevisionToken,
        latestProductUpdatedAt: probe.productUpdatedAt || null,
        productStatus: probe.productStatus || null,
        comparisonBasis: probe.comparisonBasis,
        hasChanged: null,
        probedAt: probe.probedAt || rawData.loadedAt || new Date().toISOString(),
        summary:
          "Live Shopify token read succeeded, but local baseline had no revision token (e.g., immediately after partial in-place update). Click 'Reload & Reconcile Baseline' to bind the fresh token."
      }
    }));
  }, [freshnessFetcher.state, freshnessFetcher.data]);

  const isMutatingOrSwitchingBusy = Boolean(
    isWriterBusy || isJsonImportBusy || isBaselineReloading || isSwitchingSelectedProduct
  );
  isScanBlockingBusyRef.current = isMutatingOrSwitchingBusy;

  // 9. Explicit AI Scan Request, Candidate Resolution & Held Alternatives Controller Hook
  const {
    isAiScanBusy,
    currentAiAlternativesMap,
    currentAiScanReport,
    currentScanProposalsMetaMap,
    stagedVisionCandidatesByProduct,
    stagedVisionCandidatesByProductRef,
    handleExplicitAiScanProduct,
    handleAcceptAiAlternative,
    handleDismissAiAlternative,
    handleDismissAiScanReport,
    deferredResolverContext
  } = useBenchV2AiScanController({
    activeProductId,
    activeProductIdRef,
    activeProductTitle,
    benchSessionIdRef,
    baselineByProductRef,
    currentBaselineRef,
    currentRefChoicesRecordRef,
    isCurrentRefChoicesBoundAndFreshRef,
    isAnyOperationBusyRef,
    isScanBlockingBusyRef,
    ensureStandardizedReferenceChoicesLoadedOrInFlightRef,
    isJsonImportBusy,
    proposedByProduct,
    proposedByProductRef,
    setProposedByProduct,
    approvalsByProduct,
    approvalsByProductRef,
    setApprovalsByProduct,
    keepOriginalByProduct,
    keepOriginalByProductRef,
    setKeepOriginalByProduct,
    setClientPrevalidationBanner,
    clearDecisionForDestination
  });

  const {
    currentBaseline,
    currentRefChoicesRecord,
    isCurrentRefChoicesBoundAndFresh,
    isRefChoicesBusy,
    canRetryRefChoicesForCurrentProduct,
    handleLoadStandardizedReferenceChoices,
    ensureStandardizedReferenceChoicesLoadedOrInFlight,
    dismissCurrentRefChoicesRecord
  } = useBenchV2StandardizedReferenceLoader({
    benchSessionId: benchSessionIdRef.current,
    activeProductId,
    activeProductTitle,
    isSwitchingSelectedProduct,
    rawCurrentBaseline,
    baselineByProductRef,
    stagedVisionCandidatesByProductRef,
    isWriterBusy: isWriterBusy || isJsonImportBusy,
    isAiScanBusy,
    isBaselineReloading,
    setClientPrevalidationBanner
  });

  currentBaselineRef.current = currentBaseline;
  currentRefChoicesRecordRef.current = currentRefChoicesRecord;
  isCurrentRefChoicesBoundAndFreshRef.current = isCurrentRefChoicesBoundAndFresh;
  isAiScanBusyRef.current = isAiScanBusy;
  isRefChoicesBusyRef.current = isRefChoicesBusy;
  ensureStandardizedReferenceChoicesLoadedOrInFlightRef.current =
    ensureStandardizedReferenceChoicesLoadedOrInFlight;

  const isAnyOperationBusy =
    isWriterBusy || isAiScanBusy || isRefChoicesBusy || isBaselineReloading;

  isAnyOperationBusyRef.current = isAnyOperationBusy;

  // 9C. Deferred Geology & Vision Reference Candidate Resolution Hook (Reactive)
  useBenchV2DeferredAiReferenceResolver({
    activeProductId,
    benchSessionIdRef,
    baselineByProductRef,
    proposedByProductRef,
    setProposedByProduct,
    approvalsByProductRef,
    keepOriginalByProductRef,
    isCurrentRefChoicesBoundAndFresh,
    currentRefChoicesRecord,
    currentBaseline,
    deferredResolverContext
  });

  const currentProposedMap = proposedByProduct[activeProductId] || {};
  const currentApprovalsMap = approvalsByProduct[activeProductId] || {};
  const currentKeepOriginalMap = keepOriginalByProduct[activeProductId] || {};

  /**
   * Evaluates AI-derived `custom.chain_cord_length_in` support against the
   * NEXT effective `proposedMapForProduct` and `keepOriginalMapForProduct`
   * whenever `custom.chain_material` is manually edited, reset, or toggled in
   * Keep Original.
   *
   * - Complete no-op if `custom.chain_cord_length_in` is absent, Manual-origin,
   *   or has no recorded AI-basis-bound approval (`aiHardwareBasisSignature`).
   * - Never deletes the `custom.chain_cord_length_in` proposal or any manual/saved
   *   measurement: clears ONLY the stale AI-basis-bound approval record on
   *   `custom.chain_cord_length_in` when support is removed or when
   *   `effectiveHardwareSignature` changes (so a compatible hardware correction
   *   leaves `"18"` reviewable and unapproved, while an incompatible hardware
   *   change holds it via `evaluateBenchV2FieldRow` and Save preflight).
   */
  const syncAiHardwareLengthApprovalForNextHardwareState = useCallback(
    (productId, nextProposedForProduct, nextKeepOriginalForProduct) => {
      if (!isExactProductGid(productId)) return;

      const safeNextProposed =
        nextProposedForProduct &&
        typeof nextProposedForProduct === "object" &&
        !Array.isArray(nextProposedForProduct)
          ? nextProposedForProduct
          : {};
      const safeNextKeepOrig =
        nextKeepOriginalForProduct &&
        typeof nextKeepOriginalForProduct === "object" &&
        !Array.isArray(nextKeepOriginalForProduct)
          ? nextKeepOriginalForProduct
          : {};

      const rawLengthEntry = safeNextProposed["custom.chain_cord_length_in"];
      const existingLengthApproval =
        approvalsByProductRef.current?.[productId]?.["custom.chain_cord_length_in"] || null;

      if (!existingLengthApproval || typeof existingLengthApproval !== "object") {
        return;
      }

      const isAiLengthEntry = Boolean(
        rawLengthEntry &&
          typeof rawLengthEntry === "object" &&
          !Array.isArray(rawLengthEntry) &&
          rawLengthEntry.origin === "AI"
      );
      const hasRecordedAiSignature = Boolean(
        existingLengthApproval.aiHardwareBasisSignature !== undefined &&
          existingLengthApproval.aiHardwareBasisSignature !== null
      );

      // Never clear a Manual-origin length approval when hardware changes.
      if (!isAiLengthEntry && !hasRecordedAiSignature) {
        return;
      }

      if (
        !isAiLengthEntry ||
        typeof existingLengthApproval.aiHardwareBasisSignature !== "string" ||
        existingLengthApproval.aiHardwareBasisSignature === ""
      ) {
        clearDecisionForDestination(
          setApprovalsByProduct,
          productId,
          "custom.chain_cord_length_in"
        );
        return;
      }

      const baselineSnap =
        currentBaselineRef.current && currentBaselineRef.current.productId === productId
          ? currentBaselineRef.current
          : baselineByProductRef.current?.[productId] || null;

      const supportEval = evaluateAiHardwareLengthSupport({
        productId,
        rawLengthPropEntry: rawLengthEntry,
        baselineSnapshot: baselineSnap,
        proposedMapForProduct: safeNextProposed,
        keepOriginalMapForProduct: safeNextKeepOrig
      });

      if (
        !supportEval.isAiHardwareDerived ||
        !supportEval.supported ||
        supportEval.effectiveHardwareSignature !== existingLengthApproval.aiHardwareBasisSignature
      ) {
        clearDecisionForDestination(
          setApprovalsByProduct,
          productId,
          "custom.chain_cord_length_in"
        );
      }
    },
    [clearDecisionForDestination]
  );

  const activeProductPieceName =
    (typeof currentBaseline?.currentMetafields?.["custom.piece_name"] === "string" &&
      currentBaseline.currentMetafields["custom.piece_name"].trim() !== ""
      ? currentBaseline.currentMetafields["custom.piece_name"].trim()
      : null) ||
    activeProductKnownEntry?.pieceName ||
    null;

  const activeProductHeadline =
    activeProductPieceName && activeProductPieceName !== activeProductTitle
      ? `${activeProductPieceName} — ${activeProductTitle}`
      : activeProductTitle;

  const activeProductMediaItems = React.useMemo(() => {
    if (!currentBaseline || currentBaseline.productId !== activeProductId) {
      return [];
    }
    const edges = currentBaseline.nativeTargets?.media?.edges;
    if (!Array.isArray(edges)) return [];
    const list = [];
    for (let i = 0; i < edges.length; i++) {
      const node = edges[i]?.node;
      const url = node?.preview?.image?.url;
      if (node && typeof url === "string" && url.trim() !== "") {
        list.push({
          id: node.id || `media_${i}`,
          url: url.trim(),
          alt: typeof node.alt === "string" ? node.alt : ""
        });
      }
    }
    return list;
  }, [currentBaseline, activeProductId]);

  const submitPickerQuery = (targetSearch, targetCursor) => {
    const params = new URLSearchParams();
    params.set("pickerOnly", "1");
    if (typeof targetSearch === "string" && targetSearch.trim() !== "") {
      params.set("q", targetSearch.trim());
    }
    if (typeof targetCursor === "string" && targetCursor.trim() !== "") {
      params.set("cursor", targetCursor.trim());
    }
    pickerFetcher.load(`/app/bench-v2?${params.toString()}`);
  };

  const handleSearchFormSubmit = (e) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    if (isAnyOperationBusy || isJsonImportBusy || isPickerLoading) return;
    const cleanQuery = searchInputText.trim();
    setCommittedSearchQuery(cleanQuery);
    setPickerCursorHistory([]);
    setCurrentPickerCursor(null);
    setIsProductPickerOpen(true);
    submitPickerQuery(cleanQuery, null);
  };

  const handleClearProductSearch = () => {
    if (isAnyOperationBusy || isJsonImportBusy || isPickerLoading) return;
    setSearchInputText("");
    setCommittedSearchQuery("");
    setPickerCursorHistory([]);
    setCurrentPickerCursor(null);
    submitPickerQuery("", null);
  };

  const handleNextProductPage = () => {
    if (isAnyOperationBusy || isJsonImportBusy || isPickerLoading) return;
    const nextCursor = pickerPageState?.pageInfo?.endCursor;
    if (!pickerPageState?.pageInfo?.hasNextPage || !nextCursor) return;

    setPickerCursorHistory((prev) => [...prev, currentPickerCursor]);
    setCurrentPickerCursor(nextCursor);
    submitPickerQuery(committedSearchQuery, nextCursor);
  };

  const handlePreviousProductPage = () => {
    if (
      isAnyOperationBusy ||
      isJsonImportBusy ||
      isPickerLoading ||
      pickerCursorHistory.length === 0
    ) {
      return;
    }
    const prevCursor = pickerCursorHistory[pickerCursorHistory.length - 1] ?? null;
    setPickerCursorHistory((prev) => prev.slice(0, -1));
    setCurrentPickerCursor(prevCursor);
    submitPickerQuery(committedSearchQuery, prevCursor);
  };

  const handleSelectProductGid = (nextProductGid) => {
    if (isWriterBusy || isAiScanBusy || isRefChoicesBusy || isJsonImportBusy) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: isWriterBusy
          ? "Cannot switch products while saving"
          : isAiScanBusy
            ? "Cannot switch products while AI Scan is running"
            : isJsonImportBusy
              ? "Cannot switch products while reading JSON draft packet"
              : "Cannot switch products while loading reference choices",
        reasons: [
          isWriterBusy
            ? "Wait for the current save request to finish before switching products."
            : isAiScanBusy
              ? "Wait for the current AI Scan to finish before switching products."
              : isJsonImportBusy
                ? "Wait for the current JSON draft import to finish before switching products."
                : "Wait for the current reference choices request to finish before switching products."
        ]
      });
      return;
    }

    if (!isExactProductGid(nextProductGid)) {
      return;
    }

    if (nextProductGid === activeProductId) {
      setIsProductPickerOpen(false);
      return;
    }

    setClientPrevalidationBanner(null);
    setIsProductPickerOpen(false);
    setIsJsonImportPanelOpen(false);
    if (nextProductGid !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID) {
      setAllowClonePolicyHeldFieldsFlag(false);
      pruneCloneExceptionApprovalsOnly();
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("productId", nextProductGid);
    if (committedSearchQuery) {
      nextParams.set("q", committedSearchQuery);
    } else {
      nextParams.delete("q");
    }
    if (currentPickerCursor) {
      nextParams.set("cursor", currentPickerCursor);
    } else {
      nextParams.delete("cursor");
    }
    setSearchParams(nextParams);
  };

  const handleReloadProduct = useCallback(() => {
    revalidator.revalidate();
  }, [revalidator]);

  const stageManualProposalForDestination = (
    destinationKey,
    rawNewValue,
    allowExplicitReplacement = false
  ) => {
    setClientPrevalidationBanner(null);
    const exactString = typeof rawNewValue === "string" ? rawNewValue : String(rawNewValue ?? "");
    const contract =
      resolveEffectiveFieldContract(destinationKey, effectiveClonePolicyContext) ||
      getFieldContractByDestination(destinationKey);
    const shouldBindExplicitReplacement = Boolean(
      allowExplicitReplacement === true &&
        contract?.namespace === "shopify" &&
        contract?.expectedType === "list.metaobject_reference" &&
        exactString.trim() !== ""
    );

    // Construct a fresh Manual-origin proposal entry with zero inherited AI metadata
    // (`aiKnownStudioHardwareBasis` or `trustedGeologyDbProvenance`), even if the
    // typed value on `custom.chain_cord_length_in` remains `"18"`.
    const manualProposalEntry = {
      value: exactString,
      source: "Manual",
      origin: "Manual",
      ...(shouldBindExplicitReplacement
        ? {
            allowExplicitReferenceListReplacement: true,
            explicitReplacementValue: exactString
          }
        : {}),
      updatedAt: new Date().toISOString()
    };

    const nextProdProposals = {
      ...(proposedByProductRef.current?.[activeProductId] || {}),
      [destinationKey]: manualProposalEntry
    };
    proposedByProductRef.current = {
      ...proposedByProductRef.current,
      [activeProductId]: nextProdProposals
    };

    setProposedByProduct((prev) => ({
      ...prev,
      [activeProductId]: {
        ...(prev[activeProductId] || {}),
        [destinationKey]: manualProposalEntry
      }
    }));

    clearDecisionForDestination(setApprovalsByProduct, activeProductId, destinationKey);
    clearDecisionForDestination(setKeepOriginalByProduct, activeProductId, destinationKey);

    if (destinationKey === "custom.chain_material") {
      const nextProdKeepOriginal = {
        ...(keepOriginalByProductRef.current?.[activeProductId] || {})
      };
      delete nextProdKeepOriginal[destinationKey];
      syncAiHardwareLengthApprovalForNextHardwareState(
        activeProductId,
        nextProdProposals,
        nextProdKeepOriginal
      );
    }
  };

  const handleManualProposalChange = (destinationKey, rawNewValue) => {
    stageManualProposalForDestination(destinationKey, rawNewValue, false);
  };

  /**
   * Stages a verified inert `shopify.*` reference remedy from the Channel Flow
   * Inspector strictly through `stageManualProposalForDestination`, bound to
   * the current product, baseline revision, and fresh reference choices,
   * keeping it UNAPPROVED for explicit human review in its drawer.
   */
  const handleStageVerifiedFlowReferenceRemedy = (remedy, expectedRevisionKey) => {
    if (!remedy || typeof remedy !== "object") return;
    const latestSnap = currentBaselineRef.current;
    const latestRevKey = computeChannelFlowBaselineRevisionKey(latestSnap);
    if (
      isAnyOperationBusyRef.current ||
      isJsonImportBusy ||
      isSwitchingSelectedProductRef.current ||
      !isCurrentRefChoicesBoundAndFreshRef.current ||
      !latestSnap ||
      latestSnap.productId !== activeProductIdRef.current ||
      remedy.productId !== activeProductIdRef.current ||
      latestRevKey !== expectedRevisionKey
    ) {
      return;
    }

    const contract =
      resolveEffectiveFieldContract(
        remedy.destinationKey,
        effectiveClonePolicyContextRef.current
      ) || getFieldContractByDestination(remedy.destinationKey);
    if (
      !contract ||
      !contract.isWritableInBatch1 ||
      contract.namespace !== "shopify" ||
      contract.expectedType !== "list.metaobject_reference"
    ) {
      return;
    }

    // Re-verify against live baseline observation that existing saved GIDs are preserved verbatim
    const obs = buildBaselineObservation(
      latestSnap,
      remedy.destinationKey,
      effectiveClonePolicyContextRef.current
    );
    if (!obs?.evidenceAvailable) return;
    const storedCheck = inspectStoredReferenceListRawValue(obs.rawValue);
    if (!storedCheck.valid) return;

    let proposedArray = null;
    try {
      proposedArray = JSON.parse(remedy.proposedSerializedGidList);
    } catch {
      proposedArray = null;
    }
    if (!Array.isArray(proposedArray) || proposedArray.length === 0) return;
    if (!proposedArray.every((g) => typeof g === "string" && isExactMetaobjectGid(g))) return;

    const proposedSet = new Set(proposedArray);
    const omitsAnyStored = storedCheck.gids.some((g) => !proposedSet.has(g));
    if (omitsAnyStored) {
      return;
    }

    stageManualProposalForDestination(
      remedy.destinationKey,
      JSON.stringify(proposedArray),
      false
    );

    if (contract.drawerId) {
      setOpenDrawersById((prev) => ({
        ...prev,
        [contract.drawerId]: true
      }));
    }
  };

  /**
   * Stages an unapproved Manual draft that removes a single Metaobject GID
   * from a writable `shopify.*` (`list.metaobject_reference`) field's active
   * selection (current draft when present, otherwise saved baseline).
   * Requires a valid non-empty active list with > 1 entries.
   */
  const handleRemoveReferenceChoiceGid = (row, gidToRemove) => {
    if (!row || !row.contract) return;
    const { contract, baselineObservation: obs } = row;
    const destKey = contract.destinationKey;

    if (
      !contract.isWritableInBatch1 ||
      contract.namespace !== "shopify" ||
      contract.expectedType !== "list.metaobject_reference"
    ) {
      return;
    }

    if (isAnyOperationBusy || isJsonImportBusy) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: "Cannot edit reference list while an operation is busy",
        reasons: ["Wait for the current operation to finish before removing a reference choice."]
      });
      return;
    }

    if (!isExactMetaobjectGid(gidToRemove)) {
      return;
    }
    const cleanGidToRemove = gidToRemove.trim();

    const storedCheck = inspectStoredReferenceListRawValue(obs?.rawValue);
    if (!storedCheck.valid) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot remove reference choice on ${destKey}`,
        reasons: [
          storedCheck.error || "Stored baseline reference list could not be parsed safely."
        ]
      });
      return;
    }

    let activeGids = [];
    if (row.hasProposalKey) {
      const draftCheck = inspectActiveReferenceListDraft(row, {
        requireVerifiedMembers: false
      });

      if (!draftCheck.valid) {
        setClientPrevalidationBanner({
          tone: "error",
          title: `Cannot remove reference choice on ${destKey}: active draft is invalid`,
          reasons: [
            row.validation?.reason ||
              draftCheck.error ||
              "Fix the active draft or click Reset to Saved before removing an entry."
          ]
        });
        return;
      }
      activeGids = draftCheck.gids;
    } else {
      activeGids = storedCheck.gids;
    }

    if (!activeGids.includes(cleanGidToRemove)) {
      return;
    }

    if (activeGids.length <= 1) {
      setClientPrevalidationBanner({
        tone: "warning",
        title: `Cannot remove the last remaining reference entry on ${destKey}`,
        reasons: [
          "Removing the last remaining reference entry is disabled because this app's current validation and writer do not support clearing a reference list to empty. Use Reset to Saved or Keep Original to abandon unsaved draft changes."
        ]
      });
      return;
    }

    const nextGids = activeGids.filter((g) => g !== cleanGidToRemove);
    if (nextGids.length === 0) {
      return;
    }

    const nextSerialized = JSON.stringify(nextGids);
    const nextSet = new Set(nextGids);
    const omitsAnyStoredGid = storedCheck.gids.some((g) => !nextSet.has(g));

    stageManualProposalForDestination(destKey, nextSerialized, omitsAnyStoredGid);
  };

  /**
   * Handles selecting a preset option from the dropdown.
   */
  const handleSelectPresetOption = (row, selectedOptionValue) => {
    const destKey = row.contract.destinationKey;
    const obs = row.baselineObservation;

    if (
      row.contract.namespace !== "shopify" ||
      row.contract.expectedType !== "list.metaobject_reference"
    ) {
      const exactOptionStr =
        typeof selectedOptionValue === "string"
          ? selectedOptionValue
          : String(selectedOptionValue ?? "");
      const matchesStoredNonRefBaseline = Boolean(
        obs?.evidenceAvailable &&
          obs.presence === "present" &&
          typeof obs.rawValue === "string" &&
          obs.rawValue === exactOptionStr
      );

      if (matchesStoredNonRefBaseline) {
        if (!row.hasProposalKey) {
          setClientPrevalidationBanner({
            tone: "info",
            title: `Already saved on product (no change to approve): ${row.plainLabel || destKey}`,
            reasons: [
              `The selected value "${exactOptionStr}" is already saved on ${activeProductTitle} for ${destKey}. No new draft was staged.`
            ]
          });
          return;
        }
        setClientPrevalidationBanner(null);
        releaseRetainedFieldEditor(activeProductId, destKey);

        const nextProdProposals = {
          ...(proposedByProductRef.current?.[activeProductId] || {})
        };
        delete nextProdProposals[destKey];

        clearDecisionForDestination(setProposedByProduct, activeProductId, destKey);
        clearDecisionForDestination(setApprovalsByProduct, activeProductId, destKey);

        if (destKey === "custom.chain_material") {
          const currentKeepOrigForProd =
            keepOriginalByProductRef.current?.[activeProductId] || {};
          syncAiHardwareLengthApprovalForNextHardwareState(
            activeProductId,
            nextProdProposals,
            currentKeepOrigForProd
          );
        }
        return;
      }

      handleManualProposalChange(destKey, selectedOptionValue);
      return;
    }

    const storedCheck = inspectStoredReferenceListRawValue(obs?.rawValue);
    if (!storedCheck.valid) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot select reference choice on ${destKey}`,
        reasons: [
          storedCheck.error || "Stored baseline reference list could not be parsed safely."
        ]
      });
      return;
    }

    let selectedGids = [];
    try {
      const parsedOpt = JSON.parse(selectedOptionValue);
      if (Array.isArray(parsedOpt)) {
        selectedGids = parsedOpt.filter((g) => typeof g === "string" && isExactMetaobjectGid(g));
      }
    } catch {
      if (isExactMetaobjectGid(selectedOptionValue)) {
        selectedGids = [selectedOptionValue.trim()];
      }
    }

    if (selectedGids.length === 0) {
      return;
    }

    let baseGids = [];
    const rawPropEntry = currentProposedMap[destKey];
    const priorWasExplicitReplacement = Boolean(
      row.allowExplicitReferenceListReplacement === true ||
        hasExplicitReferenceReplacementFlag(rawPropEntry, destKey, row.proposedValue)
    );

    if (row.hasProposalKey) {
      const draftCheck = inspectActiveReferenceListDraft(row, {
        requireVerifiedMembers: true
      });

      if (!draftCheck.valid) {
        setClientPrevalidationBanner({
          tone: "error",
          title: `Cannot append reference choice on ${destKey}: active draft is invalid or empty`,
          reasons: [
            row.validation?.reason ||
              draftCheck.error ||
              "Fix the active draft or click Reset to Saved before selecting another option."
          ]
        });
        return;
      }

      baseGids = draftCheck.gids;
    } else {
      baseGids = storedCheck.gids;
    }

    const mergedGids = [];
    const pushUnique = (gid) => {
      if (isExactMetaobjectGid(gid) && !mergedGids.includes(gid)) {
        mergedGids.push(gid);
      }
    };

    baseGids.forEach(pushUnique);
    selectedGids.forEach(pushUnique);

    const nextSerialized = JSON.stringify(mergedGids);
    const mergedSet = new Set(mergedGids);
    const stillOmitsStoredGid = storedCheck.gids.some((g) => !mergedSet.has(g));

    const isIdenticalToStoredRefBaseline = Boolean(
      !stillOmitsStoredGid &&
        obs?.evidenceAvailable &&
        obs.presence === "present" &&
        storedCheck.gids.length === mergedGids.length &&
        storedCheck.gids.every((g, idx) => g === mergedGids[idx]) &&
        typeof obs.rawValue === "string" &&
        obs.rawValue === nextSerialized
    );

    if (isIdenticalToStoredRefBaseline) {
      if (!row.hasProposalKey) {
        setClientPrevalidationBanner({
          tone: "info",
          title: `Already saved on product (no change to approve): ${row.plainLabel || destKey}`,
          reasons: [
            `The selected reference choice is already saved in ${destKey} on ${activeProductTitle} (${row.readableSaved || nextSerialized}). No new draft was staged.`
          ]
        });
        return;
      }
      setClientPrevalidationBanner(null);
      releaseRetainedFieldEditor(activeProductId, destKey);
      clearDecisionForDestination(setProposedByProduct, activeProductId, destKey);
      clearDecisionForDestination(setApprovalsByProduct, activeProductId, destKey);
      return;
    }

    stageManualProposalForDestination(
      destKey,
      nextSerialized,
      Boolean(priorWasExplicitReplacement && stillOmitsStoredGid)
    );
  };

  const handleClearDraftProposal = (destinationKey) => {
    setClientPrevalidationBanner(null);
    releaseRetainedFieldEditor(activeProductId, destinationKey);

    const nextProdProposals = {
      ...(proposedByProductRef.current?.[activeProductId] || {})
    };
    delete nextProdProposals[destinationKey];

    const nextProdKeepOriginal = {
      ...(keepOriginalByProductRef.current?.[activeProductId] || {})
    };
    delete nextProdKeepOriginal[destinationKey];

    clearDecisionForDestination(setProposedByProduct, activeProductId, destinationKey);
    clearDecisionForDestination(setApprovalsByProduct, activeProductId, destinationKey);
    clearDecisionForDestination(setKeepOriginalByProduct, activeProductId, destinationKey);

    if (destinationKey === "custom.chain_material") {
      syncAiHardwareLengthApprovalForNextHardwareState(
        activeProductId,
        nextProdProposals,
        nextProdKeepOriginal
      );
    }
  };

  const handleToggleApproval = (destinationKey, currentlyApproved) => {
    setClientPrevalidationBanner(null);
    releaseRetainedFieldEditor(activeProductId, destinationKey);

    if (currentlyApproved) {
      clearDecisionForDestination(setApprovalsByProduct, activeProductId, destinationKey);
      return;
    }

    const latestProposedMap =
      proposedByProductRef.current?.[activeProductId] || currentProposedMap;
    const latestKeepOriginalMap =
      keepOriginalByProductRef.current?.[activeProductId] || currentKeepOriginalMap;

    const rawPropEntry = latestProposedMap[destinationKey];
    const exactProposedValue = getProposalValueString(rawPropEntry);
    const allowExplicitReplacement = hasExplicitReferenceReplacementFlag(
      rawPropEntry,
      destinationKey,
      exactProposedValue
    );

    const fidelity = checkExistingWriterStringFidelity(exactProposedValue);
    if (!fidelity.faithful) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot approve ${destinationKey} yet`,
        reasons: [fidelity.reason]
      });
      return;
    }

    const nextKeepOriginalMapForApproval = {
      ...latestKeepOriginalMap
    };
    delete nextKeepOriginalMapForApproval[destinationKey];

    const created = createExactValueApprovalRecord({
      productId: activeProductId,
      destinationKey,
      proposedValue: exactProposedValue,
      baselineSnapshot: currentBaseline,
      allowExplicitReferenceListReplacement: allowExplicitReplacement,
      rawProposalEntry: rawPropEntry,
      proposedMapForProduct: latestProposedMap,
      keepOriginalMapForProduct: nextKeepOriginalMapForApproval,
      policyContext: effectiveClonePolicyContext
    });

    if (!created.ok || !created.record) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot approve ${destinationKey}`,
        reasons: [created.error || "Proposal failed validation."]
      });
      return;
    }

    clearDecisionForDestination(setKeepOriginalByProduct, activeProductId, destinationKey);

    const nextApprovalsForProd = {
      ...(approvalsByProductRef.current?.[activeProductId] || {}),
      [destinationKey]: created.record
    };
    approvalsByProductRef.current = {
      ...approvalsByProductRef.current,
      [activeProductId]: nextApprovalsForProd
    };

    setApprovalsByProduct((prev) => ({
      ...prev,
      [activeProductId]: {
        ...(prev[activeProductId] || {}),
        [destinationKey]: created.record
      }
    }));
  };

  const handleToggleKeepOriginal = (destinationKey, currentlyKeepOriginal) => {
    setClientPrevalidationBanner(null);
    releaseRetainedFieldEditor(activeProductId, destinationKey);

    const latestProposedMap =
      proposedByProductRef.current?.[activeProductId] || currentProposedMap;
    const latestKeepOriginalMap =
      keepOriginalByProductRef.current?.[activeProductId] || currentKeepOriginalMap;

    if (currentlyKeepOriginal) {
      const nextProdKeepOriginal = { ...latestKeepOriginalMap };
      delete nextProdKeepOriginal[destinationKey];

      clearDecisionForDestination(setKeepOriginalByProduct, activeProductId, destinationKey);

      if (destinationKey === "custom.chain_material") {
        syncAiHardwareLengthApprovalForNextHardwareState(
          activeProductId,
          latestProposedMap,
          nextProdKeepOriginal
        );
      }
      return;
    }

    const hasProposalKey = Boolean(
      latestProposedMap &&
        typeof latestProposedMap === "object" &&
        Object.prototype.hasOwnProperty.call(latestProposedMap, destinationKey)
    );
    const exactStagedProposalValue = hasProposalKey
      ? getProposalValueString(latestProposedMap[destinationKey])
      : "";

    let rejectedTargetValue = exactStagedProposalValue;

    if (!hasProposalKey) {
      const contract =
        resolveEffectiveFieldContract(destinationKey, effectiveClonePolicyContext) ||
        getFieldContractByDestination(destinationKey);
      const baselineObs = buildBaselineObservation(
        currentBaseline,
        destinationKey,
        effectiveClonePolicyContext
      );
      const verifiedInLastSave = Boolean(
        lastSaveReport &&
          lastSaveReport.productId === activeProductId &&
          Array.isArray(lastSaveReport.verifiedDestinations) &&
          lastSaveReport.verifiedDestinations.includes(destinationKey)
      );
      const actionableScanMeta = evaluateActionableScanProposalMeta({
        contract,
        baselineObservation: baselineObs,
        hasProposalKey: false,
        proposedValue: "",
        scanProposalMeta: currentScanProposalsMetaMap[destinationKey] || null,
        verifiedInLastSave,
        currentBaseline,
        activeProductId,
        policyContext: effectiveClonePolicyContext
      });
      if (actionableScanMeta && typeof actionableScanMeta.candidateValue === "string") {
        rejectedTargetValue = actionableScanMeta.candidateValue.trim();
      }
    }

    const created = createKeepOriginalRecord({
      productId: activeProductId,
      destinationKey,
      rejectedProposedValue: rejectedTargetValue,
      baselineSnapshot: currentBaseline,
      policyContext: effectiveClonePolicyContext
    });

    if (!created.ok || !created.record) {
      setClientPrevalidationBanner({
        tone: "error",
        title: `Cannot mark Keep Original for ${destinationKey}`,
        reasons: [created.error || "Cannot bind Keep Original record."]
      });
      return;
    }

    clearDecisionForDestination(setApprovalsByProduct, activeProductId, destinationKey);

    const nextProdKeepOriginal = {
      ...latestKeepOriginalMap,
      [destinationKey]: created.record
    };
    keepOriginalByProductRef.current = {
      ...keepOriginalByProductRef.current,
      [activeProductId]: nextProdKeepOriginal
    };

    setKeepOriginalByProduct((prev) => ({
      ...prev,
      [activeProductId]: {
        ...(prev[activeProductId] || {}),
        [destinationKey]: created.record
      }
    }));

    if (destinationKey === "custom.chain_material") {
      syncAiHardwareLengthApprovalForNextHardwareState(
        activeProductId,
        latestProposedMap,
        nextProdKeepOriginal
      );
    }
  };

  const {
    activeSaveReportForCurrentProduct,
    evaluatedDrawerGroups,
    visibleDrawerGroups,
    allEvaluatedRows,
    totalVisibleFilteredRowCount,
    stagedProposalRows,
    validApprovedRows,
    keepOriginalRows,
    heldAiAlternativesCount
  } = evaluateAndFilterBenchV2Drawers({
    activeProductId,
    currentBaseline,
    currentProposedMap,
    currentAiAlternativesMap,
    currentApprovalsMap,
    currentKeepOriginalMap,
    currentScanProposalsMetaMap,
    retainedFieldEditorsByProduct,
    lastSaveReport,
    activeFilter,
    isRefChoicesBusy,
    policyContext: effectiveClonePolicyContext
  });

  const hasBaselineErrors = Boolean(
    loaderData?.selectionError ||
      pickerPageState?.error ||
      loaderData?.loadError ||
      (Array.isArray(currentBaseline?.errors) && currentBaseline.errors.length > 0) ||
      currentBaseline?.metafieldsReadComplete !== true ||
      currentBaseline?.defsReadComplete !== true
  );

  // ==========================================================================
  // SIDEKICK LIVE BENCH SNAPSHOT BUILDER & SINGLE-FLIGHT PUBLISHER
  // ==========================================================================
  const { telemetrySyncStatus, handleSyncForSidekick } = useBenchV2LiveTelemetryPublisher({
    benchSessionId: benchSessionIdRef.current,
    isSwitchingSelectedProduct: isForegroundProductSwitchLoading,
    activeProductId,
    activeProductHeadline,
    activeProductPieceName,
    activeProductTitle,
    currentBaseline,
    evaluatedDrawerGroups,
    allEvaluatedRows,
    totalVisibleFilteredRowCount,
    stagedProposalRows,
    validApprovedRows,
    keepOriginalRows,
    heldAiAlternativesCount,
    activeProductMediaItems,
    currentApprovalsMap,
    currentKeepOriginalMap,
    currentAiScanReport,
    activeSaveReportForCurrentProduct,
    currentRefChoicesRecord,
    isCurrentRefChoicesBoundAndFresh,
    stagedVisionCandidatesByProduct,
    activeFilter,
    openDrawersById,
    isWriterBusy: isWriterBusy || isJsonImportBusy,
    isAiScanBusy,
    isRefChoicesBusy,
    isBaselineReloading,
    isPickerLoading,
    hasBaselineErrors,
    selectionError: loaderData?.selectionError || null,
    loadError: loaderData?.loadError || null,
    clientPrevalidationBanner,
    plainDrawerTitles: PLAIN_DRAWER_TITLES,
    policyContext: effectiveClonePolicyContext,
    allowClonePolicyHeldFields: effectiveAllowClonePolicyHeldFields
  });

  const telemetrySyncStatusRef = useRef(telemetrySyncStatus);
  telemetrySyncStatusRef.current = telemetrySyncStatus;
  const currentAiScanReportRef = useRef(currentAiScanReport);
  currentAiScanReportRef.current = currentAiScanReport;
  const isForegroundProductSwitchLoadingRef = useRef(isForegroundProductSwitchLoading);
  isForegroundProductSwitchLoadingRef.current = isForegroundProductSwitchLoading;

  // F4: Bounded session-owned per-scan settled `live_bench_state` auto-publication.
  // - Waits until any deferred standardized reference resolution for the scan has
  //   genuinely settled against the committed working state (including partial/failed
  //   ref loads where `lastAttemptedRefRequestId` matches the bound `currentRefChoicesRecord.requestId`,
  //   zero-eligible/ineligible cases, failed prerequisite loads, or stale-idle cases,
  //   remaining retryable if the operator later triggers a new Retry Reference Choices request).
  // - Matches `handleSyncForSidekick()` and `telemetrySyncStatus` exactly: records
  //   attempt metadata synchronously before invoking, verifies exact server acknowledgment
  //   for the attempted session/product/scan/revision (advancing past `priorAckRevision`),
  //   rejects stale completions after product switches or newer scans, avoids automatic
  //   retry loops (including early skip without error), and leaves manual `Sync for Sidekick`
  //   force/retry intact at all times.
  const activePostScanPublishAttemptRef = useRef(null);
  const postScanPublishHistoryMapRef = useRef(new Map());
  const postScanPublishAttemptSeqRef = useRef(0);
  const [, setF4LifecycleTick] = useState(0);

  const currentBaselineContextSigForAutoSync = React.useMemo(
    () => buildStandardizedBaselineContextSignature(rawCurrentBaseline),
    [rawCurrentBaseline]
  );

  const currentPostScanSettlementDescriptor = React.useMemo(() => {
    const scanReport = currentAiScanReport;
    const currentSessionId = benchSessionIdRef.current;

    if (
      !scanReport ||
      !isExactProductGid(activeProductId) ||
      scanReport.productId !== activeProductId ||
      typeof scanReport.requestId !== "string" ||
      scanReport.requestId.trim() === "" ||
      typeof currentSessionId !== "string" ||
      currentSessionId.trim() === "" ||
      isForegroundProductSwitchLoading ||
      isSwitchingSelectedProduct ||
      isAiScanBusy
    ) {
      return null;
    }

    if (
      !rawCurrentBaseline ||
      rawCurrentBaseline.productId !== activeProductId ||
      !currentBaseline ||
      currentBaseline.productId !== activeProductId
    ) {
      return null;
    }

    const scanRequestId = scanReport.requestId.trim();
    const baselineContextSig = currentBaselineContextSigForAutoSync;
    if (!baselineContextSig || baselineContextSig === "no_baseline") {
      return null;
    }

    const pendingRefMap = deferredResolverContext?.pendingGeologyRefCandidatesByProduct;
    const pendingBundleForProduct =
      pendingRefMap && typeof pendingRefMap === "object"
        ? pendingRefMap[activeProductId] || null
        : null;

    const matchingPendingBundle =
      pendingBundleForProduct &&
      typeof pendingBundleForProduct === "object" &&
      pendingBundleForProduct.requestId === scanRequestId &&
      pendingBundleForProduct.sessionId === currentSessionId &&
      pendingBundleForProduct.productId === activeProductId &&
      pendingBundleForProduct.baselineContextSig === baselineContextSig &&
      pendingBundleForProduct.candidatesByDest &&
      typeof pendingBundleForProduct.candidatesByDest === "object" &&
      Object.keys(pendingBundleForProduct.candidatesByDest).length > 0
        ? pendingBundleForProduct
        : null;

    // Case 1: Zero pending deferred standardized reference candidates remain for this scan
    // (either none were produced, all eligible/ineligible candidates resolved synchronously
    // during scan completion, or `useBenchV2DeferredAiReferenceResolver` finished resolving
    // and removed the bundle). Wait only if an initial ref-choices load is actively in flight
    // before settling.
    if (!matchingPendingBundle) {
      if (isRefChoicesBusy) {
        return {
          settled: false,
          reason: "waiting_in_flight_ref_choices"
        };
      }
      const boundRefTag =
        isCurrentRefChoicesBoundAndFresh &&
        currentRefChoicesRecord &&
        currentRefChoicesRecord.productId === activeProductId &&
        typeof currentRefChoicesRecord.requestId === "string" &&
        currentRefChoicesRecord.requestId.trim() !== ""
          ? `resolved_or_none:${currentRefChoicesRecord.requestId.trim()}`
          : "no_pending_deferred_refs";

      return {
        settled: true,
        sessionId: currentSessionId,
        productId: activeProductId,
        scanRequestId,
        baselineContextSig,
        settlementTag: boundRefTag,
        phaseKey: `${currentSessionId}::${activeProductId}::${scanRequestId}::${baselineContextSig}::${boundRefTag}`
      };
    }

    // Case 2: Scan retained pending standardized reference candidates.
    // Wait while reference choices are actively loading.
    if (isRefChoicesBusy) {
      return {
        settled: false,
        reason: "waiting_deferred_ref_choices_load"
      };
    }

    const isPrerequisiteMissingForLookup =
      rawCurrentBaseline.metafieldsReadComplete !== true ||
      rawCurrentBaseline.defsReadComplete !== true ||
      rawCurrentBaseline.productCategoryReadComplete !== true;

    if (isPrerequisiteMissingForLookup) {
      return {
        settled: true,
        sessionId: currentSessionId,
        productId: activeProductId,
        scanRequestId,
        baselineContextSig,
        settlementTag: "ref_prerequisites_incomplete",
        phaseKey: `${currentSessionId}::${activeProductId}::${scanRequestId}::${baselineContextSig}::ref_prerequisites_incomplete`
      };
    }

    const currentRefReqId =
      currentRefChoicesRecord &&
      currentRefChoicesRecord.productId === activeProductId &&
      typeof currentRefChoicesRecord.requestId === "string" &&
      currentRefChoicesRecord.requestId.trim() !== ""
        ? currentRefChoicesRecord.requestId.trim()
        : null;

    // When reference choices are bound and fresh for the current baseline context:
    // - If `useBenchV2DeferredAiReferenceResolver` has NOT yet processed `currentRefReqId`,
    //   wait for its effect pass to commit resulting drafts/approvals/report updates.
    // - Once `lastAttemptedRefRequestId === currentRefReqId`, any remaining entries in
    //   `matchingPendingBundle` are honestly incomplete/failed on that ref request and
    //   will not change until a future manual Retry Reference Choices issues a new `requestId`.
    if (isCurrentRefChoicesBoundAndFresh && currentRefReqId) {
      if (matchingPendingBundle.lastAttemptedRefRequestId !== currentRefReqId) {
        return {
          settled: false,
          reason: "waiting_deferred_resolver_commit"
        };
      }
      return {
        settled: true,
        sessionId: currentSessionId,
        productId: activeProductId,
        scanRequestId,
        baselineContextSig,
        settlementTag: `partial_or_incomplete_ref:${currentRefReqId}`,
        phaseKey: `${currentSessionId}::${activeProductId}::${scanRequestId}::${baselineContextSig}::partial_or_incomplete_ref:${currentRefReqId}`
      };
    }

    // Idle with unbound/failed/stale reference choices (e.g., global prerequisite failure on
    // `/app/meta-injector-api` or exhausted stale-discard recovery): settle honestly for the
    // current failed/unbound ref state without hanging, while remaining publishable under a
    // distinct phaseKey if a later Retry Reference Choices succeeds with a fresh `requestId`.
    if (
      currentRefChoicesRecord &&
      currentRefChoicesRecord.productId === activeProductId &&
      (currentRefChoicesRecord.sessionId ?? currentRefChoicesRecord.benchSessionId) ===
        currentSessionId
    ) {
      const failedOrStaleState = currentRefChoicesRecord.state || "unbound";
      if (
        failedOrStaleState === "failed_or_incomplete" ||
        failedOrStaleState === "discarded_stale"
      ) {
        const refTag = `${failedOrStaleState}:${currentRefReqId || "no_req"}`;
        return {
          settled: true,
          sessionId: currentSessionId,
          productId: activeProductId,
          scanRequestId,
          baselineContextSig,
          settlementTag: refTag,
          phaseKey: `${currentSessionId}::${activeProductId}::${scanRequestId}::${baselineContextSig}::${refTag}`
        };
      }
    }

    // Otherwise, automatic reference choice loader effect has not yet launched on initial
    // mount/context transition; wait for it to start rather than publishing prematurely.
    return {
      settled: false,
      reason: "waiting_auto_ref_loader_dispatch"
    };
  }, [
    currentAiScanReport,
    activeProductId,
    isForegroundProductSwitchLoading,
    isSwitchingSelectedProduct,
    isAiScanBusy,
    rawCurrentBaseline,
    currentBaseline,
    currentBaselineContextSigForAutoSync,
    deferredResolverContext?.pendingGeologyRefCandidatesByProduct,
    isRefChoicesBusy,
    isCurrentRefChoicesBoundAndFresh,
    currentRefChoicesRecord
  ]);

  useEffect(() => {
    // Supersede any active attempt immediately if session, product, or active scan changed
    const existingActiveAttempt = activePostScanPublishAttemptRef.current;
    if (existingActiveAttempt) {
      const latestScanForActive = currentAiScanReportRef.current;
      const latestScanReqId =
        latestScanForActive &&
        latestScanForActive.productId === activeProductId &&
        typeof latestScanForActive.requestId === "string"
          ? latestScanForActive.requestId.trim()
          : null;
      if (
        existingActiveAttempt.sessionId !== benchSessionIdRef.current ||
        existingActiveAttempt.productId !== activeProductId ||
        isForegroundProductSwitchLoading ||
        isSwitchingSelectedProduct ||
        (latestScanReqId !== null && latestScanReqId !== existingActiveAttempt.scanRequestId)
      ) {
        if (activePostScanPublishAttemptRef.current === existingActiveAttempt) {
          activePostScanPublishAttemptRef.current = null;
          if (isMountedRef.current) setF4LifecycleTick((value) => value + 1);
        }
      }
    }

    if (!currentPostScanSettlementDescriptor || !currentPostScanSettlementDescriptor.settled) {
      return;
    }

    const {
      sessionId: targetSessionId,
      productId: targetProductId,
      scanRequestId: targetScanRequestId,
      baselineContextSig: targetBaselineContextSig,
      settlementTag,
      phaseKey
    } = currentPostScanSettlementDescriptor;

    // Wait until telemetry publisher's passive snapshot effect has committed `latestSpec`
    // and `canSyncCurrentProduct` is true for this settled render state.
    if (
      !telemetrySyncStatus.canSyncCurrentProduct ||
      telemetrySyncStatus.isSyncInFlight ||
      telemetrySyncStatus.benchSessionId !== targetSessionId
    ) {
      return;
    }

    // Enforce at-most-once auto-attempt per settled scan phase within bounded session history
    // (prevents retry loops on failed/oversize/early-skipped attempts and deduplicates A->B->A
    // switches within retained bounded history while keeping manual Sync for Sidekick available).
    if (postScanPublishHistoryMapRef.current.has(phaseKey)) {
      return;
    }
    if (activePostScanPublishAttemptRef.current) {
      return;
    }

    const priorAckRevision =
      typeof telemetrySyncStatus.acknowledgedRevision === "number"
        ? telemetrySyncStatus.acknowledgedRevision
        : 0;
    const priorReportId = telemetrySyncStatus.reportId || null;
    const priorCapturedAt = telemetrySyncStatus.capturedAt || null;

    postScanPublishAttemptSeqRef.current += 1;
    const attemptId = postScanPublishAttemptSeqRef.current;
    const startedAt = new Date().toISOString();

    const attemptRecord = {
      attemptId,
      phaseKey,
      sessionId: targetSessionId,
      productId: targetProductId,
      scanRequestId: targetScanRequestId,
      baselineContextSig: targetBaselineContextSig,
      settlementTag,
      priorAckRevision,
      priorReportId,
      priorCapturedAt,
      startedAt,
      status: "in_flight"
    };

    activePostScanPublishAttemptRef.current = attemptRecord;
    recordBoundedPostScanTelemetryHistoryEntry(
      postScanPublishHistoryMapRef.current,
      phaseKey,
      attemptRecord
    );
    if (isMountedRef.current) setF4LifecycleTick((value) => value + 1);

    Promise.resolve()
      .then(() => handleSyncForSidekick({ trigger: "post_scan" }))
      .then((syncOutcome) => {
        let f4NotifyOnSettle = false;
        try {
        if (!isMountedRef.current) {
          if (activePostScanPublishAttemptRef.current?.attemptId === attemptId) {
            activePostScanPublishAttemptRef.current = null;
          }
          return;
        }

        const currentActive = activePostScanPublishAttemptRef.current;
        const latestSessionId = benchSessionIdRef.current;
        const latestProductId = activeProductIdRef.current;
        const latestScan = currentAiScanReportRef.current;
        const latestScanReqId =
          latestScan &&
          latestScan.productId === latestProductId &&
          typeof latestScan.requestId === "string"
            ? latestScan.requestId.trim()
            : null;

        const wasSuperseded = Boolean(
          !currentActive ||
            currentActive.attemptId !== attemptId ||
            latestSessionId !== targetSessionId ||
            latestProductId !== targetProductId ||
            isForegroundProductSwitchLoadingRef.current ||
            isSwitchingSelectedProductRef.current ||
            latestScanReqId !== targetScanRequestId
        );

        const f4OwnedAtSettlement = activePostScanPublishAttemptRef.current?.attemptId === attemptId;
        if (f4OwnedAtSettlement) {
          activePostScanPublishAttemptRef.current = null;
          f4NotifyOnSettle = true;
        }

        if (wasSuperseded) {
          // Remove superseded history entry so returning to A does not claim an unacknowledged
          // stale attempt was published, while avoiding any background retry loop during B.
          const recorded = postScanPublishHistoryMapRef.current.get(phaseKey);
          if (recorded && recorded.attemptId === attemptId) {
            postScanPublishHistoryMapRef.current.delete(phaseKey);
          }
          return;
        }
        if (!f4OwnedAtSettlement) return;

        const liveStatus = telemetrySyncStatusRef.current;
        const outcomeAckRevision =
          syncOutcome && typeof syncOutcome.acknowledgedRevision === "number"
            ? syncOutcome.acknowledgedRevision
            : typeof liveStatus?.acknowledgedRevision === "number"
              ? liveStatus.acknowledgedRevision
              : 0;
        const outcomeReportId =
          syncOutcome &&
          typeof syncOutcome.reportId === "string" &&
          syncOutcome.reportId.trim() !== ""
            ? syncOutcome.reportId.trim()
            : typeof liveStatus?.reportId === "string" && liveStatus.reportId.trim() !== ""
              ? liveStatus.reportId.trim()
              : null;

        // Exact valid acknowledgment check for THIS attempt:
        // Requires structured `status === "acknowledged"` (or matching liveStatus ack)
        // with a newly acknowledged revision strictly greater than `priorAckRevision`
        // bound to `targetSessionId` and `targetProductId` and a non-empty `reportId`.
        // Newer local edits made while the POST was in flight remain `unsynced` cleanly.
        const isExactValidAckForAttempt = Boolean(
          syncOutcome?.status === "acknowledged" &&
            syncOutcome.benchSessionId === targetSessionId &&
            syncOutcome.productId === targetProductId &&
            typeof syncOutcome.ackFingerprint === "string" &&
            syncOutcome.ackFingerprint !== "" &&
            outcomeReportId &&
            outcomeAckRevision > priorAckRevision
        );

        const resolvedErrorCode =
          syncOutcome?.errorCode || liveStatus?.errorCode || null;

        const terminalOutcome = isExactValidAckForAttempt
          ? "acknowledged"
          : resolvedErrorCode
            ? "failed_no_auto_retry"
            : "skipped_or_unconfirmed_no_auto_retry";

        recordBoundedPostScanTelemetryHistoryEntry(
          postScanPublishHistoryMapRef.current,
          phaseKey,
          {
            ...attemptRecord,
            status: terminalOutcome,
            completedAt: new Date().toISOString(),
            acknowledgedRevision: isExactValidAckForAttempt ? outcomeAckRevision : null,
            acknowledgedReportId: isExactValidAckForAttempt ? outcomeReportId : null,
            errorCode: resolvedErrorCode
          }
        );
      
        } finally {
          if (f4NotifyOnSettle && isMountedRef.current) {
            setF4LifecycleTick((value) => value + 1);
          }
        }
      })
      .catch((err) => {
        let f4NotifyOnReject = false;
        try {
        const currentActive = activePostScanPublishAttemptRef.current;
        const latestSessionId = benchSessionIdRef.current;
        const latestProductId = activeProductIdRef.current;
        const latestScan = currentAiScanReportRef.current;
        const latestScanReqId =
          latestScan &&
          latestScan.productId === latestProductId &&
          typeof latestScan.requestId === "string"
            ? latestScan.requestId.trim()
            : null;

        const wasSuperseded = Boolean(
          !currentActive ||
            currentActive.attemptId !== attemptId ||
            latestSessionId !== targetSessionId ||
            latestProductId !== targetProductId ||
            isForegroundProductSwitchLoadingRef.current ||
            isSwitchingSelectedProductRef.current ||
            latestScanReqId !== targetScanRequestId
        );
        const f4OwnedAtRejection = activePostScanPublishAttemptRef.current?.attemptId === attemptId;
        if (f4OwnedAtRejection) {
          activePostScanPublishAttemptRef.current = null;
          f4NotifyOnReject = true;
        }
        if (!isMountedRef.current) {
          return;
        }
        if (!f4OwnedAtRejection || wasSuperseded) {
          if (wasSuperseded) {
            const f4RecordedAfterReject = postScanPublishHistoryMapRef.current.get(phaseKey);
            if (f4RecordedAfterReject && f4RecordedAfterReject.attemptId === attemptId) {
              postScanPublishHistoryMapRef.current.delete(phaseKey);
            }
          }
          return;
        }
        const f4RecordedAfterReject = postScanPublishHistoryMapRef.current.get(phaseKey);
        if (f4RecordedAfterReject && f4RecordedAfterReject.attemptId !== attemptId) return;
        recordBoundedPostScanTelemetryHistoryEntry(
          postScanPublishHistoryMapRef.current,
          phaseKey,
          {
            ...attemptRecord,
            status: "rejected_no_auto_retry",
            completedAt: new Date().toISOString(),
            acknowledgedRevision: null,
            acknowledgedReportId: null,
            errorCode: err?.message || "sync_promise_rejected"
          }
        );
      
        } finally {
          if (f4NotifyOnReject && isMountedRef.current) {
            setF4LifecycleTick((value) => value + 1);
          }
        }
      });
  }, [
    currentPostScanSettlementDescriptor,
    activeProductId,
    isForegroundProductSwitchLoading,
    isSwitchingSelectedProduct,
    telemetrySyncStatus.canSyncCurrentProduct,
    telemetrySyncStatus.isSyncInFlight,
    telemetrySyncStatus.benchSessionId,
    telemetrySyncStatus.acknowledgedRevision,
    telemetrySyncStatus.reportId,
    telemetrySyncStatus.capturedAt,
    handleSyncForSidekick
  ]);

  // ==========================================================================
  // CONNECTED MULTI TOOLS DEBOUNCED WORKING-STATE AUTO-REPORT SCHEDULER
  // Publishes initial/switched product loads, baseline reloads/reconciliations,
  // JSON draft packet imports, manual edits, preset/reference selections,
  // Approve/Keep Original toggles, and post-Save working states after a 900ms
  // quiet window through the sole `handleSyncForSidekick` transport owner,
  // yielding cleanly whenever F4 has an immediate settled post-scan publish.
  // ==========================================================================
  const benchAutoReportScopeKey =
    typeof benchSessionIdRef.current === "string" &&
    benchSessionIdRef.current.trim() !== "" &&
    isExactProductGid(activeProductId)
      ? `${benchSessionIdRef.current.trim()}::${activeProductId}`
      : null;

  const benchAutoReportEnabled = Boolean(benchAutoReportScopeKey);

  const benchAutoReportRefSettlement = React.useMemo(() => {
    const currentSessionId = benchSessionIdRef.current;
    if (
      !rawCurrentBaseline ||
      rawCurrentBaseline.productId !== activeProductId ||
      !currentBaseline ||
      currentBaseline.productId !== activeProductId
    ) {
      return { settled: false };
    }

    if (isRefChoicesBusy) {
      return { settled: false };
    }

    // If an AI Scan report is present for the active product, wait until F4's
    // deferred-reference settlement check reports `settled === true`.
    if (
      currentAiScanReport &&
      currentAiScanReport.productId === activeProductId &&
      typeof currentAiScanReport.requestId === "string" &&
      currentAiScanReport.requestId.trim() !== "" &&
      (!currentPostScanSettlementDescriptor ||
        currentPostScanSettlementDescriptor.settled !== true)
    ) {
      return { settled: false };
    }

    // If the baseline is incomplete for standardized reference lookup, do not
    // hang waiting for an automatic ref-choices request that cannot launch;
    // allow the incomplete-read diagnostic snapshot to publish honestly.
    const isBaselineLookupReadyForRefs = Boolean(
      rawCurrentBaseline.metafieldsReadComplete === true &&
        rawCurrentBaseline.defsReadComplete === true &&
        rawCurrentBaseline.productCategoryReadComplete === true
    );
    if (!isBaselineLookupReadyForRefs) {
      return { settled: true };
    }

    if (isCurrentRefChoicesBoundAndFresh) {
      return { settled: true };
    }

    // Post-Save suppression intentionally retains the updated baseline without
    // re-fetching reference choices on the same structural product/category/defs
    // context when a save report exists for the active product in this session.
    if (
      activeSaveReportForCurrentProduct &&
      activeSaveReportForCurrentProduct.productId === activeProductId
    ) {
      return { settled: true };
    }

    // Terminal failed/stale idle state from the reference loader does not hang.
    if (
      currentRefChoicesRecord &&
      currentRefChoicesRecord.productId === activeProductId &&
      (currentRefChoicesRecord.sessionId ?? currentRefChoicesRecord.benchSessionId) ===
        currentSessionId &&
      (currentRefChoicesRecord.state === "failed_or_incomplete" ||
        currentRefChoicesRecord.state === "discarded_stale")
    ) {
      return { settled: true };
    }

    // Otherwise, initial automatic reference choice enumeration has not yet
    // launched/completed for this fresh baseline; wait for it to settle first.
    return { settled: false };
  }, [
    rawCurrentBaseline,
    currentBaseline,
    activeProductId,
    isRefChoicesBusy,
    currentAiScanReport,
    currentPostScanSettlementDescriptor,
    isCurrentRefChoicesBoundAndFresh,
    activeSaveReportForCurrentProduct,
    currentRefChoicesRecord
  ]);

  const isF4PostScanPhasePendingImmediatePublish = Boolean(
    currentPostScanSettlementDescriptor &&
      currentPostScanSettlementDescriptor.settled === true &&
      !postScanPublishHistoryMapRef.current.has(
        currentPostScanSettlementDescriptor.phaseKey
      )
  );

  const isBenchAutoReportBusy = Boolean(
    isForegroundProductSwitchLoading ||
      isSwitchingSelectedProduct ||
      isWriterBusy ||
      isJsonImportBusy ||
      isAiScanBusy ||
      isRefChoicesBusy ||
      isBaselineReloading ||
      telemetrySyncStatus.isSyncInFlight ||
      activePostScanPublishAttemptRef.current
  );

  const isBenchAutoReportReady = Boolean(
    benchAutoReportEnabled &&
      !isForegroundProductSwitchLoading &&
      !isSwitchingSelectedProduct &&
      rawCurrentBaseline &&
      rawCurrentBaseline.productId === activeProductId &&
      currentBaseline &&
      currentBaseline.productId === activeProductId &&
      telemetrySyncStatus.benchSessionId === benchSessionIdRef.current &&
      typeof telemetrySyncStatus.observedFingerprint === "string" &&
      telemetrySyncStatus.observedFingerprint !== "" &&
      benchAutoReportRefSettlement.settled &&
      !isF4PostScanPhasePendingImmediatePublish
  );

  const benchAutoReportReadinessKey = React.useMemo(() => {
    const sessionPart = benchSessionIdRef.current || "no_session";
    const revTokenPart = rawCurrentBaseline?.baselineRevisionToken || "no_rev_token";
    const loadedAtPart = rawCurrentBaseline?.loadedAt || "no_loaded_at";
    const refFreshPart = isCurrentRefChoicesBoundAndFresh ? "ref_fresh" : "ref_not_fresh";
    const refReqPart =
      currentRefChoicesRecord && currentRefChoicesRecord.productId === activeProductId
        ? currentRefChoicesRecord.requestId || "no_ref_req"
        : "no_ref_rec";
    const refStatePart =
      currentRefChoicesRecord && currentRefChoicesRecord.productId === activeProductId
        ? currentRefChoicesRecord.state || "no_ref_state"
        : "no_ref_state";
    const scanReqPart =
      currentAiScanReport && currentAiScanReport.productId === activeProductId
        ? currentAiScanReport.requestId || "no_scan_req"
        : "no_scan_rec";
    const saveSubPart = activeSaveReportForCurrentProduct?.submissionId || "no_save_sub";
    const clonePolicyPart = effectiveAllowClonePolicyHeldFields
      ? "clone_policy_on"
      : "clone_policy_off";

    return [
      sessionPart,
      activeProductId,
      revTokenPart,
      loadedAtPart,
      currentBaselineContextSigForAutoSync,
      refFreshPart,
      refReqPart,
      refStatePart,
      scanReqPart,
      saveSubPart,
      clonePolicyPart
    ].join("::");
  }, [
    activeProductId,
    rawCurrentBaseline?.baselineRevisionToken,
    rawCurrentBaseline?.loadedAt,
    currentBaselineContextSigForAutoSync,
    isCurrentRefChoicesBoundAndFresh,
    currentRefChoicesRecord,
    currentAiScanReport,
    activeSaveReportForCurrentProduct?.submissionId,
    effectiveAllowClonePolicyHeldFields
  ]);

  const invokeBenchAutoPublish = useCallback(
    async ({ scopeKey: capturedScopeKey, candidateFingerprint: capturedCandidateFp, signal }) => {
      const liveSession =
        typeof benchSessionIdRef.current === "string" && benchSessionIdRef.current.trim() !== ""
          ? benchSessionIdRef.current.trim()
          : null;
      const liveProduct = activeProductIdRef.current;
      const liveScopeKey =
        liveSession && isExactProductGid(liveProduct)
          ? `${liveSession}::${liveProduct}`
          : null;

      if (!liveScopeKey || liveScopeKey !== capturedScopeKey) {
        return {
          status: "superseded",
          ackFingerprint: null,
          errorCode: "scope_changed_before_dispatch"
        };
      }

      const liveObservedFp = telemetrySyncStatusRef.current?.observedFingerprint || null;
      if (!liveObservedFp || liveObservedFp !== capturedCandidateFp) {
        return {
          status: "superseded",
          ackFingerprint: null,
          errorCode: "candidate_changed_before_dispatch"
        };
      }

      return handleSyncForSidekick({
        trigger: "auto",
        signal
      });
    },
    [handleSyncForSidekick]
  );

  useCommandCenterAutoReportScheduler({
    enabled: benchAutoReportEnabled,
    scopeKey: benchAutoReportScopeKey,
    candidateFingerprint: telemetrySyncStatus.observedFingerprint,
    acknowledgedFingerprint: telemetrySyncStatus.acknowledgedFingerprint,
    isReady: isBenchAutoReportReady,
    isBusy: isBenchAutoReportBusy,
    readinessKey: benchAutoReportReadinessKey,
    debounceMs: BENCH_V2_AUTO_SYNC_DEBOUNCE_MS,
    invokePublish: invokeBenchAutoPublish
  });

  const pickerItems = Array.isArray(pickerPageState?.items) ? pickerPageState.items : [];
  const isSelectedProductInCurrentPickerPage = pickerItems.some(
    (item) => item.id === activeProductId
  );

  const prevPageDisabled =
    isAnyOperationBusy || isJsonImportBusy || isPickerLoading || pickerCursorHistory.length === 0;
  const nextPageDisabled =
    isAnyOperationBusy ||
    isJsonImportBusy ||
    isPickerLoading ||
    !pickerPageState?.pageInfo?.hasNextPage ||
    !pickerPageState?.pageInfo?.endCursor;

  const currentFlowBaselineRevisionKey = React.useMemo(
    () => computeChannelFlowBaselineRevisionKey(currentBaseline),
    [currentBaseline]
  );

  // Non-error save/preflight outcome separation:
  // BenchV2HeaderAndBannersView stays untouched and renders any non-ALL_SUBMITTED_DESTINATIONS_VERIFIED
  // report in its red box. Suppress ONLY clean, zero-failure NO_WRITE_PREFLIGHT_PASSED and
  // NO_CHANGES_REQUIRED from the header's red box and render them in the dedicated non-error
  // banner below. Every failed, blocked, fence-rejected, precondition-blocked, partial, or
  // unconfirmed outcome remains in BenchV2HeaderAndBannersView's red error box unmasked.
  const isCleanNonErrorSaveOrPreflightOutcome = Boolean(
    lastSaveReport &&
      lastSaveReport.productId === activeProductId &&
      (lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED" ||
        lastSaveReport.overallOutcome === "NO_CHANGES_REQUIRED") &&
      Object.keys(lastSaveReport.blockedFields || {}).length === 0 &&
      Object.keys(lastSaveReport.unresolvedChanges || {}).length === 0 &&
      Object.keys(lastSaveReport.conflicts || {}).length === 0 &&
      (!Array.isArray(lastSaveReport.unconfirmedDestinations) ||
        lastSaveReport.unconfirmedDestinations.length === 0) &&
      (!Array.isArray(lastSaveReport.unsupportedKeys) ||
        lastSaveReport.unsupportedKeys.length === 0) &&
      (!Array.isArray(lastSaveReport.errors) || lastSaveReport.errors.length === 0)
  );

  const headerSaveReport = isCleanNonErrorSaveOrPreflightOutcome ? null : lastSaveReport;
  const currentFreshnessStatus = freshnessStatusByProduct[activeProductId] || null;
  const currentReconciliationNotice = reconciliationNoticeByProduct[activeProductId] || null;
  const currentCancellationBounds = isWriterBusy
    ? describeRepairCancellationBounds("request_in_flight")
    : activeSaveReportForCurrentProduct?.verifiedDestinations?.length > 0
      ? describeRepairCancellationBounds("post_save_completed")
      : describeRepairCancellationBounds("pre_submit");
  const isActiveProductAuthorizedTestClone =
    activeProductId === BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID;
  const presentCloneFixtureRemnants = Array.isArray(
    currentBaseline?.categoryMismatchTestBypass?.presentFixtureRemnantDestinations
  )
    ? currentBaseline.categoryMismatchTestBypass.presentFixtureRemnantDestinations
    : activeProductId === BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID &&
        currentBaseline?.currentMetafields
      ? BENCH_V2_CLONE_FIXTURE_REMNANT_LIST.filter((k) => {
          const v = currentBaseline.currentMetafields[k];
          return v !== undefined && v !== null && String(v).trim() !== "" && String(v).trim() !== "[]";
        })
      : [];

  return (
    <div
      style={{
        fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        backgroundColor: "#f1f5f9",
        color: "#0f172a",
        minHeight: "100vh",
        padding: "24px 20px 80px 20px",
        fontSize: "16px",
        lineHeight: 1.6
      }}
    >
      <div style={{ maxWidth: "1140px", margin: "0 auto" }}>
        <BenchV2BrowserReviewLauncher key={activeProductId} activeProductId={activeProductId} isAnyOperationBusy={isAnyOperationBusy} />
        <BenchV2HeaderAndBannersView
          activeProductId={activeProductId}
          activeProductTitle={activeProductTitle}
          activeProductPieceName={activeProductPieceName}
          activeProductHeadline={activeProductHeadline}
          activeProductMediaItems={activeProductMediaItems}
          stagedProposalRowsCount={stagedProposalRows.length}
          validApprovedRowsCount={validApprovedRows.length}
          keepOriginalRowsCount={keepOriginalRows.length}
          heldAiAlternativesCount={heldAiAlternativesCount}
          totalVisibleFilteredRowCount={totalVisibleFilteredRowCount}
          allEvaluatedRowsCount={allEvaluatedRows.length}
          isAnyOperationBusy={isAnyOperationBusy}
          isMutatingOrSwitchingBusy={isMutatingOrSwitchingBusy}
          isSwitchingSelectedProduct={isForegroundProductSwitchLoading}
          isAiScanBusy={isAiScanBusy}
          isWriterBusy={isWriterBusy}
          isBaselineReloading={isBaselineReloading}
          isPickerLoading={isPickerLoading}
          isRefChoicesBusy={isRefChoicesBusy}
          currentBaseline={currentBaseline}
          canRetryRefChoicesForCurrentProduct={canRetryRefChoicesForCurrentProduct}
          isCurrentRefChoicesBoundAndFresh={isCurrentRefChoicesBoundAndFresh}
          searchInputText={searchInputText}
          setSearchInputText={setSearchInputText}
          committedSearchQuery={committedSearchQuery}
          isProductPickerOpen={isProductPickerOpen}
          setIsProductPickerOpen={setIsProductPickerOpen}
          pickerItems={pickerItems}
          pickerCursorHistoryLength={pickerCursorHistory.length}
          isSelectedProductInCurrentPickerPage={isSelectedProductInCurrentPickerPage}
          prevPageDisabled={prevPageDisabled}
          nextPageDisabled={nextPageDisabled}
          proposedByProduct={proposedByProduct}
          approvalsByProduct={approvalsByProduct}
          activeFilter={activeFilter}
          setActiveFilter={setActiveFilter}
          telemetrySyncStatus={telemetrySyncStatus}
          handleSyncForSidekick={handleSyncForSidekick}
          hasBaselineErrors={hasBaselineErrors}
          selectionError={loaderData?.selectionError || null}
          pickerPageError={pickerPageState?.error || null}
          loadError={loaderData?.loadError || null}
          currentRefChoicesRecord={currentRefChoicesRecord}
          currentAiScanReport={currentAiScanReport}
          clientPrevalidationBanner={clientPrevalidationBanner}
          setClientPrevalidationBanner={setClientPrevalidationBanner}
          lastSaveReport={headerSaveReport}
          setLastSaveReport={setLastSaveReport}
          handleExplicitAiScanProduct={handleExplicitAiScanProduct}
          handleLoadStandardizedReferenceChoices={handleLoadStandardizedReferenceChoices}
          handleReloadProduct={handleReloadProduct}
          handleExplicitSaveApprovedChanges={handleExplicitSaveApprovedChanges}
          handleSearchFormSubmit={handleSearchFormSubmit}
          handleClearProductSearch={handleClearProductSearch}
          handlePreviousProductPage={handlePreviousProductPage}
          handleNextProductPage={handleNextProductPage}
          handleSelectProductGid={handleSelectProductGid}
          handleSetAllDrawers={handleSetAllDrawers}
          dismissCurrentRefChoicesRecord={dismissCurrentRefChoicesRecord}
          handleDismissAiScanReport={handleDismissAiScanReport}
          isJsonImportPanelOpen={isJsonImportPanelOpen}
          setIsJsonImportPanelOpen={setIsJsonImportPanelOpen}
          jsonImportPasteText={jsonImportPasteText}
          setJsonImportPasteText={setJsonImportPasteText}
          isJsonImportBusy={isJsonImportBusy}
          currentJsonImportReport={currentJsonImportReport}
          handleJsonDraftFileSelect={handleJsonDraftFileSelect}
          handleApplyPastedJsonDraftPacket={handleApplyPastedJsonDraftPacket}
          handleClearJsonImportPasteText={handleClearJsonImportPasteText}
          handleDismissJsonImportReport={handleDismissJsonImportReport}
        />

        {/* NON-ERROR BANNER FOR GENUINE NO-WRITE PREFLIGHT PASSED OR NO CHANGES REQUIRED */}
        {isCleanNonErrorSaveOrPreflightOutcome && lastSaveReport && (
          <div
            role="region"
            aria-label={
              lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                ? "No-Write Preflight Passed"
                : "No Changes Required"
            }
            style={{
              backgroundColor:
                lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                  ? "#eff6ff"
                  : "#f0fdf4",
              border:
                lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                  ? "2px solid #1d4ed8"
                  : "2px solid #15803d",
              color:
                lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                  ? "#1e3a8a"
                  : "#14532d",
              borderRadius: "10px",
              padding: "18px 22px",
              marginBottom: "20px"
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "12px"
              }}
            >
              <div>
                <div style={{ fontSize: "18px", fontWeight: 700 }}>
                  {lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                    ? `No-Write Preflight Passed (${
                        Array.isArray(lastSaveReport.preflightValidatedDestinations)
                          ? lastSaveReport.preflightValidatedDestinations.length
                          : 0
                      } field${
                        lastSaveReport.preflightValidatedDestinations?.length === 1 ? "" : "s"
                      } validated — 0 Shopify writes executed)`
                    : "No Changes Required (0 Shopify writes executed)"}
                </div>
                <div style={{ marginTop: "4px", fontSize: "15px", color: "#0f172a" }}>
                  {lastSaveReport.message}
                </div>
                {lastSaveReport.outcomeReceipt?.categoryBypassDisclosure?.active && (
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "8px 10px",
                      borderRadius: "6px",
                      backgroundColor: "#fffbeb",
                      border: "1px solid #d97706",
                      color: "#78350f",
                      fontSize: "13px"
                    }}
                  >
                    <strong>Test-Fixture Category Bypass Disclosure:</strong>{" "}
                    {lastSaveReport.outcomeReceipt.categoryBypassDisclosure.note}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLastSaveReport(null)}
                style={{
                  backgroundColor: "#ffffff",
                  color: "#0f172a",
                  border: "1px solid #475569",
                  borderRadius: "6px",
                  padding: "6px 12px",
                  cursor: "pointer",
                  fontSize: "14px",
                  fontWeight: 600
                }}
              >
                Close
              </button>
            </div>
            <details style={{ marginTop: "10px", fontSize: "14px", color: "#334155" }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                Preflight &amp; Receipt Technical Details
              </summary>
              <div style={{ marginTop: "6px" }}>
                <div>
                  <strong>Product GID:</strong> <code>{lastSaveReport.productId}</code> |
                  <strong> Execution Mode:</strong>{" "}
                  <code>{lastSaveReport.executionMode || BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE}</code>{" "}
                  | <strong>Clone Test Mode:</strong> {String(Boolean(lastSaveReport.isTestContextActive))} |
                  <strong> Writes Executed:</strong> {String(Boolean(lastSaveReport.writesExecuted))}
                </div>
                <div>
                  <strong>Preflight Validated:</strong>{" "}
                  {Array.isArray(lastSaveReport.preflightValidatedDestinations) &&
                  lastSaveReport.preflightValidatedDestinations.length > 0
                    ? lastSaveReport.preflightValidatedDestinations.join(", ")
                    : "None"}{" "}
                  | <strong>Unchanged:</strong>{" "}
                  {Array.isArray(lastSaveReport.unchanged) && lastSaveReport.unchanged.length > 0
                    ? lastSaveReport.unchanged.join(", ")
                    : "None"}
                </div>
                {lastSaveReport.telemetryReceiptMeta?.reportId && (
                  <div>
                    <strong>Telemetry Receipt ID:</strong>{" "}
                    <code>{lastSaveReport.telemetryReceiptMeta.reportId}</code>
                  </div>
                )}
                <div style={{ marginTop: "4px" }}>
                  <strong>Cancellation Bounds:</strong>{" "}
                  {lastSaveReport.cancellationBounds?.summary || currentCancellationBounds.summary}
                </div>
              </div>
            </details>
          </div>
        )}

        {/* REMAINING RECEIPT / BYPASS DISCLOSURE SUPPLEMENT FOR REAL SAVES OR BLOCKED RUNS */}
        {!isCleanNonErrorSaveOrPreflightOutcome &&
          activeSaveReportForCurrentProduct &&
          (activeSaveReportForCurrentProduct.outcomeReceipt?.categoryBypassDisclosure?.active ||
            activeSaveReportForCurrentProduct.telemetryReceiptMeta?.reportId ||
            activeSaveReportForCurrentProduct.isTestContextActive) && (
            <div
              role="region"
              aria-label="Execution Receipt & Clone Test Disclosures"
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #94a3b8",
                borderRadius: "8px",
                padding: "12px 16px",
                marginBottom: "16px",
                fontSize: "14px",
                color: "#1e293b"
              }}
            >
              <div>
                <strong>Receipt Classification:</strong>{" "}
                <code>
                  {activeSaveReportForCurrentProduct.outcomeReceipt?.outcomeClass ||
                    activeSaveReportForCurrentProduct.overallOutcome}
                </code>{" "}
                | <strong>Clone Test Mode:</strong>{" "}
                {activeSaveReportForCurrentProduct.isTestContextActive ? "ON" : "OFF"}
                {activeSaveReportForCurrentProduct.telemetryReceiptMeta?.reportId && (
                  <>
                    {" "}
                    | <strong>Sidekick Receipt ID:</strong>{" "}
                    <code>{activeSaveReportForCurrentProduct.telemetryReceiptMeta.reportId}</code>
                  </>
                )}
              </div>
              {activeSaveReportForCurrentProduct.outcomeReceipt?.categoryBypassDisclosure
                ?.active && (
                <div style={{ marginTop: "4px", color: "#92400e", fontWeight: 600 }}>
                  {activeSaveReportForCurrentProduct.outcomeReceipt.categoryBypassDisclosure.note}
                </div>
              )}
            </div>
          )}

        {/* DIRTY-DRAFT RECONCILIATION NOTICE BANNER */}
        {currentReconciliationNotice && (
          <div
            role="status"
            style={{
              backgroundColor: "#fffbeb",
              border: "2px solid #b45309",
              color: "#78350f",
              borderRadius: "10px",
              padding: "14px 18px",
              marginBottom: "20px",
              fontSize: "15px"
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: "12px"
              }}
            >
              <div>
                <strong>
                  Baseline Reconciled Safely (Preserved {currentReconciliationNotice.preservedDraftCount} Local Draft
                  {currentReconciliationNotice.preservedDraftCount === 1 ? "" : "s"})
                </strong>
                <div style={{ marginTop: "4px", color: "#0f172a", fontSize: "14px" }}>
                  {currentReconciliationNotice.externallyChangedDestinations.length > 0 && (
                    <div>
                      &bull; <strong>Changed on Shopify:</strong>{" "}
                      {currentReconciliationNotice.externallyChangedDestinations.join(", ")}
                    </div>
                  )}
                  {currentReconciliationNotice.invalidatedApprovalDestinations.length > 0 && (
                    <div>
                      &bull; <strong>Drifted Approvals Retired for Re-Review (Draft Text Kept):</strong>{" "}
                      {currentReconciliationNotice.invalidatedApprovalDestinations.join(", ")}
                    </div>
                  )}
                  {currentReconciliationNotice.invalidatedKeepOriginalDestinations.length > 0 && (
                    <div>
                      &bull; <strong>Drifted Keep-Original Decisions Cleared:</strong>{" "}
                      {currentReconciliationNotice.invalidatedKeepOriginalDestinations.join(", ")}
                    </div>
                  )}
                  {currentReconciliationNotice.draftsNowMatchingSavedDestinations.length > 0 && (
                    <div>
                      &bull; <strong>Local Drafts Now Matching Saved Value:</strong>{" "}
                      {currentReconciliationNotice.draftsNowMatchingSavedDestinations.join(", ")}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  setReconciliationNoticeByProduct((prev) => {
                    const next = { ...prev };
                    delete next[activeProductId];
                    return next;
                  })
                }
                style={{
                  backgroundColor: "#ffffff",
                  color: "#0f172a",
                  border: "1px solid #475569",
                  borderRadius: "6px",
                  padding: "4px 10px",
                  cursor: "pointer",
                  fontSize: "13px",
                  fontWeight: 600
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* STEP 5 OPERATOR CONTROLS: CLONE TEST FENCE, NO-WRITE PREFLIGHT, CANCELLATION & ON-DEMAND FRESHNESS */}
        <section
          aria-label="Clone Test Fence, No-Write Preflight, and Freshness Controls"
          style={{
            backgroundColor: isCloneTestModeEnabled ? "#fffbeb" : "#ffffff",
            border: isCloneTestModeEnabled ? "2px solid #d97706" : "1px solid #cbd5e1",
            borderRadius: "10px",
            padding: "14px 18px",
            marginBottom: "20px"
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px"
            }}
          >
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  fontWeight: 700,
                  fontSize: "15px",
                  color: "#0f172a",
                  cursor: isWriterBusy ? "not-allowed" : "pointer"
                }}
              >
                <input
                  type="checkbox"
                  checked={isCloneTestModeEnabled}
                  disabled={isWriterBusy}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsCloneTestModeEnabled(checked);
                    if (!checked) {
                      setAllowClonePolicyHeldFieldsFlag(false);
                      pruneCloneExceptionApprovalsOnly();
                    }
                  }}
                  style={{ width: "18px", height: "18px" }}
                />
                <span>
                  Clone Test Mode ({
                    isCloneTestModeEnabled
                      ? "ACTIVE — Locked to Stage Test Clone 15455045550331 (Draft Only)"
                      : "OFF — Normal Catalog Mode"
                  })
                </span>
              </label>

              {isCloneTestModeEnabled && (
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontWeight: 600,
                    fontSize: "14px",
                    color: "#0f172a",
                    cursor:
                      isWriterBusy ||
                      activeProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
                        ? "not-allowed"
                        : "pointer"
                  }}
                >
                  <input
                    type="checkbox"
                    checked={
                      activeProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID &&
                      allowClonePolicyHeldFieldsFlag === true
                    }
                    disabled={
                      isWriterBusy ||
                      activeProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
                    }
                    onChange={(e) => {
                      const nextAllow = Boolean(
                        e.target.checked &&
                          activeProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
                      );
                      setAllowClonePolicyHeldFieldsFlag(nextAllow);
                      if (!nextAllow) {
                        pruneCloneExceptionApprovalsOnly();
                      }
                    }}
                  />
                  <span>
                    Allow 10 Clone Policy-Held Fields (15455045550331 only)
                  </span>
                </label>
              )}

              {!isActiveProductAuthorizedTestClone && (
                <button
                  type="button"
                  onClick={() => handleSelectProductGid(BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID)}
                  disabled={isAnyOperationBusy || isJsonImportBusy}
                  style={{
                    padding: "6px 12px",
                    fontSize: "13px",
                    fontWeight: 700,
                    borderRadius: "6px",
                    border: "1px solid #334155",
                    backgroundColor:
                      isAnyOperationBusy || isJsonImportBusy ? "#cbd5e1" : "#f8fafc",
                    color: "#0f172a",
                    cursor:
                      isAnyOperationBusy || isJsonImportBusy ? "not-allowed" : "pointer"
                  }}
                >
                  Load Stage Test Clone (15455045550331)
                </button>
              )}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => handleExplicitNoWritePreflightApprovedChanges()}
                disabled={
                  isAnyOperationBusy ||
                  isJsonImportBusy ||
                  validApprovedRows.length === 0
                }
                style={{
                  padding: "8px 14px",
                  fontSize: "14px",
                  fontWeight: 700,
                  borderRadius: "8px",
                  border: "2px solid #1d4ed8",
                  backgroundColor:
                    isAnyOperationBusy || isJsonImportBusy || validApprovedRows.length === 0
                      ? "#cbd5e1"
                      : "#eff6ff",
                  color:
                    isAnyOperationBusy || isJsonImportBusy || validApprovedRows.length === 0
                      ? "#475569"
                      : "#1e3a8a",
                  cursor:
                    isAnyOperationBusy || isJsonImportBusy || validApprovedRows.length === 0
                      ? "not-allowed"
                      : "pointer"
                }}
              >
                {`Run No-Write Preflight (${validApprovedRows.length})`}
              </button>

              <button
                type="button"
                onClick={handleCheckProductFreshness}
                disabled={
                  isFreshnessProbeBusy ||
                  isWriterBusy ||
                  isBaselineReloading ||
                  isForegroundProductSwitchLoading ||
                  !currentBaseline ||
                  currentBaseline.productId !== activeProductId
                }
                style={{
                  padding: "8px 14px",
                  fontSize: "14px",
                  fontWeight: 700,
                  borderRadius: "8px",
                  border: "2px solid #0f766e",
                  backgroundColor:
                    isFreshnessProbeBusy ||
                    isWriterBusy ||
                    isBaselineReloading ||
                    !currentBaseline
                      ? "#cbd5e1"
                      : "#f0fdfa",
                  color: "#0f172a",
                  cursor:
                    isFreshnessProbeBusy ||
                    isWriterBusy ||
                    isBaselineReloading ||
                    !currentBaseline
                      ? "not-allowed"
                      : "pointer"
                }}
              >
                {isFreshnessProbeBusy ? "Checking Freshness…" : "Check Shopify Freshness"}
              </button>

              {isWriterBusy && (
                <button
                  type="button"
                  onClick={() => inspectSaveCancellationBounds({ showBannerIfInFlight: true })}
                  style={{
                    padding: "8px 12px",
                    fontSize: "13px",
                    fontWeight: 700,
                    borderRadius: "8px",
                    border: "2px solid #b45309",
                    backgroundColor: "#fffbeb",
                    color: "#78350f",
                    cursor: "pointer"
                  }}
                >
                  In-Flight Save Cannot Be Rolled Back (Why?)
                </button>
              )}
            </div>
          </div>

          {/* Active Clone Test Fence Warnings & Scoped Options */}
          {isCloneTestModeEnabled && (
            <div
              style={{
                marginTop: "12px",
                paddingTop: "10px",
                borderTop: "1px solid #fcd34d",
                fontSize: "13px",
                color: "#78350f",
                display: "flex",
                flexDirection: "column",
                gap: "8px"
              }}
            >
              {!isActiveProductAuthorizedTestClone && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: "6px",
                    backgroundColor: "#fef2f2",
                    border: "1px solid #b91c1c",
                    color: "#7f1d1d",
                    fontWeight: 700
                  }}
                >
                  {activeProductId === BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID
                    ? `Active product is the protected original Canyon Red sale listing (${BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID}). Clone Test Fence will fail closed and block any preflight/save here.`
                    : `Active product (${activeProductId}) is outside the Clone Test allowlist (${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}). Clone Test Fence will fail closed until you load the Stage Test clone or turn Clone Test Mode OFF.`}
                </div>
              )}

              {(!cloneTestAllowedDestinationsValidation.valid ||
                !parsedActiveCloneTestContext.contextValid) && (
                <div
                  role="alert"
                  style={{
                    padding: "8px 10px",
                    borderRadius: "6px",
                    backgroundColor: "#fef2f2",
                    border: "1px solid #b91c1c",
                    color: "#7f1d1d",
                    fontWeight: 700
                  }}
                >
                  {cloneTestAllowedDestinationsValidation.errorMessage ||
                    `Invalid Clone Test configuration: ${parsedActiveCloneTestContext.errorMessage}`}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  alignItems: "center"
                }}
              >
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    checked={allowCloneTestTitleUpdate}
                    disabled={isWriterBusy}
                    onChange={(e) => setAllowCloneTestTitleUpdate(e.target.checked)}
                  />
                  <span>
                    Allow <code>native_title</code> test edit (must keep{" "}
                    <code>TEST</code>, <code>Not for Sale</code>, and <code>[Stage Test]</code>)
                  </span>
                </label>

                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span>Optional Job ID:</span>
                  <input
                    type="text"
                    value={cloneTestJobIdInput}
                    disabled={isWriterBusy}
                    onChange={(e) => setCloneTestJobIdInput(e.target.value)}
                    placeholder="e.g. step5-clone-check"
                    style={{
                      padding: "4px 8px",
                      borderRadius: "6px",
                      border: "1px solid #94a3b8",
                      fontSize: "13px",
                      width: "170px"
                    }}
                  />
                </label>

                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", flex: "1 1 280px" }}>
                  <span>Optional Allowed Destinations (comma-separated):</span>
                  <input
                    type="text"
                    value={cloneTestAllowedDestinationsInput}
                    disabled={isWriterBusy}
                    onChange={(e) => setCloneTestAllowedDestinationsInput(e.target.value)}
                    placeholder="All Batch 1 writable clone fields when blank"
                    style={{
                      padding: "4px 8px",
                      borderRadius: "6px",
                      border: "1px solid #94a3b8",
                      fontSize: "13px",
                      flex: "1 1 200px"
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Fixture-Only Non-Specimen Fields Disclosure on Stage Test Clone */}
          {isActiveProductAuthorizedTestClone && presentCloneFixtureRemnants.length > 0 && (
            <div
              style={{
                marginTop: "10px",
                padding: "8px 12px",
                borderRadius: "6px",
                backgroundColor: "#f8fafc",
                border: "1px solid #94a3b8",
                fontSize: "13px",
                color: "#334155"
              }}
            >
              <strong>Stage Test Clone Non-Specimen Fixture Remnants ({presentCloneFixtureRemnants.length}):</strong>{" "}
              <code>{presentCloneFixtureRemnants.join(", ")}</code> — preserved pending explicit owner deletion approval; do not treat fixture-only measurements as Canyon Red specimen facts.
            </div>
          )}

          {/* On-Demand Freshness Probe Status & Truthful Cancellation Summary */}
          <div
            style={{
              marginTop: "10px",
              paddingTop: "8px",
              borderTop: "1px solid #e2e8f0",
              fontSize: "13px",
              color: "#475569",
              display: "flex",
              flexDirection: "column",
              gap: "6px"
            }}
          >
            <div>
              <strong>Baseline Revision Token:</strong>{" "}
              <code>{currentBaseline?.baselineRevisionToken || "Pending full baseline reload"}</code>{" "}
              | <strong>Product Status:</strong>{" "}
              <code>{currentBaseline?.productStatus || currentBaseline?.nativeTargets?.status || "Unknown"}</code>{" "}
              | <strong>Freshness Scope:</strong> Manual on-demand probe (not automatic background external-save sync).
            </div>
            {currentFreshnessStatus && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  padding: "6px 10px",
                  borderRadius: "6px",
                  backgroundColor:
                    currentFreshnessStatus.state === "drift_detected"
                      ? "#fef2f2"
                      : currentFreshnessStatus.state === "up_to_date" ||
                          currentFreshnessStatus.state === "fresh_reconciled"
                        ? "#f0fdf4"
                        : "#f8fafc",
                  border:
                    currentFreshnessStatus.state === "drift_detected"
                      ? "1px solid #fca5a5"
                      : "1px solid #cbd5e1",
                  color:
                    currentFreshnessStatus.state === "drift_detected"
                      ? "#991b1b"
                      : "#1e293b"
                }}
              >
                <span>
                  <strong>Freshness Check:</strong> {currentFreshnessStatus.summary}
                  {currentFreshnessStatus.probedAt ? ` (${currentFreshnessStatus.probedAt})` : ""}
                </span>
                {(currentFreshnessStatus.state === "drift_detected" ||
                  currentFreshnessStatus.state === "reference_token_missing") && (
                  <button
                    type="button"
                    onClick={handleReloadProduct}
                    disabled={isAnyOperationBusy || isJsonImportBusy}
                    style={{
                      padding: "5px 10px",
                      fontSize: "12px",
                      fontWeight: 700,
                      borderRadius: "6px",
                      border: "1px solid #0f172a",
                      backgroundColor: "#0f172a",
                      color: "#ffffff",
                      cursor:
                        isAnyOperationBusy || isJsonImportBusy ? "not-allowed" : "pointer"
                    }}
                  >
                    Reload &amp; Reconcile Baseline (Keep Drafts)
                  </button>
                )}
              </div>
            )}
            <div>
              <strong>Cancellation Bounds ({currentCancellationBounds.stage}):</strong>{" "}
              {currentCancellationBounds.summary}
            </div>
          </div>
        </section>

        <BenchV2ChannelFlowInspectorSection
          activeProductId={activeProductId}
          activeProductHeadline={activeProductHeadline}
          currentBaseline={currentBaseline}
          baselineRevisionKey={currentFlowBaselineRevisionKey}
          serverChannelFlowTelemetryMeta={loaderData?.channelFlowTelemetryMeta || null}
          isCurrentRefChoicesBoundAndFresh={isCurrentRefChoicesBoundAndFresh}
          canRetryRefChoicesForCurrentProduct={canRetryRefChoicesForCurrentProduct}
          isRefChoicesBusy={isRefChoicesBusy}
          isAnyOperationBusy={isAnyOperationBusy || isJsonImportBusy}
          isSwitchingSelectedProduct={isForegroundProductSwitchLoading}
          currentProposedMap={currentProposedMap}
          currentApprovalsMap={currentApprovalsMap}
          currentAiScanReport={currentAiScanReport}
          onLoadReferenceChoices={handleLoadStandardizedReferenceChoices}
          onStageVerifiedReferenceRemedy={handleStageVerifiedFlowReferenceRemedy}
        />

        <BenchV2DrawersView
          activeFilter={activeFilter}
          setActiveFilter={setActiveFilter}
          totalVisibleFilteredRowCount={totalVisibleFilteredRowCount}
          activeProductId={activeProductId}
          activeProductTitle={activeProductTitle}
          benchSessionId={benchSessionIdRef.current}
          telemetrySyncStatus={telemetrySyncStatus}
          validApprovedRowsCount={validApprovedRows.length}
          keepOriginalRowsCount={keepOriginalRows.length}
          visibleDrawerGroups={visibleDrawerGroups}
          openDrawersById={openDrawersById}
          canRetryRefChoicesForCurrentProduct={canRetryRefChoicesForCurrentProduct}
          isAnyOperationBusy={isAnyOperationBusy || isJsonImportBusy}
          isMutatingOrSwitchingBusy={isMutatingOrSwitchingBusy}
          currentBaseline={currentBaseline}
          isRefChoicesBusy={isRefChoicesBusy}
          isCurrentRefChoicesBoundAndFresh={isCurrentRefChoicesBoundAndFresh}
          currentRefChoicesRecord={currentRefChoicesRecord}
          handleToggleDrawer={handleToggleDrawer}
          handleLoadStandardizedReferenceChoices={handleLoadStandardizedReferenceChoices}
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
          policyContext={effectiveClonePolicyContext}
          allowClonePolicyHeldFields={
            effectiveAllowClonePolicyHeldFields ? true : undefined
          }
        />
      </div>
    </div>
  );
}