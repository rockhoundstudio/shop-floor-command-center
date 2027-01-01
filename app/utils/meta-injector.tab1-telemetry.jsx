// ==========================================================================
// ROCKHOUND STUDIO — TAB 1 LIVE OBSERVATION, DRAFT CORRECTIONS & QUEUE BRIDGE
// File: app/utils/meta-injector.tab1-telemetry.jsx
// Wiring: Consumed by app/components/RestoredNewProductIntakeTab.jsx.
//         1. Publishes live_bench_state (selectionState: "unsaved_intake_draft",
//            productId: null) to existing POST /api/meta-injector-telemetry
//            via useCommandCenterAutoReportScheduler (900ms debounce).
//         2. Validates/applies session+piece+revision-bound draft corrections
//            (tab1_intake_draft_packet_v1) preserving manual locks, blanks & zeros.
//         3. Builds existing Durable Repair Queue batches (product_update +
//            metafields_set) for pieces bound to an existing Shopify productId.
//         Zero Admin GraphQL mutations authored; zero imageBase64/blob URLs serialized.
// ==========================================================================

import { useState, useEffect, useRef, useCallback } from "react";
import { BENCH_V2_CONTRACT_VERSION, isExactProductGid } from "./bench-v2.contract.jsx";
import {
  FIELD_GROUPS,
  PER_PIECE_KEYS,
  CONTEXT_KEYS,
  contractForKey,
  isDraftEditable,
  hasDraftValue,
  draftValue,
  fieldKey
} from "./meta-injector.tab1-bench-fields.jsx";
import { useCommandCenterAutoReportScheduler } from "./command-center.auto-report-scheduler.jsx";
import { measureUtf8BytesClient } from "./bench-v2.telemetry-sync.jsx";

export const TAB1_TELEMETRY_MODE = "live_bench_state";
export const TAB1_SELECTION_STATE = "unsaved_intake_draft";
export const TAB1_DRAFT_CORRECTION_SCHEMA = "tab1_intake_draft_packet_v1";
export const TAB1_MODULE_ID = "meta-injector.tab1-telemetry";
export const TAB1_CONTRACT_VERSION = "tab1_intake_v2";

const TELEMETRY_ENDPOINT_PATH = "/api/meta-injector-telemetry";
const TELEMETRY_MAX_FULL_TEXT_CODE_UNITS = 1024 * 1024;
const TELEMETRY_MAX_FULL_TEXT_UTF8_BYTES = 1024 * 1024;
const TELEMETRY_MAX_POST_BODY_BYTES = 2 * 1024 * 1024;
const TELEMETRY_SYNC_TIMEOUT_MS = 8000;
const TAB1_AUTO_SYNC_DEBOUNCE_MS = 900;
const MAX_CORRECTION_PACKET_BYTES = 262144;
const MAX_CORRECTION_ENTRIES = 120;

const ALLOWED_CORRECTION_TOP_KEYS = new Set([
  "schema", "packetId", "benchSessionId", "pieceId",
  "expectedRevision", "expectedDraftFingerprint", "sourceLabel", "entries"
]);

