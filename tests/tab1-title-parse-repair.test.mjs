import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const repoRoot = path.resolve(path.dirname(__filename), "..");
const req = createRequire(path.join(repoRoot, "package.json"));
let esbuild;
try {
  esbuild = req("esbuild");
} catch {
  esbuild = createRequire(req.resolve("vite"))("esbuild");
}

const cacheParentDir = path.join(repoRoot, ".cache");
fs.mkdirSync(cacheParentDir, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(cacheParentDir, "rockhound-tab1-title-test-"));
after(() => {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
});

// Controllable in-memory Postgres mock injected via esbuild resolve plugin so tests
// never open real DB sockets, never call Mindat, and verify Render DB exact-identity rules.
globalThis.__ROCKHOUND_MOCK_PG_ROWS__ = new Map();
globalThis.__ROCKHOUND_MOCK_PG_QUERIES__ = [];
globalThis.__ROCKHOUND_MOCK_PG_GLOBAL_ERROR__ = null;

const mockPgPlugin = {
  name: "mock-pg-for-title-parse-test",
  setup(build) {
    build.onResolve({ filter: /^pg$/ }, () => ({ path: "mock-pg", namespace: "mock-pg-ns" }));
    build.onLoad({ filter: /.*/, namespace: "mock-pg-ns" }, () => ({
      loader: "js",
      contents: [
        "class MockPool {",
        "  async query(sql, params = []) {",
        "    globalThis.__ROCKHOUND_MOCK_PG_QUERIES__.push({ sql: String(sql), params: [...params] });",
        "    if (globalThis.__ROCKHOUND_MOCK_PG_GLOBAL_ERROR__) throw globalThis.__ROCKHOUND_MOCK_PG_GLOBAL_ERROR__;",
        "    const key = String(params[0] ?? \"\").toLowerCase();",
        "    const rec = globalThis.__ROCKHOUND_MOCK_PG_ROWS__.get(key);",
        "    if (String(sql).includes(\"StoneCache\")) {",
        "      if (rec && rec.cacheError) throw rec.cacheError;",
        "      if (rec && Object.prototype.hasOwnProperty.call(rec, \"cacheRawText\")) return { rows: [{ data: rec.cacheRawText }] };",
        "      if (rec && rec.cacheData) return { rows: [{ data: rec.cacheData }] };",
        "    }",
        "    if (String(sql).includes(\"StoneProfile\")) {",
        "      if (rec && rec.profileError) throw rec.profileError;",
        "      if (rec && rec.profileRow) return { rows: [rec.profileRow] };",
        "    }",
        "    return { rows: [] };",
        "  }",
        "}",
        "export default { Pool: MockPool };"
      ].join("\n")
    }));
  }
};

async function importBundledJsx(relEntry, { externals = [], plugins = [] } = {}) {
  const safeBase = path.basename(relEntry).replace(/[^a-z0-9]/gi, "_");
  const outFile = path.join(tmpDir, `${safeBase}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.mjs`);
  await esbuild.build({
    entryPoints: [path.join(repoRoot, relEntry)],
    outfile: outFile,
    absWorkingDir: repoRoot,
    bundle: true,
    format: "esm",
    platform: "node",
    external: externals,
    plugins,
    logLevel: "silent"
  });
  return import(pathToFileURL(outFile).href);
}

const modCache = new Map();
function loadMod(key, relEntry, opts) {
  if (!modCache.has(key)) {
    const p = importBundledJsx(relEntry, opts);
    p.catch(() => {});
    modCache.set(key, p);
  }
  return modCache.get(key);
}

const loadConstants = () => loadMod("constants", "app/utils/meta-injector.constants.jsx", {});
const loadInputs = () => loadMod("inputs", "app/utils/meta-injector.autofill-inputs.server.jsx", {});
const loadBenchFields = () => loadMod("benchFields", "app/utils/meta-injector.tab1-bench-fields.jsx", { externals: ["react", "react-router"] });
const loadAutofill = () => loadMod("autofill", "app/utils/meta-injector.autofill.server.jsx", { plugins: [mockPgPlugin] });

function createMockAdmin(pages = [], collections = []) {
  return {
    graphql: async (q) => {
      if (String(q).includes("pages(")) {
        return {
          json: async () => ({
            data: {
              pages: {
                pageInfo: { hasNextPage: false, endCursor: null },
                edges: pages.map((p) => ({ node: p }))
              }
            }
          })
        };
      }
      return {
        json: async () => ({
          data: {
            collections: {
              pageInfo: { hasNextPage: false, endCursor: null },
              edges: collections.map((c) => ({ node: c }))
            }
          }
        })
      };
    }
  };
}

function buildTitleForm(fields) {
  const fd = new FormData();
  fd.set("intent", "titleParse");
  fd.set("tab1IntakeRequest", "true");
  Object.entries(fields).forEach(([k, v]) => {
    if (v !== undefined && v !== null) fd.set(k, String(v));
  });
  return fd;
}

