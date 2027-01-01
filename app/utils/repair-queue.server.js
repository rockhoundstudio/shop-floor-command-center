// app/utils/repair-queue.server.js
// Durable Prisma-backed repair queue & verified admin-write executor.
// Supports both merchant UI execution (/app/repair-queue) and authenticated
// gateway execution (execute_repair_batch with gateway:admin:write scope).
// Preserves the 5 existing resource-specific Admin GraphQL mutations verbatim,
// adds atomic concurrency locks, uncertain-write reconciliation, and
// field-scoped post-write readback verification.
import crypto from "node:crypto";
import defaultPrisma from "../db.server.js";

export const CONFIGURED_ADMIN_API_VERSION = "2025-07"; // Matches ApiVersion.July25 in app/shopify.server.js
export const REPAIR_QUEUE_TTL_MS = 24 * 60 * 60 * 1000;
export const ITEM_LOCK_STALE_MS = 60 * 1000;
export const MAX_BATCHES_PER_SHOP = 50;
export const MAX_ITEMS_PER_BATCH = 25;

export const ALLOWED_KINDS = new Set([
  "product_update",
  "metafields_set",
  "image_alt_update",
  "url_redirect_create",
  "collection_update",
]);

function normalizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeTagList(tags) {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.map((t) => String(t).trim()).filter(Boolean))].sort();
}

function arraysEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function deriveTargetId(kind, payload) {
  if (!payload || typeof payload !== "object") return "";
  if (kind === "product_update" || kind === "image_alt_update") {
    return typeof payload.productId === "string" ? payload.productId.trim() : "";
  }
  if (kind === "collection_update") {
    return typeof payload.collectionId === "string" ? payload.collectionId.trim() : "";
  }
  if (kind === "url_redirect_create") {
    return typeof payload.path === "string" ? payload.path.trim() : "";
  }
  if (kind === "metafields_set" && Array.isArray(payload.metafields) && payload.metafields.length > 0) {
    const owners = [...new Set(payload.metafields.map((m) => String(m?.ownerId || "").trim()).filter(Boolean))];
    return owners.join(",");
  }
  return "";
}

function validateItem(raw, index) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error(`Item ${index} must be an object.`);
  }
  const kind = typeof raw.kind === "string" ? raw.kind.trim() : "";
  if (!ALLOWED_KINDS.has(kind)) {
    throw new Error(`Item ${index} has unsupported kind "${kind}".`);
  }
  const label = typeof raw.label === "string" && raw.label.trim()
    ? raw.label.trim().slice(0, 200)
    : `${kind} #${index + 1}`;
  const reason = typeof raw.reason === "string" ? raw.reason.trim().slice(0, 500) : "";
  const payload = raw.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error(`Item ${index} requires a payload object.`);
  }
  return {
    id: `item_${index + 1}_${crypto.randomBytes(4).toString("hex")}`,
    sortIndex: index,
    kind,
    label,
    reason,
    beforeSummary: typeof raw.beforeSummary === "string" ? raw.beforeSummary.slice(0, 500) : "",
    payloadJson: JSON.stringify(payload),
    targetId: deriveTargetId(kind, payload).slice(0, 300),
    status: "PENDING",
    configuredApiVersion: CONFIGURED_ADMIN_API_VERSION,
  };
}

function formatStatusLower(status) {
  return typeof status === "string" ? status.toLowerCase() : "pending";
}

export function mapRepairLifecycleState(rawStatus) {
  const s = typeof rawStatus === "string" ? rawStatus.trim().toUpperCase() : "";
  if (s === "PENDING") return "received";
  if (s === "RUNNING" || s === "SUBMITTED" || s === "IN_PROGRESS") return "running";
  if (s === "FAILED") return "failed";
  if (s === "UNCONFIRMED") return "unconfirmed";
  if (s === "SAVED") return "completed";
  if (s === "VERIFIED") return "verified";
  if (s === "PARTIAL") return "partial";
  if (s === "DISCARDED") return "discarded";
  return "received";
}

