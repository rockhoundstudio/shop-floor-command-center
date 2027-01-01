// ==========================================================================
// ROCKHOUND STUDIO — TAB 1 DRAFT-ONLY BENCH PROJECTION & CORRELATION HELPERS
// File: app/utils/meta-injector.tab1-bench-fields.jsx
// Wiring: Verified caller: app/components/RestoredNewProductIntakeTab.jsx.
//         Imports browser-safe Bench 2 contracts and 18-inch hardware helpers
//         from ./bench-v2.registry.jsx; submits to /app/meta-injector-autofill.
//         Bench 2 owns definitions; this module owns no store writer.
// ==========================================================================
import {
  ENGINE_ALLOWED_PROVENANCE_BARE_KEYS,
  BENCH_V2_DRAWER_GROUPS,
  BENCH_V2_FIELD_CONTRACTS,
  BENCH_V2_OPTIONS_BY_KEY,
  KNOWN_STUDIO_HARDWARE_LENGTH_IN,
  resolveKnownStudioHardwareOptionLength,
  areHardwareOptionsCompatibleForKnownStudioLength,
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
  if (hasDraftValue(piece?.[key])) return piece[key];
  if (piece?.manualPieceEdits?.[key] || piece?.manualPieceEdits?.[contract.destinationKey]) return piece?.[key] ?? "";
  return shared?.[key] ?? "";
}

export function draftOptions(contract, currentValue = "") {
  const options = (BENCH_V2_OPTIONS_BY_KEY[contract.optionsKey] || []).map(option =>
    typeof option === "string" ? { label: option, value: option } : { ...option });
  const value = String(currentValue ?? "");
  if (value !== "" && !options.some(option => option.value === value)) options.unshift({ label: value, value });
  return [{ label: "Select...", value: "" }, ...options];
}

export function updateDraftField(piece, rawKey, value, manual = true, source = "Manual", stage = "Tab1Edit") {
  const normalizedRawKey = rawKey === "canonical_title" ? "native_title" : rawKey;
  const contract = contractForKey(normalizedRawKey);
  const key = contract ? fieldKey(contract) : normalizedRawKey;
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
  "custom.jewelry_finding_type", "custom.wire_material",
  "custom.is_one_of_a_kind", "custom.is_ooak",
  "custom.seo_title", "native_seo_title"
]);

export function hasDatabaseGeology(data) {
  return data?.geoSource === "database" || data?.geoSource === "cache";
}

function isKeyLocked(locks, key, destinationKey = "") {
  if (!locks || typeof locks !== "object") return false;
  if (locks[key] || (destinationKey && locks[destinationKey]) || locks[`custom.${key}`]) return true;
  if (key === "origin_handle" || key === "origin_page_handle") {
    return Boolean(
      locks.origin_page_handle ||
      locks["custom.origin_page_handle"] ||
      locks.origin_handle ||
      locks["custom.origin_handle"]
    );
  }
  return false;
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
  const acceptedKeys = [];
  const heldKeys = [];
  BENCH_V2_FIELD_CONTRACTS.forEach(contract => {
    const key = fieldKey(contract);
    const isScan = stage === "visionScan" || stage === "fullRescan";
    if (!isDraftEditable(contract)) return;
    // Scan results belong to their target piece, never to every row in the batch.
    if (isScan ? !perPiece : PER_PIECE_KEYS.has(key) !== perPiece) return;
    if (isManualOnlyNoAiDestination(contract.destinationKey, contract)) return;
    const isGeology = contract.drawerId.startsWith("geology_");
    // Enforce authoritative database/cache geology across all stages (titleParse, geoLookup, visionScan, fullRescan).
    if (isGeology && !hasDatabaseGeology(data)) return;
    if (isScan && !(SCAN_REVIEW_FIELDS.has(contract.destinationKey) || isGeology)) return;
    if (stage === "geoLookup" && !isGeology) return;
    const value = responseValue(data || {}, contract);
    if (!hasDraftValue(value) || (typeof value === "object")) return;
    const isOppositeOoakLockedBlank =
      (key === "is_one_of_a_kind" &&
        isKeyLocked(manualEdits, "is_ooak", "custom.is_ooak") &&
        !hasDraftValue(previous.is_ooak) &&
        !(isScan && hasDraftValue(inheritedFields.is_ooak))) ||
      (key === "is_ooak" &&
        isKeyLocked(manualEdits, "is_one_of_a_kind", "custom.is_one_of_a_kind") &&
        !hasDraftValue(previous.is_one_of_a_kind) &&
        !(isScan && hasDraftValue(inheritedFields.is_one_of_a_kind)));
    if (isKeyLocked(manualEdits, key, contract.destinationKey) || isOppositeOoakLockedBlank || hasDraftValue(previous[key]) || (isScan && hasDraftValue(inheritedFields[key]))) {
      heldKeys.push(key);
      return;
    }
    // A response is a proposal, never a live definition/type verification or approval.
    next[key] = String(value);
    const fromLibrary = isGeology && hasDatabaseGeology(data);
    const source = fromLibrary ? "Geo Library proposal (review required)" : "Gemini proposal (review required)";
    sources[key] = { source, stage };
    sourceUpdates.push({ key, source, stage });
    acceptedKeys.push(key);
  });
  if (perPiece) next.recordedSources = sources;
  return { next, sourceUpdates, acceptedKeys, heldKeys };
}