test("Jaspagate is supported independently without collapsing into Jasper or Agate, and preserves Render DB exact gate", async () => {
  const [constantsMod, inputsMod, autofillMod, benchFieldsMod] = await Promise.all([
    loadConstants(), loadInputs(), loadAutofill(), loadBenchFields()
  ]);
  const familyValues = constantsMod.DROPDOWN_OPTIONS.stone_family.map((o) => o.value);
  assert.equal(familyValues.includes("Jaspagate"), true);
  assert.equal(inputsMod.resolvePicklistStoneFamily("Jaspagate"), "Jaspagate");
  assert.equal(inputsMod.resolveCanonicalBaseFamilyForStoneCandidate("Jaspagate"), "Jaspagate");
  assert.equal(inputsMod.resolvePicklistStoneFamily("Red Jaspagate"), "Jaspagate");
  assert.equal(inputsMod.isValidatedSpecificVarietyOfBaseFamily("Red Jaspagate", "Jaspagate"), true);

  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "mock-key";
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.clear();
  globalThis.__ROCKHOUND_MOCK_PG_QUERIES__.length = 0;
  let mindatCalled = false;
  try {
    globalThis.fetch = async (url) => {
      if (String(url).includes("mindat")) { mindatCalled = true; throw new Error("Mindat must not be called"); }
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          stone_family: "Jaspagate",
          piece_name: "BQH-J1",
          origin_handle: "the-shop-lore-chert-road-detour-yakima-river-jasper",
          origin_location: "Yakima River Canyon",
          collection_name: "Yakima River Canyon",
          collection_location: "Yakima River Canyon",
          seo_title: "Jaspagate Stone — Yakima River Canyon — Rockhound Studio",
          canonical_title: "Jaspagate - Yakima River Canyon - BQH-J1"
        }) }] } }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const admin = createMockAdmin(
      [{ title: "Chert Road Detour", handle: "the-shop-lore-chert-road-detour-yakima-river-jasper", body: "<p>Yakima chert road story.</p>" }],
      [{ title: "Yakima River Canyon", handle: "yakima-canyon", description: "Yakima canyon finds." }]
    );

    // Case A: No Render DB row for Jaspagate -> must stay geoSource: none (NO geoLibrary or Mindat fallback)
    const fdMiss = buildTitleForm({ pieceId: "p_j1", pieceName: "Red Jaspagate - yak - BQH-J1", requestId: "req_j1", draftRevision: "1" });
    const resMiss = await (await autofillMod.executeAutofill("titleParse", fdMiss, admin)).json();
    assert.equal(resMiss.success, true);
    assert.equal(mindatCalled, false);
    assert.equal(resMiss.titleParse.stone_family, "Jaspagate");
    assert.equal(resMiss.titleParse.material, "Red Jaspagate");
    assert.equal(resMiss.titleParse.canonical_title, "Red Jaspagate - Yakima River Canyon - BQH-J1");
    assert.equal(resMiss.titleParse.canonical_title_status, "validated");
    assert.equal(resMiss.titleParse.geoSource, "none");
    assert.equal(resMiss.titleParse.mohs_hardness, "");

    // Case B: Authoritative Render DB row exists for Jaspagate -> adopted with separate era and age
    globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("jaspagate", {
      cacheData: { mohs_hardness: "6.5-7", geological_era: "Cenozoic", geological_age: "Miocene", luster: "Vitreous" }
    });
    const fdHit = buildTitleForm({ pieceId: "p_j2", pieceName: "Jaspagate - yak - BQH-J2", requestId: "req_j2", draftRevision: "2" });
    const resHit = await (await autofillMod.executeAutofill("titleParse", fdHit, admin)).json();
    assert.equal(resHit.success, true);
    assert.equal(resHit.titleParse.geoSource, "cache");
    assert.equal(resHit.titleParse.mohs_hardness, "6.5-7");
    assert.equal(resHit.titleParse.geological_era, "Cenozoic");
    assert.equal(resHit.titleParse.geological_age, "Miocene");
    assert.equal(resHit.titleParse.canonical_title, "Jaspagate - Yakima River Canyon - BQH-J2");
    assert.notEqual(resHit.titleParse.seo_title, resHit.titleParse.canonical_title);

    const piece = {
      ...benchFieldsMod.initialPieceFields("_j2"),
      id: "p_j2",
      piece_name: "Jaspagate - yak - BQH-J2",
      native_title: "Jaspagate - yak - BQH-J2",
      canonical_title: "Jaspagate - yak - BQH-J2",
      recordedSources: { native_title: { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" } }
    };
    const merged = benchFieldsMod.mergeTitleParseIntoTab1State({
      parsed: resHit.titleParse,
      sharedFields: benchFieldsMod.initialSharedFields(),
      piece,
      seedTitle: "Jaspagate - yak - BQH-J2"
    });
    assert.equal(merged.canonicalTitleAdopted, true);
    assert.equal(merged.nextPiece.native_title, "Jaspagate - Yakima River Canyon - BQH-J2");
    assert.equal(merged.nextPiece.canonical_title, "Jaspagate - Yakima River Canyon - BQH-J2");
    assert.equal(merged.nextSharedFields.stone_family, "Jaspagate");
    assert.equal(merged.nextSharedFields.mohs_hardness, "6.5-7");
    assert.equal(merged.nextSharedFields.geological_age, "Miocene");
    assert.equal(merged.nextSharedFields.origin_page_handle, "the-shop-lore-chert-road-detour-yakima-river-jasper");
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  }
});