export function generateTab1SessionId() {
  let randPart = "";
  try {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      randPart = crypto.randomUUID().replace(/[^A-Za-z0-9_-]/g, "");
    }
  } catch {
    // Fallback below
  }
  if (!randPart) {
    randPart = `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
  }
  return `t1_${Date.now()}_${randPart}`.replace(/[^A-Za-z0-9._:-]/g, "").slice(0, 96);
}

function buildCaptureIso(earliestAllowedIso) {
  const nowMs = Date.now();
  const earliestMs = typeof earliestAllowedIso === "string" ? Date.parse(earliestAllowedIso) : NaN;
  const effectiveMs = Number.isFinite(earliestMs) && earliestMs > nowMs ? earliestMs : nowMs;
  return new Date(effectiveMs).toISOString();
}

function summarizeSafePhotoMeta(piece) {
  const files = Array.isArray(piece?.photoFiles) ? piece.photoFiles : [];
  const names = files.slice(0, 5).map((f, idx) => {
    const rawName = typeof f?.name === "string" ? f.name.trim() : `photo_${idx + 1}`;
    return rawName.replace(/^.*[\\/]/, "").slice(0, 120);
  });
  return {
    photoCount: files.length,
    photoFileNames: names,
    leadMimeType: typeof files[0]?.type === "string" && files[0].type ? files[0].type.slice(0, 64) : (typeof piece?.imageMimeType === "string" && piece.imageMimeType ? piece.imageMimeType.slice(0, 64) : null),
    hasLeadImageData: Boolean(files.length > 0 || (typeof piece?.imageBase64 === "string" && piece.imageBase64.length > 0)),
    sidekickCanViewLocalPixels: false,
    stagedUploadConnected: false,
    perPhotoAltConnected: false
  };
}

function isFieldManualLocked(piece, manualSharedEdits, key, destKey) {
  const pieceLocks = piece?.manualPieceEdits || {};
  const sharedLocks = manualSharedEdits || {};
  return Boolean(
    pieceLocks[key] ||
    pieceLocks[destKey] ||
    pieceLocks[`custom.${key}`] ||
    (!PER_PIECE_KEYS.has(key) && (sharedLocks[key] || sharedLocks[destKey] || sharedLocks[`custom.${key}`]))
  );
}

export function buildTab1LiveSnapshotSpec({
  benchSessionId,
  pieces = [],
  activePiece = null,
  sharedFields = {},
  sharedRecordedSources = {},
  manualSharedEdits = {},
  intakeNotice = "",
  errorMessage = "",
  statusMessage = "",
  isBusy = false,
  fetcherStates = {},
  templateAuditSummary = null,
  lastCorrectionReceipt = null,
  lastRepairStageReceipt = null,
  lastBindingReceipt = null
} = {}) {
  if (typeof benchSessionId !== "string" || !benchSessionId.trim() || !activePiece || !activePiece.id) {
    return null;
  }
  const cleanSessionId = benchSessionId.trim();
  const fieldsByKey = {};
  const sectionOrder = [];
  const manualEditedKeys = [];
  let populatedDraftCount = 0;

  for (let gIdx = 0; gIdx < FIELD_GROUPS.length; gIdx += 1) {
    const group = FIELD_GROUPS[gIdx];
    const drawerFieldKeys = [];
    const groupFields = Array.isArray(group.fields) ? group.fields : [];

    for (let fIdx = 0; fIdx < groupFields.length; fIdx += 1) {
      const contract = groupFields[fIdx];
      const destKey = contract.destinationKey;
      const localKey = fieldKey(contract);
      const editable = isDraftEditable(contract);
      const rawVal = draftValue(activePiece, sharedFields, contract);
      const hasVal = hasDraftValue(rawVal);
      const valStr = hasVal ? String(rawVal) : "";
      const isLocked = isFieldManualLocked(activePiece, manualSharedEdits, localKey, destKey);
      const sourceMeta =
        activePiece?.recordedSources?.[localKey] ||
        (!PER_PIECE_KEYS.has(localKey) ? sharedRecordedSources?.[localKey] : null) ||
        null;
      const isParked = contract.batchStage === "PARKED_EXCLUDED_READ_ONLY";
      const isProtected = contract.batchStage === "PROTECTED_READ_ONLY";

      if (hasVal) populatedDraftCount += 1;
      if (isLocked && !manualEditedKeys.includes(destKey)) manualEditedKeys.push(destKey);

      drawerFieldKeys.push(destKey);
      fieldsByKey[destKey] = {
        key: destKey,
        section: group.heading,
        drawerId: group.drawerId,
        label: contract.label,
        registryOwner: contract.owner || "PRODUCT",
        registryRole: isProtected
          ? "PROTECTED_DATA"
          : isParked
            ? "EXCLUDED_INPUT"
            : "PRIMARY_CANDIDATE_DESTINATION",
        ownershipScope: PER_PIECE_KEYS.has(localKey) ? "per_piece" : "shared_batch",
        ...(isParked ? { isParkedExcluded: true } : {}),
        ...(isProtected ? { isProtectedAppData: true } : {}),
        rawStoredBaseline: {
          evidenceAvailable: false,
          exists: false,
          presence: "unsaved_intake_draft",
          value: null
        },
        evaluatedBaseline: {
          currentExists: false,
          displayValue: "Unsaved Tab 1 intake draft (not saved in Shopify)"
        },
        workingState: {
          proposalExists: hasVal,
          isProposed: hasVal,
          proposedValue: hasVal ? valStr : null,
          ...(hasVal ? { proposalStatus: "proposed" } : {}),
          ...(sourceMeta?.source ? { source: sourceMeta.source } : {}),
          ...(sourceMeta?.stage ? { stage: sourceMeta.stage } : {}),
          ...(isLocked ? { isManualEdit: true } : {}),
          ...(hasVal && editable ? { contentNeedsReview: true } : {})
        },
        statusAndHolds: {
          fieldStatus: hasVal ? "Proposed" : "Unchanged",
          connectionStatus: editable ? "Tab 1 Local Intake Draft" : "Read-Only Contract (Tab 1)",
          writeCapability: contract.writeCapability,
          batchStage: contract.batchStage,
          expectedType: contract.expectedType,
          ...(isParked ? { isParkedExcluded: true } : {}),
          ...(isProtected ? { isProtectedAppData: true } : {}),
          ...(!editable ? { hasContractOrOwnerHold: true, isPendingReadOnly: true } : {})
        }
      };
    }

    sectionOrder.push({
      sectionTitle: group.heading,
      drawerId: group.drawerId,
      fieldKeys: drawerFieldKeys
    });
  }

  const activePieceLabel = hasDraftValue(activePiece.piece_name)
    ? String(activePiece.piece_name)
    : String(activePiece.id);
  const displayTitle = hasDraftValue(activePiece.native_title)
    ? String(activePiece.native_title)
    : (hasDraftValue(activePiece.canonical_title) ? String(activePiece.canonical_title) : activePieceLabel);
  const activePhotoMeta = summarizeSafePhotoMeta(activePiece);
  const linkedSavedProductId = isExactProductGid(activePiece.productId) ? activePiece.productId : null;

  const pieceRoster = (Array.isArray(pieces) ? pieces : []).map((p, idx) => ({
    index: idx + 1,
    pieceId: String(p?.id || ""),
    pieceName: hasDraftValue(p?.piece_name) ? String(p.piece_name) : "",
    nativeTitle: hasDraftValue(p?.native_title) ? String(p.native_title) : (hasDraftValue(p?.canonical_title) ? String(p.canonical_title) : ""),
    linkedProductId: isExactProductGid(p?.productId) ? p.productId : null,
    status: typeof p?.status === "string" ? p.status : "DRAFT",
    photoCount: Array.isArray(p?.photoFiles) ? p.photoFiles.length : 0,
    hasDescriptionSuggestion: hasDraftValue(p?.descriptionSuggestion),
    hasScanError: hasDraftValue(p?.scanError),
    isActive: p?.id === activePiece.id
  }));

  const snapshotBodyWithoutRevision = {
    schemaVersion: 1,
    stateKind: TAB1_TELEMETRY_MODE,
    surface: "tab1_new_product_intake",
    selectionState: TAB1_SELECTION_STATE,
    productId: null,
    linkedSavedProductId,
    activePieceId: String(activePiece.id),
    productTitle: `Tab 1 Draft: ${displayTitle}`.slice(0, 240),
    pieceName: activePieceLabel,
    manifestLoaded: false,
    baselineState: "unsaved_intake_draft",
    baselineEventKind: isBusy ? "busy" : "idle",
    productQueueStatus: lastRepairStageReceipt?.state || null,
    dataAuthorityNote:
      "Unsaved Tab 1 browser intake draft (productId is null; not created or saved in Shopify). Volatile single-process RAM only. Local photo File blobs, imageBase64, and blob URLs are strictly excluded; Sidekick cannot view local pixels through telemetry.",
    systemStatus: {
      contractVersion: BENCH_V2_CONTRACT_VERSION,
      surface: "tab1_new_product_intake",
      isBusy: Boolean(isBusy),
      fetcherStates: {
        titleParse: fetcherStates.titleParse || "idle",
        geoLookup: fetcherStates.geoLookup || "idle",
        visionScan: fetcherStates.visionScan || "idle",
        description: fetcherStates.description || "idle",
        repairStage: fetcherStates.repairStage || "idle"
      },
      intakeNotice: hasDraftValue(intakeNotice) ? String(intakeNotice).slice(0, 600) : null,
      errorMessage: hasDraftValue(errorMessage) ? String(errorMessage).slice(0, 600) : null,
      statusMessage: hasDraftValue(statusMessage) ? String(statusMessage).slice(0, 600) : null,
      activePieceScanError: hasDraftValue(activePiece.scanError) ? String(activePiece.scanError).slice(0, 600) : null,
      writeCapabilitiesStatus: {
        telemetryObservationConnected: true,
        sidekickVisualAccessToLocalPhotos: false,
        manualDraftCorrectionImportConnected: true,
        assistantExposedTab1WriteToolConnected: false,
        durableRepairQueueStageConnectedForExistingProductId: true,
        productCreateConnected: false,
        verifiedDraftBindingConnected: true,
        photoUploadConnected: false,
        perPhotoMediaAltSaveConnected: false,
        channelPublishConnected: false
      },
      capabilityMatrix: {
        telemetryObservation: "connected_in_use",
        draftCorrectionImport: "connected_in_use",
        verifiedDraftBinding: "connected_in_use",
        durableRepairQueueStage: "connected_in_use",
        gatewayAdminWriteExecute: "available_unused",
        productCreate: "blocked",
        photoUpload: "blocked",
        channelPublish: "blocked"
      },
      moduleId: TAB1_MODULE_ID,
      contractVersion: TAB1_CONTRACT_VERSION
    },
    diagnosticsStats: {
      totalContractFields: templateAuditSummary?.totalLogicalCapabilities ?? Object.keys(fieldsByKey).length,
      totalFieldsInSnapshotMap: Object.keys(fieldsByKey).length,
      populatedDraftCount,
      pieceCount: pieceRoster.length,
      mediaPhotoCount: activePhotoMeta.photoCount,
      photoMetadata: activePhotoMeta,
      pieceRoster,
      workflowContext: {
        primary_use: hasDraftValue(sharedFields.primary_use) ? String(sharedFields.primary_use) : "",
        origin_story_present: hasDraftValue(activePiece.origin_story) || hasDraftValue(sharedFields.origin_story),
        origin_handle: hasDraftValue(activePiece.origin_page_handle) ? String(activePiece.origin_page_handle) : (hasDraftValue(sharedFields.origin_page_handle) ? String(sharedFields.origin_page_handle) : (hasDraftValue(activePiece.origin_handle) ? String(activePiece.origin_handle) : (hasDraftValue(sharedFields.origin_handle) ? String(sharedFields.origin_handle) : ""))),
        bench_flaws_present: hasDraftValue(activePiece.honest_flaws_and_character),
        descriptionSuggestionPresent: hasDraftValue(activePiece.descriptionSuggestion),
        descriptionSuggestionText: hasDraftValue(activePiece.descriptionSuggestion) ? String(activePiece.descriptionSuggestion) : ""
      },
      ...(lastCorrectionReceipt ? { lastCorrectionReceipt } : {}),
      ...(lastRepairStageReceipt ? { lastRepairStageReceipt } : {}),
      ...(lastBindingReceipt ? { lastBindingReceipt } : {})
    },
    manualEditedKeys,
    explicitlyApprovedKeys: [],
    keepOriginalKeys: [],
    standardizedReferenceState: null,
    saveVerificationEvidence: {
      hasRepairAttemptInSession: Boolean(lastRepairStageReceipt),
      lastRepairBatchId: lastRepairStageReceipt?.batchId || null,
      lastRepairState: lastRepairStageReceipt?.state || null,
      shopifySaved: false
    },
    sectionOrder,
    fieldsByKey
  };

  const contentFingerprint = JSON.stringify({
    benchSessionId: cleanSessionId,
    selectionState: TAB1_SELECTION_STATE,
    activePieceId: String(activePiece.id),
    snapshotBodyWithoutRevision
  });

  return {
    benchSessionId: cleanSessionId,
    selectionState: TAB1_SELECTION_STATE,
    activePieceId: String(activePiece.id),
    productId: null,
    productTitle: snapshotBodyWithoutRevision.productTitle,
    baselineLoadedAt: null,
    snapshotBodyWithoutRevision,
    contentFingerprint
  };
}

export function validateAndApplyTab1DraftCorrectionPacket({
  rawJsonText,
  expectedSessionId,
  expectedPieceId,
  currentAcknowledgedRevision = 0,
  currentObservedFingerprint = null,
  appliedPacketIds = null,
  piece = null,
  sharedFields = {},
  manualSharedEdits = {}
} = {}) {
  const fail = (reasons, packetId = null) => ({
    ok: false,
    receipt: {
      ok: false,
      status: "rejected",
      packetId,
      benchSessionId: expectedSessionId || null,
      pieceId: expectedPieceId || null,
      shopifySaved: false,
      appliedKeys: [],
      heldManualKeys: [],
      reasons: Array.isArray(reasons) ? reasons : [String(reasons || "Invalid packet.")],
      completedAt: new Date().toISOString()
    }
  });

  if (typeof rawJsonText !== "string" || !rawJsonText.trim()) {
    return fail(["Correction packet JSON cannot be empty."]);
  }
  if (measureUtf8BytesClient(rawJsonText) > MAX_CORRECTION_PACKET_BYTES) {
    return fail(["Correction packet exceeds 256 KiB safety cap."]);
  }
  let parsed;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch {
    return fail(["Correction packet is not valid JSON."]);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return fail(["Correction packet root must be a JSON object."]);
  }
  for (const k of Object.keys(parsed)) {
    if (!ALLOWED_CORRECTION_TOP_KEYS.has(k)) {
      return fail([`Unsupported top-level key "${k}" in correction packet.`]);
    }
  }
  if (parsed.schema !== TAB1_DRAFT_CORRECTION_SCHEMA) {
    return fail([`Packet schema must be "${TAB1_DRAFT_CORRECTION_SCHEMA}".`]);
  }
  const packetId = typeof parsed.packetId === "string" ? parsed.packetId.trim() : "";
  if (!packetId || packetId.length > 160) {
    return fail(["Packet requires a non-empty packetId (up to 160 chars)."]);
  }
  if (appliedPacketIds && typeof appliedPacketIds.has === "function" && appliedPacketIds.has(packetId)) {
    return fail([`Duplicate execution blocked: packetId "${packetId}" was already applied in this session.`], packetId);
  }
  if (parsed.benchSessionId !== expectedSessionId) {
    return fail([`Stale or mismatched benchSessionId (expected "${expectedSessionId}").`], packetId);
  }
  if (String(parsed.pieceId ?? "") !== String(expectedPieceId ?? "")) {
    return fail([`Stale or mismatched pieceId (expected "${expectedPieceId}").`], packetId);
  }
  if (parsed.expectedRevision !== undefined && parsed.expectedRevision !== null) {
    if (!Number.isSafeInteger(parsed.expectedRevision) || parsed.expectedRevision !== currentAcknowledgedRevision) {
      return fail([`Stale revision rejected: packet expected rev ${parsed.expectedRevision}, active acknowledged rev is ${currentAcknowledgedRevision}.`], packetId);
    }
  }
  if (parsed.expectedDraftFingerprint !== undefined && parsed.expectedDraftFingerprint !== null) {
    if (typeof parsed.expectedDraftFingerprint !== "string" || parsed.expectedDraftFingerprint !== currentObservedFingerprint) {
      return fail(["Stale draft rejected: local Tab 1 draft changed after packet was prepared."], packetId);
    }
  }
  if (!Array.isArray(parsed.entries) || parsed.entries.length === 0 || parsed.entries.length > MAX_CORRECTION_ENTRIES) {
    return fail([`Packet entries must be an array of 1..${MAX_CORRECTION_ENTRIES} items.`], packetId);
  }
  if (!piece || typeof piece !== "object") {
    return fail(["Active Tab 1 piece state is missing."], packetId);
  }

  const sourceLabel = typeof parsed.sourceLabel === "string" && parsed.sourceLabel.trim()
    ? parsed.sourceLabel.trim().slice(0, 80)
    : "Draft Correction Packet";
  const nextSharedFields = { ...sharedFields };
  let nextPiece = { ...piece };
  const sharedSourceUpdates = [];
  const appliedKeys = [];
  const heldManualKeys = [];
  const errors = [];

  for (let i = 0; i < parsed.entries.length; i += 1) {
    const entry = parsed.entries[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      errors.push(`Entry #${i + 1} must be an object.`);
      continue;
    }
    const rawKey = typeof entry.key === "string" ? entry.key.trim() : "";
    if (!rawKey) {
      errors.push(`Entry #${i + 1} missing key.`);
      continue;
    }
    const normalizedRaw = rawKey === "canonical_title" ? "native_title" : rawKey;
    const contract = contractForKey(normalizedRaw);
    const localKey = contract ? fieldKey(contract) : normalizedRaw;
    const isContext = CONTEXT_KEYS.has(localKey);
    if (!isContext && !isDraftEditable(contract)) {
      errors.push(`Entry "${rawKey}" targets a read-only, Shopify-reference, or unsupported destination.`);
      continue;
    }
    if (entry.value === undefined || entry.value === null || (typeof entry.value !== "string" && typeof entry.value !== "number")) {
      errors.push(`Entry "${rawKey}" value must be a string or finite number (explicit "" allowed to clear unlocked fields).`);
      continue;
    }
    if (typeof entry.value === "number" && !Number.isFinite(entry.value)) {
      errors.push(`Entry "${rawKey}" numeric value must be finite.`);
      continue;
    }
    const valStr = String(entry.value);
    const targetScope = entry.scope === "shared" || entry.scope === "piece"
      ? entry.scope
      : (PER_PIECE_KEYS.has(localKey) || localKey === "honest_flaws_and_character" ? "piece" : "shared");
    if (targetScope === "shared" && PER_PIECE_KEYS.has(localKey)) {
      errors.push(`Entry "${rawKey}" is per-piece owned and cannot target shared scope.`);
      continue;
    }
    const destKey = contract ? contract.destinationKey : localKey;
    const isLocked = isFieldManualLocked(nextPiece, manualSharedEdits, localKey, destKey);
    if (isLocked) {
      heldManualKeys.push(localKey);
      continue;
    }
    if (targetScope === "piece") {
      // Operator-submitted manual JSON draft correction: editable/unlocked checks already
      // passed above, so manual-only measurement/native destinations are staged without
      // loosening updateDraftField's AI-blocking guard or setting manualPieceEdits locks.
      nextPiece = {
        ...nextPiece,
        [localKey]: valStr,
        ...(localKey === "native_title" ? { canonical_title: valStr } : {}),
        recordedSources: {
          ...(nextPiece.recordedSources || {}),
          [localKey]: { source: sourceLabel, stage: "Tab1DraftCorrection" }
        }
      };
    } else {
      nextSharedFields[localKey] = valStr;
      sharedSourceUpdates.push({ key: localKey, source: sourceLabel, stage: "Tab1DraftCorrection" });
    }
    appliedKeys.push(localKey);
  }

  if (errors.length > 0) {
    return fail(errors, packetId);
  }

  return {
    ok: true,
    didUpdatePiece: nextPiece !== piece,
    didUpdateShared: sharedSourceUpdates.length > 0,
    nextPiece,
    nextSharedFields,
    sharedSourceUpdates,
    receipt: {
      ok: true,
      status: "applied_local_draft",
      packetId,
      benchSessionId: expectedSessionId,
      pieceId: String(expectedPieceId),
      shopifySaved: false,
      appliedKeys,
      heldManualKeys,
      reasons: [],
      completedAt: new Date().toISOString()
    }
  };
}