function normalizeVisionGeoAliases(data) {
  if (!data || typeof data !== "object" || Array.isArray(data)) return {};
  return {
    ...data,
    ...(data.mohs_hardness === undefined && data.hardness !== undefined ? { mohs_hardness: data.hardness } : {}),
    ...(data.fracture_pattern === undefined && data.fracture !== undefined ? { fracture_pattern: data.fracture } : {})
  };
}

export function mergeScanIntoTab1Piece({ piece = {}, sharedFields = {}, data = {}, stage = "visionScan", manualSharedEdits = {} } = {}) {
  if (!["visionScan", "fullRescan"].includes(stage)) return piece;
  const normalizedData = normalizeVisionGeoAliases(data);
  const locks = { ...manualSharedEdits, ...(piece.manualPieceEdits || {}) };
  const merged = mergeDraftCandidates(piece, normalizedData, {
    stage, perPiece: true, manualEdits: locks, inheritedFields: sharedFields
  }).next;

  // Apply the shared studio hardware-length contract ONLY for supported compatible hardware
  // and a blank, unlocked custom.chain_cord_length_in destination.
  const rawProposedLength = data?.chain_cord_length_in ?? data?.["custom.chain_cord_length_in"];
  const proposedLength = String(rawProposedLength ?? "").trim();
  const isLengthLocked = isKeyLocked(locks, "chain_cord_length_in", "custom.chain_cord_length_in");
  const hasExistingLength = hasDraftValue(piece.chain_cord_length_in) || hasDraftValue(sharedFields.chain_cord_length_in);
  const existingChainLink = hasDraftValue(piece.chain_link_type) ? piece.chain_link_type : (sharedFields.chain_link_type ?? "");
  const isChainLinkLockedToNone = Boolean(
    isKeyLocked(locks, "chain_link_type", "custom.chain_link_type") &&
    /^none$/i.test(String(existingChainLink).trim())
  );
  const existingChainMaterial = hasDraftValue(piece.chain_material) ? piece.chain_material : (sharedFields.chain_material ?? "");
  const isChainMaterialLockedBlank = Boolean(
    isKeyLocked(locks, "chain_material", "custom.chain_material") &&
    !hasDraftValue(existingChainMaterial)
  );
  const effectiveMergedChainMaterial = hasDraftValue(merged.chain_material)
    ? merged.chain_material
    : (sharedFields.chain_material ?? "");

  if (
    proposedLength === KNOWN_STUDIO_HARDWARE_LENGTH_IN &&
    !isLengthLocked &&
    !hasExistingLength &&
    !isChainLinkLockedToNone &&
    !isChainMaterialLockedBlank &&
    hasDraftValue(effectiveMergedChainMaterial)
  ) {
    const rawDataChainMat = data?.chain_material ?? data?.["custom.chain_material"];
    const candidateHardware = String(rawDataChainMat ?? effectiveMergedChainMaterial ?? "").trim();
    const resolvedHw = resolveKnownStudioHardwareOptionLength(candidateHardware);
    const resolvedEffectiveHw = resolveKnownStudioHardwareOptionLength(String(effectiveMergedChainMaterial).trim());
    if (resolvedHw.matched && resolvedEffectiveHw.matched) {
      const matchedCanonicalHw = resolvedHw.category === "studio_cord_stock" ? "Cord" : resolvedHw.canonicalOption;
      const isCompatible = areHardwareOptionsCompatibleForKnownStudioLength({
        matchedOption: matchedCanonicalHw,
        candidateOrSavedChainMaterial: String(existingChainMaterial),
        allowLegacyGenericCord: true
      });
      if (isCompatible) {
        merged.chain_cord_length_in = KNOWN_STUDIO_HARDWARE_LENGTH_IN;
        merged.recordedSources = {
          ...(merged.recordedSources || {}),
          chain_cord_length_in: { source: "Known Studio Hardware Stock (review required)", stage }
        };
      }
    }
  }

  // Keep resolved Dwell source context attached to this piece for its description.
  // It is not a writable metafield or a replacement for the shared human story.
  for (const key of ["origin_story", "origin_handle"]) {
    if (isKeyLocked(locks, key) || hasDraftValue(piece[key]) || hasDraftValue(sharedFields[key])) continue;
    if (key === "origin_handle" && (hasDraftValue(piece.origin_page_handle) || hasDraftValue(sharedFields.origin_page_handle))) continue;
    if (typeof data[key] !== "string" || !data[key].trim()) continue;
    merged[key] = data[key];
    merged.recordedSources = {
      ...(merged.recordedSources || {}),
      [key]: { source: "Resolved source context (review required)", stage }
    };
  }
  return merged;
}