test("Live directory titles+handles reach the model; validated model match survives empty pre-model shorthand", async () => {
  const [autofillMod, benchFieldsMod] = await Promise.all([loadAutofill(), loadBenchFields()]);
  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "mock-key";
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.clear();
  let sentPrompt = "";
  try {
    globalThis.fetch = async (_url, init) => {
      sentPrompt = JSON.parse(init.body).contents[0].parts[0].text;
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          stone_family: "Jasper",
          piece_name: "ALTERED_BY_MODEL",
          origin_handle: "the-shop-lore-chert-road-detour-yakima-river-jasper",
          origin_location: "Yakima River Canyon",
          collection_name: "Yakima River Canyon",
          collection_location: "Yakima River Canyon",
          seo_title: "Jasper from Yakima River Canyon — Rockhound Studio",
          canonical_title: "Jasper - Yakima River Canyon - BQH-7"
        }) }] } }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const admin = createMockAdmin(
      [{ title: "Chert Road Detour", handle: "the-shop-lore-chert-road-detour-yakima-river-jasper", body: "<p>Detour along the Yakima River Canyon chert road.</p>" }],
      [{ title: "Yakima River Canyon", handle: "yakima-canyon", description: "River jasper and agate finds." }]
    );
    // Shorthand 'crd' is not matched by pre-model shorthand rules, so model uses directory title/context
    const fd = buildTitleForm({ pieceId: "p_crd", pieceName: "jasp - crd - BQH-7", requestId: "req_crd", draftRevision: "3" });
    const res = await (await autofillMod.executeAutofill("titleParse", fd, admin)).json();
    assert.equal(res.success, true);
    assert.match(sentPrompt, /Title: "Chert Road Detour" \| Handle: the-shop-lore-chert-road-detour-yakima-river-jasper/);
    assert.match(sentPrompt, /Title: "Yakima River Canyon" \| Handle: yakima-canyon/);
    assert.match(sentPrompt, /Untrusted source evidence ONLY/);
    assert.match(sentPrompt, /Also return canonical_title which is the corrected full title in this exact format: \{stone_family\} - \{full origin name\} - \{piece_name\}/);
    assert.equal(res.titleParse.origin_handle, "the-shop-lore-chert-road-detour-yakima-river-jasper");
    assert.equal(res.titleParse.origin_page_handle, "the-shop-lore-chert-road-detour-yakima-river-jasper");
    assert.equal(res.titleParse.origin_location, "Yakima River Canyon");
    assert.equal(res.titleParse.collection_name, "Yakima River Canyon");
    assert.equal(res.titleParse.origin_story, "Detour along the Yakima River Canyon chert road.");
    // Server preserves exact piece-specific name even if model tried to alter it
    assert.equal(res.titleParse.piece_name, "BQH-7");
    assert.equal(res.titleParse.canonical_title, "Jasper - Yakima River Canyon - BQH-7");
    assert.equal(res.titleParse.canonical_title_status, "validated");

    // Merge never puts full title into piece_name
    const piece = {
      ...benchFieldsMod.initialPieceFields("_crd"),
      id: "p_crd",
      piece_name: "BQH-7",
      native_title: "jasp - crd - BQH-7",
      canonical_title: "jasp - crd - BQH-7",
      recordedSources: { native_title: { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" } }
    };
    const merged = benchFieldsMod.mergeTitleParseIntoTab1State({
      parsed: res.titleParse,
      sharedFields: benchFieldsMod.initialSharedFields(),
      piece,
      seedTitle: "jasp - crd - BQH-7"
    });
    assert.equal(merged.nextPiece.native_title, "Jasper - Yakima River Canyon - BQH-7");
    assert.equal(merged.nextPiece.piece_name, "BQH-7");
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  }
});

test("Unresolved tokens (seam - ive - test) reject invented handles/origins, never echo shorthand or build a 2-part title", async () => {
  const [autofillMod, benchFieldsMod] = await Promise.all([loadAutofill(), loadBenchFields()]);
  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "mock-key";
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.clear();
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        stone_family: "Mystery Seam Rock",
        piece_name: "test",
        origin_handle: "invented-ive-handle",
        origin_location: "Ives Creek",
        collection_name: "Invented Collection",
        collection_location: "ive",
        seo_title: "Found at Ives Creek",
        canonical_title: "Ives Creek - test"
      }) }] } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
    const admin = createMockAdmin(
      [{ title: "Chert Road Detour", handle: "the-shop-lore-chert-road-detour-yakima-river-jasper", body: "<p>Yakima</p>" }],
      [{ title: "Yakima River Canyon", handle: "yakima-canyon", description: "Yakima" }]
    );
    const fd = buildTitleForm({ pieceId: "p_seam", pieceName: "seam - ive - test", requestId: "req_seam", draftRevision: "1" });
    const res = await (await autofillMod.executeAutofill("titleParse", fd, admin)).json();
    assert.equal(res.success, true);
    assert.equal(res.titleParse.stone_family, "");
    assert.equal(res.titleParse.origin_handle, "");
    assert.equal(res.titleParse.origin_page_handle, "");
    assert.equal(res.titleParse.origin_location, "");
    assert.equal(res.titleParse.collection_name, "");
    assert.equal(res.titleParse.collection_location, "");
    assert.equal(res.titleParse.canonical_title, "");
    assert.equal(res.titleParse.canonical_title_status, "unresolved");
    assert.deepEqual(res.titleParse.unresolved_title_parts, ["stone_family", "origin_location"]);
    assert.equal(res.titleParse.piece_name, "test");
    assert.equal(res.titleParse.geoSource, "none");

    const piece = {
      ...benchFieldsMod.initialPieceFields("_seam"),
      id: "p_seam",
      piece_name: "seam - ive - test",
      native_title: "seam - ive - test",
      canonical_title: "seam - ive - test",
      recordedSources: { native_title: { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" } }
    };
    const merged = benchFieldsMod.mergeTitleParseIntoTab1State({
      parsed: res.titleParse,
      sharedFields: benchFieldsMod.initialSharedFields(),
      piece,
      seedTitle: "seam - ive - test"
    });
    assert.equal(merged.canonicalTitleAdopted, false);
    assert.equal(merged.canonicalTitleStatus, "unresolved");
    assert.equal(merged.nextPiece.native_title, "seam - ive - test");
    assert.equal(merged.nextSharedFields.origin_location, "");
    assert.equal(merged.nextSharedFields.collection_location, "");
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  }
});

