// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 SERVER LOADER & BASELINE FLOW CACHE PUBLISHER
// File: app/utils/bench-v2.loader.server.jsx
//
// Server-only loader owner for `app/routes/app.bench-v2.jsx`:
// - Single-pass `authenticate.admin(request)` session & shop binding.
// - Server-side `freshnessProbe=1` handling via `readProductBaselineFreshnessProbe`
//   with `Cache-Control: private, no-store`.
// - Lightweight paginated product title search/picker page loader (`pickerOnly=1`
//   and initial route load).
// - Authoritative single-product baseline load (`loadSingleProductBaselineSnapshot`)
//   defaulting to Canyon Red (`gid://shopify/Product/9226849616123`).
// - Non-fatal server baseline Channel Flow telemetry cache publication
//   (`publishServerBaselineChannelFlowReportSafe`).
// - Zero client state, zero React imports, zero mutations, zero route back-imports.
// ==========================================================================

import { authenticate } from "../shopify.server";
import {
  loadSingleProductBaselineSnapshot,
  readProductBaselineFreshnessProbe
} from "./bench-v2.baseline.server.jsx";
import {
  BENCH_V2_CONTRACT_VERSION,
  BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
  BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE,
  isExactProductGid
} from "./bench-v2.contract.jsx";
import {
  evaluateProductChannelAndCategoryFlow
} from "./meta-injector.constants.jsx";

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

export function buildShopifyProductTitleSearchQuery(rawSearch) {
  if (typeof rawSearch !== "string") return null;
  const trimmed = rawSearch.trim();
  if (!trimmed) return null;
  const escaped = trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `title:*${escaped}*`;
}

export async function loadLightweightProductPage(admin, cursor = null, rawSearch = "") {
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

export async function publishServerBaselineChannelFlowReportSafe({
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
      "./meta-injector.sidekick-report-cache.server.js"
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

export async function loadBenchV2RouteData({ request }) {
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

  let targetProductId = BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID;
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
}