export function mergeTitleParseIntoTab1State({
  parsed = {},
  sharedFields = {},
  piece = {},
  manualSharedEdits = {},
  manualPieceEdits = null,
  seedTitle = ""
} = {}) {
  const shared = mergeDraftCandidates(sharedFields, parsed, { manualEdits: manualSharedEdits });
  const effectivePieceManualEdits = manualPieceEdits || piece.manualPieceEdits || {};
  const row = mergeDraftCandidates(piece, parsed, { manualEdits: effectivePieceManualEdits, perPiece: true });
  // Carry routing/story context forward without turning it into a store write.
  for (const key of ["origin_story", "origin_handle", "origin_page_handle"]) {
    if (isKeyLocked(manualSharedEdits, key) || hasDraftValue(shared.next[key])) continue;
    if (key === "origin_handle" && hasDraftValue(shared.next.origin_page_handle)) continue;
    if (typeof parsed[key] !== "string" || !parsed[key].trim()) continue;
    shared.next[key] = parsed[key];
    shared.sourceUpdates.push({ key, source: "Resolved source context (review required)", stage: "titleParse" });
  }
  const rawCollectionDate = typeof parsed?.collection_date === "string" ? parsed.collection_date.trim() : "";
  if (rawCollectionDate && !/^(n\/a|none|unknown)$/i.test(rawCollectionDate) && !isKeyLocked(manualSharedEdits, "collection_date", "custom.collection_date") && !hasDraftValue(shared.next.collection_date)) {
    shared.next.collection_date = rawCollectionDate;
    shared.sourceUpdates.push({ key: "collection_date", source: "Matched origin page evidence (review required)", stage: "titleParse" });
    if (!shared.acceptedKeys.includes("collection_date")) shared.acceptedKeys.push("collection_date");
  } else if (rawCollectionDate && (isKeyLocked(manualSharedEdits, "collection_date", "custom.collection_date") || hasDraftValue(shared.next.collection_date))) {
    if (!shared.heldKeys.includes("collection_date")) shared.heldKeys.push("collection_date");
  }

  // Narrow title-parse-specific adoption of a validated 3-part canonical_title into
  // native_title/canonical_title without weakening updateDraftField's global manual-only
  // AI guard. Never writes the full title into piece_name and protects manual edits/blanks.
  const pieceAcceptedKeys = [...row.acceptedKeys];
  const pieceHeldKeys = [...row.heldKeys];
  const unresolvedTitleParts = Array.isArray(parsed?.unresolved_title_parts)
    ? parsed.unresolved_title_parts.filter((part) => typeof part === "string" && part.trim() !== "")
    : [];
  const rawCandidateTitle = typeof parsed?.canonical_title === "string" ? parsed.canonical_title.trim() : "";
  const candidateSegments = rawCandidateTitle
    ? rawCandidateTitle.split(" - ").map((seg) => seg.trim())
    : [];
  const expectedPieceName = hasDraftValue(parsed?.piece_name) ? String(parsed.piece_name).trim() : "";
  const isValidThreePartTitle = Boolean(
    rawCandidateTitle &&
    parsed?.canonical_title_status !== "unresolved" &&
    unresolvedTitleParts.length === 0 &&
    candidateSegments.length === 3 &&
    candidateSegments.every((seg) => seg.length > 0) &&
    (!expectedPieceName || candidateSegments[2] === expectedPieceName)
  );

  const isTitleLocked = Boolean(
    isKeyLocked(effectivePieceManualEdits, "native_title", "native_title") ||
    isKeyLocked(effectivePieceManualEdits, "canonical_title", "native_title")
  );
  const currentNativeTitle = hasDraftValue(row.next.native_title)
    ? String(row.next.native_title).trim()
    : String(row.next.canonical_title ?? "").trim();
  const cleanSeedTitle = typeof seedTitle === "string" ? seedTitle.trim() : "";
  const nativeTitleStage = piece?.recordedSources?.native_title?.stage || piece?.recordedSources?.canonical_title?.stage || "";
  const isAutoSeededTitle = Boolean(
    cleanSeedTitle &&
    currentNativeTitle === cleanSeedTitle &&
    nativeTitleStage === "handlePieceNameBlur"
  );
  const canAdoptIntoTitle = Boolean(
    !isTitleLocked &&
    (currentNativeTitle === "" || isAutoSeededTitle)
  );

  let canonicalTitleAdopted = false;
  let canonicalTitleStatus = "unresolved";

  if (isValidThreePartTitle) {
    if (canAdoptIntoTitle) {
      row.next = {
        ...row.next,
        native_title: rawCandidateTitle,
        canonical_title: rawCandidateTitle,
        recordedSources: {
          ...(row.next.recordedSources || {}),
          native_title: { source: "Title Parse proposal (review required)", stage: "titleParse" },
          canonical_title: { source: "Title Parse proposal (review required)", stage: "titleParse" }
        }
      };
      if (!pieceAcceptedKeys.includes("native_title")) pieceAcceptedKeys.push("native_title");
      canonicalTitleAdopted = true;
      canonicalTitleStatus = "adopted";
    } else {
      if (!pieceHeldKeys.includes("native_title")) pieceHeldKeys.push("native_title");
      canonicalTitleStatus = isTitleLocked ? "held_manual_lock" : "held_existing_title";
    }
  }

  return {
    nextSharedFields: shared.next,
    nextPiece: row.next,
    sharedSourceUpdates: shared.sourceUpdates,
    sharedAcceptedKeys: shared.acceptedKeys,
    sharedHeldKeys: shared.heldKeys,
    pieceAcceptedKeys,
    pieceHeldKeys,
    canonicalTitleAdopted,
    canonicalTitleStatus,
    unresolvedTitleParts
  };
}