export function normalizeDraftProductIdInput(rawInput) {
  if (typeof rawInput !== "string") {
    return { ok: false, productId: null, reason: "Product ID must be provided as a string (numeric IDs must stay strings to avoid precision loss)." };
  }
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: false, productId: null, reason: "Enter a Shopify Draft product ID or gid://shopify/Product/<digits>." };
  if (isExactProductGid(trimmed)) return { ok: true, productId: trimmed, reason: null };
  if (/^\d{1,30}$/.test(trimmed)) return { ok: true, productId: `gid://shopify/Product/${trimmed}`, reason: null };
  return { ok: false, productId: null, reason: "Invalid product ID format. Use gid://shopify/Product/<digits> or digits only." };
}

export function verifyDraftProductResponseDecision(data, pending, revision, pieces = []) {
  if (!Array.isArray(pieces) || !pending || !pieces.some((p) => p && p.id === pending.pieceId)) return "ignore";
  if (!data || typeof data !== "object" || Array.isArray(data)) return "ignore";
  if (pending.draftRevision === null || pending.draftRevision === undefined || String(pending.draftRevision) !== String(revision)) return "ignore";
  if (data.success === false && data.intent === "unknown" && data.preCorrelationError === true && data.requestId === undefined) return "error";
  if (data.requestId !== pending.requestId || String(data.draftRevision) !== String(pending.draftRevision)) return "ignore";
  if (data.intent !== "verifyDraftProduct" && data.intent !== "unknown") return "ignore";
  if (data.pieceId && String(data.pieceId) !== String(pending.pieceId)) return "ignore";
  return data.success === true && data.verified === true ? "success" : "error";
}

