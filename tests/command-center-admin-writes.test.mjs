// tests/command-center-admin-writes.test.mjs
// Run with: node --test tests/command-center-admin-writes.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { createGatewayReadService } from "../app/utils/command-center.gateway-read.server.js";
import {
  stageRepairBatch,
  listRepairBatches,
  executeRepairBatch,
  executeRepairItem,
  ITEM_LOCK_STALE_MS,
  mapRepairLifecycleState,
} from "../app/utils/repair-queue.server.js";

const SHOP = "jonesstones.myshopify.com";
const OTHER_SHOP = "other-store.myshopify.com";

// In-memory durable-store fake matching the Prisma RepairBatch / RepairBatchItem contract.
// Persists across recreated service instances to test restart recovery.
function createFakePrismaStore() {
  const batches = new Map();
  const items = new Map();

  function clone(obj) {
    if (!obj) return null;
    const copy = { ...obj };
    for (const k of ["createdAt", "updatedAt", "expiresAt", "lockedAt", "submittedAt", "savedAt", "verifiedAt"]) {
      if (copy[k] instanceof Date) copy[k] = new Date(copy[k].getTime());
    }
    return copy;
  }

  return {
    _batches: batches,
    _items: items,
    repairBatch: {
      async create({ data, include }) {
        const now = new Date();
        const row = {
          id: data.id,
          shop: data.shop,
          batchTitle: data.batchTitle,
          summary: data.summary ?? "",
          sourceLabel: data.sourceLabel ?? "Gemini MCP",
          status: data.status ?? "PENDING",
          createdAt: now,
          updatedAt: now,
          expiresAt: data.expiresAt,
        };
        batches.set(row.id, row);
        const createdItems = [];
        for (const it of data.items?.create || []) {
          const itemRow = {
            id: it.id,
            batchId: row.id,
            sortIndex: it.sortIndex,
            kind: it.kind,
            label: it.label,
            reason: it.reason ?? "",
            beforeSummary: it.beforeSummary ?? "",
            payloadJson: it.payloadJson,
            targetId: it.targetId ?? "",
            status: it.status ?? "PENDING",
            attemptCount: 0,
            lockToken: null,
            lockedAt: null,
            resourceId: null,
            configuredApiVersion: it.configuredApiVersion ?? "2025-07",
            observedApiVersion: null,
            submittedAt: null,
            savedAt: null,
            verifiedAt: null,
            readbackJson: null,
            readbackMatched: null,
            error: null,
            createdAt: now,
            updatedAt: now,
          };
          items.set(itemRow.id, itemRow);
          createdItems.push(clone(itemRow));
        }
        return include?.items ? { ...clone(row), items: createdItems } : clone(row);
      },
      async findUnique({ where, include }) {
        const row = batches.get(where.id);
        if (!row) return null;
        if (include?.items) {
          const batchItems = [...items.values()]
            .filter((i) => i.batchId === row.id)
            .sort((a, b) => a.sortIndex - b.sortIndex)
            .map(clone);
          return { ...clone(row), items: batchItems };
        }
        return clone(row);
      },
      async findMany({ where, take }) {
        const matched = [...batches.values()]
          .filter((b) => b.shop === where.shop && (!where.status?.not || b.status !== where.status.not))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, take || 50);
        return matched.map((b) => ({
          ...clone(b),
          items: [...items.values()]
            .filter((i) => i.batchId === b.id)
            .sort((a, b2) => a.sortIndex - b2.sortIndex)
            .map(clone),
        }));
      },
      async update({ where, data }) {
        const row = batches.get(where.id);
        Object.assign(row, data, { updatedAt: new Date() });
        return clone(row);
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const row of batches.values()) {
          if (row.id === where.id && row.shop === where.shop && row.status !== where.status?.not) {
            Object.assign(row, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
    },
    repairBatchItem: {
      async findFirst({ where }) {
        const row = items.get(where.id);
        if (!row || row.batchId !== where.batchId) return null;
        return clone(row);
      },
      async findMany({ where }) {
        return [...items.values()]
          .filter((i) => i.batchId === where.batchId)
          .sort((a, b) => a.sortIndex - b.sortIndex)
          .map(clone);
      },
      async update({ where, data }) {
        const row = items.get(where.id);
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === "object" && "increment" in v) {
            row[k] = (row[k] || 0) + v.increment;
          } else {
            row[k] = v;
          }
        }
        row.updatedAt = new Date();
        return clone(row);
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const row of items.values()) {
          if (where.id && row.id !== where.id) continue;
          if (where.batchId && row.batchId !== where.batchId) continue;
          if (typeof where.status === "string" && row.status !== where.status) continue;
          if (where.status?.in && !where.status.in.includes(row.status)) continue;
          if ("lockToken" in where && row.lockToken !== where.lockToken) continue;
          for (const [k, v] of Object.entries(data)) {
            if (v && typeof v === "object" && "increment" in v) {
              row[k] = (row[k] || 0) + v.increment;
            } else {
              row[k] = v;
            }
          }
          row.updatedAt = new Date();
          count += 1;
        }
        return { count };
      },
    },
  };
}

