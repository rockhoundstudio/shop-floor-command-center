// Tab 1 draft-only projection. Bench 2 owns definitions; this module owns no store writer.
import {
  ENGINE_ALLOWED_PROVENANCE_BARE_KEYS,
  BENCH_V2_DRAWER_GROUPS,
  BENCH_V2_FIELD_CONTRACTS,
  BENCH_V2_OPTIONS_BY_KEY,
  getFieldContractByDestination,
  isManualOnlyNoAiDestination
} from "./bench-v2.registry.jsx";

export const PER_PIECE_KEYS = new Set([
  "piece_name", "native_title", "native_description", "native_seo_title",
  "native_seo_description", "native_price", "dimensions_mm", "weight_grams",
  "whole_product_weight_grams", "chain_cord_length_in", "accessory_dimensions_mm",
  "fitting_opening_mm", "cut_and_shape", "stone_shape", "surface_finish", "color",
  "primary_color", "secondary_colors", "color_pattern", "generated_description", "seo_title",
  "mm-google-shopping.age_group", "mm-google-shopping.condition", "mm-google-shopping.gender"
]);
export const CONTEXT_KEYS = new Set(["primary_use", "origin_story", "origin_handle", "origin_page_handle", "honest_flaws_and_character"]);
export function fieldKey(contract) {
  return contract.namespace === "custom" ? contract.key : contract.destinationKey;
}
export function contractForKey(key) {
  const destination = key === "canonical_title" ? "native_title" : key;
  return getFieldContractByDestination(destination) ||
    (!destination.includes(".") ? getFieldContractByDestination(`custom.${destination}`) : null);
}
export function isDraftEditable(contract) {
  return Boolean(contract && contract.isWritableInBatch1 && contract.namespace !== "shopify" &&
    contract.owner !== "MEDIAIMAGE");
}
export const FIELD_GROUPS = Object.freeze(BENCH_V2_DRAWER_GROUPS.map(group => Object.freeze({
  ...group,
  fields: Object.freeze(group.fields.map(contract => Object.freeze({
    ...contract, key: fieldKey(contract), registryIdentity: contract.destinationKey
  })))
})));
export function initialSharedFields() {
  const fields = { primary_use: "", origin_story: "", honest_flaws_and_character: "" };
  BENCH_V2_FIELD_CONTRACTS.forEach(contract => {
    if (!PER_PIECE_KEYS.has(fieldKey(contract))) fields[fieldKey(contract)] = "";
  });
  return fields;
}
export function initialPieceFields(idSuffix = "") {
  const fields = {};
  BENCH_V2_FIELD_CONTRACTS.forEach(contract => {
    if (PER_PIECE_KEYS.has(fieldKey(contract))) fields[fieldKey(contract)] = "";
  });
  return {
    ...fields, id: `${Date.now()}${idSuffix}`, piece_name: "", canonical_title: "",
    photoFiles: [], photoPreviewUrls: [], photos: [], imageBase64: "", imageMimeType: "",
    stagedResourceUrls: [], stagedUploadIndex: 0, scanError: "", scanToken: "",
    isUploading: false, productId: null, status: "DRAFT", manualPieceEdits: {},
    recordedSources: {}, honest_flaws_and_character: "", descriptionSuggestion: "",
    debug_origin: ""
  };
}
export function hasDraftValue(value) {
  return value !== null && value !== undefined && String(value).trim() !== "";
}
export function draftValue(piece, shared, contract) {
  const key = fieldKey(contract);
  if (PER_PIECE_KEYS.has(key)) return piece?.[key] ?? "";
  return hasDraftValue(piece?.[key]) ? piece[key] : (shared?.[key] ?? "");
}
export function draftOptions(contract, currentValue = "") {
  const options = (BENCH_V2_OPTIONS_BY_KEY[contract.optionsKey] || []).map(option =>
    typeof option === "string" ? { label: option, value: option } : { ...option });
  const value = String(currentValue ?? "");
  if (value && !options.some(option => option.value === value)) options.unshift({ label: value, value });
  return [{ label: "Select...", value: "" }, ...options];
}
export function updateDraftField(piece, rawKey, value, manual = true, source = "Manual", stage = "Tab1Edit") {
  const key = rawKey === "canonical_title" ? "native_title" : rawKey;
  const contract = contractForKey(key);
  const transient = ["imageBase64", "imageMimeType", "scanError"].includes(key);
  if (!transient && !CONTEXT_KEYS.has(key) && !isDraftEditable(contract)) return piece;
  if (!manual && contract && isManualOnlyNoAiDestination(contract.destinationKey, contract)) return piece;
  const next = {
    ...piece, [key]: value,
    recordedSources: { ...(piece.recordedSources || {}), [key]: { source, stage } },
    manualPieceEdits: manual ? { ...(piece.manualPieceEdits || {}), [key]: true } : (piece.manualPieceEdits || {})
  };
  // canonical_title is only the legacy display alias of the SAME native title, not another destination.
  if (key === "native_title") next.canonical_title = value;
  return next;
}