function parseJsonSafe(raw, fallback = null) {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function formatItemForClient(row) {
  return {
    itemId: row.id,
    batchId: row.batchId,
    kind: row.kind,
    label: row.label,
    reason: row.reason,
    beforeSummary: row.beforeSummary,
    target: row.targetId,
    payload: parseJsonSafe(row.payloadJson, {}),
    status: formatStatusLower(row.status),
    lifecycleState: mapRepairLifecycleState(row.status),
    attemptCount: row.attemptCount,
    resourceId: row.resourceId || null,
    configuredApiVersion: row.configuredApiVersion || CONFIGURED_ADMIN_API_VERSION,
    observedApiVersion: row.observedApiVersion || null,
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    savedAt: row.savedAt ? row.savedAt.toISOString() : null,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    readback: parseJsonSafe(row.readbackJson, null),
    readbackMatched: row.readbackMatched === null || row.readbackMatched === undefined ? null : Boolean(row.readbackMatched),
    error: row.error || null,
  };
}

function formatItemReceipt(row, extras = {}) {
  const effectiveStatus = typeof extras.status === "string" && extras.status.trim() ? extras.status : row.status;
  return {
    ok: row.status === "VERIFIED",
    itemId: row.id,
    batchId: row.batchId,
    operation: row.kind,
    target: row.targetId || null,
    resourceId: row.resourceId || null,
    status: formatStatusLower(row.status),
    lifecycleState: mapRepairLifecycleState(effectiveStatus),
    attemptCount: row.attemptCount,
    configuredApiVersion: row.configuredApiVersion || CONFIGURED_ADMIN_API_VERSION,
    observedApiVersion: row.observedApiVersion || null,
    submittedAt: row.submittedAt ? row.submittedAt.toISOString() : null,
    savedAt: row.savedAt ? row.savedAt.toISOString() : null,
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    readback: parseJsonSafe(row.readbackJson, null),
    readbackMatched: row.readbackMatched === null || row.readbackMatched === undefined ? null : Boolean(row.readbackMatched),
    error: row.error || null,
    ...extras,
  };
}

function deriveBatchStatus(items) {
  if (!items.length) return "PENDING";
  const statuses = items.map((i) => i.status);
  if (statuses.some((s) => s === "RUNNING" || s === "SUBMITTED")) return "RUNNING";
  if (statuses.every((s) => s === "VERIFIED")) return "VERIFIED";
  if (statuses.every((s) => s === "PENDING")) return "PENDING";
  if (statuses.every((s) => s === "FAILED")) return "FAILED";
  if (statuses.every((s) => s === "UNCONFIRMED")) return "UNCONFIRMED";
  return "PARTIAL";
}

async function refreshBatchStatus(prismaClient, batchId) {
  const items = await prismaClient.repairBatchItem.findMany({
    where: { batchId },
    orderBy: { sortIndex: "asc" },
  });
  const nextStatus = deriveBatchStatus(items);
  await prismaClient.repairBatch.update({
    where: { id: batchId },
    data: { status: nextStatus },
  });
  return { status: nextStatus, items };
}

async function runGraphql(admin, query, variables) {
  const res = await admin.graphql(query, { variables });
  const observedApiVersion =
    typeof res?.headers?.get === "function"
      ? (res.headers.get("x-shopify-api-version") || res.headers.get("X-Shopify-API-Version") || null)
      : null;
  const json = await res.json();
  if (json?.errors?.length) {
    const err = new Error(json.errors.map((e) => e.message).join("; "));
    err.observedApiVersion = observedApiVersion;
    throw err;
  }
  return { data: json?.data ?? null, observedApiVersion };
}

// Resource-specific readback comparing ONLY the intended fields in payload.
async function readbackAndVerifyItem(admin, kind, payload, knownResourceId = null) {
  if (kind === "product_update") {
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      query readbackRepairProduct($id: ID!) {
        product(id: $id) {
          id
          title
          descriptionHtml
          productType
          vendor
          tags
          seo { title description }
        }
      }`,
      { id: payload.productId }
    );
    const node = data?.product || null;
    if (!node) {
      return { ok: false, matched: false, resourceId: knownResourceId, observedApiVersion, readback: null, mismatch: "Product not found on readback." };
    }
    const observed = { id: node.id };
    const mismatches = [];
    if (payload.title !== undefined) {
      observed.title = node.title;
      if (node.title !== payload.title) mismatches.push("title");
    }
    if (payload.descriptionHtml !== undefined) {
      observed.descriptionHtml = node.descriptionHtml;
      if (normalizeText(node.descriptionHtml) !== normalizeText(payload.descriptionHtml)) mismatches.push("descriptionHtml");
    }
    if (payload.productType !== undefined) {
      observed.productType = node.productType;
      if (node.productType !== payload.productType) mismatches.push("productType");
    }
    if (payload.vendor !== undefined) {
      observed.vendor = node.vendor;
      if (node.vendor !== payload.vendor) mismatches.push("vendor");
    }
    if (Array.isArray(payload.tags)) {
      observed.tags = node.tags;
      if (!arraysEqual(normalizeTagList(node.tags), normalizeTagList(payload.tags))) mismatches.push("tags");
    }
    if (payload.seo && typeof payload.seo === "object") {
      observed.seo = {};
      if (payload.seo.title !== undefined) {
        observed.seo.title = node.seo?.title ?? null;
        if ((node.seo?.title ?? "") !== payload.seo.title) mismatches.push("seo.title");
      }
      if (payload.seo.description !== undefined) {
        observed.seo.description = node.seo?.description ?? null;
        if ((node.seo?.description ?? "") !== payload.seo.description) mismatches.push("seo.description");
      }
    }
    return {
      ok: true,
      matched: mismatches.length === 0,
      resourceId: node.id,
      observedApiVersion,
      readback: observed,
      mismatch: mismatches.length ? `Readback mismatch on fields: ${mismatches.join(", ")}` : null,
    };
  }

  if (kind === "metafields_set") {
    const requested = Array.isArray(payload.metafields) ? payload.metafields : [];
    const observedList = [];
    const mismatches = [];
    let latestVersion = null;
    for (const mf of requested) {
      const { data, observedApiVersion } = await runGraphql(
        admin,
        `#graphql
        query readbackRepairMetafield($ownerId: ID!, $namespace: String!, $key: String!) {
          node(id: $ownerId) {
            ... on HasMetafields {
              metafield(namespace: $namespace, key: $key) {
                id
                namespace
                key
                value
                type
              }
            }
          }
        }`,
        { ownerId: mf.ownerId, namespace: mf.namespace, key: mf.key }
      );
      if (observedApiVersion) latestVersion = observedApiVersion;
      const found = data?.node?.metafield || null;
      observedList.push({
        ownerId: mf.ownerId,
        namespace: mf.namespace,
        key: mf.key,
        id: found?.id || null,
        value: found?.value ?? null,
        type: found?.type ?? null,
      });
      if (!found || String(found.value) !== String(mf.value) || (mf.type && found.type !== mf.type)) {
        mismatches.push(`${mf.namespace}.${mf.key}`);
      }
    }
    const resourceIds = observedList.map((m) => m.id).filter(Boolean);
    return {
      ok: true,
      matched: mismatches.length === 0 && observedList.length === requested.length,
      resourceId: knownResourceId || (resourceIds.length ? resourceIds.join(",") : null),
      observedApiVersion: latestVersion,
      readback: { metafields: observedList },
      mismatch: mismatches.length ? `Readback mismatch on metafields: ${mismatches.join(", ")}` : null,
    };
  }

  if (kind === "image_alt_update") {
    const requestedMedia = Array.isArray(payload.media)
      ? payload.media
      : [{ id: payload.mediaId, alt: payload.alt }];
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      query readbackRepairProductMedia($id: ID!) {
        product(id: $id) {
          id
          media(first: 100) {
            nodes { id alt }
          }
        }
      }`,
      { id: payload.productId }
    );
    const nodes = data?.product?.media?.nodes || [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const observed = [];
    const mismatches = [];
    for (const req of requestedMedia) {
      const found = byId.get(req.id) || null;
      observed.push({ id: req.id, alt: found?.alt ?? null });
      if (!found || (found.alt ?? "") !== (req.alt ?? "")) {
        mismatches.push(req.id);
      }
    }
    return {
      ok: true,
      matched: mismatches.length === 0 && observed.length === requestedMedia.length,
      resourceId: knownResourceId || requestedMedia.map((m) => m.id).join(","),
      observedApiVersion,
      readback: { productId: payload.productId, media: observed },
      mismatch: mismatches.length ? `Readback mismatch on media alt: ${mismatches.join(", ")}` : null,
    };
  }

  if (kind === "url_redirect_create") {
    if (knownResourceId) {
      const { data, observedApiVersion } = await runGraphql(
        admin,
        `#graphql
        query readbackRepairUrlRedirectById($id: ID!) {
          urlRedirect(id: $id) {
            id
            path
            target
          }
        }`,
        { id: knownResourceId }
      );
      const found = data?.urlRedirect || null;
      const matched = Boolean(found && found.path === payload.path && found.target === payload.target);
      return {
        ok: true,
        matched,
        resourceId: found?.id || knownResourceId,
        observedApiVersion,
        readback: found ? { id: found.id, path: found.path, target: found.target } : null,
        mismatch: matched ? null : "URL redirect readback did not match path/target.",
      };
    }
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      query readbackRepairUrlRedirectByPath($query: String!) {
        urlRedirects(first: 5, query: $query) {
          nodes { id path target }
        }
      }`,
      { query: `path:${payload.path}` }
    );
    const nodes = data?.urlRedirects?.nodes || [];
    const match = nodes.find((n) => n.path === payload.path && n.target === payload.target) || null;
    return {
      ok: true,
      matched: Boolean(match),
      resourceId: match?.id || null,
      observedApiVersion,
      readback: match ? { id: match.id, path: match.path, target: match.target } : null,
      mismatch: match ? null : "No matching URL redirect found on readback.",
    };
  }

  if (kind === "collection_update") {
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      query readbackRepairCollection($id: ID!) {
        collection(id: $id) {
          id
          title
          descriptionHtml
          seo { title description }
        }
      }`,
      { id: payload.collectionId }
    );
    const node = data?.collection || null;
    if (!node) {
      return { ok: false, matched: false, resourceId: knownResourceId, observedApiVersion, readback: null, mismatch: "Collection not found on readback." };
    }
    const observed = { id: node.id };
    const mismatches = [];
    if (payload.title !== undefined) {
      observed.title = node.title;
      if (node.title !== payload.title) mismatches.push("title");
    }
    if (payload.descriptionHtml !== undefined) {
      observed.descriptionHtml = node.descriptionHtml;
      if (normalizeText(node.descriptionHtml) !== normalizeText(payload.descriptionHtml)) mismatches.push("descriptionHtml");
    }
    if (payload.seo && typeof payload.seo === "object") {
      observed.seo = {};
      if (payload.seo.title !== undefined) {
        observed.seo.title = node.seo?.title ?? null;
        if ((node.seo?.title ?? "") !== payload.seo.title) mismatches.push("seo.title");
      }
      if (payload.seo.description !== undefined) {
        observed.seo.description = node.seo?.description ?? null;
        if ((node.seo?.description ?? "") !== payload.seo.description) mismatches.push("seo.description");
      }
    }
    return {
      ok: true,
      matched: mismatches.length === 0,
      resourceId: node.id,
      observedApiVersion,
      readback: observed,
      mismatch: mismatches.length ? `Readback mismatch on fields: ${mismatches.join(", ")}` : null,
    };
  }

  return { ok: false, matched: false, resourceId: knownResourceId, observedApiVersion: null, readback: null, mismatch: `Unsupported kind: ${kind}` };
}