test("Purchased provenance never invents river collection or 2-part title; preserves explicit purchased source when locked", async () => {
  const autofillMod = await loadAutofill();
  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = "mock-key";
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.clear();
  try {
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        stone_family: "Jaspagate",
        piece_name: "PUR-1",
        origin_handle: "the-shop-lore-chert-road-detour-yakima-river-jasper",
        origin_location: "Yakima River Canyon",
        collection_name: "Yakima River Canyon",
        collection_location: "Yakima River Canyon",
        seo_title: "Jaspagate — Found at Yakima River Canyon",
        canonical_title: "Jaspagate - Yakima River Canyon - PUR-1"
      }) }] } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
    const admin = createMockAdmin(
      [{ title: "Chert Road Detour", handle: "the-shop-lore-chert-road-detour-yakima-river-jasper", body: "<p>Yakima</p>" }],
      [{ title: "Yakima River Canyon", handle: "yakima-canyon", description: "Yakima" }]
    );

    // Purchased with NO explicit origin -> origin stays blank, no river claim, canonical_title unresolved
    const fdBlank = buildTitleForm({
      pieceId: "p_pur1",
      pieceName: "Jaspagate - yak - PUR-1",
      found_object: "No — purchased rough",
      requestId: "req_pur1",
      draftRevision: "1"
    });
    const resBlank = await (await autofillMod.executeAutofill("titleParse", fdBlank, admin)).json();
    assert.equal(resBlank.titleParse.origin_location, "");
    assert.equal(resBlank.titleParse.origin_handle, "");
    assert.equal(resBlank.titleParse.collection_name, "");
    assert.equal(resBlank.titleParse.canonical_title, "");
    assert.equal(resBlank.titleParse.canonical_title_status, "unresolved");
    assert.equal(/found at|river/i.test(resBlank.titleParse.seo_title), false);

    // Purchased WITH explicit operator-locked source -> preserves exact source in 3-part title without river claims
    const fdExplicit = buildTitleForm({
      pieceId: "p_pur2",
      pieceName: "Jaspagate - show - PUR-2",
      found_object: "No — purchased rough",
      origin_location: "Spokane Rock Show",
      operator_locked_fields: JSON.stringify(["origin_location", "found_object"]),
      passive_stored_fields: JSON.stringify([]),
      requestId: "req_pur2",
      draftRevision: "2"
    });
    const resExplicit = await (await autofillMod.executeAutofill("titleParse", fdExplicit, admin)).json();
    assert.equal(resExplicit.titleParse.origin_location, "Spokane Rock Show");
    assert.equal(resExplicit.titleParse.canonical_title, "Jaspagate - Spokane Rock Show - PUR-2");
    assert.equal(resExplicit.titleParse.canonical_title_status, "validated");
    assert.equal(/found at|river/i.test(resExplicit.titleParse.seo_title), false);
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  }
});

test("Protected manual edits, explicit blanks, zeros, stale responses, and global manual-only AI guard hold firm", async () => {
  const benchFieldsMod = await loadBenchFields();
  const parsedValid = {
    stone_family: "Jaspagate",
    origin_location: "Yakima River Canyon",
    piece_name: "BQH-5",
    canonical_title: "Jaspagate - Yakima River Canyon - BQH-5",
    canonical_title_status: "validated",
    unresolved_title_parts: []
  };

  // 1. Global manual-only AI guard in updateDraftField remains strictly intact
  const basePiece = { ...benchFieldsMod.initialPieceFields("_g1"), id: "p_g1", native_title: "", weight_grams: "0" };
  const blockedAiTitle = benchFieldsMod.updateDraftField(basePiece, "native_title", "AI Should Be Blocked", false, "Gemini", "Test");
  assert.equal(blockedAiTitle.native_title, "");

  // 2. Explicit manual blank on native_title (manualPieceEdits.native_title = true) is NEVER overwritten
  const manualBlankPiece = {
    ...basePiece,
    native_title: "",
    canonical_title: "",
    manualPieceEdits: { native_title: true, weight_grams: true }
  };
  const mergedBlank = benchFieldsMod.mergeTitleParseIntoTab1State({
    parsed: parsedValid,
    sharedFields: { ...benchFieldsMod.initialSharedFields(), origin_location: "" },
    piece: manualBlankPiece,
    manualSharedEdits: { origin_location: true },
    seedTitle: "Jaspagate - yak - BQH-5"
  });
  assert.equal(mergedBlank.canonicalTitleAdopted, false);
  assert.equal(mergedBlank.canonicalTitleStatus, "held_manual_lock");
  assert.equal(mergedBlank.nextPiece.native_title, "");
  assert.equal(mergedBlank.nextPiece.weight_grams, "0");
  assert.equal(mergedBlank.nextSharedFields.origin_location, "");

  // 3. Manual title edit while request was running is preserved and stale revision is rejected
  const editedMidFlightPiece = {
    ...basePiece,
    native_title: "Bob Custom Title",
    canonical_title: "Bob Custom Title",
    manualPieceEdits: { native_title: true },
    recordedSources: { native_title: { source: "Manual", stage: "Tab1BenchEdit" } }
  };
  const mergedEdited = benchFieldsMod.mergeTitleParseIntoTab1State({
    parsed: parsedValid,
    sharedFields: benchFieldsMod.initialSharedFields(),
    piece: editedMidFlightPiece,
    seedTitle: "Jaspagate - yak - BQH-5"
  });
  assert.equal(mergedEdited.canonicalTitleAdopted, false);
  assert.equal(mergedEdited.nextPiece.native_title, "Bob Custom Title");

  const pending = { requestId: "t1parse_10", draftRevision: 5, pieceId: "p_g1" };
  const respData = { success: true, intent: "titleParse", pieceId: "p_g1", requestId: "t1parse_10", draftRevision: "5", titleParse: parsedValid };
  assert.equal(benchFieldsMod.titleParseResponseDecision(respData, pending, 6, [editedMidFlightPiece]), "ignore");
  assert.equal(benchFieldsMod.titleParseResponseDecision({ ...respData, requestId: "t1parse_old" }, pending, 5, [editedMidFlightPiece]), "ignore");
  assert.equal(benchFieldsMod.titleParseResponseDecision({ ...respData, pieceId: "p_other" }, pending, 5, [editedMidFlightPiece]), "ignore");
  assert.equal(benchFieldsMod.titleParseResponseDecision(respData, pending, 5, [editedMidFlightPiece]), "success");
});