export function summarizeScanOutcome({ piece = {}, sharedFields = {}, data = {}, stage = "visionScan", manualSharedEdits = {} } = {}) {
  if (!["visionScan", "fullRescan"].includes(stage)) {
    return { acceptedKeys: [], heldKeys: [], geologyAcceptedCount: 0, geologyHeldCount: 0, hasDbGeology: false };
  }
  const normalizedData = normalizeVisionGeoAliases(data);
  const locks = { ...manualSharedEdits, ...(piece.manualPieceEdits || {}) };
  const mergedMeta = mergeDraftCandidates(piece, normalizedData, {
    stage, perPiece: true, manualEdits: locks, inheritedFields: sharedFields
  });
  const acceptedKeys = [...mergedMeta.acceptedKeys];
  const heldKeys = [...mergedMeta.heldKeys];
  const rawProposedLength = data?.chain_cord_length_in ?? data?.["custom.chain_cord_length_in"];
  const proposedLength = String(rawProposedLength ?? "").trim();
  if (proposedLength === KNOWN_STUDIO_HARDWARE_LENGTH_IN) {
    const afterPiece = mergeScanIntoTab1Piece({ piece, sharedFields, data, stage, manualSharedEdits });
    if (!hasDraftValue(piece.chain_cord_length_in) && hasDraftValue(afterPiece.chain_cord_length_in)) {
      acceptedKeys.push("chain_cord_length_in");
    } else {
      heldKeys.push("chain_cord_length_in");
    }
  }
  const geoKeySet = new Set(BENCH_V2_FIELD_CONTRACTS.filter(c => c.drawerId.startsWith("geology_")).map(c => fieldKey(c)));
  const geologyAcceptedCount = acceptedKeys.filter(k => geoKeySet.has(k)).length;
  const geologyHeldCount = heldKeys.filter(k => geoKeySet.has(k)).length;
  return {
    acceptedKeys,
    heldKeys,
    geologyAcceptedCount,
    geologyHeldCount,
    hasDbGeology: hasDatabaseGeology(data)
  };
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
  context.piece_name = piece.piece_name ?? "";
  context.canonical_title = hasDraftValue(piece.native_title) ? piece.native_title : (piece.canonical_title ?? "");
  context.primary_use = shared.primary_use ?? "";
  context.origin_story = hasDraftValue(piece.origin_story) ? piece.origin_story : (shared.origin_story ?? "");
  const resolvedOriginPageHandle = hasDraftValue(piece.origin_page_handle)
    ? piece.origin_page_handle
    : (shared.origin_page_handle ?? "");
  const resolvedOriginHandle = hasDraftValue(resolvedOriginPageHandle)
    ? resolvedOriginPageHandle
    : (hasDraftValue(piece.origin_handle) ? piece.origin_handle : (shared.origin_handle ?? ""));
  context.origin_page_handle = resolvedOriginPageHandle;
  context.origin_handle = resolvedOriginHandle;
  context.honest_flaws_and_character = piece.honest_flaws_and_character ?? "";
  return context;
}