export function bindDraftProductIdToTab1Piece({
  pieces = [],
  activePieceId = "",
  rawProductId = "",
  verifiedProduct = null,
  expectedSessionId = "",
  currentSessionId = "",
  expectedRevision = null,
  currentRevision = null,
  isBusy = false,
  rebindConfirmed = false,
  requestId = null
} = {}) {
  const reqId = requestId || `t1bind_${Date.now().toString(36)}`;
  const mkFail = (status, reason, extra = {}) => ({
    ok: false, moduleId: TAB1_MODULE_ID, contractVersion: TAB1_CONTRACT_VERSION, requestId: reqId,
    status, shopifySaved: false, nextPieces: pieces,
    receipt: { ok: false, moduleId: TAB1_MODULE_ID, contractVersion: TAB1_CONTRACT_VERSION, requestId: reqId, status, pieceId: String(activePieceId || ""), productId: extra.productId || null, previousProductId: extra.previousProductId || null, shopifySaved: false, reason, completedAt: new Date().toISOString() }
  });
  if (isBusy) return mkFail("blocked_busy", "Wait for active intake requests to finish before binding a Draft product ID.");
  if (expectedSessionId && currentSessionId && expectedSessionId !== currentSessionId) return mkFail("stale_session", "Stale bench session rejected; local draft preserved.");
  if (expectedRevision !== null && currentRevision !== null && Number(expectedRevision) !== Number(currentRevision)) return mkFail("stale_revision", "Stale draft revision rejected; re-verify before binding.");
  const targetIdx = Array.isArray(pieces) ? pieces.findIndex((p) => p && p.id === activePieceId) : -1;
  if (targetIdx === -1) return mkFail("missing_active_piece", "Selected active piece not found; local draft preserved.");
  const norm = normalizeDraftProductIdInput(rawProductId);
  if (!norm.ok) return mkFail("invalid_product_id", norm.reason);
  const normalizedGid = norm.productId;
  if (!verifiedProduct || typeof verifiedProduct !== "object" || verifiedProduct.verified !== true) {
    return mkFail("unverified_product", verifiedProduct?.error || "Product must be verified in the connected Shopify store as DRAFT before binding.", { productId: normalizedGid });
  }
  if (verifiedProduct.productId !== normalizedGid) {
    return mkFail("verification_id_mismatch", "Verified product ID does not match requested Draft ID.", { productId: normalizedGid });
  }
  if (String(verifiedProduct.productStatus || "").toUpperCase() !== "DRAFT") {
    return mkFail("not_draft", `Product ${normalizedGid} has status "${verifiedProduct.productStatus || "UNKNOWN"}" (must be DRAFT). Local draft preserved.`, { productId: normalizedGid });
  }
  const dupOwner = pieces.find((p) => p && p.id !== activePieceId && p.productId === normalizedGid);
  if (dupOwner) {
    return mkFail("duplicate_product_binding", `Product ${normalizedGid} is already bound to another piece (${dupOwner.piece_name || dupOwner.id}).`, { productId: normalizedGid });
  }
  const active = pieces[targetIdx];
  const prevId = isExactProductGid(active.productId) ? active.productId : null;
  if (prevId === normalizedGid && active.draftBindingVerification?.verified === true && active.draftBindingVerification?.productId === normalizedGid) {
    const receipt = { ok: true, moduleId: TAB1_MODULE_ID, contractVersion: TAB1_CONTRACT_VERSION, requestId: reqId, status: "already_bound", pieceId: String(active.id), productId: normalizedGid, previousProductId: prevId, productTitle: verifiedProduct.productTitle || "", productStatus: "DRAFT", shopifySaved: false, reason: "Already bound to this verified Draft.", completedAt: new Date().toISOString() };
    return { ok: true, moduleId: TAB1_MODULE_ID, contractVersion: TAB1_CONTRACT_VERSION, requestId: reqId, status: "already_bound", shopifySaved: false, nextPieces: pieces, nextPiece: active, receipt };
  }
  if (prevId && prevId !== normalizedGid && rebindConfirmed !== true) {
    return mkFail("rebind_confirmation_required", `Piece is already bound to ${prevId}. Confirm explicit rebind before replacing with ${normalizedGid}.`, { productId: normalizedGid, previousProductId: prevId });
  }
  const verifiedAt = new Date().toISOString();
  const nextPiece = {
    ...active,
    productId: normalizedGid,
    draftBindingVerification: {
      verified: true,
      productId: normalizedGid,
      productStatus: "DRAFT",
      productTitle: typeof verifiedProduct.productTitle === "string" ? verifiedProduct.productTitle : "",
      productHandle: typeof verifiedProduct.productHandle === "string" ? verifiedProduct.productHandle : "",
      verifiedAt,
      requestId: reqId
    }
  };
  const nextPieces = pieces.map((p, idx) => (idx === targetIdx ? nextPiece : p));
  const receipt = { ok: true, moduleId: TAB1_MODULE_ID, contractVersion: TAB1_CONTRACT_VERSION, requestId: reqId, status: prevId ? "rebound_verified_draft" : "bound_verified_draft", pieceId: String(active.id), productId: normalizedGid, previousProductId: prevId, productTitle: nextPiece.draftBindingVerification.productTitle, productStatus: "DRAFT", shopifySaved: false, reason: "", completedAt: verifiedAt };
  return { ok: true, moduleId: TAB1_MODULE_ID, contractVersion: TAB1_CONTRACT_VERSION, requestId: reqId, status: receipt.status, shopifySaved: false, nextPieces, nextPiece, receipt };
}