// The shared producer applies the established title, story and studio-hardware rules.
// These remain per-piece REVIEW proposals, not verified facts, approval or store writes.
const SCAN_REVIEW_FIELDS = new Set([
  "custom.color", "custom.primary_color", "custom.secondary_colors", "custom.color_pattern",
  "custom.cut_and_shape", "custom.stone_shape", "custom.surface_finish",
  "custom.material", "custom.stone_family", "custom.origin_location",
  "custom.origin_page_handle", "custom.collection_name", "custom.collection_location",
  "custom.secondary_medium", "custom.jewelry_type", "custom.setting_ready",
  "custom.bail_included", "custom.chain_material", "custom.chain_link_type",
  "custom.jewelry_finding_type", "custom.wire_material", "custom.seo_title"
]);
function hasDatabaseGeology(data) {
  return data?.geoSource === "database" || data?.geoSource === "cache";
}
function responseValue(data, contract) {
  if (Object.prototype.hasOwnProperty.call(data, contract.destinationKey)) return data[contract.destinationKey];
  // Never resolve a variant or reference destination through an ambiguous bare alias.
  if (contract.namespace === "custom" || contract.namespace === "native") return data[contract.key];
  return undefined;
}
export function mergeDraftCandidates(previous, data, { stage = "titleParse", manualEdits = {}, perPiece = false, inheritedFields = {} } = {}) {
  const next = { ...previous };
  const sources = { ...(previous.recordedSources || {}) };
  const sourceUpdates = [];
  BENCH_V2_FIELD_CONTRACTS.forEach(contract => {
    const key = fieldKey(contract);
    const isScan = stage === "visionScan" || stage === "fullRescan";
    if (!isDraftEditable(contract)) return;
    // Scan results belong to their target piece, never to every row in the batch.
    if (isScan ? !perPiece : PER_PIECE_KEYS.has(key) !== perPiece) return;
    if (isManualOnlyNoAiDestination(contract.destinationKey, contract)) return;
    const isGeology = contract.drawerId.startsWith("geology_");
    if (isScan && !(SCAN_REVIEW_FIELDS.has(contract.destinationKey) || (isGeology && hasDatabaseGeology(data)))) return;
    if (stage === "geoLookup" && !isGeology) return;
    if (manualEdits[key] || manualEdits[contract.destinationKey] || hasDraftValue(previous[key]) || (isScan && hasDraftValue(inheritedFields[key]))) return;
    const value = responseValue(data || {}, contract);
    if (!hasDraftValue(value) || (typeof value === "object")) return;
    // A response is a proposal, never a live definition/type verification or approval.
    next[key] = String(value);
    const fromLibrary = (stage === "geoLookup" || isScan) && isGeology && hasDatabaseGeology(data);
    const source = fromLibrary ? "Geo Library proposal (review required)" : "Gemini proposal (review required)";
    sources[key] = { source, stage };
    sourceUpdates.push({ key, source, stage });
  });
  if (perPiece) next.recordedSources = sources;
  return { next, sourceUpdates };
}
export function mergeScanIntoTab1Piece({ piece = {}, sharedFields = {}, data = {}, stage = "visionScan", manualSharedEdits = {} } = {}) {
  if (!["visionScan", "fullRescan"].includes(stage)) return piece;
  const locks = { ...manualSharedEdits, ...(piece.manualPieceEdits || {}) };
  const merged = mergeDraftCandidates(piece, data, {
    stage, perPiece: true, manualEdits: locks, inheritedFields: sharedFields
  }).next;
  // Keep resolved Dwell source context attached to this piece for its description.
  // It is not a writable metafield or a replacement for the shared human story.
  for (const key of ["origin_story", "origin_handle"]) {
    if (locks[key] || hasDraftValue(piece[key]) || hasDraftValue(sharedFields[key])) continue;
    if (typeof data[key] !== "string" || !data[key].trim()) continue;
    merged[key] = data[key];
    merged.recordedSources = {
      ...(merged.recordedSources || {}),
      [key]: { source: "Resolved source context (review required)", stage }
    };
  }
  return merged;
}
export function mergeTitleParseIntoTab1State({ parsed = {}, sharedFields = {}, piece = {}, manualSharedEdits = {}, manualPieceEdits = null } = {}) {
  const shared = mergeDraftCandidates(sharedFields, parsed, { manualEdits: manualSharedEdits });
  const row = mergeDraftCandidates(piece, parsed, { manualEdits: manualPieceEdits || piece.manualPieceEdits || {}, perPiece: true });
  // Carry routing/story context forward without turning it into a store write.
  for (const key of ["origin_story", "origin_handle", "origin_page_handle"]) {
    if (manualSharedEdits[key] || hasDraftValue(shared.next[key]) || typeof parsed[key] !== "string" || !parsed[key].trim()) continue;
    shared.next[key] = parsed[key];
    shared.sourceUpdates.push({ key, source: "Resolved source context (review required)", stage: "titleParse" });
  }
  // The operator's three-part seed already supplies native title and human identifier.
  // Do not replace it with a model-generated title or synthesize material from stone family.
  return { nextSharedFields: shared.next, nextPiece: row.next, sharedSourceUpdates: shared.sourceUpdates };
}
export function fieldSummary(groups) {
  const groupSubtotals = groups.map(group => ({
    heading: group.heading, logicalCount: group.logicalFields.length,
    renderedCount: group.rowDescriptors.length, measurementStatus: "measured",
    logicalImageAltCount: 0, nonMediaDiscrepancy: 0
  }));
  return {
    measurementStatus: "complete", measuredGroupCount: groups.length, totalGroupCount: groups.length,
    totalLogicalCapabilities: groupSubtotals.reduce((total, group) => total + group.logicalCount, 0),
    totalRenderedRows: groupSubtotals.reduce((total, group) => total + group.renderedCount, 0),
    groupSubtotals, mediaControlCount: 0, hasZeroImagePlaceholder: true
  };
}
export function fieldReport(piece, shared) {
  const fields = BENCH_V2_FIELD_CONTRACTS.map(contract => ({
    destination: contract.destinationKey, owner: contract.owner, type: contract.expectedType,
    draft: draftValue(piece, shared, contract), editableDraft: isDraftEditable(contract),
    source: piece?.recordedSources?.[fieldKey(contract)] || null
  }));
  return JSON.stringify({ status: "LOCAL_INTAKE_DRAFT_ONLY_NOT_SAVED", pieceId: piece?.id || null, fields }, null, 2);
}