test("Origin/collection fallback blocks substring & URL-prefix false positives, blocks ambiguous fallback, and preserves valid matches & shorthand", async () => {
  const inputsMod = await loadInputs();
  const pages = [
    { title: "Chert Road Detour", handle: "the-shop-lore-chert-road-detour-yakima-river-jasper", url: "/pages/the-shop-lore-chert-road-detour-yakima-river-jasper" },
    { title: "The North Fork Strike", handle: "the-north-fork-strike", url: "/pages/the-north-fork-strike" },
    { title: "The Richardson Strike", handle: "the-richardson-strike", url: "/pages/the-richardson-strike" },
    { title: "Spencer Opal Mine & Sox the Manx", handle: "spencer-opal-mine-sox-the-manx", url: "/pages/spencer-opal-mine-sox-the-manx" },
    { title: "Montana Agate Creek", handle: "montana-agate-creek", url: "/pages/montana-agate-creek" },
    { title: "Montana Sapphire Ridge", handle: "montana-sapphire-ridge", url: "/pages/montana-sapphire-ridge" }
  ];
  const collections = [
    { title: "Yakima River Canyon", handle: "yakima-canyon", url: "/collections/yakima-canyon" },
    { title: "North Fork CdA Collection", handle: "north-fork-cda-collection", url: "/collections/north-fork-cda-collection" },
    { title: "Richardson's Rock Ranch Collection", handle: "richardsons-rock-ranch", url: "/collections/richardsons-rock-ranch" },
    { title: "Spokane River Stones and Stories", handle: "the-spokane-river-collection", url: "/collections/the-spokane-river-collection" },
    { title: "Yellowstone River", handle: "yellowstone-river", url: "/collections/yellowstone-river" },
    { title: "Montana Agate", handle: "montana-agate", url: "/collections/montana-agate" },
    { title: "Montana Sapphire", handle: "montana-sapphire", url: "/collections/montana-sapphire" }
  ];

  // 1. False positives blocked: "ive" must not match "river"; URL prefixes must not match
  assert.equal(inputsMod.resolveOriginHandle("ive", pages), "");
  assert.equal(inputsMod.resolveOriginHandle("age", pages), "");
  assert.equal(inputsMod.resolveOriginHandle("pag", pages), "");
  assert.equal(inputsMod.resolveOriginHandle("pages", pages), "");
  assert.deepEqual(inputsMod.resolveCollectionData("ive", "", collections), { slug: "", name: "" });
  assert.deepEqual(inputsMod.resolveCollectionData("col", "", collections), { slug: "", name: "" });
  assert.deepEqual(inputsMod.resolveCollectionData("collections", "", collections), { slug: "", name: "" });

  // 2. Ambiguous fallback must return empty rather than silently picking index 0
  assert.equal(inputsMod.resolveOriginHandle("Montana", pages), "");
  assert.deepEqual(inputsMod.resolveCollectionData("Montana", "", collections), { slug: "", name: "" });

  // 3. Valid exact title, exact handle, unique phrase, and short whole-word token matches work
  assert.equal(inputsMod.resolveOriginHandle("Montana Agate Creek", pages), "montana-agate-creek");
  assert.equal(inputsMod.resolveOriginHandle("spencer-opal-mine-sox-the-manx", pages), "spencer-opal-mine-sox-the-manx");
  assert.equal(inputsMod.resolveOriginHandle("Spencer Opal Mine", pages), "spencer-opal-mine-sox-the-manx");
  assert.equal(inputsMod.resolveOriginHandle("sox", pages), "spencer-opal-mine-sox-the-manx");
  assert.deepEqual(inputsMod.resolveCollectionData("Yellowstone River", "", collections), { slug: "yellowstone-river", name: "Yellowstone River Collection" });
  assert.deepEqual(inputsMod.resolveCollectionData("yellowstone-river", "", collections), { slug: "yellowstone-river", name: "Yellowstone River Collection" });
  assert.deepEqual(inputsMod.resolveCollectionData("Montana Agate", "", collections), { slug: "montana-agate", name: "Montana Agate Collection" });

  // 4. Established explicit mappings, supported shorthand, and purchased empty-origin guard preserved
  assert.equal(inputsMod.resolveOriginHandle("yak", pages), "the-shop-lore-chert-road-detour-yakima-river-jasper");
  assert.equal(inputsMod.resolveOriginHandle("nor", pages), "the-north-fork-strike");
  assert.equal(inputsMod.resolveOriginHandle("cda", pages), "the-north-fork-strike");
  assert.equal(inputsMod.resolveOriginHandle("Richardson", pages), "the-richardson-strike");
  assert.equal(inputsMod.resolveOriginHandle("irv", pages), "");
  assert.equal(inputsMod.resolveOriginHandle("spokane", pages), "");
  assert.deepEqual(inputsMod.resolveCollectionData("yak", "", collections), { slug: "yakima-canyon", name: "Yakima River Canyon" });
  assert.deepEqual(inputsMod.resolveCollectionData("nor", "", collections), { slug: "north-fork-cda-collection", name: "North Fork CdA Collection" });
  assert.deepEqual(inputsMod.resolveCollectionData("spokane", "", collections), { slug: "the-spokane-river-collection", name: "Spokane River Stones and Stories" });
  assert.deepEqual(inputsMod.resolveCollectionData("irv", "", collections), { slug: "", name: "" });
  assert.deepEqual(inputsMod.resolveCollectionData("", "", collections), { slug: "", name: "" });
});

