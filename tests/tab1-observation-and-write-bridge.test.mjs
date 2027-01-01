// TO NOTEPAD — STEP 2: FULL REPLACEMENT FOR:
// C:\Users\elega\rockhound-cmd\shop-floor-command-center\tests\tab1-observation-and-write-bridge.test.mjs
// Press Ctrl+A, Ctrl+V, Ctrl+S, and keep Notepad OPEN for Undo.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  storeTelemetryReport,
  listTelemetryReports,
  readTelemetryReport
} from "../app/utils/meta-injector.sidekick-report-cache.server.js";

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), "..");
const req = createRequire(path.join(repoRoot, "package.json"));
let esbuild;
try {
  esbuild = req("esbuild");
} catch {
  esbuild = createRequire(req.resolve("vite"))("esbuild");
}

// Emit generated test bundles inside the repo's gitignored /.cache folder so Node ESM
// resolves external project dependencies (react, react-router, pg) from repoRoot/node_modules.
const cacheParentDir = path.join(repoRoot, ".cache");
fs.mkdirSync(cacheParentDir, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheParentDir, "rockhound-tab1-test-"));
after(() => {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
});

async function importBundledJsx(relEntry, externals = []) {
  const safeBase = path.basename(relEntry).replace(/[^a-z0-9]/gi, "_");
  const outFile = path.join(tmpDir, `${safeBase}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mjs`);
  esbuild.buildSync({
    entryPoints: [path.join(repoRoot, relEntry)],
    outfile: outFile,
    absWorkingDir: repoRoot,
    bundle: true,
    format: "esm",
    platform: "node",
    external: externals,
    logLevel: "silent"
  });
  return import(pathToFileURL(outFile).href);
}

const bundledModuleCache = new Map();
function loadBundledModule(relEntry, externals = []) {
  const cacheKey = `${relEntry}::${externals.join(",")}`;
  if (!bundledModuleCache.has(cacheKey)) {
    const promise = importBundledJsx(relEntry, externals);
    promise.catch(() => {});
    bundledModuleCache.set(cacheKey, promise);
  }
  return bundledModuleCache.get(cacheKey);
}

const loadBenchFieldsMod = () =>
  loadBundledModule("app/utils/meta-injector.tab1-bench-fields.jsx", ["react", "react-router"]);
const loadTelemetryMod = () =>
  loadBundledModule("app/utils/meta-injector.tab1-telemetry.jsx", ["react", "react-router"]);
const loadAutofillMod = () =>
  loadBundledModule("app/utils/meta-injector.autofill.server.jsx", ["pg"]);

const SHOP = "rockhound-tab1-compat-test.myshopify.com";
const PRODUCT_GID = "gid://shopify/Product/9226849616123";

test("Connected module imports bundle and resolve cleanly", async (t) => {
  await t.test("tab1-bench-fields bundles and resolves cleanly", async () => {
    const benchFieldsMod = await loadBenchFieldsMod();
    assert.equal(typeof benchFieldsMod.handleScanPhoto, "function");
  });
  await t.test("tab1-telemetry bundles and resolves cleanly", async () => {
    const telemetryMod = await loadTelemetryMod();
    assert.equal(typeof telemetryMod.buildTab1LiveSnapshotSpec, "function");
    assert.equal(typeof telemetryMod.validateAndApplyTab1DraftCorrectionPacket, "function");
    assert.equal(typeof telemetryMod.buildTab1RepairQueueBatch, "function");
  });
  await t.test("autofill.server bundles and resolves cleanly", async () => {
    const autofillMod = await loadAutofillMod();
    assert.equal(typeof autofillMod.executeAutofill, "function");
  });
});