const ALLOWED_TAB1_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

function normalizeTab1ImageMime(rawMime) {
  const cleaned = typeof rawMime === "string" ? rawMime.split(";")[0].trim().toLowerCase() : "";
  const mapped = cleaned === "image/jpg" ? "image/jpeg" : cleaned;
  return ALLOWED_TAB1_IMAGE_MIMES.has(mapped) ? mapped : "image/jpeg";
}

function stripDataUrlBase64(rawStr) {
  const trimmed = typeof rawStr === "string" ? rawStr.trim() : "";
  if (!trimmed) return "";
  return trimmed.includes(",") ? trimmed.slice(trimmed.indexOf(",") + 1).trim() : trimmed;
}

function readSingleFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    if (!file || typeof FileReader !== "function") {
      reject(new Error("Photo reader unavailable."));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const b64 = stripDataUrlBase64(String(reader.result || ""));
      if (!b64) {
        reject(new Error("Selected photo produced empty image data."));
        return;
      }
      resolve({ base64: b64, mimeType: normalizeTab1ImageMime(file.type) });
    };
    reader.onerror = () => reject(new Error("Could not read the selected photo."));
    try {
      reader.readAsDataURL(file);
    } catch (err) {
      reject(err);
    }
  });
}

export function handleScanPhoto({
  piece,
  sharedFields = {},
  visionFetcher,
  setErrorMessage,
  intent = "visionScan",
  manualSharedEdits = {},
  requestId = "",
  draftRevision = null,
  isRequestActive = null,
  onBeforeSubmit = null,
  onReadError = null
}) {
  if (!piece || !visionFetcher || !["visionScan", "fullRescan"].includes(intent)) return false;
  const attachedFiles = Array.isArray(piece.photoFiles) ? piece.photoFiles.filter(Boolean).slice(0, 5) : [];
  const context = intakeRequestContext(piece, sharedFields, manualSharedEdits);
  const failAndClean = (msg) => {
    if (typeof onReadError === "function") onReadError();
    if (typeof setErrorMessage === "function") setErrorMessage(msg);
  };
  const submitImages = (encodedImages) => {
    if (typeof isRequestActive === "function" && !isRequestActive()) return;
    if (!Array.isArray(encodedImages) || encodedImages.length === 0 || !encodedImages[0]?.base64) {
      failAndClean("Could not read valid photo data before scanning. Nothing was saved.");
      return;
    }
    const lead = encodedImages[0];
    const fieldsMap = {
      ...context,
      tab1IntakeRequest: "true",
      intent,
      pieceId: String(piece.id),
      pieceName: hasDraftValue(context.canonical_title) ? String(context.canonical_title) : String(piece.piece_name ?? ""),
      ...(hasDraftValue(context.canonical_title) ? { productTitle: String(context.canonical_title) } : {}),
      humanPieceId: String(piece.piece_name ?? ""),
      imageBase64: lead.base64,
      imageMimeType: normalizeTab1ImageMime(lead.mimeType),
      mediaInputs: JSON.stringify(encodedImages.map((img) => ({ base64: img.base64, mimeType: normalizeTab1ImageMime(img.mimeType) }))),
      ...(hasDraftValue(requestId) ? { requestId: String(requestId) } : {}),
      ...(draftRevision !== null && draftRevision !== undefined && String(draftRevision).trim() !== "" ? { draftRevision: String(draftRevision) } : {})
    };
    let payloadToSubmit = fieldsMap;
    let submitOptions = { method: "post", action: "/app/meta-injector-autofill" };
    if (typeof FormData === "function") {
      const fd = new FormData();
      Object.entries(fieldsMap).forEach(([k, v]) => {
        if (v !== undefined && v !== null) fd.set(k, String(v));
      });
      payloadToSubmit = fd;
      submitOptions = { method: "post", action: "/app/meta-injector-autofill", encType: "multipart/form-data" };
    }
    try {
      if (typeof onBeforeSubmit === "function") onBeforeSubmit();
      visionFetcher.submit(payloadToSubmit, submitOptions);
    } catch {
      failAndClean("Could not submit the photo scan. Your draft was preserved. Nothing was saved.");
    }
  };
  // Read current attached photos (up to 5 angles) fresh rather than stale base64 cache.
  if (attachedFiles.length > 0) {
    Promise.all(attachedFiles.map((f) => readSingleFileAsBase64(f)))
      .then((encodedList) => submitImages(encodedList))
      .catch(() => failAndClean("Could not read the selected photo(s). Nothing was saved."));
    return true;
  }
  const fallbackB64 = stripDataUrlBase64(piece.imageBase64);
  if (fallbackB64) {
    submitImages([{ base64: fallbackB64, mimeType: normalizeTab1ImageMime(piece.imageMimeType) }]);
    return true;
  }
  failAndClean("Choose a photo before scanning.");
  return false;
}