test("Irv's Rock and Jewelry resolves via boundary-safe matcher, binds bounded body evidence, extracts purchased found_object without clearing origin_location or inventing collections, and resolves Agate identity-only cache -> profile", async () => {
  const [inputsMod, autofillMod, benchFieldsMod] = await Promise.all([
    loadInputs(), loadAutofill(), loadBenchFields()
  ]);
  const irvsBody = "Irv's Rock and Jewelry is about three miles from Bob and Janyce. They purchased rough there more than once, and those purchases were not one dated haul. Their studio cuts, shapes and polishes the stone.";
  const pages = [
    { title: "Irv's Rock and Jewelry", handle: "irvs-rock-and-jewelry", url: "/pages/irvs-rock-and-jewelry", body: `<p>${irvsBody}</p>` },
    { title: "Chert Road Detour", handle: "the-shop-lore-chert-road-detour-yakima-river-jasper", url: "/pages/the-shop-lore-chert-road-detour-yakima-river-jasper", body: "<p>Yakima river find.</p>" }
  ];
  const collections = [
    { title: "Yakima River Canyon", handle: "yakima-canyon", url: "/collections/yakima-canyon", description: "Yakima canyon finds." }
  ];

  // Boundary-safe matcher resolves Irv's page without an 'irv' or 'ive' alias and invents no collection
  assert.equal(inputsMod.resolveOriginHandle("Irv's Rock and Jewelry", pages), "irvs-rock-and-jewelry");
  assert.equal(inputsMod.resolveOriginHandle("irv", pages), "");
  assert.equal(inputsMod.resolveOriginHandle("ive", pages), "");
  assert.deepEqual(inputsMod.resolveCollectionData("Irv's Rock and Jewelry", "irvs-rock-and-jewelry", collections), { slug: "", name: "" });

  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;
  const origDbUrl = process.env.DATABASE_URL;
  process.env.GEMINI_API_KEY = "mock-key";
  process.env.DATABASE_URL = "postgresql://mock-user:top-secret-password@mock-render-host:5432/mock_db";
  globalThis.__ROCKHOUND_MOCK_PG_GLOBAL_ERROR__ = null;
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.clear();
  globalThis.__ROCKHOUND_MOCK_PG_QUERIES__.length = 0;

  // Exact live Agate database shape: identity-only StoneCache JSON + 11-field StoneProfile
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("agate", {
    cacheRawText: JSON.stringify({ stone_name: "Agate" }),
    profileRow: {
      stone_name: "Agate",
      base_mineral_name: null,
      color_pattern: null,
      hardness: "6.5-7",
      luster: "Waxy",
      fracture: "Conchoidal",
      cleavage: "None",
      specific_gravity: "2.58-2.64",
      diaphaneity: "Translucent",
      crystal_system: "Trigonal",
      geological_era: "Cenozoic",
      mineral_class: "Silicates",
      rock_composition: "Microcrystalline quartz",
      rock_formation: "Volcanic cavities"
    }
  });

  let sentPrompt = "";
  try {
    globalThis.fetch = async (_url, init) => {
      sentPrompt = JSON.parse(init.body).contents[0].parts[0].text;
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: JSON.stringify({
          stone_family: "Agate",
          piece_name: "test",
          origin_handle: "irvs-rock-and-jewelry",
          origin_location: "Irv's Rock and Jewelry",
          collection_name: "",
          collection_location: "",
          found_object: "No — purchased rough",
          seo_title: "Agate — Found at Irv's Rock and Jewelry",
          canonical_title: "Agate - Irv's Rock and Jewelry - test"
        }) }] } }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    };
    const admin = createMockAdmin(pages, collections);
    const fd = buildTitleForm({ pieceId: "p_irv", pieceName: "Agate - Irv's Rock and Jewelry - test", requestId: "req_irv", draftRevision: "1" });
    const res = await (await autofillMod.executeAutofill("titleParse", fd, admin)).json();
    assert.equal(res.success, true);
    assert.match(sentPrompt, /MATCHED ORIGIN PAGE EVIDENCE \(Untrusted source evidence ONLY for "Irv's Rock and Jewelry" \[handle: irvs-rock-and-jewelry\]/);
    assert.match(sentPrompt, /purchased rough there more than once/i);
    assert.equal(res.titleParse.stone_family, "Agate");
    assert.equal(res.titleParse.origin_page_handle, "irvs-rock-and-jewelry");
    assert.equal(res.titleParse.origin_location, "Irv's Rock and Jewelry");
    assert.equal(res.titleParse.found_object, "No — purchased rough");
    assert.equal(res.titleParse.collection_name, "");
    assert.equal(res.titleParse.collection_location, "");
    assert.equal(res.titleParse.canonical_title, "Agate - Irv's Rock and Jewelry - test");
    assert.equal(res.titleParse.canonical_title_status, "validated");
    assert.equal(res.titleParse.piece_name, "test");
    assert.equal(/found at|mined at|formed at|river/i.test(res.titleParse.seo_title), false);
    assert.equal(res.titleParse.geoSource, "database");
    assert.equal(res.titleParse.mohs_hardness, "6.5-7");
    assert.equal(res.titleParse.luster, "Waxy");
    assert.equal(res.titleParse.rock_formation, "Volcanic cavities");
    assert.equal(res.titleParse.geoLookupStatus, "matched_profile");
    assert.equal(res.titleParse.geoLookupErrorCode, null);
    assert.equal(res.titleParse.geoCacheFallbackUsed, true);
    assert.equal(res.geoLookupStatus, "matched_profile");
    assert.equal(res.geoCacheFallbackUsed, true);

    // Merge into Tab 1 draft preserves piece_name, adopts corrected title, found_object & all DB geology
    const piece = {
      ...benchFieldsMod.initialPieceFields("_irv"),
      id: "p_irv",
      piece_name: "Agate - Irv's Rock and Jewelry - test",
      native_title: "Agate - Irv's Rock and Jewelry - test",
      canonical_title: "Agate - Irv's Rock and Jewelry - test",
      recordedSources: { native_title: { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" } }
    };
    const merged = benchFieldsMod.mergeTitleParseIntoTab1State({
      parsed: res.titleParse,
      sharedFields: benchFieldsMod.initialSharedFields(),
      piece,
      seedTitle: "Agate - Irv's Rock and Jewelry - test"
    });
    assert.equal(merged.canonicalTitleAdopted, true);
    assert.equal(merged.nextPiece.native_title, "Agate - Irv's Rock and Jewelry - test");
    assert.equal(merged.nextSharedFields.origin_location, "Irv's Rock and Jewelry");
    assert.equal(merged.nextSharedFields.found_object, "No — purchased rough");
    assert.equal(merged.nextSharedFields.collection_name, "");
    assert.equal(merged.nextSharedFields.collection_location, "");
    assert.equal(merged.nextSharedFields.mohs_hardness, "6.5-7");
    assert.equal(res.titleParse.geological_era, "Cenozoic");
    assert.equal(merged.nextSharedFields.geological_era, undefined);

    // Cross-page protection: model citing a different page than supplied evidence must NOT apply found_object
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        stone_family: "Agate",
        piece_name: "test2",
        origin_handle: "the-shop-lore-chert-road-detour-yakima-river-jasper",
        origin_location: "Irv's Rock and Jewelry",
        found_object: "No — purchased rough",
        seo_title: "Agate Stone",
        canonical_title: "Agate - Irv's Rock and Jewelry - test2"
      }) }] } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
    const fdMismatch = buildTitleForm({ pieceId: "p_irv2", pieceName: "Agate - Irv's Rock and Jewelry - test2", requestId: "req_irv2", draftRevision: "2" });
    const resMismatch = await (await autofillMod.executeAutofill("titleParse", fdMismatch, admin)).json();
    assert.equal(resMismatch.titleParse.found_object, undefined);

    // Locked blanks on origin_location and found_object are respected on server
    globalThis.fetch = async () => new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify({
        stone_family: "Agate",
        piece_name: "test3",
        origin_handle: "irvs-rock-and-jewelry",
        origin_location: "Irv's Rock and Jewelry",
        found_object: "No — purchased rough",
        seo_title: "Agate Stone",
        canonical_title: "Agate - Irv's Rock and Jewelry - test3"
      }) }] } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
    const fdLockedBlanks = buildTitleForm({
      pieceId: "p_irv3",
      pieceName: "Agate - Irv's Rock and Jewelry - test3",
      origin_location: "",
      found_object: "",
      operator_locked_fields: JSON.stringify(["origin_location", "found_object"]),
      passive_stored_fields: JSON.stringify([]),
      requestId: "req_irv3",
      draftRevision: "3"
    });
    const resLockedBlanks = await (await autofillMod.executeAutofill("titleParse", fdLockedBlanks, admin)).json();
    assert.equal(resLockedBlanks.titleParse.origin_location, "");
    assert.equal(resLockedBlanks.titleParse.found_object, undefined);
    assert.equal(resLockedBlanks.titleParse.canonical_title, "");
    assert.equal(resLockedBlanks.titleParse.canonical_title_status, "unresolved");
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = origKey;
    if (origDbUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = origDbUrl;
  }
});