test("Option A unsaved_intake_draft + Bench 2 shared-backend compatibility + zero-binary telemetry", async () => {
  const [benchFieldsMod, telemetryMod] = await Promise.all([
    loadBenchFieldsMod(),
    loadTelemetryMod()
  ]);

  const piece = {
    ...benchFieldsMod.initialPieceFields("_p1"),
    id: "p_test_1",
    piece_name: "BQH-0",
    native_title: "Jasper — Yakima River Canyon — BQH-0",
    canonical_title: "Jasper — Yakima River Canyon — BQH-0",
    native_description: "Handcrafted by Bob and Janyce.",
    weight_grams: "0",
    native_price: 0,
    imageBase64: "SECRET_BINARY_SHOULD_NEVER_APPEAR_IN_TELEMETRY",
    photoFiles: [{ name: "C:\\private\\hero.jpg", type: "image/jpeg" }],
    photoPreviewUrls: ["blob:https://example.test/should-not-leak"],
    manualPieceEdits: { weight_grams: true, native_price: true }
  };
  const shared = {
    ...benchFieldsMod.initialSharedFields(),
    stone_family: "Jasper",
    origin_location: "Yakima River Canyon"
  };
  const tab1Sid = "t1_compat_session_01";
  const spec = telemetryMod.buildTab1LiveSnapshotSpec({
    benchSessionId: tab1Sid,
    pieces: [piece],
    activePiece: piece,
    sharedFields: shared,
    intakeNotice: "Review required"
  });
  assert.ok(spec);
  assert.equal(spec.selectionState, "unsaved_intake_draft");
  assert.equal(spec.productId, null);
  assert.equal(spec.snapshotBodyWithoutRevision.diagnosticsStats.photoMetadata.sidekickCanViewLocalPixels, false);
  assert.deepEqual(spec.snapshotBodyWithoutRevision.diagnosticsStats.photoMetadata.photoFileNames, ["hero.jpg"]);

  const nowIso = new Date().toISOString();
  const fullText = JSON.stringify({
    ...spec.snapshotBodyWithoutRevision,
    benchSessionId: tab1Sid,
    benchRevision: 1,
    selectionState: "unsaved_intake_draft",
    productId: null,
    baselineLoadedAt: null,
    clientStateChangedAt: nowIso
  });
  assert.equal(fullText.includes("SECRET_BINARY_SHOULD_NEVER_APPEAR_IN_TELEMETRY"), false);
  assert.equal(fullText.includes("blob:https://"), false);
  const stored = storeTelemetryReport({
    shop: SHOP,
    packet: {
      productId: null,
      productTitle: spec.productTitle,
      mode: "live_bench_state",
      sectionKey: "unsaved_intake_draft",
      capturedAt: nowIso,
      clientStateChangedAt: nowIso,
      benchSessionId: tab1Sid,
      benchRevision: 1,
      selectionState: "unsaved_intake_draft",
      baselineLoadedAt: null,
      fullText
    },
    liveState: {
      mode: "live_bench_state",
      benchSessionId: tab1Sid,
      benchRevision: 1,
      selectionState: "unsaved_intake_draft",
      productId: null,
      clientStateChangedAt: nowIso,
      baselineLoadedAt: null
    }
  });
  assert.equal(stored.ok, true, `${stored.code || ""}: ${stored.message || ""}`);
  assert.equal(stored.report.baselineSource, "unsaved_tab1_intake_draft");

  // Filtering by saved productId must NOT substitute Tab 1 draft
  const filteredMiss = listTelemetryReports({ shop: SHOP, productId: PRODUCT_GID, mode: "live_bench_state" });
  assert.equal(filteredMiss.status, "unavailable");
  assert.equal(filteredMiss.reason, "unsaved_intake_draft_active_no_saved_product");

  // Organized views preserve zero values and Description Review virtual drawer
  const idxView = readTelemetryReport({ shop: SHOP, reportId: stored.report.reportId, view: "index", chunkIndex: 0 });
  assert.equal(idxView.ok, true);
  const weightField = readTelemetryReport({ shop: SHOP, reportId: stored.report.reportId, view: "field", fieldKey: "custom.weight_grams", chunkIndex: 0 });
  assert.equal(weightField.ok, true);
  assert.equal(weightField.data.field.workingState.proposedValue, "0");
  const priceField = readTelemetryReport({ shop: SHOP, reportId: stored.report.reportId, view: "field", fieldKey: "native_price", chunkIndex: 0 });
  assert.equal(priceField.ok, true);
  assert.equal(priceField.data.field.workingState.proposedValue, "0");

  // Bench 2 selected session coexists unaffected and survives Tab 1 slot clear
  const bv2Sid = "bv2_compat_session_01";
  const bv2Text = JSON.stringify({
    schemaVersion: 1,
    stateKind: "live_bench_state",
    benchSessionId: bv2Sid,
    benchRevision: 1,
    selectionState: "selected",
    productId: PRODUCT_GID,
    manifestLoaded: true,
    sectionOrder: [{ sectionTitle: "Drawer 3", fieldKeys: ["native_title"] }],
    fieldsByKey: { native_title: { key: "native_title", section: "Drawer 3", rawStoredBaseline: { evidenceAvailable: true, exists: true, value: "Canyon Red" }, evaluatedBaseline: { currentExists: true }, workingState: { proposalExists: false, isProposed: false, proposedValue: null }, statusAndHolds: { fieldStatus: "Unchanged" } } }
  });
  const bv2Stored = storeTelemetryReport({
    shop: SHOP,
    packet: {
      productId: PRODUCT_GID,
      productTitle: "Canyon Red",
      mode: "live_bench_state",
      capturedAt: nowIso,
      clientStateChangedAt: nowIso,
      benchSessionId: bv2Sid,
      benchRevision: 1,
      selectionState: "selected",
      baselineLoadedAt: nowIso,
      fullText: bv2Text
    }
  });
  assert.equal(bv2Stored.ok, true);
  const cleared = storeTelemetryReport({
    shop: SHOP,
    liveState: { mode: "live_bench_state", benchSessionId: tab1Sid, benchRevision: 2, selectionState: "none", productId: null, clientStateChangedAt: nowIso }
  });
  assert.equal(cleared.ok, true);
  const afterClear = listTelemetryReports({ shop: SHOP, productId: PRODUCT_GID, mode: "live_bench_state" });
  assert.equal(afterClear.reports.length, 1);
  assert.equal(afterClear.reports[0].reportId, bv2Stored.report.reportId);
});

