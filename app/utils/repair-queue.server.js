// app/utils/repair-queue.server.js
// Volatile process-local repair queue for Gemini MCP -> Operator Review & Save.
// MCP tools ONLY stage batches here. Shopify Admin GraphQL writes run ONLY
// when an authenticated merchant clicks Save inside /app/repair-queue.
import crypto from "node:crypto";

export const REPAIR_QUEUE_TTL_MS = 30 * 60 * 1000;
export const MAX_BATCHES_PER_SHOP = 20;
export const MAX_ITEMS_PER_BATCH = 25;

const ALLOWED_KINDS = new Set([
  "product_update",
  "metafields_set",
  "image_alt_update",
  "url_redirect_create",
  "collection_update",
]);

const batchesById = new Map();

function purgeExpired(now = Date.now()) {
  for (const [id, batch] of batchesById.entries()) {
    if (batch.expiresAtMs <= now) batchesById.delete(id);
  }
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
    itemId: `item_${index + 1}_${crypto.randomBytes(4).toString("hex")}`,
    kind,
    label,
    reason,
    beforeSummary: typeof raw.beforeSummary === "string" ? raw.beforeSummary.slice(0, 500) : "",
    payload,
    status: "pending",
    savedAt: null,
    error: null,
  };
}

export function stageRepairBatch({ shop, batchTitle, summary = "", sourceLabel = "Gemini MCP", itemsJson }) {
  purgeExpired();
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

  const shopBatches = [...batchesById.values()]
    .filter((b) => b.shop === shop)
    .sort((a, b) => a.createdAtMs - b.createdAtMs);
  while (shopBatches.length >= MAX_BATCHES_PER_SHOP) {
    const oldest = shopBatches.shift();
    if (oldest) batchesById.delete(oldest.batchId);
  }

  const now = Date.now();
  const batchId = `rq_${now.toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  const batch = {
    batchId,
    shop,
    batchTitle: String(batchTitle || "Staged Repair Batch").trim().slice(0, 160),
    summary: String(summary || "").trim().slice(0, 600),
    sourceLabel: String(sourceLabel || "Gemini MCP").trim().slice(0, 80),
    createdAt: new Date(now).toISOString(),
    createdAtMs: now,
    expiresAt: new Date(now + REPAIR_QUEUE_TTL_MS).toISOString(),
    expiresAtMs: now + REPAIR_QUEUE_TTL_MS,
    items,
  };
  batchesById.set(batchId, batch);

  return {
    ok: true,
    status: "staged_for_operator_save",
    batchId,
    batchTitle: batch.batchTitle,
    itemCount: items.length,
    expiresAt: batch.expiresAt,
    reviewPath: "/app/repair-queue",
  };
}

export function listRepairBatches({ shop }) {
  purgeExpired();
  const list = [...batchesById.values()]
    .filter((b) => b.shop === shop)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map((b) => ({
      batchId: b.batchId,
      batchTitle: b.batchTitle,
      summary: b.summary,
      sourceLabel: b.sourceLabel,
      createdAt: b.createdAt,
      expiresAt: b.expiresAt,
      totalItems: b.items.length,
      pendingCount: b.items.filter((i) => i.status === "pending").length,
      savedCount: b.items.filter((i) => i.status === "saved").length,
      failedCount: b.items.filter((i) => i.status === "failed").length,
    }));
  return { ok: true, status: list.length ? "ok" : "empty", batches: list };
}

export function getShopRepairBatchesFull(shop) {
  purgeExpired();
  return [...batchesById.values()]
    .filter((b) => b.shop === shop)
    .sort((a, b) => b.createdAtMs - a.createdAtMs);
}

export function discardRepairBatch(shop, batchId) {
  purgeExpired();
  const batch = batchesById.get(batchId);
  if (!batch || batch.shop !== shop) return false;
  batchesById.delete(batchId);
  return true;
}

async function runGraphql(admin, query, variables) {
  const res = await admin.graphql(query, { variables });
  const json = await res.json();
  if (json.errors?.length) {
    throw new Error(json.errors.map((e) => e.message).join("; "));
  }
  return json.data;
}

export async function executeRepairItem(admin, shop, batchId, itemId) {
  purgeExpired();
  const batch = batchesById.get(batchId);
  if (!batch || batch.shop !== shop) {
    return { ok: false, error: "Batch not found or expired." };
  }
  const item = batch.items.find((i) => i.itemId === itemId);
  if (!item) return { ok: false, error: "Repair item not found." };
  if (item.status === "saved") return { ok: true, alreadySaved: true };

  try {
    const p = item.payload;
    if (item.kind === "product_update") {
      const input = { id: p.productId };
      if (p.title !== undefined) input.title = p.title;
      if (p.descriptionHtml !== undefined) input.descriptionHtml = p.descriptionHtml;
      if (p.productType !== undefined) input.productType = p.productType;
      if (p.vendor !== undefined) input.vendor = p.vendor;
      if (Array.isArray(p.tags)) input.tags = p.tags;
      if (p.seo && typeof p.seo === "object") input.seo = p.seo;
      const data = await runGraphql(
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
      if (errs.length) throw new Error(errs.map((e) => e.message).join("; "));
    } else if (item.kind === "metafields_set") {
      if (!Array.isArray(p.metafields) || !p.metafields.length) {
        throw new Error("payload.metafields array is required.");
      }
      const data = await runGraphql(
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
      if (errs.length) throw new Error(errs.map((e) => e.message).join("; "));
    } else if (item.kind === "image_alt_update") {
      const data = await runGraphql(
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
          media: Array.isArray(p.media) ? p.media : [{ id: p.mediaId, alt: p.alt }],
        }
      );
      const errs = data?.productUpdateMedia?.mediaUserErrors || [];
      if (errs.length) throw new Error(errs.map((e) => e.message).join("; "));
    } else if (item.kind === "url_redirect_create") {
      const data = await runGraphql(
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
      if (errs.length) throw new Error(errs.map((e) => e.message).join("; "));
    } else if (item.kind === "collection_update") {
      const input = { id: p.collectionId };
      if (p.title !== undefined) input.title = p.title;
      if (p.descriptionHtml !== undefined) input.descriptionHtml = p.descriptionHtml;
      if (p.seo && typeof p.seo === "object") input.seo = p.seo;
      const data = await runGraphql(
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
      if (errs.length) throw new Error(errs.map((e) => e.message).join("; "));
    } else {
      throw new Error(`Unsupported kind: ${item.kind}`);
    }

    item.status = "saved";
    item.savedAt = new Date().toISOString();
    item.error = null;
    return { ok: true };
  } catch (err) {
    item.status = "failed";
    item.error = err?.message || "GraphQL mutation failed.";
    return { ok: false, error: item.error };
  }
}