// Preserves all 5 existing resource-specific Admin GraphQL mutations verbatim.
async function executeExistingMutation(admin, kind, p) {
  if (kind === "product_update") {
    const input = { id: p.productId };
    if (p.title !== undefined) input.title = p.title;
    if (p.descriptionHtml !== undefined) input.descriptionHtml = p.descriptionHtml;
    if (p.productType !== undefined) input.productType = p.productType;
    if (p.vendor !== undefined) input.vendor = p.vendor;
    if (Array.isArray(p.tags)) input.tags = p.tags;
    if (p.seo && typeof p.seo === "object") input.seo = p.seo;
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      mutation repairProductUpdate($input: ProductInput!) {
        productUpdate(input: $input) {
          product { id title }
          userErrors { field message }
        }
      }`,
      { input }
    );
    const errs = data?.productUpdate?.userErrors || [];
    if (errs.length) {
      const err = new Error(errs.map((e) => e.message).join("; "));
      err.observedApiVersion = observedApiVersion;
      err.definiteRejection = true;
      throw err;
    }
    return {
      resourceId: data?.productUpdate?.product?.id || p.productId,
      observedApiVersion,
    };
  }

  if (kind === "metafields_set") {
    if (!Array.isArray(p.metafields) || !p.metafields.length) {
      const err = new Error("payload.metafields array is required.");
      err.definiteRejection = true;
      throw err;
    }
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      mutation repairMetafieldsSet($metafields: [MetafieldsSetInput!]!) {
        metafieldsSet(metafields: $metafields) {
          metafields { id key namespace }
          userErrors { field message }
        }
      }`,
      { metafields: p.metafields }
    );
    const errs = data?.metafieldsSet?.userErrors || [];
    if (errs.length) {
      const err = new Error(errs.map((e) => e.message).join("; "));
      err.observedApiVersion = observedApiVersion;
      err.definiteRejection = true;
      throw err;
    }
    const ids = (data?.metafieldsSet?.metafields || []).map((m) => m.id).filter(Boolean);
    return {
      resourceId: ids.length ? ids.join(",") : null,
      observedApiVersion,
    };
  }

  if (kind === "image_alt_update") {
    const mediaList = Array.isArray(p.media) ? p.media : [{ id: p.mediaId, alt: p.alt }];
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      mutation repairProductUpdateMedia($productId: ID!, $media: [UpdateMediaInput!]!) {
        productUpdateMedia(productId: $productId, media: $media) {
          media { id alt }
          mediaUserErrors { field message }
        }
      }`,
      {
        productId: p.productId,
        media: mediaList,
      }
    );
    const errs = data?.productUpdateMedia?.mediaUserErrors || [];
    if (errs.length) {
      const err = new Error(errs.map((e) => e.message).join("; "));
      err.observedApiVersion = observedApiVersion;
      err.definiteRejection = true;
      throw err;
    }
    const ids = (data?.productUpdateMedia?.media || []).map((m) => m.id).filter(Boolean);
    return {
      resourceId: ids.length ? ids.join(",") : mediaList.map((m) => m.id).join(","),
      observedApiVersion,
    };
  }

  if (kind === "url_redirect_create") {
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      mutation repairUrlRedirectCreate($urlRedirect: UrlRedirectInput!) {
        urlRedirectCreate(urlRedirect: $urlRedirect) {
          urlRedirect { id path target }
          userErrors { field message }
        }
      }`,
      { urlRedirect: { path: p.path, target: p.target } }
    );
    const errs = data?.urlRedirectCreate?.userErrors || [];
    if (errs.length) {
      const err = new Error(errs.map((e) => e.message).join("; "));
      err.observedApiVersion = observedApiVersion;
      err.definiteRejection = true;
      throw err;
    }
    return {
      resourceId: data?.urlRedirectCreate?.urlRedirect?.id || null,
      observedApiVersion,
    };
  }

  if (kind === "collection_update") {
    const input = { id: p.collectionId };
    if (p.title !== undefined) input.title = p.title;
    if (p.descriptionHtml !== undefined) input.descriptionHtml = p.descriptionHtml;
    if (p.seo && typeof p.seo === "object") input.seo = p.seo;
    const { data, observedApiVersion } = await runGraphql(
      admin,
      `#graphql
      mutation repairCollectionUpdate($input: CollectionInput!) {
        collectionUpdate(input: $input) {
          collection { id title }
          userErrors { field message }
        }
      }`,
      { input }
    );
    const errs = data?.collectionUpdate?.userErrors || [];
    if (errs.length) {
      const err = new Error(errs.map((e) => e.message).join("; "));
      err.observedApiVersion = observedApiVersion;
      err.definiteRejection = true;
      throw err;
    }
    return {
      resourceId: data?.collectionUpdate?.collection?.id || p.collectionId,
      observedApiVersion,
    };
  }

  const err = new Error(`Unsupported kind: ${kind}`);
  err.definiteRejection = true;
  throw err;
}