export function handleGeoLookup({ stoneFamily = "", geoFetcher, requestId = "", draftRevision = null, pieceId = "" } = {}) {
  const trimmedFamily = String(stoneFamily ?? "").trim();
  if (!trimmedFamily || !geoFetcher) return false;
  geoFetcher.submit({
    intent: "geoLookup",
    tab1IntakeRequest: "true",
    stoneFamily: trimmedFamily,
    ...(hasDraftValue(pieceId) ? { pieceId: String(pieceId) } : {}),
    ...(hasDraftValue(requestId) ? { requestId: String(requestId) } : {}),
    ...(draftRevision !== null && draftRevision !== undefined && String(draftRevision).trim() !== "" ? { draftRevision: String(draftRevision) } : {})
  }, { method: "post", action: "/app/meta-injector-autofill" });
  return true;
}

// Pure request/error decisions, exercised by the connected tests.
export function intakeRequestContext(piece, shared = {}, manualSharedEdits = {}) {
  const context = scanContext(piece, shared);
  const allowed = new Set(ENGINE_ALLOWED_PROVENANCE_BARE_KEYS);
  const locks = { ...manualSharedEdits, ...(piece.manualPieceEdits || {}) };
  const supplied = Object.keys(context).filter(key => allowed.has(key) && hasDraftValue(context[key]));
  const lockedAllowed = Array.from(allowed).filter(key => isKeyLocked(locks, key));
  return {
    ...context, tab1IntakeRequest: "true",
    operator_locked_fields: JSON.stringify(lockedAllowed),
    passive_stored_fields: JSON.stringify(supplied.filter(key => !isKeyLocked(locks, key)))
  };
}

function hasActivePendingRequest(data, pending, revision) {
  if (!data || typeof data !== "object" || Array.isArray(data) || !pending || typeof pending !== "object") return false;
  if (pending.draftRevision === null || pending.draftRevision === undefined || String(pending.draftRevision).trim() === "") return false;
  if (String(pending.draftRevision) !== String(revision)) return false;
  if (!hasDraftValue(pending.requestId)) return false;
  return true;
}

function isActivePreCorrelationError(data, pending, revision) {
  if (!hasActivePendingRequest(data, pending, revision)) return false;
  return Boolean(
    data.success === false &&
    data.intent === "unknown" &&
    data.preCorrelationError === true &&
    data.requestId === undefined &&
    data.draftRevision === undefined
  );
}

function hasValidPendingCorrelation(data, pending, revision) {
  if (!hasActivePendingRequest(data, pending, revision)) return false;
  if (data.requestId !== pending.requestId || String(data.draftRevision) !== String(pending.draftRevision)) return false;
  return true;
}