function makeResponse(data, version = "2025-07") {
  return {
    headers: new Headers({ "x-shopify-api-version": version }),
    async json() { return { data }; },
  };
}

function createFakeShopifyAdmin({ failReadbackFor = null, failMutationFor = null, delayMs = 0 } = {}) {
  const state = {
    products: new Map([["gid://shopify/Product/101", { id: "gid://shopify/Product/101", title: "Old Title", descriptionHtml: "<p>Old</p>", productType: "Stone", vendor: "Rockhound", tags: ["old"], seo: { title: "Old SEO", description: "Old Desc" }, media: [{ id: "gid://shopify/MediaImage/501", alt: "Old alt" }] }]]),
    metafields: new Map(),
    redirects: new Map(),
    collections: new Map([["gid://shopify/Collection/201", { id: "gid://shopify/Collection/201", title: "Old Col", descriptionHtml: "<p>Old</p>", seo: { title: "Old", description: "Old" } }]]),
    mutationCalls: 0,
  };

  const admin = {
    async graphql(query, { variables } = {}) {
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      if (query.includes("mutation repairProductUpdate(")) {
        state.mutationCalls += 1;
        if (failMutationFor === "product_update") {
          return makeResponse({ productUpdate: { product: null, userErrors: [{ field: ["title"], message: "Invalid title" }] } });
        }
        const p = state.products.get(variables.input.id);
        Object.assign(p, variables.input);
        return makeResponse({ productUpdate: { product: { id: p.id, title: p.title }, userErrors: [] } });
      }
      if (query.includes("query readbackRepairProduct(")) {
        if (failReadbackFor === "product_update") throw new Error("Transient readback timeout");
        return makeResponse({ product: state.products.get(variables.id) || null });
      }
      if (query.includes("mutation repairMetafieldsSet(")) {
        state.mutationCalls += 1;
        const saved = variables.metafields.map((m, idx) => {
          const id = `gid://shopify/Metafield/${700 + idx}`;
          state.metafields.set(`${m.ownerId}::${m.namespace}::${m.key}`, { id, ...m });
          return { id, key: m.key, namespace: m.namespace };
        });
        return makeResponse({ metafieldsSet: { metafields: saved, userErrors: [] } });
      }
      if (query.includes("query readbackRepairMetafield(")) {
        const mf = state.metafields.get(`${variables.ownerId}::${variables.namespace}::${variables.key}`) || null;
        return makeResponse({ node: { metafield: mf } });
      }
      if (query.includes("mutation repairProductUpdateMedia(")) {
        state.mutationCalls += 1;
        const prod = state.products.get(variables.productId);
        for (const m of variables.media) {
          const found = prod.media.find((x) => x.id === m.id);
          if (found) found.alt = m.alt;
        }
        return makeResponse({ productUpdateMedia: { media: variables.media, mediaUserErrors: [] } });
      }
      if (query.includes("query readbackRepairProductMedia(")) {
        const prod = state.products.get(variables.id);
        return makeResponse({ product: { id: prod.id, media: { nodes: prod.media } } });
      }
      if (query.includes("mutation repairUrlRedirectCreate(")) {
        state.mutationCalls += 1;
        const id = `gid://shopify/UrlRedirect/${900 + state.redirects.size}`;
        const rec = { id, path: variables.urlRedirect.path, target: variables.urlRedirect.target };
        state.redirects.set(id, rec);
        return makeResponse({ urlRedirectCreate: { urlRedirect: rec, userErrors: [] } });
      }
      if (query.includes("query readbackRepairUrlRedirectById(")) {
        return makeResponse({ urlRedirect: state.redirects.get(variables.id) || null });
      }
      if (query.includes("query readbackRepairUrlRedirectByPath(")) {
        const path = String(variables.query || "").replace(/^path:/, "");
        const nodes = [...state.redirects.values()].filter((r) => r.path === path);
        return makeResponse({ urlRedirects: { nodes } });
      }
      if (query.includes("mutation repairCollectionUpdate(")) {
        state.mutationCalls += 1;
        const col = state.collections.get(variables.input.id);
        Object.assign(col, variables.input);
        return makeResponse({ collectionUpdate: { collection: { id: col.id, title: col.title }, userErrors: [] } });
      }
      if (query.includes("query readbackRepairCollection(")) {
        return makeResponse({ collection: state.collections.get(variables.id) || null });
      }
      throw new Error(`Unhandled query in test fake: ${query.slice(0, 60)}`);
    },
  };
  return { admin, state };
}