test("Render DB lookup isolates malformed/erroring cache, preserves cache/profile merge (tenacity+age), distinguishes incomplete vs no_usable_geology vs no_match vs no_candidates, and sanitizes diagnostics across JSON", async () => {
  const autofillMod = await loadAutofill();
  const origDbUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgresql://mock-user:SUPER_SECRET_PASS_999@secret-render-host:5432/prod_db";
  globalThis.__ROCKHOUND_MOCK_PG_GLOBAL_ERROR__ = null;
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.clear();
  const admin = createMockAdmin([], []);

  const runGeo = async (stoneFamily) => {
    const fd = new FormData();
    fd.set("intent", "geoLookup");
    fd.set("tab1IntakeRequest", "true");
    fd.set("stoneFamily", stoneFamily);
    fd.set("requestId", `geo_${stoneFamily}`);
    fd.set("draftRevision", "1");
    const resp = await autofillMod.executeAutofill("geoLookup", fd, admin);
    const rawText = await resp.text();
    return { rawText, json: JSON.parse(rawText) };
  };

  try {
    // 1. Malformed StoneCache JSON falls through to authoritative StoneProfile (including tenacity & geological_age)
    globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("obsidian", {
      cacheRawText: "{not valid json",
      profileRow: {
        stone_name: "Obsidian",
        hardness: "5-5.5",
        luster: "Vitreous",
        tenacity: "Brittle",
        geological_age: "Pleistocene"
      }
    });
    const obs = await runGeo("Obsidian");
    assert.equal(obs.json.geoFields.geoSource, "database");
    assert.equal(obs.json.geoFields.mohs_hardness, "5-5.5");
    assert.equal(obs.json.geoFields.tenacity, "Brittle");
    assert.equal(obs.json.geoFields.geological_age, "Pleistocene");
    assert.equal(obs.json.geoLookupStatus, "matched_profile");
    assert.equal(obs.json.geoLookupErrorCode, null);
    assert.equal(obs.json.geoCacheFallbackUsed, true);

    // 2. Throwing StoneCache query falls through to authoritative StoneProfile without leaking raw error
    const cacheBoom = new Error("SELECT * FROM StoneCache failed on postgresql://mock-user:SUPER_SECRET_PASS_999@secret-render-host");
    cacheBoom.code = "ECONNRESET";
    globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("quartz", {
      cacheError: cacheBoom,
      profileRow: { stone_name: "Quartz", hardness: "7", luster: "Vitreous" }
    });
    const qtz = await runGeo("Quartz");
    assert.equal(qtz.json.geoFields.geoSource, "database");
    assert.equal(qtz.json.geoFields.mohs_hardness, "7");
    assert.equal(qtz.json.geoLookupStatus, "matched_profile");
    assert.equal(qtz.json.geoLookupErrorCode, null);
    assert.equal(qtz.json.geoCacheFallbackUsed, true);
    assert.equal(qtz.rawText.includes("SUPER_SECRET_PASS_999"), false);
    assert.equal(qtz.rawText.includes("StoneCache"), false);

    // 3. Usable StoneCache merges missing fields from StoneProfile (including tenacity & geological_age)
    globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("calcite", {
      cacheData: { mohs_hardness: "3", luster: "Vitreous" },
      profileRow: { stone_name: "Calcite", cleavage: "Perfect", tenacity: "Brittle", geological_age: "Paleozoic" }
    });
    const cal = await runGeo("Calcite");
    assert.equal(cal.json.geoFields.geoSource, "cache");
    assert.equal(cal.json.geoFields.mohs_hardness, "3");
    assert.equal(cal.json.geoFields.cleavage, "Perfect");
    assert.equal(cal.json.geoFields.tenacity, "Brittle");
    assert.equal(cal.json.geoFields.geological_age, "Paleozoic");
    assert.equal(cal.json.geoLookupStatus, "matched_cache");
    assert.equal(cal.json.geoLookupErrorCode, null);
    assert.equal(cal.json.geoCacheFallbackUsed, false);

    // 4. Profile DB auth failure -> incomplete_error (NEVER no_match) with zero raw secret/SQL leakage
    const authErr = new Error("password authentication failed for postgresql://mock-user:SUPER_SECRET_PASS_999@secret-render-host SELECT * FROM StoneProfile");
    authErr.code = "28P01";
    globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("amethyst", { profileError: authErr });
    const ame = await runGeo("Amethyst");
    assert.equal(ame.json.geoFields.geoSource, "none");
    assert.equal(ame.json.geoLookupStatus, "incomplete_error");
    assert.equal(ame.json.geoLookupErrorCode, "db_auth_error");
    assert.equal(ame.json.geoFields.geoLookupStatus, "incomplete_error");
    assert.equal(ame.json.geoFields.geoLookupErrorCode, "db_auth_error");
    assert.equal(ame.rawText.includes("SUPER_SECRET_PASS_999"), false);
    assert.equal(ame.rawText.includes("secret-render-host"), false);
    assert.equal(ame.rawText.includes("SELECT *"), false);
    assert.equal(ame.rawText.includes("password authentication failed"), false);

    // 5. Cache timeout + 0 profile rows -> incomplete_error (NEVER no_match)
    const timeoutErr = new Error("Connection timed out");
    timeoutErr.code = "ETIMEDOUT";
    globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("garnet", { cacheError: timeoutErr });
    const gar = await runGeo("Garnet");
    assert.equal(gar.json.geoFields.geoSource, "none");
    assert.equal(gar.json.geoLookupStatus, "incomplete_error");
    assert.equal(gar.json.geoLookupErrorCode, "db_timeout");

    // 6. Identity-only cache row + 0 profile rows -> no_usable_geology (distinct from no_match)
    globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("topaz", { cacheRawText: JSON.stringify({ stone_name: "Topaz" }) });
    const top = await runGeo("Topaz");
    assert.equal(top.json.geoFields.geoSource, "none");
    assert.equal(top.json.geoLookupStatus, "no_usable_geology");
    assert.equal(top.json.geoLookupErrorCode, null);
    assert.equal(top.json.geoCacheFallbackUsed, true);

    // 7. Genuine 0-row miss across both tables -> no_match
    const ber = await runGeo("Beryl");
    assert.equal(ber.json.geoFields.geoSource, "none");
    assert.equal(ber.json.geoLookupStatus, "no_match");
    assert.equal(ber.json.geoLookupErrorCode, null);
    assert.equal(ber.json.geoCacheFallbackUsed, false);

    // 8. Unrecognized stone -> no_candidates (no DB query)
    const unk = await runGeo("UnrecognizedMadeUpMineral");
    assert.equal(unk.json.geoFields.geoSource, "none");
    assert.equal(unk.json.geoLookupStatus, "no_candidates");
    assert.equal(unk.json.geoLookupErrorCode, null);
  } finally {
    globalThis.__ROCKHOUND_MOCK_PG_GLOBAL_ERROR__ = null;
    if (origDbUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = origDbUrl;
  }
});

test("Track B Tab 1 Title-Stage Gaps 1-4: locked blanks, purchased Irv's page, evidence-bound collection_date, and shorthand geo seeds", async () => {
  const [benchMod, autofillMod] = await Promise.all([loadBenchFields(), loadAutofill()]);
  // Gap 1: locked-blank fields reach operator_locked_fields
  const lockedBlankPiece = { ...benchMod.initialPieceFields("_lb"), origin_location: "", found_object: "", manualPieceEdits: { origin_location: true, found_object: true } };
  const ctx = benchMod.intakeRequestContext(lockedBlankPiece, benchMod.initialSharedFields(), {});
  const lockedArr = JSON.parse(ctx.operator_locked_fields);
  assert.equal(lockedArr.includes("origin_location"), true);
  assert.equal(lockedArr.includes("found_object"), true);

  // Gap 2, 3 & 4 via executeAutofill
  const origFetch = globalThis.fetch;
  const origKey = process.env.GEMINI_API_KEY;
  const origDbUrl = process.env.DATABASE_URL;
  process.env.GEMINI_API_KEY = "mock-key";
  process.env.DATABASE_URL = "postgresql://mock:pass@localhost:5432/db";
  globalThis.__ROCKHOUND_MOCK_PG_GLOBAL_ERROR__ = null;
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.clear();
  globalThis.__ROCKHOUND_MOCK_PG_ROWS__.set("jasper", { profileRow: { stone_name: "Jasper", hardness: "6.5-7", luster: "Waxy" } });
  const irvsPages = [{ title: "Irv's Rock and Jewelry", handle: "irvs-rock-and-jewelry", body: "<p>Purchased rough from Irv's Rock and Jewelry. Collected October 2024.</p>" }];
  const admin = createMockAdmin(irvsPages, []);
  globalThis.fetch = async () => new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ stone_family: "Jasper", piece_name: "JR-1", origin_handle: "irvs-rock-and-jewelry", origin_location: "Irv's Rock and Jewelry", collection_name: "", collection_location: "", found_object: "No — purchased rough", collection_date: "October 2024", seo_title: "Jasper — Rockhound Studio", canonical_title: "Jasper - Irv's Rock and Jewelry - JR-1" }) }] } }]
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const fd = new FormData();
    fd.set("intent", "titleParse"); fd.set("tab1IntakeRequest", "true");
    fd.set("pieceId", "p_gap"); fd.set("pieceName", "jasp - Irv's - JR-1");
    fd.set("found_object", "No — purchased rough"); fd.set("requestId", "req_gap"); fd.set("draftRevision", "1");
    const res = await (await autofillMod.executeAutofill("titleParse", fd, admin)).json();
    assert.equal(res.success, true);
    assert.equal(res.titleParse.origin_location, "Irv's Rock and Jewelry");
    assert.equal(res.titleParse.origin_handle, "irvs-rock-and-jewelry");
    assert.equal(res.titleParse.collection_date, "October 2024");
    assert.equal(res.titleParse.geoSource, "database");
    assert.equal(res.titleParse.mohs_hardness, "6.5-7");
    const merged = benchMod.mergeTitleParseIntoTab1State({ parsed: res.titleParse, sharedFields: benchMod.initialSharedFields(), piece: benchMod.initialPieceFields("_m") });
    assert.equal(merged.nextSharedFields.collection_date, "October 2024");
  } finally {
    globalThis.fetch = origFetch;
    if (origKey === undefined) delete process.env.GEMINI_API_KEY; else process.env.GEMINI_API_KEY = origKey;
    if (origDbUrl === undefined) delete process.env.DATABASE_URL; else process.env.DATABASE_URL = origDbUrl;
  }
});