export function titleParseResponseDecision(data, pending, revision, pieces = []) {
  if (!Array.isArray(pieces) || !pending || !pieces.some(piece => piece && piece.id === pending.pieceId)) return "ignore";
  if (isActivePreCorrelationError(data, pending, revision)) return "error";
  if (!hasValidPendingCorrelation(data, pending, revision)) return "ignore";
  if (data.intent !== "titleParse" && data.intent !== "unknown") return "ignore";
  if (hasDraftValue(data.pieceId) && String(data.pieceId) !== String(pending.pieceId)) return "ignore";
  if (data.success !== true || !data.titleParse || typeof data.titleParse !== "object" || Array.isArray(data.titleParse) || !Object.keys(data.titleParse).length) return "error";
  return "success";
}

export function scanResponseDecision(data, pending, revision, pieces = []) {
  if (!Array.isArray(pieces) || !pending || !pieces.some(piece => piece && piece.id === pending.pieceId)) return "ignore";
  if (isActivePreCorrelationError(data, pending, revision)) return "error";
  if (!hasValidPendingCorrelation(data, pending, revision)) return "ignore";
  const expectedIntent = pending.intent;
  const intentMatches = expectedIntent
    ? (data.intent === expectedIntent || data.intent === "unknown")
    : (data.intent === "visionScan" || data.intent === "fullRescan" || data.intent === "unknown");
  if (!intentMatches) return "ignore";
  if (hasDraftValue(data.pieceId) && String(data.pieceId) !== String(pending.pieceId)) return "ignore";
  if (hasDraftValue(data.tab2Data?.pieceId) && String(data.tab2Data.pieceId) !== String(pending.pieceId)) return "ignore";
  if (data.success !== true || !data.tab2Data || typeof data.tab2Data !== "object" || Array.isArray(data.tab2Data) || !Object.keys(data.tab2Data).length) return "error";
  return "success";
}

export function geoLookupResponseDecision(data, pending, revision) {
  if (isActivePreCorrelationError(data, pending, revision)) return "error";
  if (!hasValidPendingCorrelation(data, pending, revision)) return "ignore";
  if (data.intent !== "geoLookup" && data.intent !== "unknown") return "ignore";
  if (hasDraftValue(pending.pieceId) && hasDraftValue(data.pieceId) && String(data.pieceId) !== String(pending.pieceId)) return "ignore";
  if (hasDraftValue(pending.stoneFamily) && hasDraftValue(data.stoneFamily) && String(data.stoneFamily).trim() !== String(pending.stoneFamily).trim()) return "ignore";
  if (data.success !== true || !data.geoFields || typeof data.geoFields !== "object" || Array.isArray(data.geoFields)) return "error";
  return "success";
}

export function descriptionResponseDecision(data, pending, revision, pieces = []) {
  if (!Array.isArray(pieces) || !pending || !pieces.some(piece => piece && piece.id === pending.pieceId)) return "ignore";
  if (isActivePreCorrelationError(data, pending, revision)) return "error";
  if (!hasValidPendingCorrelation(data, pending, revision)) return "ignore";
  if (data.intent !== "generateDescription" && data.intent !== "unknown") return "ignore";
  if (hasDraftValue(data.pieceId) && String(data.pieceId) !== String(pending.pieceId)) return "ignore";
  if (data.success !== true || typeof data.generated_description !== "string" || !data.generated_description.trim()) return "error";
  return "success";
}

export function handleGenerateDescription({ sharedFields = {}, pieces = [], descFetcher, requestId = "", draftRevision = null }) {
  const piece = pieces[0];
  if (!piece || !descFetcher) return;
  const context = scanContext(piece, sharedFields);
  const sharedForRequest = {
    ...sharedFields,
    ...(hasDraftValue(sharedFields.origin_page_handle)
      ? { origin_handle: sharedFields.origin_page_handle }
      : {})
  };
  descFetcher.submit({
    intent: "generateDescription", tab1IntakeRequest: "true", pieceId: piece.id,
    sharedFields: JSON.stringify(sharedForRequest),
    pieceData: JSON.stringify(context),
    ...(hasDraftValue(requestId) ? { requestId: String(requestId) } : {}),
    ...(draftRevision !== null && draftRevision !== undefined && String(draftRevision).trim() !== "" ? { draftRevision: String(draftRevision) } : {})
  }, { method: "post", action: "/app/meta-injector-autofill" });
}