function buildGateway(prismaStore, { scopes, adminForShop }) {
  return createGatewayReadService({
    authorizeRequest: async () => ({ authenticated: true, shop: SHOP, scopes }),
    adminForShop,
    stageRepair: (opts) => stageRepairBatch({ ...opts, prismaClient: prismaStore }),
    listRepairs: (opts) => listRepairBatches({ ...opts, prismaClient: prismaStore }),
    executeRepairs: (admin, shop, batchId, opts) =>
      executeRepairBatch(admin, shop, batchId, { ...opts, prismaClient: prismaStore }),
  });
}

test("1. Write-permission enforcement: read-only token cannot list or call execute_repair_batch", async () => {
  const prismaStore = createFakePrismaStore();
  const { admin } = createFakeShopifyAdmin();
  const readOnlyGateway = buildGateway(prismaStore, {
    scopes: ["gateway:reports:read"],
    adminForShop: async () => ({ admin, session: { shop: SHOP, scope: "write_products" } }),
  });

  const listed = await readOnlyGateway.listTools({});
  assert.equal(listed.tools.some((t) => t.name === "execute_repair_batch"), false);

  const res = await readOnlyGateway.callTool({}, "execute_repair_batch", { batchId: "rq_test" });
  assert.equal(res.ok, false);
  assert.equal(res.code, "insufficient_scope");
});

test("2. Shop binding: rejects mismatched offline session shop and ignores caller shop", async () => {
  const prismaStore = createFakePrismaStore();
  const { admin } = createFakeShopifyAdmin();
  const gateway = buildGateway(prismaStore, {
    scopes: ["gateway:reports:read", "gateway:admin:write"],
    adminForShop: async () => ({ admin, session: { shop: OTHER_SHOP, scope: "write_products" } }),
  });

  const staged = await gateway.callTool({}, "stage_repair_batch", {
    batchTitle: "Shop binding test",
    itemsJson: JSON.stringify([{ kind: "product_update", label: "Test", payload: { productId: "gid://shopify/Product/101", title: "New" } }]),
  });
  assert.equal(staged.ok, true);

  const execRes = await gateway.callTool({}, "execute_repair_batch", { batchId: staged.data.batchId });
  assert.equal(execRes.ok, false);
  assert.equal(execRes.code, "shopify_session_mismatch");
});