export async function stageRepairBatch({
  shop,
  batchTitle,
  summary = "",
  sourceLabel = "Gemini MCP",
  itemsJson,
  prismaClient = defaultPrisma,
  now = Date.now,
}) {
  if (typeof shop !== "string" || !shop.endsWith(".myshopify.com")) {
    return { ok: false, status: "invalid_shop" };
  }
  let parsed;
  try {
    parsed = JSON.parse(itemsJson);
  } catch {
    return { ok: false, status: "invalid_items_json" };
  }
  if (!Array.isArray(parsed) || parsed.length < 1 || parsed.length > MAX_ITEMS_PER_BATCH) {
    return { ok: false, status: "invalid_item_count" };
  }
  let items;
  try {
    items = parsed.map((raw, i) => validateItem(raw, i));
  } catch (err) {
    return { ok: false, status: "invalid_item_schema", message: err.message };
  }

  const nowMs = now();
  const batchId = `rq_${nowMs.toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  const expiresAt = new Date(nowMs + REPAIR_QUEUE_TTL_MS);

  const created = await prismaClient.repairBatch.create({
    data: {
      id: batchId,
      shop,
      batchTitle: String(batchTitle || "Staged Repair Batch").trim().slice(0, 160),
      summary: String(summary || "").trim().slice(0, 600),
      sourceLabel: String(sourceLabel || "Gemini MCP").trim().slice(0, 80),
      status: "PENDING",
      expiresAt,
      items: { create: items },
    },
    include: { items: { orderBy: { sortIndex: "asc" } } },
  });

  return {
    ok: true,
    status: "staged_for_execution",
    durable: true,
    batchId: created.id,
    batchTitle: created.batchTitle,
    itemCount: created.items.length,
    itemIds: created.items.map((i) => i.id),
    expiresAt: created.expiresAt.toISOString(),
    reviewPath: "/app/repair-queue",
  };
}

export async function listRepairBatches({
  shop,
  prismaClient = defaultPrisma,
  includeDiscarded = false,
}) {
  const rows = await prismaClient.repairBatch.findMany({
    where: {
      shop,
      ...(includeDiscarded ? {} : { status: { not: "DISCARDED" } }),
    },
    orderBy: { createdAt: "desc" },
    take: MAX_BATCHES_PER_SHOP,
    include: { items: { orderBy: { sortIndex: "asc" } } },
  });

  const batches = rows.map((b) => ({
    batchId: b.id,
    batchTitle: b.batchTitle,
    summary: b.summary,
    sourceLabel: b.sourceLabel,
    status: formatStatusLower(b.status),
    createdAt: b.createdAt.toISOString(),
    expiresAt: b.expiresAt.toISOString(),
    totalItems: b.items.length,
    pendingCount: b.items.filter((i) => i.status === "PENDING").length,
    verifiedCount: b.items.filter((i) => i.status === "VERIFIED").length,
    unconfirmedCount: b.items.filter((i) => i.status === "UNCONFIRMED").length,
    failedCount: b.items.filter((i) => i.status === "FAILED").length,
  }));

  return { ok: true, status: batches.length ? "ok" : "empty", durable: true, batches };
}

export async function getShopRepairBatchesFull(shop, { prismaClient = defaultPrisma } = {}) {
  const rows = await prismaClient.repairBatch.findMany({
    where: { shop, status: { not: "DISCARDED" } },
    orderBy: { createdAt: "desc" },
    take: MAX_BATCHES_PER_SHOP,
    include: { items: { orderBy: { sortIndex: "asc" } } },
  });

  return rows.map((b) => ({
    batchId: b.id,
    shop: b.shop,
    batchTitle: b.batchTitle,
    summary: b.summary,
    sourceLabel: b.sourceLabel,
    status: formatStatusLower(b.status),
    createdAt: b.createdAt.toISOString(),
    expiresAt: b.expiresAt.toISOString(),
    items: b.items.map(formatItemForClient),
  }));
}

export async function discardRepairBatch(shop, batchId, { prismaClient = defaultPrisma } = {}) {
  const updated = await prismaClient.repairBatch.updateMany({
    where: { id: batchId, shop, status: { not: "RUNNING" } },
    data: { status: "DISCARDED" },
  });
  return updated.count === 1;
}

export async function executeRepairItem(
  admin,
  shop,
  batchId,
  itemId,
  { prismaClient = defaultPrisma, now = Date.now } = {}
) {
  const batch = await prismaClient.repairBatch.findUnique({ where: { id: batchId } });
  if (!batch || batch.shop !== shop) {
    return { ok: false, status: "not_found", error: "Batch not found for shop." };
  }
  if (batch.status === "DISCARDED") {
    return { ok: false, status: "discarded", error: "Batch was discarded." };
  }

  const existing = await prismaClient.repairBatchItem.findFirst({
    where: { id: itemId, batchId },
  });
  if (!existing) {
    return { ok: false, status: "not_found", error: "Repair item not found." };
  }

  // Idempotency: an already verified item returns its durable receipt without another write.
  if (existing.status === "VERIFIED") {
    return formatItemReceipt(existing, { alreadyVerified: true, alreadySaved: true });
  }

  const nowMs = now();
  const payload = parseJsonSafe(existing.payloadJson, {});

  // Uncertain prior write or stale lock: reconcile via readback BEFORE any replay.
  const isStaleRunning =
    (existing.status === "RUNNING" || existing.status === "SUBMITTED") &&
    existing.lockedAt instanceof Date &&
    nowMs - existing.lockedAt.getTime() >= ITEM_LOCK_STALE_MS;

  if (existing.status === "RUNNING" || existing.status === "SUBMITTED") {
    if (!isStaleRunning) {
      return formatItemReceipt(existing, {
        ok: false,
        status: "in_progress",
        code: "concurrent_execution_in_progress",
        error: "Item execution is already in progress; concurrent duplicate blocked.",
      });
    }
  }

  if (
    existing.status === "SAVED" ||
    existing.status === "UNCONFIRMED" ||
    isStaleRunning
  ) {
    const reconcileToken = crypto.randomBytes(12).toString("hex");
    const claimedReconcile = await prismaClient.repairBatchItem.updateMany({
      where: {
        id: itemId,
        batchId,
        status: existing.status,
        ...(existing.lockToken ? { lockToken: existing.lockToken } : { lockToken: null }),
      },
      data: {
        lockToken: reconcileToken,
        lockedAt: new Date(nowMs),
      },
    });
    if (claimedReconcile.count !== 1) {
      const latest = await prismaClient.repairBatchItem.findFirst({ where: { id: itemId, batchId } });
      return latest
        ? formatItemReceipt(latest, { ok: latest.status === "VERIFIED", code: "concurrent_execution_in_progress" })
        : { ok: false, status: "in_progress", error: "Concurrent reconciliation in progress." };
    }

    try {
      const rb = await readbackAndVerifyItem(admin, existing.kind, payload, existing.resourceId);
      const reconciledAt = new Date(now());
      if (rb.ok && rb.matched) {
        const verifiedRow = await prismaClient.repairBatchItem.update({
          where: { id: itemId },
          data: {
            status: "VERIFIED",
            resourceId: rb.resourceId || existing.resourceId,
            observedApiVersion: rb.observedApiVersion || existing.observedApiVersion,
            verifiedAt: reconciledAt,
            readbackJson: JSON.stringify(rb.readback),
            readbackMatched: true,
            error: null,
            lockToken: null,
            lockedAt: null,
          },
        });
        await refreshBatchStatus(prismaClient, batchId);
        return formatItemReceipt(verifiedRow, { reconciledFromPriorWrite: true });
      }

      const unconfirmedRow = await prismaClient.repairBatchItem.update({
        where: { id: itemId },
        data: {
          status: "UNCONFIRMED",
          resourceId: rb.resourceId || existing.resourceId,
          observedApiVersion: rb.observedApiVersion || existing.observedApiVersion,
          readbackJson: rb.readback ? JSON.stringify(rb.readback) : existing.readbackJson,
          readbackMatched: false,
          error: rb.mismatch || "Prior uncertain write could not be confirmed on readback; automatic replay blocked.",
          lockToken: null,
          lockedAt: null,
        },
      });
      await refreshBatchStatus(prismaClient, batchId);
      return formatItemReceipt(unconfirmedRow, {
        ok: false,
        reconciledFromPriorWrite: true,
        replayBlocked: true,
      });
    } catch (rbErr) {
      const unconfirmedRow = await prismaClient.repairBatchItem.update({
        where: { id: itemId },
        data: {
          status: "UNCONFIRMED",
          observedApiVersion: rbErr?.observedApiVersion || existing.observedApiVersion,
          error: `Reconciliation readback failed: ${rbErr?.message || "unknown error"}. Automatic replay blocked.`,
          lockToken: null,
          lockedAt: null,
        },
      });
      await refreshBatchStatus(prismaClient, batchId);
      return formatItemReceipt(unconfirmedRow, {
        ok: false,
        reconciledFromPriorWrite: true,
        replayBlocked: true,
      });
    }
  }

  // Atomic claim lock for PENDING or FAILED items.
  const lockToken = crypto.randomBytes(12).toString("hex");
  const submittedAt = new Date(nowMs);
  const claim = await prismaClient.repairBatchItem.updateMany({
    where: {
      id: itemId,
      batchId,
      status: { in: ["PENDING", "FAILED"] },
      lockToken: null,
    },
    data: {
      status: "SUBMITTED",
      attemptCount: { increment: 1 },
      lockToken,
      lockedAt: submittedAt,
      submittedAt,
      error: null,
    },
  });

  if (claim.count !== 1) {
    const latest = await prismaClient.repairBatchItem.findFirst({ where: { id: itemId, batchId } });
    if (latest?.status === "VERIFIED") {
      return formatItemReceipt(latest, { alreadyVerified: true, alreadySaved: true });
    }
    return latest
      ? formatItemReceipt(latest, {
          ok: false,
          status: "in_progress",
          code: "concurrent_execution_in_progress",
          error: "Concurrent execution claim lost; duplicate write blocked.",
        })
      : { ok: false, status: "in_progress", code: "concurrent_execution_in_progress", error: "Item busy." };
  }

  let mutationResult;
  try {
    mutationResult = await executeExistingMutation(admin, existing.kind, payload);
  } catch (err) {
    const nextStatus = err?.definiteRejection ? "FAILED" : "UNCONFIRMED";
    const failedRow = await prismaClient.repairBatchItem.update({
      where: { id: itemId },
      data: {
        status: nextStatus,
        observedApiVersion: err?.observedApiVersion || existing.observedApiVersion,
        error: err?.message || "Admin GraphQL mutation failed.",
        lockToken: null,
        lockedAt: null,
      },
    });
    await refreshBatchStatus(prismaClient, batchId);
    return formatItemReceipt(failedRow, { ok: false });
  }

  // Durably record SAVED evidence BEFORE readback so a readback failure never erases write proof.
  const savedAt = new Date(now());
  await prismaClient.repairBatchItem.update({
    where: { id: itemId },
    data: {
      status: "SAVED",
      resourceId: mutationResult.resourceId || existing.resourceId,
      observedApiVersion: mutationResult.observedApiVersion || existing.observedApiVersion,
      savedAt,
      error: null,
    },
  });

  try {
    const rb = await readbackAndVerifyItem(
      admin,
      existing.kind,
      payload,
      mutationResult.resourceId
    );
    if (rb.ok && rb.matched) {
      const verifiedRow = await prismaClient.repairBatchItem.update({
        where: { id: itemId },
        data: {
          status: "VERIFIED",
          resourceId: rb.resourceId || mutationResult.resourceId,
          observedApiVersion: rb.observedApiVersion || mutationResult.observedApiVersion,
          verifiedAt: new Date(now()),
          readbackJson: JSON.stringify(rb.readback),
          readbackMatched: true,
          error: null,
          lockToken: null,
          lockedAt: null,
        },
      });
      await refreshBatchStatus(prismaClient, batchId);
      return formatItemReceipt(verifiedRow);
    }

    const unconfirmedRow = await prismaClient.repairBatchItem.update({
      where: { id: itemId },
      data: {
        status: "UNCONFIRMED",
        resourceId: rb.resourceId || mutationResult.resourceId,
        observedApiVersion: rb.observedApiVersion || mutationResult.observedApiVersion,
        readbackJson: rb.readback ? JSON.stringify(rb.readback) : null,
        readbackMatched: false,
        error: rb.mismatch || "Write saved, but post-write readback did not match requested fields.",
        lockToken: null,
        lockedAt: null,
      },
    });
    await refreshBatchStatus(prismaClient, batchId);
    return formatItemReceipt(unconfirmedRow, { ok: false });
  } catch (rbErr) {
    const unconfirmedRow = await prismaClient.repairBatchItem.update({
      where: { id: itemId },
      data: {
        status: "UNCONFIRMED",
        observedApiVersion: rbErr?.observedApiVersion || mutationResult.observedApiVersion,
        readbackMatched: false,
        error: `Write saved, but post-write readback failed: ${rbErr?.message || "unknown error"}`,
        lockToken: null,
        lockedAt: null,
      },
    });
    await refreshBatchStatus(prismaClient, batchId);
    return formatItemReceipt(unconfirmedRow, { ok: false });
  }
}

export async function executeRepairBatch(
  admin,
  shop,
  batchId,
  { itemId = null, prismaClient = defaultPrisma, now = Date.now, sessionScopes = null } = {}
) {
  const batch = await prismaClient.repairBatch.findUnique({
    where: { id: batchId },
    include: { items: { orderBy: { sortIndex: "asc" } } },
  });
  if (!batch || batch.shop !== shop) {
    return { ok: false, status: "not_found", batchId, error: "Batch not found for shop." };
  }
  if (batch.status === "DISCARDED") {
    return { ok: false, status: "discarded", batchId, error: "Batch was discarded." };
  }

  const targets = itemId
    ? batch.items.filter((i) => i.id === itemId)
    : batch.items;
  if (itemId && targets.length === 0) {
    return { ok: false, status: "not_found", batchId, itemId, error: "Repair item not found in batch." };
  }

  const results = [];
  for (const item of targets) {
    const receipt = await executeRepairItem(admin, shop, batchId, item.id, { prismaClient, now });
    results.push(receipt);
  }

  const { status: finalBatchStatus } = await refreshBatchStatus(prismaClient, batchId);
  const verifiedCount = results.filter((r) => r.status === "verified").length;
  const unconfirmedCount = results.filter((r) => r.status === "unconfirmed").length;
  const failedCount = results.filter((r) => r.status === "failed").length;
  const inProgressCount = results.filter((r) => r.status === "in_progress").length;

  return {
    ok: failedCount === 0 && unconfirmedCount === 0 && inProgressCount === 0,
    status: formatStatusLower(finalBatchStatus),
    lifecycleState: mapRepairLifecycleState(finalBatchStatus),
    durable: true,
    batchId: batch.id,
    shop,
    configuredApiVersion: CONFIGURED_ADMIN_API_VERSION,
    observedApiVersion: results.find((r) => r.observedApiVersion)?.observedApiVersion || null,
    shopifySessionScopes: sessionScopes,
    totalAttempted: results.length,
    verifiedCount,
    unconfirmedCount,
    failedCount,
    inProgressCount,
    items: results,
  };
}