function scanContext(piece, shared) {
  const context = {};
  BENCH_V2_FIELD_CONTRACTS.forEach(contract => {
    if (contract.namespace !== "custom" && contract.namespace !== "native") return;
    const value = draftValue(piece, shared, contract);
    if (hasDraftValue(value)) context[fieldKey(contract)] = value;
  });
  context.piece_name = piece.piece_name || "";
  context.canonical_title = piece.native_title || piece.canonical_title || "";
  context.primary_use = shared.primary_use || "";
  context.origin_story = piece.origin_story || shared.origin_story || "";
  context.origin_handle = piece.origin_handle || shared.origin_handle || "";
  context.origin_page_handle = piece.origin_page_handle || shared.origin_page_handle || "";
  context.honest_flaws_and_character = piece.honest_flaws_and_character || "";
  return context;
}
export function handleScanPhoto({ piece, sharedFields = {}, visionFetcher, setErrorMessage, intent = "visionScan", manualSharedEdits = {} }) {
  if (!piece || !["visionScan", "fullRescan"].includes(intent)) return;
  const file = piece.photoFiles?.[0];
  const context = intakeRequestContext(piece, sharedFields, manualSharedEdits);
  const submit = (base64, mime) => visionFetcher.submit({
    ...context, tab1IntakeRequest: "true", intent, pieceId: piece.id, pieceName: context.canonical_title || piece.piece_name || "",
    ...(context.canonical_title ? { productTitle: context.canonical_title } : {}),
    humanPieceId: piece.piece_name || "", imageBase64: base64, imageMimeType: mime || "image/jpeg"
  }, { method: "post", action: "/app/meta-injector-autofill" });
  // Read the current lead photo, not an earlier photo's asynchronous base64 cache.
  if (file) {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = String(reader.result || "");
      submit(raw.includes(",") ? raw.slice(raw.indexOf(",") + 1) : raw, file.type);
    };
    reader.onerror = () => setErrorMessage("Could not read the selected photo. Nothing was saved.");
    reader.readAsDataURL(file);
  } else if (piece.imageBase64) {
    const raw = String(piece.imageBase64);
    submit(raw.includes(",") ? raw.slice(raw.indexOf(",") + 1) : raw, piece.imageMimeType);
  } else setErrorMessage("Choose a photo before scanning.");
}
// Pure request/error decisions, exercised by the connected tests.
export function intakeRequestContext(piece, shared = {}, manualSharedEdits = {}) {
  const context = scanContext(piece, shared);
  const allowed = new Set(ENGINE_ALLOWED_PROVENANCE_BARE_KEYS);
  const locks = { ...manualSharedEdits, ...(piece.manualPieceEdits || {}) };
  const supplied = Object.keys(context).filter(key => allowed.has(key) && hasDraftValue(context[key]));
  return {
    ...context, tab1IntakeRequest: "true",
    operator_locked_fields: JSON.stringify(supplied.filter(key => locks[key])),
    passive_stored_fields: JSON.stringify(supplied.filter(key => !locks[key]))
  };
}
export function titleParseResponseDecision(data, pending, revision, pieces = []) {
  if (!pending || pending.draftRevision !== revision || !pieces.some(piece => piece.id === pending.pieceId)) return "ignore";
  if (data.intent !== "titleParse" && data.intent !== "unknown") return "ignore";
  if (data.requestId !== pending.requestId || String(data.draftRevision) !== String(pending.draftRevision)) return "ignore";
  if (data.pieceId && data.pieceId !== pending.pieceId) return "ignore";
  if (data.success !== true || !data.titleParse || typeof data.titleParse !== "object" || Array.isArray(data.titleParse) || !Object.keys(data.titleParse).length) return "error";
  return "success";
}

export function handleGenerateDescription({ sharedFields = {}, pieces = [], descFetcher }) {
  const piece = pieces[0];
  if (!piece) return;
  const context = scanContext(piece, sharedFields);
  descFetcher.submit({
    intent: "generateDescription", tab1IntakeRequest: "true", pieceId: piece.id,
    sharedFields: JSON.stringify({ ...sharedFields }),
    pieceData: JSON.stringify(context)
  }, { method: "post", action: "/app/meta-injector-autofill" });
}