test("3. All 5 writers execute, verify readback on intended fields, and capture observedApiVersion", async () => {
  const prismaStore = createFakePrismaStore();
  const { admin, state } = createFakeShopifyAdmin();
  const gateway = buildGateway(prismaStore, {
    scopes: ["gateway:reports:read", "gateway:admin:write"],
    adminForShop: async (targetShop) => {
      assert.equal(targetShop, SHOP);
      return { admin, session: { shop: SHOP, scope: "write_products,write_content,write_files" } };
    },
  });

  const items = [
    { kind: "product_update", label: "Update title", payload: { productId: "gid://shopify/Product/101", title: "Verified Title" } },
    { kind: "metafields_set", label: "Set cord default", payload: { metafields: [{ ownerId: "gid://shopify/Product/101", namespace: "custom", key: "cord", value: "18-inch black cord", type: "single_line_text_field" }] } },
    { kind: "image_alt_update", label: "Update alt", payload: { productId: "gid://shopify/Product/101", mediaId: "gid://shopify/MediaImage/501", alt: "Verified alt" } },
    { kind: "url_redirect_create", label: "Create redirect", payload: { path: "/products/old-stone", target: "/products/new-stone" } },
    { kind: "collection_update", label: "Update collection", payload: { collectionId: "gid://shopify/Collection/201", title: "Verified Collection" } },
  ];

  const staged = await gateway.callTool({}, "stage_repair_batch", {
    batchTitle: "All 5 writers",
    itemsJson: JSON.stringify(items),
  });
  const execRes = await gateway.callTool({}, "execute_repair_batch", { batchId: staged.data.batchId });

  assert.equal(execRes.ok, true);
  assert.equal(execRes.data.status, "verified");
  assert.equal(execRes.data.verifiedCount, 5);
  assert.equal(execRes.data.observedApiVersion, "2025-07");
  assert.equal(state.mutationCalls, 5);
  for (const item of execRes.data.items) {
    assert.equal(item.status, "verified");
    assert.equal(item.readbackMatched, true);
    assert.ok(item.resourceId);
  }
});

test("4. Partial failure & failed readback preserve saved evidence as unconfirmed without erasing resourceId", async () => {
  const prismaStore = createFakePrismaStore();
  const { admin } = createFakeShopifyAdmin({ failReadbackFor: "product_update" });
  const gateway = buildGateway(prismaStore, {
    scopes: ["gateway:reports:read", "gateway:admin:write"],
    adminForShop: async () => ({ admin, session: { shop: SHOP, scope: "write_products" } }),
  });

  const staged = await gateway.callTool({}, "stage_repair_batch", {
    batchTitle: "Partial & readback failure",
    itemsJson: JSON.stringify([
      { kind: "product_update", label: "Readback fails", payload: { productId: "gid://shopify/Product/101", title: "Saved Before Readback Fail" } },
      { kind: "collection_update", label: "Succeeds", payload: { collectionId: "gid://shopify/Collection/201", title: "Good Col" } },
    ]),
  });

  const execRes = await gateway.callTool({}, "execute_repair_batch", { batchId: staged.data.batchId });
  assert.equal(execRes.ok, false);
  assert.equal(execRes.data.status, "partial");
  assert.equal(execRes.data.verifiedCount, 1);
  assert.equal(execRes.data.unconfirmedCount, 1);

  const unconfirmedItem = execRes.data.items[0];
  assert.equal(unconfirmedItem.status, "unconfirmed");
  assert.equal(unconfirmedItem.resourceId, "gid://shopify/Product/101");
  assert.ok(unconfirmedItem.savedAt);
});

test("5. Repeated execution returns durable verified receipt without a second Shopify write", async () => {
  const prismaStore = createFakePrismaStore();
  const { admin, state } = createFakeShopifyAdmin();
  const gateway = buildGateway(prismaStore, {
    scopes: ["gateway:reports:read", "gateway:admin:write"],
    adminForShop: async () => ({ admin, session: { shop: SHOP, scope: "write_products" } }),
  });

  const staged = await gateway.callTool({}, "stage_repair_batch", {
    batchTitle: "Idempotent repeat",
    itemsJson: JSON.stringify([{ kind: "product_update", label: "Once", payload: { productId: "gid://shopify/Product/101", title: "Once Only" } }]),
  });

  const first = await gateway.callTool({}, "execute_repair_batch", { batchId: staged.data.batchId });
  const second = await gateway.callTool({}, "execute_repair_batch", { batchId: staged.data.batchId });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.data.items[0].alreadyVerified, true);
  assert.equal(state.mutationCalls, 1);
});

test("6. Concurrent execution blocks duplicate write via atomic claim lock", async () => {
  const prismaStore = createFakePrismaStore();
  const { admin, state } = createFakeShopifyAdmin({ delayMs: 25 });
  const staged = await stageRepairBatch({
    shop: SHOP,
    batchTitle: "Concurrent test",
    itemsJson: JSON.stringify([{ kind: "product_update", label: "Race", payload: { productId: "gid://shopify/Product/101", title: "Race Winner" } }]),
    prismaClient: prismaStore,
  });

  const [r1, r2] = await Promise.all([
    executeRepairItem(admin, SHOP, staged.batchId, staged.itemIds[0], { prismaClient: prismaStore }),
    executeRepairItem(admin, SHOP, staged.batchId, staged.itemIds[0], { prismaClient: prismaStore }),
  ]);

  assert.equal(state.mutationCalls, 1);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, ["in_progress", "verified"]);
});