export function buildTab1RepairQueueBatch({
  piece = null,
  sharedFields = {},
  benchSessionId = "",
  acknowledgedRevision = 0,
  requireVerifiedDraft = false
} = {}) {
  if (!piece || !isExactProductGid(piece.productId)) {
    return {
      ok: false,
      code: "missing_saved_product_id",
      message: "Active Tab 1 piece has no saved Shopify productId. Product creation requires an authorized productCreate writer (none exists in this codebase)."
    };
  }
  if (requireVerifiedDraft) {
    const v = piece.draftBindingVerification;
    if (!v || v.verified !== true || v.productId !== piece.productId || String(v.productStatus || "").toUpperCase() !== "DRAFT") {
      return {
        ok: false,
        code: "unverified_draft_product_id",
        message: "Bound productId is not verified as an existing DRAFT product in the connected store. Verify & Bind before staging."
      };
    }
  }
  const productId = piece.productId;
  const items = [];
  const productPayload = { productId };
  let hasNativeField = false;

  const titleVal = hasDraftValue(piece.native_title) ? String(piece.native_title) : (hasDraftValue(piece.canonical_title) ? String(piece.canonical_title) : "");
  if (hasDraftValue(titleVal)) { productPayload.title = titleVal; hasNativeField = true; }
  if (hasDraftValue(piece.native_description)) { productPayload.descriptionHtml = String(piece.native_description); hasNativeField = true; }
  if (hasDraftValue(sharedFields.primary_use)) { productPayload.productType = String(sharedFields.primary_use); hasNativeField = true; }
  const seoObj = {};
  if (hasDraftValue(piece.native_seo_title)) seoObj.title = String(piece.native_seo_title);
  if (hasDraftValue(piece.native_seo_description)) seoObj.description = String(piece.native_seo_description);
  if (Object.keys(seoObj).length > 0) { productPayload.seo = seoObj; hasNativeField = true; }

  if (hasNativeField) {
    items.push({
      kind: "product_update",
      label: `Tab 1 native fields (${piece.piece_name || piece.id})`.slice(0, 200),
      reason: `Staged from Tab 1 session ${benchSessionId} rev ${acknowledgedRevision} for merchant review on /app/repair-queue.`,
      payload: productPayload
    });
  }

  const metafields = [];
  for (let gIdx = 0; gIdx < FIELD_GROUPS.length; gIdx += 1) {
    const groupFields = FIELD_GROUPS[gIdx].fields || [];
    for (let fIdx = 0; fIdx < groupFields.length; fIdx += 1) {
      const contract = groupFields[fIdx];
      if (!isDraftEditable(contract) || contract.namespace !== "custom" || contract.owner !== "PRODUCT") continue;
      const val = draftValue(piece, sharedFields, contract);
      if (!hasDraftValue(val)) continue;
      const valStr = String(val);
      let formatted = valStr;
      if (contract.expectedType === "list.single_line_text_field") {
        formatted = valStr.trim().startsWith("[") ? valStr.trim() : JSON.stringify([valStr]);
      }
      metafields.push({
        ownerId: productId,
        namespace: contract.namespace,
        key: contract.key,
        type: contract.expectedType,
        value: formatted
      });
    }
  }

  for (let i = 0; i < metafields.length; i += 25) {
    const slice = metafields.slice(i, i + 25);
    items.push({
      kind: "metafields_set",
      label: `Tab 1 custom metafields ${i + 1}-${i + slice.length} (${piece.piece_name || piece.id})`.slice(0, 200),
      reason: `Staged from Tab 1 session ${benchSessionId} rev ${acknowledgedRevision} for merchant review on /app/repair-queue.`,
      payload: { metafields: slice }
    });
  }

  if (items.length === 0) {
    return {
      ok: false,
      code: "no_stageable_fields",
      message: "No populated Repair Queue-compatible fields found on the active piece."
    };
  }

  const batchTitle = `Tab 1 Intake Stage: ${piece.piece_name || piece.id}`.slice(0, 160);
  const summary = `Session ${benchSessionId} | rev ${acknowledgedRevision} | product ${productId} | ${items.length} item(s). Review and Save on /app/repair-queue.`.slice(0, 600);
  const batchFingerprint = JSON.stringify({ productId, items });
  return { ok: true, batchTitle, summary, items, batchFingerprint };
}