test("Draft correction packets enforce session/piece/revision/duplicate locks, preserve blanks & zeros, and never save to Shopify", async () => {
  const [benchFieldsMod, telemetryMod] = await Promise.all([
    loadBenchFieldsMod(),
    loadTelemetryMod()
  ]);

  const piece = {
    ...benchFieldsMod.initialPieceFields("_c1"),
    id: "p_corr_1",
    surface_finish: "",
    weight_grams: "0",
    color: "",
    manualPieceEdits: { surface_finish: true, weight_grams: true }
  };
  const shared = { ...benchFieldsMod.initialSharedFields(), origin_location: "Yakima River Canyon" };
  const appliedIds = new Set();
  const packetObj = {
    schema: "tab1_intake_draft_packet_v1",
    packetId: "pkt_001",
    benchSessionId: "t1_sess_1",
    pieceId: "p_corr_1",
    expectedRevision: 3,
    entries: [
      { key: "surface_finish", value: "High Gloss" },
      { key: "weight_grams", value: "99" },
      { key: "color", value: "Rust Red" },
      { key: "dimensions_mm", value: 0 },
      { key: "origin_location", value: "" }
    ]
  };

  // Stale revision rejected
  const staleRes = telemetryMod.validateAndApplyTab1DraftCorrectionPacket({
    rawJsonText: JSON.stringify(packetObj),
    expectedSessionId: "t1_sess_1",
    expectedPieceId: "p_corr_1",
    currentAcknowledgedRevision: 4,
    appliedPacketIds: appliedIds,
    piece,
    sharedFields: shared
  });
  assert.equal(staleRes.ok, false);
  assert.match(staleRes.receipt.reasons[0], /Stale revision/i);

  // Valid packet applies unlocked fields, preserves manual explicit blank & manual zero, preserves numeric 0
  const okRes = telemetryMod.validateAndApplyTab1DraftCorrectionPacket({
    rawJsonText: JSON.stringify(packetObj),
    expectedSessionId: "t1_sess_1",
    expectedPieceId: "p_corr_1",
    currentAcknowledgedRevision: 3,
    appliedPacketIds: appliedIds,
    piece,
    sharedFields: shared
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.receipt.shopifySaved, false);
  assert.equal(okRes.nextPiece.surface_finish, "");
  assert.equal(okRes.nextPiece.weight_grams, "0");
  assert.equal(okRes.nextPiece.color, "Rust Red");
  assert.equal(okRes.nextPiece.dimensions_mm, "0");
  assert.equal(okRes.nextSharedFields.origin_location, "");
  assert.deepEqual(okRes.receipt.heldManualKeys.sort(), ["surface_finish", "weight_grams"]);

  // Duplicate packetId blocked
  appliedIds.add(okRes.receipt.packetId);
  const dupRes = telemetryMod.validateAndApplyTab1DraftCorrectionPacket({
    rawJsonText: JSON.stringify(packetObj),
    expectedSessionId: "t1_sess_1",
    expectedPieceId: "p_corr_1",
    currentAcknowledgedRevision: 3,
    appliedPacketIds: appliedIds,
    piece: okRes.nextPiece,
    sharedFields: okRes.nextSharedFields
  });
  assert.equal(dupRes.ok, false);
  assert.match(dupRes.receipt.reasons[0], /Duplicate execution blocked/i);

  // Repair Queue builder blocks unsaved piece and stages saved-ID piece preserving zero
  const noIdBatch = telemetryMod.buildTab1RepairQueueBatch({ piece: okRes.nextPiece, sharedFields: okRes.nextSharedFields });
  assert.equal(noIdBatch.ok, false);
  assert.equal(noIdBatch.code, "missing_saved_product_id");

  const savedBatch = telemetryMod.buildTab1RepairQueueBatch({
    piece: { ...okRes.nextPiece, productId: PRODUCT_GID, native_title: "Saved Title" },
    sharedFields: okRes.nextSharedFields,
    benchSessionId: "t1_sess_1",
    acknowledgedRevision: 3
  });
  assert.equal(savedBatch.ok, true);
  assert.equal(savedBatch.items[0].kind, "product_update");
  assert.equal(savedBatch.items[1].kind, "metafields_set");
  const weightMf = savedBatch.items[1].payload.metafields.find((m) => m.key === "weight_grams");
  assert.equal(weightMf?.value, "0");
});

test("Mocked end-to-end multi-photo Vision transport -> executeAutofill -> active-piece merge, races & cleanup", async () => {
  const [benchFieldsMod, autofillMod] = await Promise.all([
    loadBenchFieldsMod(),
    loadAutofillMod()
  ]);

  // 1. Verify handleScanPhoto multipart FormData multi-photo packaging + failure cleanup
  const origFileReader = globalThis.FileReader;
  const origFetch = globalThis.fetch;
  const origApiKey = process.env.GEMINI_API_KEY;
  try {
    class MockFileReader {
      readAsDataURL(file) {
        setTimeout(() => {
          if (file.corrupt) { this.onerror?.(new Error("bad file")); return; }
          this.result = `data:${file.type};base64,${file.mockB64}`;
          this.onload?.();
        }, 5);
      }
    }
    globalThis.FileReader = MockFileReader;

    // Corrupt photo invokes onReadError and never submits
    let corruptSubmitCalled = false;
    let corruptErrorCleared = false;
    let corruptErrMsg = "";
    benchFieldsMod.handleScanPhoto({
      piece: { ...benchFieldsMod.initialPieceFields("_bad"), id: "p_bad", photoFiles: [{ name: "bad.jpg", type: "image/jpeg", corrupt: true }] },
      visionFetcher: { submit: () => { corruptSubmitCalled = true; } },
      setErrorMessage: (m) => { corruptErrMsg = m; },
      onReadError: () => { corruptErrorCleared = true; }
    });
    await new Promise((r) => setTimeout(r, 25));
    assert.equal(corruptSubmitCalled, false);
    assert.equal(corruptErrorCleared, true);
    assert.match(corruptErrMsg, /Could not read/i);

    // Multi-photo (2 angles: JPEG + WebP) submits multipart FormData to executeAutofill
    let capturedFormData = null;
    let capturedOpts = null;
    let beforeSubmitCalled = false;
    const scanPiece = {
      ...benchFieldsMod.initialPieceFields("_v1"),
      id: "p_vis_1",
      piece_name: "BQH-9",
      native_title: "",
      weight_grams: "0",
      surface_finish: "",
      manualPieceEdits: { weight_grams: true, surface_finish: true },
      photoFiles: [
        { name: "front.jpg", type: "image/jpeg", mockB64: "RkFLRV9GUk9OVA==" },
        { name: "back.webp", type: "image/webp", mockB64: "RkFLRV9CQUNL" }
      ]
    };
    const scanShared = {
      ...benchFieldsMod.initialSharedFields(),
      origin_location: "Yakima River Canyon"
    };
    benchFieldsMod.handleScanPhoto({
      piece: scanPiece,
      sharedFields: scanShared,
      visionFetcher: { submit: (fd, opts) => { capturedFormData = fd; capturedOpts = opts; } },
      setErrorMessage: () => {},
      intent: "visionScan",
      requestId: "t1scan_mock_1",
      draftRevision: 7,
      isRequestActive: () => true,
      onBeforeSubmit: () => { beforeSubmitCalled = true; }
    });
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(beforeSubmitCalled, true);
    assert.ok(capturedFormData instanceof FormData);
    assert.equal(capturedOpts.encType, "multipart/form-data");

    // 2. Execute real autofill.server.jsx with mocked Gemini fetch and mocked Shopify directory
    process.env.GEMINI_API_KEY = "mock-test-key";
    let sentGeminiBody = null;
    globalThis.fetch = async (url, init) => {
      sentGeminiBody = JSON.parse(init.body);
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [{
              text: JSON.stringify({
                primary_color: "Rust Red",
                color: "Warm Red-Brown",
                cut_and_shape: "Freeform Oval",
                stone_shape: "Oval",
                surface_finish: "High Gloss",
                chain_material: "Cord",
                overall_solid_length_in: "2.5",
                treated: "Yes",
                generated_description: "<p>Honest stone.<br>— Bob & Janyce</p>"
              })
            }]
          }
        }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const mockAdmin = {
      graphql: async (q) => {
        if (String(q).includes("pages(")) {
          return { json: async () => ({ data: { pages: { pageInfo: { hasNextPage: false, endCursor: null }, edges: [{ node: { title: "Chert Road Detour", handle: "the-shop-lore-chert-road-detour-yakima-river-jasper", body: "<p>Collected in Yakima River Canyon.</p>" } }] } } }) };
        }
        return { json: async () => ({ data: { collections: { pageInfo: { hasNextPage: false, endCursor: null }, edges: [{ node: { title: "Yakima River Canyon", handle: "yakima-canyon", description: "Yakima stones" } }] } } }) };
      }
    };

    const res = await autofillMod.executeAutofill("visionScan", capturedFormData, mockAdmin);
    const payload = await res.json();
    assert.equal(payload.success, true);
    assert.equal(payload.requestId, "t1scan_mock_1");
    assert.equal(payload.draftRevision, "7");
    assert.equal(payload.analyzedImageCount, 2);
    const parts = sentGeminiBody.contents[0].parts;
    assert.equal(parts.length, 3);
    assert.equal(parts[1].inlineData.mimeType, "image/jpeg");
    assert.equal(parts[2].inlineData.mimeType, "image/webp");
    assert.match(parts[0].text, /TAB 1 INTAKE SAFETY/);
    assert.match(parts[0].text, /Chert Road Detour Story/);
    assert.equal(payload.tab2Data.overall_solid_length_in, undefined);
    assert.equal(payload.tab2Data.treated, undefined);
    assert.equal(payload.tab2Data.chain_cord_length_in, "18");

    // 3. Stale race rejection (piece switched / revision bumped) vs active placement
    const pending = { requestId: "t1scan_mock_1", draftRevision: 7, pieceId: "p_vis_1", intent: "visionScan" };
    assert.equal(benchFieldsMod.scanResponseDecision(payload, pending, 8, [scanPiece]), "ignore");
    assert.equal(benchFieldsMod.scanResponseDecision(payload, pending, 7, [scanPiece]), "success");
    assert.equal(benchFieldsMod.scanResponseDecision({ success: false, intent: "unknown", preCorrelationError: true }, pending, 7, [scanPiece]), "error");

    const merged = benchFieldsMod.mergeScanIntoTab1Piece({
      piece: scanPiece,
      sharedFields: scanShared,
      data: { ...payload, ...payload.tab2Data },
      stage: "visionScan"
    });
    assert.equal(merged.primary_color, "Rust Red");
    assert.equal(merged.chain_material, "Cord");
    assert.equal(merged.chain_cord_length_in, "18");
    assert.equal(merged.weight_grams, "0");
    assert.equal(merged.surface_finish, "");
    assert.equal(merged.origin_page_handle, "the-shop-lore-chert-road-detour-yakima-river-jasper");
  } finally {
    globalThis.FileReader = origFileReader;
    globalThis.fetch = origFetch;
    if (origApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origApiKey;
  }
});

test("Track B verified Draft productId binding: string-safe IDs, missing/non-Draft rejection, stale checks, explicit rebind & full draft preservation", async () => {
  const [benchFieldsMod, telemetryMod, autofillMod] = await Promise.all([
    loadBenchFieldsMod(), loadTelemetryMod(), loadAutofillMod()
  ]);
  const LONG_ID = "9007199254740999123";
  const LONG_GID = `gid://shopify/Product/${LONG_ID}`;
  const OTHER_GID = "gid://shopify/Product/9007199254740999456";
  assert.equal(telemetryMod.normalizeDraftProductIdInput(LONG_ID).productId, LONG_GID);
  assert.equal(telemetryMod.normalizeDraftProductIdInput(12345).ok, false);

  const mockAdmin = {
    graphql: async (_q, { variables }) => {
      if (variables.id === LONG_GID) return { json: async () => ({ data: { product: { id: LONG_GID, title: "Draft Stone", status: "DRAFT", handle: "draft-stone" } } }) };
      if (variables.id === OTHER_GID) return { json: async () => ({ data: { product: { id: OTHER_GID, title: "Live Stone", status: "ACTIVE", handle: "live-stone" } } }) };
      return { json: async () => ({ data: { product: null } }) };
    }
  };
  const runVerify = async (pid) => {
    const fd = new FormData();
    fd.set("intent", "verifyDraftProduct"); fd.set("tab1IntakeRequest", "true");
    fd.set("pieceId", "p1"); fd.set("productId", pid); fd.set("requestId", "r1"); fd.set("draftRevision", "1");
    return (await autofillMod.executeAutofill("verifyDraftProduct", fd, mockAdmin)).json();
  };
  const okDraft = await runVerify(LONG_ID);
  assert.equal(okDraft.verified, true); assert.equal(okDraft.productId, LONG_GID);
  const activeProd = await runVerify(OTHER_GID);
  assert.equal(activeProd.verified, false); assert.equal(activeProd.status, "not_draft");
  const missingProd = await runVerify("gid://shopify/Product/999");
  assert.equal(missingProd.verified, false); assert.equal(missingProd.status, "not_found");

  const p1 = { ...benchFieldsMod.initialPieceFields("_1"), id: "p1", piece_name: "A1", weight_grams: "0", surface_finish: "", manualPieceEdits: { weight_grams: true, surface_finish: true }, photoFiles: [{ name: "a.jpg", type: "image/jpeg" }] };
  const p2 = { ...benchFieldsMod.initialPieceFields("_2"), id: "p2", piece_name: "A2" };

  const nonDraftBind = telemetryMod.bindDraftProductIdToTab1Piece({ pieces: [p1, p2], activePieceId: "p1", rawProductId: OTHER_GID, verifiedProduct: activeProd });
  assert.equal(nonDraftBind.ok, false); assert.equal(nonDraftBind.nextPieces.length, 2); assert.equal(p1.productId, null);
  const staleBind = telemetryMod.bindDraftProductIdToTab1Piece({ pieces: [p1, p2], activePieceId: "p1", rawProductId: LONG_ID, verifiedProduct: okDraft, expectedRevision: 1, currentRevision: 2 });
  assert.equal(staleBind.ok, false); assert.equal(staleBind.status, "stale_revision");

  const bound = telemetryMod.bindDraftProductIdToTab1Piece({ pieces: [p1, p2], activePieceId: "p1", rawProductId: LONG_ID, verifiedProduct: okDraft, expectedRevision: 1, currentRevision: 1 });
  assert.equal(bound.ok, true); assert.equal(bound.nextPiece.productId, LONG_GID);
  assert.equal(bound.nextPiece.weight_grams, "0"); assert.equal(bound.nextPiece.surface_finish, "");
  assert.equal(bound.nextPiece.photoFiles.length, 1); assert.equal(bound.nextPiece.manualPieceEdits.surface_finish, true);

  const dupBind = telemetryMod.bindDraftProductIdToTab1Piece({ pieces: bound.nextPieces, activePieceId: "p2", rawProductId: LONG_ID, verifiedProduct: okDraft });
  assert.equal(dupBind.ok, false); assert.equal(dupBind.status, "duplicate_product_binding");

  const secondDraft = { verified: true, productId: "gid://shopify/Product/777", productStatus: "DRAFT", productTitle: "Other Draft" };
  const blockedRebind = telemetryMod.bindDraftProductIdToTab1Piece({ pieces: bound.nextPieces, activePieceId: "p1", rawProductId: "777", verifiedProduct: secondDraft });
  assert.equal(blockedRebind.ok, false); assert.equal(blockedRebind.status, "rebind_confirmation_required");
  const confirmedRebind = telemetryMod.bindDraftProductIdToTab1Piece({ pieces: bound.nextPieces, activePieceId: "p1", rawProductId: "777", verifiedProduct: secondDraft, rebindConfirmed: true });
  assert.equal(confirmedRebind.ok, true); assert.equal(confirmedRebind.nextPiece.productId, "gid://shopify/Product/777");

  const unverifiedStage = telemetryMod.buildTab1RepairQueueBatch({ piece: { ...p1, productId: LONG_GID }, sharedFields: {}, requireVerifiedDraft: true });
  assert.equal(unverifiedStage.ok, false); assert.equal(unverifiedStage.code, "unverified_draft_product_id");
  const verifiedStage = telemetryMod.buildTab1RepairQueueBatch({ piece: bound.nextPiece, sharedFields: {}, requireVerifiedDraft: true });
  assert.equal(verifiedStage.ok, true);
});

test("Tab 1 OOAK standing default precedence (visionScan + titleParse + client merge) and hardware/Sterling parity", async () => {
  const [benchFieldsMod, autofillMod] = await Promise.all([loadBenchFieldsMod(), loadAutofillMod()]);
  const origFetch = globalThis.fetch;
  const origApiKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "mock-test-key";
  const mockAdmin = {
    graphql: async (q) => {
      if (String(q).includes("pages(")) {
        return { json: async () => ({ data: { pages: { pageInfo: { hasNextPage: false, endCursor: null }, edges: [{ node: { title: "Chert Road Detour", handle: "chert-road-detour-yakima-river-jasper", body: "<p>Collected in Yakima River Canyon.</p>" } }] } } }) };
      }
      return { json: async () => ({ data: { collections: { pageInfo: { hasNextPage: false, endCursor: null }, edges: [{ node: { title: "Yakima River Canyon", handle: "yakima-canyon", description: "Yakima stones" } }] } } }) };
    }
  };
  const runVision = async ({ fields = {}, locked = [], visionJson = {} }) => {
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(visionJson) }] } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
    const fd = new FormData();
    fd.set("intent", "visionScan");
    fd.set("tab1IntakeRequest", "true");
    fd.set("pieceId", "p_ooak_hw");
    fd.set("requestId", "req_ooak_hw");
    fd.set("draftRevision", "1");
    fd.set("imageBase64", "AAAA");
    fd.set("imageMimeType", "image/jpeg");
    fd.set("operator_locked_fields", JSON.stringify(locked));
    fd.set("passive_stored_fields", "[]");
    for (const [k, v] of Object.entries(fields)) fd.set(k, String(v));
    return (await autofillMod.executeAutofill("visionScan", fd, mockAdmin)).json();
  };
  const runTitleParse = async ({ seedString, piece = {}, shared = {}, manualSharedEdits = {}, modelJson = {} }) => {
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(modelJson) }] } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
    const basePiece = { ...benchFieldsMod.initialPieceFields("_tp"), id: "p_tp", ...piece };
    const baseShared = { ...benchFieldsMod.initialSharedFields(), ...shared };
    const ctx = benchFieldsMod.intakeRequestContext(basePiece, baseShared, manualSharedEdits);
    const fd = new FormData();
    fd.set("intent", "titleParse");
    fd.set("pieceId", basePiece.id);
    fd.set("pieceName", seedString);
    fd.set("requestId", "req_tp_ooak");
    fd.set("draftRevision", "1");
    for (const [k, v] of Object.entries(ctx)) {
      if (!["intent", "pieceId", "pieceName", "requestId", "draftRevision"].includes(k)) fd.set(k, String(v));
    }
    const resJson = await (await autofillMod.executeAutofill("titleParse", fd, mockAdmin)).json();
    const merged = benchFieldsMod.mergeTitleParseIntoTab1State({
      parsed: resJson.titleParse,
      sharedFields: baseShared,
      piece: basePiece,
      manualSharedEdits,
      manualPieceEdits: basePiece.manualPieceEdits || {},
      seedTitle: seedString
    });
    return { resJson, merged, ctx };
  };
  try {
    // === PART A: VISION SCAN & HARDWARE PARITY ===
    // 1a. Applicable stone-art default populates BOTH OOAK aliases (supplied stone identity, Vision omits OOAK)
    const c1 = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper" },
      visionJson: { primary_color: "Red", seo_title: "Yakima River Canyon Jasper" }
    });
    assert.equal(c1.tab2Data.is_one_of_a_kind, "Yes");
    assert.equal(c1.tab2Data.is_ooak, "Yes");
    const m1 = benchFieldsMod.mergeScanIntoTab1Piece({
      piece: { ...benchFieldsMod.initialPieceFields("_c1"), id: "p1" },
      sharedFields: { ...benchFieldsMod.initialSharedFields(), stone_family: "Jasper" },
      data: c1.tab2Data,
      stage: "visionScan"
    });
    assert.equal(m1.is_one_of_a_kind, "Yes");
    assert.equal(m1.is_ooak, "Yes");

    // 1b. Unsupported AI "No" must NOT override Bob's applicable stone-art default when no explicit operator value exists
    const c1AiNo = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper" },
      visionJson: { is_one_of_a_kind: "No", is_ooak: "No", primary_color: "Red" }
    });
    assert.equal(c1AiNo.tab2Data.is_one_of_a_kind, "Yes");
    assert.equal(c1AiNo.tab2Data.is_ooak, "Yes");

    // 2. Explicit operator No is preserved even when AI proposes Yes
    const c2 = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper", is_one_of_a_kind: "No" },
      locked: ["is_one_of_a_kind"],
      visionJson: { is_one_of_a_kind: "Yes", is_ooak: "Yes" }
    });
    assert.equal(c2.tab2Data.is_one_of_a_kind, "No");
    assert.equal(c2.tab2Data.is_ooak, "No");

    // 3. Locked blank remains blank even with AI Yes, including cross-alias handling (server + client)
    const lockedBlankPiece = { ...benchFieldsMod.initialPieceFields("_c3"), id: "p3", is_one_of_a_kind: "", is_ooak: "", manualPieceEdits: { is_one_of_a_kind: true } };
    const ctx3 = benchFieldsMod.intakeRequestContext(lockedBlankPiece, { ...benchFieldsMod.initialSharedFields(), stone_family: "Jasper" }, {});
    const locked3 = JSON.parse(ctx3.operator_locked_fields);
    assert.equal(locked3.includes("is_one_of_a_kind"), true);
    assert.equal(locked3.includes("is_ooak"), false);
    const c3ServerA = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper" },
      locked: ["is_one_of_a_kind"],
      visionJson: { is_one_of_a_kind: "Yes", is_ooak: "Yes" }
    });
    assert.equal(c3ServerA.tab2Data.is_one_of_a_kind, undefined);
    assert.equal(c3ServerA.tab2Data.is_ooak, undefined);
    const c3ServerB = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper" },
      locked: ["is_ooak"],
      visionJson: { is_one_of_a_kind: "Yes" }
    });
    assert.equal(c3ServerB.tab2Data.is_one_of_a_kind, undefined);
    assert.equal(c3ServerB.tab2Data.is_ooak, undefined);
    const m3Client = benchFieldsMod.mergeScanIntoTab1Piece({
      piece: lockedBlankPiece,
      sharedFields: benchFieldsMod.initialSharedFields(),
      data: { is_one_of_a_kind: "Yes", is_ooak: "Yes" },
      stage: "visionScan"
    });
    assert.equal(m3Client.is_one_of_a_kind, "");
    assert.equal(m3Client.is_ooak, "");

    // 4. Conflicting explicit aliases are held (never overwritten by default or AI)
    const c4 = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper", is_one_of_a_kind: "Yes", is_ooak: "No" },
      visionJson: { is_one_of_a_kind: "Yes", is_ooak: "Yes" }
    });
    assert.equal(c4.tab2Data.is_one_of_a_kind, undefined);
    assert.equal(c4.tab2Data.is_ooak, undefined);
    assert.ok(c4.tab2Data.ooak_conflict);

    // 5. Standalone hardware and unconfirmed identity (photo-only stone guess) do NOT receive forced Yes
    const c5Hw = await runVision({
      fields: { productTitle: "Black Cord Necklace" },
      visionJson: { is_one_of_a_kind: "Yes", chain_material: "Cord" }
    });
    assert.equal(c5Hw.tab2Data.is_one_of_a_kind, undefined);
    assert.equal(c5Hw.tab2Data.is_ooak, undefined);
    const c5PhotoOnly = await runVision({
      fields: { pieceName: "hope 2" },
      visionJson: { stone_family: "Jasper", material: "Red Jasper", primary_color: "Red" }
    });
    assert.equal(c5PhotoOnly.tab2Data.is_one_of_a_kind, undefined);
    assert.equal(c5PhotoOnly.tab2Data.is_ooak, undefined);

    // 6. Valid Gold Plated Snake Chain is retained without inventing a length
    const c6 = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper" },
      visionJson: { chain_material: "Gold Plated Snake Chain" }
    });
    assert.equal(c6.tab2Data.chain_material, "Gold Plated Snake Chain");
    assert.equal(c6.tab2Data.chain_cord_length_in, undefined);

    // 7. None is preserved without inventing a length
    const c7 = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper" },
      visionJson: { chain_material: "None" }
    });
    assert.equal(c7.tab2Data.chain_material, "None");
    assert.equal(c7.tab2Data.chain_cord_length_in, undefined);

    // 8. Locked-blank chain_material produces no chain_material proposal and no derived 18-in length
    const c8 = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper" },
      locked: ["chain_material"],
      visionJson: { chain_material: "Cord" }
    });
    assert.equal(c8.tab2Data.chain_material, undefined);
    assert.equal(c8.tab2Data.chain_cord_length_in, undefined);

    // 9. Unconfirmed Sterling Silver Chain guard survives hardware normalization; explicit operator Sterling is preserved without 18-in length
    const c9Unconfirmed = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper" },
      visionJson: { chain_material: "Sterling Silver Chain" }
    });
    assert.equal(c9Unconfirmed.tab2Data.chain_material, undefined);
    assert.equal(c9Unconfirmed.tab2Data.chain_cord_length_in, undefined);
    const c9Explicit = await runVision({
      fields: { productTitle: "Jasper - Yakima River Canyon - hope 2", stone_family: "Jasper", chain_material: "Sterling Silver Chain" },
      locked: ["chain_material"],
      visionJson: { chain_material: "Sterling Silver Chain" }
    });
    assert.equal(c9Explicit.tab2Data.chain_material, "Sterling Silver Chain");
    assert.equal(c9Explicit.tab2Data.chain_cord_length_in, undefined);

    // === PART B: TITLE PARSE + MERGE TITLE PARSE INTEGRATION ===
    const jasperTitleModel = {
      stone_family: "Jasper", piece_name: "hope 2",
      origin_handle: "chert-road-detour-yakima-river-jasper",
      origin_location: "Yakima River Canyon", collection_name: "Yakima River Canyon",
      collection_location: "Yakima Canyon", found_object: "", collection_date: "",
      seo_title: "Yakima River Canyon Jasper", canonical_title: "Jasper - Yakima River Canyon - hope 2"
    };

    // TP1. Applicable stone-art titleParse populates both OOAK aliases in response and mergeTitleParseIntoTab1State
    const tp1 = await runTitleParse({
      seedString: "Jasper - Yakima River Canyon - hope 2",
      modelJson: jasperTitleModel
    });
    assert.equal(tp1.resJson.success, true);
    assert.equal(tp1.resJson.titleParse.is_one_of_a_kind, "Yes");
    assert.equal(tp1.resJson.titleParse.is_ooak, "Yes");
    assert.equal(tp1.merged.nextSharedFields.is_one_of_a_kind, "Yes");
    assert.equal(tp1.merged.nextSharedFields.is_ooak, "Yes");

    // TP2. Explicit operator No is preserved through intakeRequestContext -> titleParse -> mergeTitleParseIntoTab1State
    const tp2 = await runTitleParse({
      seedString: "Jasper - Yakima River Canyon - hope 2",
      shared: { is_one_of_a_kind: "No" },
      manualSharedEdits: { is_one_of_a_kind: true },
      modelJson: jasperTitleModel
    });
    assert.equal(tp2.resJson.titleParse.is_one_of_a_kind, "No");
    assert.equal(tp2.resJson.titleParse.is_ooak, "No");
    assert.equal(tp2.merged.nextSharedFields.is_one_of_a_kind, "No");
    assert.equal(tp2.merged.nextSharedFields.is_ooak, "No");

    // TP3. Locked blank on either OOAK alias stays blank across both aliases in titleParse + client merge
    const tp3 = await runTitleParse({
      seedString: "Jasper - Yakima River Canyon - hope 2",
      shared: { is_one_of_a_kind: "", is_ooak: "" },
      manualSharedEdits: { is_one_of_a_kind: true },
      modelJson: jasperTitleModel
    });
    assert.equal(JSON.parse(tp3.ctx.operator_locked_fields).includes("is_one_of_a_kind"), true);
    assert.equal(JSON.parse(tp3.ctx.operator_locked_fields).includes("is_ooak"), false);
    assert.equal(tp3.resJson.titleParse.is_one_of_a_kind, undefined);
    assert.equal(tp3.resJson.titleParse.is_ooak, undefined);
    assert.equal(tp3.merged.nextSharedFields.is_one_of_a_kind, "");
    assert.equal(tp3.merged.nextSharedFields.is_ooak, "");

    // TP4. Conflicting explicit OOAK aliases are held on titleParse (no default overwrite)
    const tp4 = await runTitleParse({
      seedString: "Jasper - Yakima River Canyon - hope 2",
      shared: { is_one_of_a_kind: "Yes", is_ooak: "No" },
      modelJson: jasperTitleModel
    });
    assert.equal(tp4.resJson.titleParse.is_one_of_a_kind, undefined);
    assert.equal(tp4.resJson.titleParse.is_ooak, undefined);
    assert.ok(tp4.resJson.titleParse.ooak_conflict);

    // TP5. Standalone hardware/setting titleParse does NOT receive forced Yes
    const tp5 = await runTitleParse({
      seedString: "Silver Plated Pinch Bail - Studio - bail 1",
      shared: { primary_use: "Hardware" },
      modelJson: {
        stone_family: "", piece_name: "bail 1", origin_handle: "", origin_location: "",
        collection_name: "", collection_location: "", found_object: "", collection_date: "",
        seo_title: "", canonical_title: ""
      }
    });
    assert.equal(tp5.resJson.titleParse.is_one_of_a_kind, undefined);
    assert.equal(tp5.resJson.titleParse.is_ooak, undefined);
    assert.equal(tp5.merged.nextSharedFields.is_one_of_a_kind, "");
    assert.equal(tp5.merged.nextSharedFields.is_ooak, "");
  } finally {
    globalThis.fetch = origFetch;
    if (origApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origApiKey;
  }
});