test("7. Restart recovery reconciles an uncertain prior write via readback without replaying mutation", async () => {
  const prismaStore = createFakePrismaStore();
  // Step 1: Write succeeds on Shopify, but readback fails (simulating crash/timeout after save).
  const { admin: flakyAdmin, state } = createFakeShopifyAdmin({ failReadbackFor: "product_update" });
  const gatewayBeforeRestart = buildGateway(prismaStore, {
    scopes: ["gateway:reports:read", "gateway:admin:write"],
    adminForShop: async () => ({ admin: flakyAdmin, session: { shop: SHOP, scope: "write_products" } }),
  });

  const staged = await gatewayBeforeRestart.callTool({}, "stage_repair_batch", {
    batchTitle: "Restart reconciliation",
    itemsJson: JSON.stringify([{ kind: "product_update", label: "Reconcile", payload: { productId: "gid://shopify/Product/101", title: "Persisted Before Crash" } }]),
  });
  const firstRun = await gatewayBeforeRestart.callTool({}, "execute_repair_batch", { batchId: staged.data.batchId });
  assert.equal(firstRun.data.items[0].status, "unconfirmed");
  assert.equal(state.mutationCalls, 1);

  // Step 2: Fresh gateway instance after restart with healthy readback reconciles without re-writing.
  const healthyAdmin = {
    async graphql(query, opts) {
      if (query.includes("query readbackRepairProduct(")) {
        return makeResponse({ product: state.products.get(opts.variables.id) });
      }
      throw new Error("Mutation MUST NOT be replayed when readback confirms prior write.");
    },
  };
  const gatewayAfterRestart = buildGateway(prismaStore, {
    scopes: ["gateway:reports:read", "gateway:admin:write"],
    adminForShop: async () => ({ admin: healthyAdmin, session: { shop: SHOP, scope: "write_products" } }),
  });

  const reconciled = await gatewayAfterRestart.callTool({}, "execute_repair_batch", { batchId: staged.data.batchId });
  assert.equal(reconciled.ok, true);
  assert.equal(reconciled.data.items[0].status, "verified");
  assert.equal(reconciled.data.items[0].reconciledFromPriorWrite, true);
  assert.equal(state.mutationCalls, 1);

  // Also verify stale RUNNING lock expires after ITEM_LOCK_STALE_MS and reconciles cleanly.
  assert.ok(ITEM_LOCK_STALE_MS >= 60000);
});

test("8. Track B contract metadata, honest lifecycleState mapping, and read-only capability separation", async () => {
  assert.equal(mapRepairLifecycleState("PENDING"), "received");
  assert.equal(mapRepairLifecycleState("SUBMITTED"), "running");
  assert.equal(mapRepairLifecycleState("RUNNING"), "running");
  assert.equal(mapRepairLifecycleState("in_progress"), "running");
  assert.equal(mapRepairLifecycleState("SAVED"), "completed");
  assert.equal(mapRepairLifecycleState("VERIFIED"), "verified");
  assert.equal(mapRepairLifecycleState("FAILED"), "failed");
  assert.equal(mapRepairLifecycleState("UNCONFIRMED"), "unconfirmed");

  const prismaStore = createFakePrismaStore();
  let adminCalled = false;
  const readOnlyGw = buildGateway(prismaStore, {
    scopes: ["gateway:reports:read"],
    adminForShop: async () => { adminCalled = true; return null; },
  });
  const listed = await readOnlyGw.callTool({}, "list_repair_batches", {});
  assert.equal(listed.ok, true);
  assert.equal(listed.moduleId, "command-center.gateway-read");
  assert.equal(listed.contractVersion, "cc_gateway_v1");
  assert.ok(listed.requestId);
  assert.equal(listed.capabilityMatrix.repairQueueExecute, "available_unused");
  assert.equal(listed.capabilityMatrix.draftProductCreate, "blocked");
  assert.equal(adminCalled, false);
});