export function useTab1LiveTelemetryPublisher({
  benchSessionId,
  pieces = [],
  activePiece = null,
  sharedFields = {},
  sharedRecordedSources = {},
  manualSharedEdits = {},
  intakeNotice = "",
  errorMessage = "",
  statusMessage = "",
  isBusy = false,
  fetcherStates = {},
  templateAuditSummary = null,
  lastCorrectionReceipt = null,
  lastRepairStageReceipt = null,
  lastBindingReceipt = null
} = {}) {
  const isMountedRef = useRef(true);
  const sessionIdRef = useRef(benchSessionId);
  sessionIdRef.current = benchSessionId;
  const activePieceIdRef = useRef(activePiece?.id || null);
  activePieceIdRef.current = activePiece?.id || null;
  const isBusyRef = useRef(Boolean(isBusy));
  isBusyRef.current = Boolean(isBusy);

  const benchRevisionRef = useRef(0);
  const generationTokenRef = useRef(0);
  const activeSyncTokenRef = useRef(null);
  const activeAbortRef = useRef(null);
  const isSyncInFlightRef = useRef(false);
  const slotExposureStateRef = useRef("never_dispatched");

  const latestSpecRef = useRef(null);
  const lastObservedFpRef = useRef(null);
  const lastChangedAtRef = useRef(null);
  const lastAckFpRef = useRef(null);
  const lastAckMetaRef = useRef(null);
  const lastErrorRef = useRef(null);

  const [syncVersion, setSyncVersion] = useState(0);
  const bumpSyncVersion = useCallback(() => {
    if (isMountedRef.current) setSyncVersion(v => v + 1);
  }, []);

  const dispatchUnmountClear = useCallback(() => {
    const sid = sessionIdRef.current;
    if (typeof sid !== "string" || !sid.trim()) return;
    if (slotExposureStateRef.current === "never_dispatched" || slotExposureStateRef.current === "cleared_confirmed") return;
    benchRevisionRef.current = Math.max(1, benchRevisionRef.current + 1);
    const rev = benchRevisionRef.current;
    const nowIso = new Date().toISOString();
    slotExposureStateRef.current = "exposed_unconfirmed";
    try {
      fetch(TELEMETRY_ENDPOINT_PATH, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        keepalive: true,
        body: JSON.stringify({
          liveState: {
            mode: TAB1_TELEMETRY_MODE,
            benchSessionId: sid.trim(),
            benchRevision: rev,
            selectionState: "none",
            productId: null,
            clientStateChangedAt: nowIso
          }
        })
      }).catch(() => {});
    } catch {
      // Keepalive unmount clear is best-effort
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      queueMicrotask(() => {
        if (!isMountedRef.current) dispatchUnmountClear();
      });
    };
  }, [dispatchUnmountClear]);

  useEffect(() => {
    const built = buildTab1LiveSnapshotSpec({
      benchSessionId: sessionIdRef.current,
      pieces,
      activePiece,
      sharedFields,
      sharedRecordedSources,
      manualSharedEdits,
      intakeNotice,
      errorMessage,
      statusMessage,
      isBusy,
      fetcherStates,
      templateAuditSummary,
      lastCorrectionReceipt,
      lastRepairStageReceipt,
      lastBindingReceipt
    });
    if (!built) return;
    if (built.contentFingerprint === lastObservedFpRef.current && latestSpecRef.current) {
      return;
    }
    const changedAtIso = new Date().toISOString();
    lastObservedFpRef.current = built.contentFingerprint;
    lastChangedAtRef.current = changedAtIso;
    latestSpecRef.current = { ...built, clientStateChangedAt: changedAtIso };
    bumpSyncVersion();
  }, [
    pieces, activePiece, sharedFields, sharedRecordedSources, manualSharedEdits,
    intakeNotice, errorMessage, statusMessage, isBusy, fetcherStates,
    templateAuditSummary, lastCorrectionReceipt, lastRepairStageReceipt, lastBindingReceipt, bumpSyncVersion
  ]);

  const handleSyncForSidekick = useCallback(async (opts = {}) => {
    const trigger = typeof opts?.trigger === "string" && opts.trigger.trim() ? opts.trigger.trim() : "manual";
    const callerSignal = opts?.signal || null;
    const sid = typeof sessionIdRef.current === "string" ? sessionIdRef.current.trim() : "";
    if (callerSignal?.aborted) {
      return { status: "superseded", ackFingerprint: null, errorCode: "caller_aborted" };
    }
    if (isSyncInFlightRef.current) {
      return { status: "skipped", ackFingerprint: null, errorCode: "sync_in_flight" };
    }
    if (isBusyRef.current) {
      return { status: "skipped", ackFingerprint: null, errorCode: "intake_fetcher_busy" };
    }
    const spec = latestSpecRef.current;
    if (!sid || !spec) {
      return { status: "skipped", ackFingerprint: null, errorCode: "snapshot_spec_not_ready" };
    }

    const sentFp = spec.contentFingerprint;
    const sentChangedAt = lastChangedAtRef.current || spec.clientStateChangedAt;
    const sentCapturedAt = buildCaptureIso(sentChangedAt);
    const sentBody = spec.snapshotBodyWithoutRevision;
    const sentTitle = spec.productTitle;

    generationTokenRef.current += 1;
    const reqToken = generationTokenRef.current;
    activeSyncTokenRef.current = reqToken;
    isSyncInFlightRef.current = true;
    lastErrorRef.current = null;
    benchRevisionRef.current = Math.max(1, benchRevisionRef.current + 1);
    let activeRev = benchRevisionRef.current;
    bumpSyncVersion();

    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    activeAbortRef.current = controller;
    let timedOut = false;
    let callerAborted = false;
    const onCallerAbort = () => {
      callerAborted = true;
      if (activeSyncTokenRef.current === reqToken) {
        activeSyncTokenRef.current = null;
        isSyncInFlightRef.current = false;
        try { controller?.abort(); } catch {}
      }
    };
    if (callerSignal) {
      if (callerSignal.aborted) onCallerAbort();
      else callerSignal.addEventListener("abort", onCallerAbort, { once: true });
    }
    const timeoutId = setTimeout(() => {
      timedOut = true;
      try { controller?.abort(); } catch {}
    }, TELEMETRY_SYNC_TIMEOUT_MS);

    const isCurrent = () => Boolean(
      !callerAborted && !callerSignal?.aborted && isMountedRef.current &&
      sessionIdRef.current === sid && activeSyncTokenRef.current === reqToken
    );

    const postOnce = async (revToSend) => {
      const fullSnapshotObj = {
        ...sentBody,
        benchSessionId: sid,
        benchRevision: revToSend,
        selectionState: TAB1_SELECTION_STATE,
        productId: null,
        baselineLoadedAt: null,
        clientStateChangedAt: sentChangedAt
      };
      const fullText = JSON.stringify(fullSnapshotObj);
      const fullBytes = measureUtf8BytesClient(fullText);
      if (fullText.length > TELEMETRY_MAX_FULL_TEXT_CODE_UNITS || fullBytes > TELEMETRY_MAX_FULL_TEXT_UTF8_BYTES) {
        return { localOversize: true, message: `Tab 1 snapshot (${fullBytes} bytes) exceeds 1 MiB limit; refused to truncate.` };
      }
      const envelope = {
        packet: {
          productId: null,
          productTitle: sentTitle,
          mode: TAB1_TELEMETRY_MODE,
          sectionKey: TAB1_SELECTION_STATE,
          sectionLabel: "LIVE TAB 1 INTAKE DRAFT (UNSAVED — NO PRODUCT ID)",
          runIdentity: `tab1:${sid}:${spec.activePieceId}:rev${revToSend}`.slice(0, 200),
          runTimestamp: sentChangedAt,
          capturedAt: sentCapturedAt,
          clientStateChangedAt: sentChangedAt,
          benchSessionId: sid,
          benchRevision: revToSend,
          selectionState: TAB1_SELECTION_STATE,
          baselineLoadedAt: null,
          fullText
        },
        uiAudit: null,
        liveState: {
          mode: TAB1_TELEMETRY_MODE,
          benchSessionId: sid,
          benchRevision: revToSend,
          selectionState: TAB1_SELECTION_STATE,
          productId: null,
          clientStateChangedAt: sentChangedAt,
          baselineLoadedAt: null
        }
      };
      const bodyText = JSON.stringify(envelope);
      if (measureUtf8BytesClient(bodyText) > TELEMETRY_MAX_POST_BODY_BYTES) {
        return { localOversize: true, message: "Tab 1 telemetry POST exceeded 2 MiB endpoint cap; refused to truncate." };
      }
      if (!isCurrent()) return { supersededBeforeDispatch: true };
      slotExposureStateRef.current = "exposed_unconfirmed";
      const response = await fetch(TELEMETRY_ENDPOINT_PATH, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: bodyText,
        ...(controller ? { signal: controller.signal } : {})
      });
      let parsedJson = null;
      if ((response.headers.get("content-type") || "").toLowerCase().includes("application/json")) {
        try { parsedJson = await response.json(); } catch { parsedJson = null; }
      }
      return { localOversize: false, httpStatus: response.status, redirected: response.redirected, parsedJson };
    };

    try {
      let res = await postOnce(activeRev);
      if (
        isCurrent() && !res.supersededBeforeDispatch && !res.localOversize &&
        res.httpStatus === 409 && res.parsedJson?.code === "stale_bench_revision" &&
        Number.isSafeInteger(res.parsedJson?.highestRevision) && res.parsedJson.highestRevision >= activeRev
      ) {
        activeRev = res.parsedJson.highestRevision + 1;
        benchRevisionRef.current = Math.max(benchRevisionRef.current, activeRev);
        res = await postOnce(activeRev);
      }
      if (!isCurrent() || res.supersededBeforeDispatch) {
        return { status: "superseded", ackFingerprint: null, errorCode: callerAborted ? "caller_aborted" : "request_superseded" };
      }
      if (res.localOversize) {
        lastErrorRef.current = { code: "payload_too_large_unclipped", message: res.message };
        return { status: "failed", ackFingerprint: null, errorCode: "payload_too_large_unclipped" };
      }
      const rep = res.parsedJson?.report || null;
      const ackValid = Boolean(
        (res.httpStatus === 200 || res.httpStatus === 201) &&
        res.parsedJson?.ok === true && res.parsedJson?.status === "stored" &&
        typeof rep?.reportId === "string" && rep.reportId.trim() !== "" &&
        rep.benchSessionId === sid && rep.productId === null && rep.benchRevision === activeRev
      );
      if (ackValid) {
        slotExposureStateRef.current = "acknowledged";
        benchRevisionRef.current = Math.max(benchRevisionRef.current, activeRev);
        lastAckFpRef.current = sentFp;
        lastAckMetaRef.current = {
          benchSessionId: sid,
          benchRevision: activeRev,
          reportId: rep.reportId.trim(),
          clientStateChangedAt: rep.clientStateChangedAt || sentChangedAt,
          capturedAt: rep.capturedAt || sentCapturedAt,
          serverReceivedAt: rep.serverReceivedAt || rep.storedAt || null,
          expiresAt: rep.expiresAt || null
        };
        lastErrorRef.current = null;
        return { status: "acknowledged", trigger, ackFingerprint: sentFp, reportId: rep.reportId.trim(), acknowledgedRevision: activeRev, errorCode: null };
      }
      const code = res.parsedJson?.code || (res.redirected ? "auth_redirect" : `http_${res.httpStatus}`);
      const msg = res.parsedJson?.message || `Tab 1 Sidekick sync failed (HTTP ${res.httpStatus}).`;
      lastErrorRef.current = { code, message: msg };
      return { status: "failed", ackFingerprint: null, errorCode: code };
    } catch (err) {
      if (!isCurrent()) {
        return { status: "superseded", ackFingerprint: null, errorCode: callerAborted ? "caller_aborted" : "request_superseded" };
      }
      const code = timedOut ? "request_timeout" : "network_error";
      lastErrorRef.current = { code, message: timedOut ? `Tab 1 sync timed out (${TELEMETRY_SYNC_TIMEOUT_MS}ms).` : (err?.message || "Network error during Tab 1 sync.") };
      return { status: "failed", ackFingerprint: null, errorCode: code };
    } finally {
      clearTimeout(timeoutId);
      if (callerSignal) {
        try { callerSignal.removeEventListener("abort", onCallerAbort); } catch {}
      }
      if (activeAbortRef.current === controller) activeAbortRef.current = null;
      if (activeSyncTokenRef.current === reqToken) {
        activeSyncTokenRef.current = null;
        isSyncInFlightRef.current = false;
      }
      bumpSyncVersion();
    }
  }, [bumpSyncVersion]);

  void syncVersion;

  const scopeKey = benchSessionId && activePiece?.id ? `${benchSessionId}::${activePiece.id}` : null;
  const readinessKey = `${benchSessionId || "no_sid"}::${activePiece?.id || "no_piece"}::${Array.isArray(pieces) ? pieces.length : 0}`;
  const invokeAuto = useCallback(({ signal }) => handleSyncForSidekick({ trigger: "auto", signal }), [handleSyncForSidekick]);

  useCommandCenterAutoReportScheduler({
    enabled: Boolean(scopeKey),
    scopeKey,
    candidateFingerprint: lastObservedFpRef.current,
    acknowledgedFingerprint: lastAckFpRef.current,
    isReady: Boolean(scopeKey && latestSpecRef.current),
    isBusy: Boolean(isBusy || isSyncInFlightRef.current),
    readinessKey,
    debounceMs: TAB1_AUTO_SYNC_DEBOUNCE_MS,
    invokePublish: invokeAuto
  });

  const ackMeta = lastAckMetaRef.current;
  const hasUnsynced = Boolean(lastObservedFpRef.current && lastObservedFpRef.current !== lastAckFpRef.current);
  let state = "not_synced";
  let message = "Unsaved local Tab 1 draft (not synced to Sidekick RAM yet).";
  if (isSyncInFlightRef.current) {
    state = "syncing";
    message = "Syncing Tab 1 unsaved draft to Sidekick process RAM...";
  } else if (lastErrorRef.current) {
    state = "error";
    message = lastErrorRef.current.message;
  } else if (hasUnsynced) {
    state = "unsynced";
    message = ackMeta ? `Unsynced local Tab 1 edits since rev ${ackMeta.benchRevision}. Auto-syncs after 900ms quiet period or click Sync for Sidekick.` : "Unsaved local Tab 1 draft ready to sync to Sidekick RAM.";
  } else if (ackMeta && lastObservedFpRef.current && lastObservedFpRef.current === lastAckFpRef.current) {
    state = "stored";
    message = `Rev ${ackMeta.benchRevision} stored in volatile process RAM (expires ${ackMeta.expiresAt || "30m"}; not saved in Shopify).`;
  }

  return {
    telemetrySyncStatus: {
      state,
      benchSessionId,
      acknowledgedRevision: ackMeta?.benchRevision || 0,
      observedFingerprint: lastObservedFpRef.current,
      acknowledgedFingerprint: lastAckFpRef.current,
      hasUnsyncedChanges: hasUnsynced,
      isSyncInFlight: Boolean(isSyncInFlightRef.current),
      canSyncCurrentPiece: Boolean(scopeKey && latestSpecRef.current && !isSyncInFlightRef.current && !isBusy),
      reportId: ackMeta?.reportId || null,
      clientStateChangedAt: lastChangedAtRef.current,
      expiresAt: ackMeta?.expiresAt || null,
      errorCode: lastErrorRef.current?.code || null,
      message
    },
    handleSyncForSidekick
  };
}
