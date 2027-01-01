// ==========================================================================
// ROCKHOUND STUDIO — TAB 1: NEW PRODUCT INTAKE BENCH
// File: app/components/RestoredNewProductIntakeTab.jsx
// Wiring: Mounted by app/routes/app.meta-injector.jsx (<NewProductIntakeTab fetcher={intakeFetcher} />).
//         Uses meta-injector.tab1-bench-fields.jsx (multi-photo multipart Vision & correlation),
//         meta-injector.tab1-intake-draft.jsx, meta-injector.constants.jsx,
//         meta-injector.tab1-telemetry.jsx (Option A live_bench_state / unsaved_intake_draft,
//         session/piece/revision-bound draft-correction import, and existing /app/repair-queue bridge),
//         and /app/meta-injector-autofill via 4 dedicated fetchers.
//         Create Product, Photo Upload, Per-Photo Alt Save, and Publish remain disabled (no existing Admin GraphQL writers).
// ==========================================================================

import React, { useState, useEffect, useCallback, useRef } from "react";
import { BlockStack, Card, Text, TextField, Select, Button, Banner, DropZone, Spinner, Frame, Toast, InlineGrid, Divider, Badge } from "@shopify/polaris";
import { PlusIcon, MagicIcon } from "@shopify/polaris-icons";
import { useFetcher } from "react-router";
import { DEV_SHOW_ALL_TEMPLATE_FIELDS, getFieldStatus, productTypeOptions, DROPDOWN_OPTIONS } from "../utils/meta-injector.constants.jsx";
import { resolveConfigFieldDestination } from "../utils/meta-injector.matrix-domain.jsx";
import {
  hasMeaningfulValue,
  getDerivedMaterial,
  isSegmentedMarketingTitle,
  resolveIdentifierToPreserve,
  evaluateThreePartSeedBlur,
  buildTitleParseFormData
} from "../utils/meta-injector.tab1-intake-draft.jsx";
import {
  FIELD_GROUPS, PER_PIECE_KEYS, CONTEXT_KEYS, contractForKey, isDraftEditable,
  initialSharedFields, initialPieceFields, hasDraftValue, hasDatabaseGeology, draftValue, draftOptions, updateDraftField,
  summarizeScanOutcome,
  mergeDraftCandidates, mergeScanIntoTab1Piece, mergeTitleParseIntoTab1State, fieldSummary, fieldReport,
  handleScanPhoto, handleGeoLookup, handleGenerateDescription, intakeRequestContext,
  titleParseResponseDecision, scanResponseDecision, geoLookupResponseDecision, descriptionResponseDecision
} from "../utils/meta-injector.tab1-bench-fields.jsx";
import {
  generateTab1SessionId,
  useTab1LiveTelemetryPublisher,
  validateAndApplyTab1DraftCorrectionPacket,
  buildTab1RepairQueueBatch,
  normalizeDraftProductIdInput,
  verifyDraftProductResponseDecision,
  bindDraftProductIdToTab1Piece
} from "../utils/meta-injector.tab1-telemetry.jsx";

const PROTECTED_MANUAL_STORY_TITLES = [
  "the creek find",
  "the violet hour",
  "the statement"
];

function isManualStoryProtectedPiece(title, pieceName) {
  const combined = `${title ?? ""} ${pieceName ?? ""}`.toLowerCase();
  return PROTECTED_MANUAL_STORY_TITLES.some(protectedName => combined.includes(protectedName));
}

const PER_PIECE_CANONICAL_KEYS = PER_PIECE_KEYS;

const RETIRED_TAB1_KEYS = new Set([
  "artist_notes", "bench_notes", "handcrafted_by", "primary_use"
]);

const SHARED_TITLE_PARSE_IMPACT_KEYS = new Set([
  "stone_family",
  "origin_location",
  "origin_page_handle",
  "origin_handle",
  "collection_name",
  "collection_location",
  "found_object"
]);

const VISION_CONTEXT_INVALIDATING_KEYS = new Set([
  "piece_name", "native_title", "canonical_title", "stone_family", "material",
  "origin_location", "origin_page_handle", "origin_handle",
  "collection_name", "collection_location", "found_object", "origin_story"
]);

const VISION_DESCRIPTION_SUPPRESSING_KEYS = new Set([
  "treated", "treatment_status", "honest_flaws_and_character",
  "secondary_medium", "jewelry_type", "setting_ready", "bail_included",
  "chain_material", "chain_link_type", "jewelry_finding_type", "wire_material",
  "chain_cord_length_in", "dimensions_mm", "weight_grams", "whole_product_weight_grams",
  "accessory_dimensions_mm", "fitting_opening_mm", "surface_finish",
  "color", "primary_color", "secondary_colors", "color_pattern",
  "cut_and_shape", "stone_shape", "primary_use", "is_one_of_a_kind", "is_ooak",
  "native_description", "generated_description"
]);

const GEOLOGY_FIELD_KEYS = Object.freeze(
  FIELD_GROUPS
    .filter(group => typeof group.drawerId === "string" && group.drawerId.startsWith("geology_"))
    .flatMap(group => group.fields)
    .filter(field => isDraftEditable(field))
    .map(field => field.key)
);

const EMPTY_DEV_PREVIEW_PIECE = Object.freeze({ ...initialPieceFields(), id: "" });

const formatCompactDiagPreview = (val, maxLen = 110) => {
  if (val === undefined || val === null) return "Not recorded";
  const str = String(val);
  if (str.trim() === "") return "Blank";
  const singleLine = str.replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxLen) return singleLine;
  return `${singleLine.slice(0, maxLen)}… (${str.length} chars)`;
};

export function NewProductIntakeTab({ fetcher }) {
  const stageFetcher = useFetcher();
  const autoFillFetcher = useFetcher();
  const geoFetcher = useFetcher();
  const visionFetcher = useFetcher();
  const descriptionFetcher = useFetcher();

  const initialSharedState = initialSharedFields();

  const makeInitialPieceState = initialPieceFields;

  const [sharedFields, setSharedFields] = useState(initialSharedState);
  const [pieces, setPieces] = useState(() => [makeInitialPieceState()]);
  const [activePieceId, setActivePieceId] = useState("");

  const sharedRecordedSourcesRef = useRef({});
  const manualSharedEditsRef = useRef({});
  const latestPieces = useRef(pieces);
  const latestShared = useRef(sharedFields);
  const latestActivePieceIdRef = useRef(activePieceId);
  const lastAutofilledTitle = useRef({});
  const photoReadSeqRef = useRef({});
  const titleToastTimerRef = useRef(null);

  const titleParseRevisionRef = useRef(0);
  const pendingTitleParseRef = useRef(null);
  const lastProcessedTitleParseDataRef = useRef(null);

  const visionRevisionRef = useRef(0);
  const pendingVisionRef = useRef(null);
  const lastProcessedVisionDataRef = useRef(null);

  const geoRevisionRef = useRef(0);
  const pendingGeoRef = useRef(null);
  const lastProcessedGeoDataRef = useRef(null);

  const descRevisionRef = useRef(0);
  const pendingDescRef = useRef(null);
  const lastProcessedDescDataRef = useRef(null);

  useEffect(() => { latestPieces.current = pieces; }, [pieces]);
  useEffect(() => { latestShared.current = sharedFields; }, [sharedFields]);
  useEffect(() => { latestActivePieceIdRef.current = activePieceId; }, [activePieceId]);

  useEffect(() => {
    return () => {
      if (titleToastTimerRef.current) {
        clearTimeout(titleToastTimerRef.current);
        titleToastTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (pieces.length > 0 && (!activePieceId || !pieces.some(p => p.id === activePieceId))) {
      setActivePieceId(pieces[0].id);
    }
  }, [pieces, activePieceId]);

  const [photoFiles, setPhotoFiles] = useState([]);
  const [photoPreviewUrls, setPhotoPreviewUrls] = useState([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [intakeNotice, setIntakeNotice] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [generatedDescription, setGeneratedDescription] = useState("");
  const [geoToast, setGeoToast] = useState(false);
  const [reportToastActive, setReportToastActive] = useState(false);

  const [titleToastActive, setTitleToastActive] = useState(false);
  const [titleToastMsg, setTitleToastMsg] = useState("");
  const [titleToastError, setTitleToastError] = useState(false);

  const [lastScannedPieceId, setLastScannedPieceId] = useState(null);

  const statusFetcher = useFetcher();
  const repairStageFetcher = useFetcher();
  const verifyDraftFetcher = useFetcher();

  const tab1SessionIdRef = useRef(null);
  if (!tab1SessionIdRef.current) {
    tab1SessionIdRef.current = generateTab1SessionId();
  }
  const appliedCorrectionPacketIdsRef = useRef(new Set());
  const lastProcessedRepairStageDataRef = useRef(null);
  const lastStagedRepairFingerprintRef = useRef(null);
  const draftVerifyRevisionRef = useRef(0);
  const pendingDraftVerifyRef = useRef(null);
  const lastProcessedDraftVerifyDataRef = useRef(null);

  const [preparingScanPieceId, setPreparingScanPieceId] = useState(null);
  const [isCorrectionPanelOpen, setIsCorrectionPanelOpen] = useState(false);
  const [correctionJsonText, setCorrectionJsonText] = useState("");
  const [correctionReceipt, setCorrectionReceipt] = useState(null);
  const [repairStageReceipt, setRepairStageReceipt] = useState(null);
  const [draftProductIdInput, setDraftProductIdInput] = useState("");
  const [rebindConfirmed, setRebindConfirmed] = useState(false);
  const [bindingReceipt, setBindingReceipt] = useState(null);

  const showTimedTitleToast = useCallback((msg, isError = false) => {
    if (titleToastTimerRef.current) {
      clearTimeout(titleToastTimerRef.current);
      titleToastTimerRef.current = null;
    }
    setTitleToastMsg(msg);
    setTitleToastError(isError);
    setTitleToastActive(true);
    titleToastTimerRef.current = setTimeout(() => {
      setTitleToastActive(false);
      titleToastTimerRef.current = null;
    }, 3000);
  }, []);

  const recordSharedSource = useCallback((key, source, stage) => {
    if (key) sharedRecordedSourcesRef.current[key] = { source, stage };
  }, []);

  const recordManualSharedEdit = useCallback((key) => {
    if (key) manualSharedEditsRef.current[key] = true;
  }, []);

  const invalidatePendingTitleParseForPiece = useCallback((pieceId) => {
    if (pendingTitleParseRef.current && (!pieceId || pendingTitleParseRef.current.pieceId === pieceId)) {
      titleParseRevisionRef.current += 1;
      pendingTitleParseRef.current = null;
    }
  }, []);

  const invalidatePendingVisionForPiece = useCallback((pieceId) => {
    if (pendingVisionRef.current && (!pieceId || pendingVisionRef.current.pieceId === pieceId)) {
      visionRevisionRef.current += 1;
      pendingVisionRef.current = null;
    }
    setPreparingScanPieceId(prev => (!pieceId || prev === pieceId) ? null : prev);
  }, []);

  const markPendingVisionDescriptionSuperseded = useCallback((pieceId) => {
    if (pendingVisionRef.current && (!pieceId || pendingVisionRef.current.pieceId === pieceId)) {
      pendingVisionRef.current = { ...pendingVisionRef.current, suppressDescriptionSuggestion: true };
    }
  }, []);

  const invalidatePendingDescForPiece = useCallback((pieceId) => {
    if (pendingDescRef.current && (!pieceId || pendingDescRef.current.pieceId === pieceId)) {
      descRevisionRef.current += 1;
      pendingDescRef.current = null;
    }
  }, []);

  const invalidatePendingGeo = useCallback(() => {
    if (pendingGeoRef.current) {
      geoRevisionRef.current += 1;
      pendingGeoRef.current = null;
    }
  }, []);

  const handleSelectActivePiece = useCallback((nextId) => {
    if (!nextId) return;
    if (latestActivePieceIdRef.current && latestActivePieceIdRef.current !== nextId) {
      invalidatePendingTitleParseForPiece(null);
      invalidatePendingVisionForPiece(null);
      invalidatePendingDescForPiece(null);
    }
    setActivePieceId(nextId);
  }, [invalidatePendingTitleParseForPiece, invalidatePendingVisionForPiece, invalidatePendingDescForPiece]);

  const isCapabilityHeldReadOnly = field => !isDraftEditable(contractForKey(field?.key || ""));

  const getHoldExplanation = () => ({ badge: "Read-Only", tone: "info", reason: "No connected writer." });

  const handleToggleStatus = useCallback(() => {
    setErrorMessage("Publishing is not connected in the restored intake.");
  }, []);

  useEffect(() => {
    if (statusFetcher.state === "idle" && statusFetcher.data) {
      const sData = statusFetcher.data;
      if (!sData.success || sData.status === "UNSUPPORTED_INTENT" || !sData.newStatus) {
        const targetProdId = sData.pieceId || sData.productId;
        setPieces(prev => prev.map(p =>
          (!targetProdId || p.productId === targetProdId) && p.previousStatus
            ? { ...p, status: p.previousStatus, previousStatus: undefined }
            : p
        ));
        setErrorMessage(sData.error || sData.message || "Status toggle failed: operation is not supported on this route.");
        if (window.shopify?.toast) window.shopify.toast.show("Status update failed", { isError: true });
      } else {
        if (window.shopify?.toast) window.shopify.toast.show(`Status changed to ${sData.newStatus}`);
      }
    }
  }, [statusFetcher.state, statusFetcher.data]);

  const handlePieceChange = useCallback((id, key, value, isManual = true, sourceOverride = null, stageOverride = null) => {
    if (!id || !latestPieces.current.some(piece => piece.id === id)) return;
    if (isManual) {
      if (["piece_name", "native_title", "canonical_title"].includes(key)) {
        invalidatePendingTitleParseForPiece(id);
      }
      if (VISION_CONTEXT_INVALIDATING_KEYS.has(key)) {
        invalidatePendingVisionForPiece(id);
      } else if (VISION_DESCRIPTION_SUPPRESSING_KEYS.has(key)) {
        markPendingVisionDescriptionSuperseded(id);
      }
      invalidatePendingDescForPiece(id);
    }
    setPieces(previous => previous.map(piece => piece.id !== id ? piece : updateDraftField(
      piece, key, value, isManual, sourceOverride || (isManual ? "Manual" : "System"),
      stageOverride || (isManual ? "Tab1BenchEdit" : "Tab1Intake")
    )));
  }, [invalidatePendingTitleParseForPiece, invalidatePendingVisionForPiece, markPendingVisionDescriptionSuperseded, invalidatePendingDescForPiece]);

  const handleSharedFieldChange = useCallback((key, value, source = "Manual", stage = "Tab1SharedBatchEdit") => {
    const contract = contractForKey(key);
    const normalizedKey = contract ? (contract.namespace === "custom" ? contract.key : contract.destinationKey) : key;
    if (!CONTEXT_KEYS.has(normalizedKey) && !isDraftEditable(contract)) return;
    if (source === "Manual") {
      recordManualSharedEdit(normalizedKey);
      invalidatePendingDescForPiece(null);
      if (VISION_CONTEXT_INVALIDATING_KEYS.has(normalizedKey)) {
        invalidatePendingVisionForPiece(null);
      } else if (VISION_DESCRIPTION_SUPPRESSING_KEYS.has(normalizedKey)) {
        markPendingVisionDescriptionSuperseded(null);
      }
      if (SHARED_TITLE_PARSE_IMPACT_KEYS.has(normalizedKey)) {
        invalidatePendingTitleParseForPiece(null);
      }
      if (normalizedKey === "stone_family") {
        invalidatePendingGeo();
      }
      const currentActiveId = latestActivePieceIdRef.current || latestPieces.current[0]?.id || "";
      if (currentActiveId && !PER_PIECE_KEYS.has(normalizedKey)) {
        setPieces(previous => previous.map(piece => {
          if (piece.id !== currentActiveId) return piece;
          const isPieceLockedOnKey = Boolean(
            piece.manualPieceEdits?.[normalizedKey] ||
            piece.manualPieceEdits?.[`custom.${normalizedKey}`]
          );
          if (isPieceLockedOnKey || !hasDraftValue(piece[normalizedKey])) return piece;
          const nextRecorded = { ...(piece.recordedSources || {}) };
          delete nextRecorded[normalizedKey];
          return { ...piece, [normalizedKey]: "", recordedSources: nextRecorded };
        }));
      }
    }
    recordSharedSource(normalizedKey, source, stage);
    setSharedFields(previous => ({ ...previous, [normalizedKey]: value }));
  }, [
    recordManualSharedEdit,
    recordSharedSource,
    invalidatePendingDescForPiece,
    invalidatePendingVisionForPiece,
    markPendingVisionDescriptionSuperseded,
    invalidatePendingTitleParseForPiece,
    invalidatePendingGeo
  ]);

  const handleStoneFamilyChange = useCallback((value) => {
    const prevFamily = String(latestShared.current.stone_family ?? "").trim();
    const trimmed = String(value ?? "").trim();
    const didChangeFamily = prevFamily !== trimmed;

    recordManualSharedEdit("stone_family");
    recordSharedSource("stone_family", "Manual", "Tab1SharedBatchEdit");
    invalidatePendingDescForPiece(null);
    invalidatePendingVisionForPiece(null);
    invalidatePendingTitleParseForPiece(null);

    setSharedFields(previous => {
      const nextShared = { ...previous, stone_family: value };
      if (didChangeFamily) {
        GEOLOGY_FIELD_KEYS.forEach(gKey => {
          if (!manualSharedEditsRef.current[gKey] && !manualSharedEditsRef.current[`custom.${gKey}`]) {
            nextShared[gKey] = "";
            delete sharedRecordedSourcesRef.current[gKey];
          }
        });
      }
      return nextShared;
    });

    const currentActiveId = latestActivePieceIdRef.current || latestPieces.current[0]?.id || "";
    if (currentActiveId) {
      setPieces(previous => previous.map(piece => {
        if (piece.id !== currentActiveId) return piece;
        if (piece.manualPieceEdits?.stone_family || piece.manualPieceEdits?.["custom.stone_family"]) {
          return piece;
        }
        let changed = false;
        const nextPiece = { ...piece };
        const nextSources = { ...(piece.recordedSources || {}) };
        if (hasDraftValue(nextPiece.stone_family)) {
          nextPiece.stone_family = "";
          delete nextSources.stone_family;
          changed = true;
        }
        if (didChangeFamily) {
          GEOLOGY_FIELD_KEYS.forEach(gKey => {
            if (!piece.manualPieceEdits?.[gKey] && !piece.manualPieceEdits?.[`custom.${gKey}`] && hasDraftValue(nextPiece[gKey])) {
              nextPiece[gKey] = "";
              delete nextSources[gKey];
              changed = true;
            }
          });
        }
        if (!changed) return piece;
        nextPiece.recordedSources = nextSources;
        return nextPiece;
      }));
    }

    const nextRevision = ++geoRevisionRef.current;
    pendingGeoRef.current = null;
    if (!trimmed) return;
    const requestId = `t1geo_${Date.now()}_${nextRevision}`;
    pendingGeoRef.current = { requestId, draftRevision: nextRevision, stoneFamily: trimmed };
    setErrorMessage("");
    handleGeoLookup({
      stoneFamily: trimmed,
      geoFetcher,
      requestId,
      draftRevision: nextRevision
    });
  }, [
    geoFetcher,
    recordManualSharedEdit,
    recordSharedSource,
    invalidatePendingDescForPiece,
    invalidatePendingVisionForPiece,
    invalidatePendingTitleParseForPiece
  ]);

  const startPieceVisionScan = useCallback((piece, intent) => {
    const currentPiece = (piece?.id && latestPieces.current.find(p => p.id === piece.id)) || piece;
    if (!currentPiece || (!currentPiece.imageBase64 && !currentPiece.photoFiles?.[0])) {
      setErrorMessage("Choose a photo before scanning.");
      return;
    }
    const nextRevision = ++visionRevisionRef.current;
    const prefix = intent === "fullRescan" ? "t1rescan" : "t1scan";
    const requestId = `${prefix}_${Date.now()}_${nextRevision}`;
    pendingVisionRef.current = { requestId, draftRevision: nextRevision, pieceId: currentPiece.id, intent };
    setPreparingScanPieceId(currentPiece.id);
    setLastScannedPieceId(currentPiece.id);
    setErrorMessage("");
    setPieces(previous => previous.map(p => p.id !== currentPiece.id || !p.scanError ? p : { ...p, scanError: "" }));
    handleScanPhoto({
      piece: currentPiece,
      sharedFields: latestShared.current,
      visionFetcher,
      setErrorMessage,
      intent,
      manualSharedEdits: manualSharedEditsRef.current,
      requestId,
      draftRevision: nextRevision,
      isRequestActive: () =>
        pendingVisionRef.current?.requestId === requestId &&
        visionRevisionRef.current === nextRevision &&
        latestPieces.current.some(p => p.id === currentPiece.id),
      onBeforeSubmit: () => {
        setPreparingScanPieceId(prev => prev === currentPiece.id ? null : prev);
      },
      onReadError: () => {
        if (pendingVisionRef.current?.requestId === requestId) {
          visionRevisionRef.current += 1;
          pendingVisionRef.current = null;
        }
        setPreparingScanPieceId(prev => prev === currentPiece.id ? null : prev);
      }
    });
  }, [visionFetcher]);

  const handleScanGeminiPhotos = useCallback((piece) => {
    startPieceVisionScan(piece, "visionScan");
  }, [startPieceVisionScan]);

  const handleFullRescan = useCallback((piece) => {
    startPieceVisionScan(piece, "fullRescan");
  }, [startPieceVisionScan]);

  const handlePieceNameBlur = useCallback((id, value) => {
    const evalResult = evaluateThreePartSeedBlur(value, lastAutofilledTitle.current[id] || "");
    if (!evalResult.shouldTrigger) return;
    if (pendingTitleParseRef.current?.pieceId === id && pendingTitleParseRef.current?.seedString === evalResult.normalizedSeed) return;
    const currentPiece = latestPieces.current.find(piece => piece.id === id);
    if (!currentPiece) return;
    const { normalizedSeed, extractedPieceId } = evalResult;
    const nextRevision = ++titleParseRevisionRef.current;
    const requestId = `t1parse_${Date.now()}_${nextRevision}`;
    pendingTitleParseRef.current = { requestId, draftRevision: nextRevision, pieceId: id, seedString: normalizedSeed, extractedPieceId };
    setErrorMessage("");
    // Keep the complete seed visible until success. A failed request can be retried by blur.
    setPieces(previous => previous.map(piece => {
      if (piece.id !== id) return piece;
      const existingTitleStage = piece.recordedSources?.native_title?.stage || piece.recordedSources?.canonical_title?.stage || "";
      const hasProtectedExternalTitle = Boolean(
        (hasDraftValue(piece.native_title) || hasDraftValue(piece.canonical_title)) &&
        existingTitleStage !== "handlePieceNameBlur" &&
        existingTitleStage !== "titleParse"
      );
      const locked = Boolean(piece.manualPieceEdits?.canonical_title || piece.manualPieceEdits?.native_title || hasProtectedExternalTitle);
      if (locked) return piece;
      return {
        ...piece, canonical_title: normalizedSeed, native_title: normalizedSeed,
        recordedSources: {
          ...(piece.recordedSources || {}),
          canonical_title: { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" },
          native_title: { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" }
        }
      };
    }));
    setLastScannedPieceId(id);
    try {
      const formData = buildTitleParseFormData({ pieceId: id, seedString: normalizedSeed, requestId, draftRevision: nextRevision });
      const context = intakeRequestContext(currentPiece, latestShared.current, manualSharedEditsRef.current);
      Object.entries(context).forEach(([key, fieldValue]) => {
        if (!["intent", "pieceId", "pieceName", "requestId", "draftRevision"].includes(key)) formData.set(key, String(fieldValue));
      });
      autoFillFetcher.submit(formData, { method: "post", action: "/app/meta-injector-autofill" });
      showTimedTitleToast("Title parse requested. Nothing saved.", false);
    } catch {
      pendingTitleParseRef.current = null;
      setErrorMessage("The title request could not be submitted. Your full title was preserved. Nothing was saved.");
    }
  }, [autoFillFetcher, showTimedTitleToast]);

  const handleTopDropZoneDrop = useCallback((dropFiles) => {
    if (!Array.isArray(dropFiles) || dropFiles.length === 0) return;
    const firstPiece = latestPieces.current[0];
    if (firstPiece?.id) {
      invalidatePendingVisionForPiece(firstPiece.id);
    }
    setPhotoFiles(prev => {
      const combined = [...prev, ...dropFiles];
      const capped = combined.slice(0, 5);
      setPhotoPreviewUrls(capped.map(f => URL.createObjectURL(f)));
      return capped;
    });
    if (!firstPiece?.id) return;
    const firstId = firstPiece.id;
    const seq = (photoReadSeqRef.current[firstId] || 0) + 1;
    photoReadSeqRef.current[firstId] = seq;
    const combinedPieceFiles = [...(firstPiece.photoFiles || []), ...dropFiles].slice(0, 5);
    const previewUrls = combinedPieceFiles.map(f => URL.createObjectURL(f));
    const leadFile = combinedPieceFiles[0] || null;
    setPieces(prev => prev.map((p, i) => i !== 0 ? p : {
      ...p,
      photoFiles: combinedPieceFiles,
      photos: combinedPieceFiles,
      photoPreviewUrls: previewUrls,
      imageMimeType: leadFile ? (leadFile.type || "image/jpeg") : "",
      imageBase64: leadFile ? p.imageBase64 : "",
      scanError: ""
    }));
    if (leadFile) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (photoReadSeqRef.current[firstId] !== seq) return;
        const rawResult = typeof reader.result === "string" ? reader.result : "";
        const base64String = rawResult.replace("data:", "").replace(/^.+,/, "");
        handlePieceChange(firstId, "imageBase64", base64String, false);
      };
      reader.readAsDataURL(leadFile);
    }
  }, [handlePieceChange, invalidatePendingVisionForPiece]);

  const handleRemoveTopPhoto = useCallback((index) => {
    setPhotoFiles(prev => {
      const updated = prev.filter((_, i) => i !== index);
      setPhotoPreviewUrls(updated.map(f => URL.createObjectURL(f)));
      return updated;
    });
  }, []);

  const handleDropZoneDrop = useCallback((id, dropFiles) => {
    if (!id || !Array.isArray(dropFiles) || dropFiles.length === 0) return;
    const targetPiece = latestPieces.current.find(p => p.id === id);
    if (!targetPiece) return;
    invalidatePendingVisionForPiece(id);
    const seq = (photoReadSeqRef.current[id] || 0) + 1;
    photoReadSeqRef.current[id] = seq;
    const combined = [...(targetPiece.photoFiles || []), ...dropFiles];
    const capped = combined.slice(0, 5);
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function" && Array.isArray(targetPiece.photoPreviewUrls)) {
      targetPiece.photoPreviewUrls.forEach(u => { if (typeof u === "string" && u.startsWith("blob:")) { try { URL.revokeObjectURL(u); } catch {} } });
    }
    const previewUrls = capped.map(f => URL.createObjectURL(f));
    const leadFile = capped[0] || null;

    setPieces(prev => prev.map(p => p.id !== id ? p : {
      ...p,
      photoFiles: capped,
      photos: capped,
      photoPreviewUrls: previewUrls,
      imageMimeType: leadFile ? (leadFile.type || "image/jpeg") : "",
      imageBase64: leadFile ? p.imageBase64 : "",
      scanError: ""
    }));

    if (leadFile) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (photoReadSeqRef.current[id] !== seq) return;
        const rawResult = typeof reader.result === "string" ? reader.result : "";
        const base64String = rawResult.replace("data:", "").replace(/^.+,/, "");
        handlePieceChange(id, "imageBase64", base64String, false);
      };
      reader.readAsDataURL(leadFile);
    }
  }, [handlePieceChange, invalidatePendingVisionForPiece]);

  const handleRemoveRowPhoto = useCallback((id, index) => {
    if (!id) return;
    const targetPiece = latestPieces.current.find(p => p.id === id);
    if (!targetPiece) return;
    invalidatePendingVisionForPiece(id);
    const seq = (photoReadSeqRef.current[id] || 0) + 1;
    photoReadSeqRef.current[id] = seq;
    const filtered = (targetPiece.photoFiles || []).filter((_, i) => i !== index);
    if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function" && Array.isArray(targetPiece.photoPreviewUrls)) {
      targetPiece.photoPreviewUrls.forEach(u => { if (typeof u === "string" && u.startsWith("blob:")) { try { URL.revokeObjectURL(u); } catch {} } });
    }
    const previewUrls = filtered.map(f => URL.createObjectURL(f));
    const leadFile = filtered[0] || null;

    setPieces(prev => prev.map(p => p.id !== id ? p : {
      ...p,
      photoFiles: filtered,
      photos: filtered,
      photoPreviewUrls: previewUrls,
      imageMimeType: leadFile ? (leadFile.type || "image/jpeg") : "",
      imageBase64: "",
      scanError: ""
    }));

    if (leadFile) {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (photoReadSeqRef.current[id] !== seq) return;
        const rawResult = typeof reader.result === "string" ? reader.result : "";
        const base64String = rawResult.replace("data:", "").replace(/^.+,/, "");
        handlePieceChange(id, "imageBase64", base64String, false);
      };
      reader.readAsDataURL(leadFile);
    }
  }, [handlePieceChange, invalidatePendingVisionForPiece]);

  const handleAddRow = useCallback(() => {
    const newPiece = makeInitialPieceState(`_${Math.random().toString(36).slice(2, 7)}`);
    setPieces(prev => [...prev, newPiece]);
    setActivePieceId(newPiece.id);
  }, [makeInitialPieceState]);

  const handleRemoveRow = useCallback((id) => {
    invalidatePendingTitleParseForPiece(id);
    invalidatePendingVisionForPiece(id);
    invalidatePendingDescForPiece(id);
    photoReadSeqRef.current[id] = (photoReadSeqRef.current[id] || 0) + 1;
    delete lastAutofilledTitle.current[id];
    setPieces(prev => prev.filter(p => p.id !== id));
  }, [invalidatePendingTitleParseForPiece, invalidatePendingVisionForPiece, invalidatePendingDescForPiece]);

  const validSelectedPiece =
    pieces.find(p => p.id === activePieceId) ||
    pieces[0] ||
    null;
  const hasValidSelectedPieceContext = Boolean(validSelectedPiece && validSelectedPiece.id);
  const selectedPieceForTemplate = validSelectedPiece || EMPTY_DEV_PREVIEW_PIECE;
  const isDevUnselectedPreview = Boolean(DEV_SHOW_ALL_TEMPLATE_FIELDS && !hasValidSelectedPieceContext);

  const handleCopyFieldReportTab1 = useCallback(() => {
    navigator.clipboard.writeText(fieldReport(selectedPieceForTemplate, sharedFields)).then(() => {
      setReportToastActive(true);
    }).catch(() => setErrorMessage("Could not copy the intake field report."));
  }, [selectedPieceForTemplate, sharedFields]);

  const handleCreateAll = useCallback(() => {
    setErrorMessage("Creation is not connected in this restoration. Your intake stays here. Do not use the retired writer; it requires a separate safe repair.");
  }, []);

  const handleStartNewBatch = useCallback(() => {
    setStatusMessage("");
    setIntakeNotice("");
    setErrorMessage("");
    titleParseRevisionRef.current += 1;
    pendingTitleParseRef.current = null;
    visionRevisionRef.current += 1;
    pendingVisionRef.current = null;
    geoRevisionRef.current += 1;
    pendingGeoRef.current = null;
    descRevisionRef.current += 1;
    pendingDescRef.current = null;
    photoReadSeqRef.current = {};
    const freshPiece = makeInitialPieceState();
    setPieces([freshPiece]);
    setActivePieceId(freshPiece.id);
    setPhotoFiles([]);
    setPhotoPreviewUrls([]);
    setGeneratedDescription("");
    setLastScannedPieceId(null);
    setPreparingScanPieceId(null);
    setCorrectionReceipt(null);
    setRepairStageReceipt(null);
    lastStagedRepairFingerprintRef.current = null;
    lastAutofilledTitle.current = {};
  }, [makeInitialPieceState]);

  useEffect(() => {
    const isIdle = fetcher.state === "idle";
    const hasData = fetcher.data !== undefined && fetcher.data !== null;

    (isIdle && hasData) && (() => {
      const isCreate = fetcher.data.intent === "createProduct";
      const hasVerifiedCreateEvidence =
        Boolean(fetcher.data.productId) ||
        (typeof fetcher.data.createdCount === "number" && fetcher.data.createdCount > 0);
      const isSuccess =
        fetcher.data.success === true &&
        fetcher.data.status !== "UNSUPPORTED_INTENT" &&
        hasVerifiedCreateEvidence;
      const isError = !isSuccess;

      (isCreate && isSuccess) && (() => {
        if (fetcher.data.productId && pieces.length > 0) {
          setPieces(prev => prev.map((p, i) =>
            (p.id === activePieceId || (!activePieceId && i === 0))
              ? { ...p, productId: fetcher.data.productId, status: "DRAFT" }
              : p
          ));
        }
        setStatusMessage(`Successfully created pieces.`);
        setErrorMessage("");
      })();

      (isCreate && isError) && (() => {
        const errStr =
          fetcher.data.error ||
          fetcher.data.message ||
          (!hasVerifiedCreateEvidence
            ? "Product creation did not complete: backend returned no created product ID."
            : "An error occurred during product creation.");
        setErrorMessage(errStr);
        setStatusMessage("");
      })();
    })();
  }, [fetcher.state, fetcher.data, pieces.length, activePieceId]);

  useEffect(() => { /* Retired staged-upload handler intentionally disconnected. */ }, []);

  useEffect(() => {
    if (visionFetcher.state !== "idle" || !visionFetcher.data) return;
    const data = visionFetcher.data;
    if (lastProcessedVisionDataRef.current === data) return;
    const pending = pendingVisionRef.current;
    const decision = scanResponseDecision(data, pending, visionRevisionRef.current, latestPieces.current);
    if (decision === "ignore") return;
    lastProcessedVisionDataRef.current = data;
    pendingVisionRef.current = null;
    const pieceId = pending.pieceId;
    setPreparingScanPieceId(prev => prev === pieceId ? null : prev);
    if (decision === "error") {
      setPieces(previous => previous.map(piece => piece.id !== pieceId ? piece : {
        ...piece, scanError: data.error || data.message || "Scan failed. Nothing was saved."
      }));
      return;
    }
    const fields = { ...data, ...(data.tab2Data || {}) };
    const scanStage = pending.intent || data.intent;
    const targetBefore = latestPieces.current.find(p => p.id === pieceId);
    const incomingSuggestion = hasDraftValue(fields.generated_description)
      ? String(fields.generated_description)
      : (hasDraftValue(fields.description) ? String(fields.description) : "");
    const suppressDesc = Boolean(pending.suppressDescriptionSuggestion);
    if (targetBefore) {
      const scanSummary = summarizeScanOutcome({
        piece: targetBefore, sharedFields: latestShared.current, data: fields,
        stage: scanStage, manualSharedEdits: manualSharedEditsRef.current
      });
      const returnedCount = scanSummary.acceptedKeys.length + scanSummary.heldKeys.length;
      const alreadyHadSuggestion = Boolean(targetBefore.manualPieceEdits?.descriptionSuggestion || hasDraftValue(targetBefore.descriptionSuggestion));
      const descNote = !hasDraftValue(incomingSuggestion)
        ? "description suggestion: none returned"
        : suppressDesc
          ? "description suggestion held (facts edited during scan; use Write Description to regenerate)"
          : alreadyHadSuggestion
            ? "existing description suggestion preserved"
            : "description suggestion staged in Section C";
      const geoNote = scanSummary.hasDbGeology
        ? `Render DB geology: ${scanSummary.geologyAcceptedCount} accepted, ${scanSummary.geologyHeldCount} held`
        : "Render DB geology: unresolved";
      const pieceLabel = hasDraftValue(targetBefore.piece_name) ? String(targetBefore.piece_name) : String(pieceId);
      const imgCountNote = typeof data.analyzedImageCount === "number" && data.analyzedImageCount > 0 ? ` (${data.analyzedImageCount} photo${data.analyzedImageCount === 1 ? "" : "s"} analyzed)` : "";
      setIntakeNotice(`Photo scan complete for "${pieceLabel}"${imgCountNote}: ${returnedCount} proposal(s) returned (${scanSummary.acceptedKeys.length} accepted, ${scanSummary.heldKeys.length} held) | ${geoNote} | ${descNote}. Review required; nothing saved.`);
    }
    setPieces(previous => previous.map(piece => {
      if (piece.id !== pieceId) return piece;
      const merged = mergeScanIntoTab1Piece({
        piece, sharedFields: latestShared.current, data: fields,
        stage: scanStage, manualSharedEdits: manualSharedEditsRef.current
      });
      const preserveCurrentSuggestion = Boolean(
        suppressDesc ||
        piece.manualPieceEdits?.descriptionSuggestion ||
        hasDraftValue(piece.descriptionSuggestion)
      );
      const nextSuggestion = preserveCurrentSuggestion
        ? piece.descriptionSuggestion
        : incomingSuggestion;
      return { ...merged, scanError: "", descriptionSuggestion: nextSuggestion };
    }));
  }, [visionFetcher.state, visionFetcher.data]);

  useEffect(() => {
    if (geoFetcher.state !== "idle" || !geoFetcher.data) return;
    const data = geoFetcher.data;
    if (lastProcessedGeoDataRef.current === data) return;
    const pending = pendingGeoRef.current;
    const decision = geoLookupResponseDecision(data, pending, geoRevisionRef.current);
    if (decision === "ignore") return;
    lastProcessedGeoDataRef.current = data;
    pendingGeoRef.current = null;
    if (decision === "error") {
      setErrorMessage(data.error || data.message || "Geology lookup failed. Nothing was saved.");
      return;
    }
    const geo = data.geoFields;
    if (!hasDatabaseGeology(geo)) {
      const geoStatus = geo?.geoLookupStatus || data.geoLookupStatus || "";
      const geoErrCode = geo?.geoLookupErrorCode || data.geoLookupErrorCode || "";
      const geoNoticeMsg = geoStatus === "incomplete_error"
        ? `Render DB geology lookup for "${pending.stoneFamily}" was incomplete (${geoErrCode || "db_query_error"}). Existing manual/locked values preserved; unmatched geology fields remain unresolved.`
        : geoStatus === "no_usable_geology"
          ? `Render DB record for "${pending.stoneFamily}" contained no usable geology values. Existing manual/locked values preserved; unmatched geology fields remain unresolved.`
          : geoStatus === "no_candidates"
            ? `Render DB geology lookup skipped for "${pending.stoneFamily}" (no verified stone candidate). Existing manual/locked values preserved.`
            : `No authoritative Render DB geology record matched "${pending.stoneFamily}". Existing manual/locked values preserved; unmatched geology fields remain unresolved.`;
      setIntakeNotice(geoNoticeMsg);
      return;
    }
    const fields = { ...geo, mohs_hardness: geo.mohs_hardness ?? geo.hardness, fracture_pattern: geo.fracture_pattern ?? geo.fracture };
    const previewMerge = mergeDraftCandidates(latestShared.current, fields, { stage: "geoLookup", manualEdits: manualSharedEditsRef.current });
    const returnedCount = previewMerge.acceptedKeys.length + previewMerge.heldKeys.length;
    setSharedFields(previous => {
      const merged = mergeDraftCandidates(previous, fields, { stage: "geoLookup", manualEdits: manualSharedEditsRef.current });
      merged.sourceUpdates.forEach(({ key, source, stage }) => recordSharedSource(key, source, stage));
      return merged.next;
    });
    if (returnedCount === 0) {
      setIntakeNotice(`Render DB record matched "${pending.stoneFamily}" with 0 usable geology values; existing draft values preserved. Nothing saved.`);
    } else {
      setIntakeNotice(`Render DB geology for "${pending.stoneFamily}": ${returnedCount} returned, ${previewMerge.acceptedKeys.length} accepted into Drawers 11-12, ${previewMerge.heldKeys.length} held (locked/existing preserved). Review required; nothing saved.`);
      if (previewMerge.acceptedKeys.length > 0) setGeoToast(true);
    }
  }, [geoFetcher.state, geoFetcher.data, recordSharedSource]);

  useEffect(() => {
    if (autoFillFetcher.state !== "idle" || !autoFillFetcher.data) return;
    const data = autoFillFetcher.data;
    if (lastProcessedTitleParseDataRef.current === data) return;
    const pending = pendingTitleParseRef.current;
    const decision = titleParseResponseDecision(data, pending, titleParseRevisionRef.current, latestPieces.current);
    if (decision === "ignore") return;
    lastProcessedTitleParseDataRef.current = data;
    pendingTitleParseRef.current = null;
    if (decision === "error") {
      setErrorMessage(data.error || data.message || "Title parsing returned no usable result. Your full title is still here; leave the field again to retry. Nothing was saved.");
      return;
    }
    const currentPiece = latestPieces.current.find(piece => piece.id === pending.pieceId);
    if (!currentPiece) return;
    const parsed = data.titleParse;
    const merged = mergeTitleParseIntoTab1State({
      parsed, sharedFields: latestShared.current, piece: currentPiece,
      manualSharedEdits: manualSharedEditsRef.current,
      manualPieceEdits: currentPiece.manualPieceEdits || {},
      seedTitle: pending.seedString
    });
    merged.sharedSourceUpdates.forEach(({ key, source, stage }) => recordSharedSource(key, source, stage));
    setSharedFields(merged.nextSharedFields);
    setPieces(previous => previous.map(piece => {
      if (piece.id !== pending.pieceId) return piece;
      const row = mergeTitleParseIntoTab1State({
        parsed, sharedFields: merged.nextSharedFields, piece,
        manualSharedEdits: manualSharedEditsRef.current,
        manualPieceEdits: piece.manualPieceEdits || {},
        seedTitle: pending.seedString
      }).nextPiece;
      const resolvedPieceId = hasDraftValue(pending.extractedPieceId)
        ? String(pending.extractedPieceId)
        : piece.piece_name;
      return {
        ...row, piece_name: resolvedPieceId,
        recordedSources: {
          ...(row.recordedSources || {}),
          piece_name: { source: "Derived (3-Part Seed)", stage: "titleParseSuccess" }
        }
      };
    }));
    lastAutofilledTitle.current[pending.pieceId] = pending.seedString;
    setErrorMessage("");
    const tpPieceLabel = hasDraftValue(pending.extractedPieceId)
      ? String(pending.extractedPieceId)
      : (hasDraftValue(currentPiece.piece_name) ? String(currentPiece.piece_name) : String(pending.pieceId));
    const tpAcceptedCount = merged.sharedAcceptedKeys.length + merged.pieceAcceptedKeys.length;
    const tpHeldCount = merged.sharedHeldKeys.length + merged.pieceHeldKeys.length;
    const geoKeySet = new Set(GEOLOGY_FIELD_KEYS);
    const tpGeoAccepted = merged.sharedAcceptedKeys.filter(k => geoKeySet.has(k)).length;
    const tpGeoHeld = merged.sharedHeldKeys.filter(k => geoKeySet.has(k)).length;
    const titleNote = merged.canonicalTitleAdopted
      ? `Corrected Title: "${merged.nextPiece.native_title}"`
      : (merged.canonicalTitleStatus === "held_manual_lock" || merged.canonicalTitleStatus === "held_existing_title")
        ? "Title: manual/existing title preserved"
        : `Title: unresolved (${(merged.unresolvedTitleParts?.length ? merged.unresolvedTitleParts : ["stone_family/origin_location"]).join(", ")}) — seed preserved`;
    const tpGeoStatus = parsed.geoLookupStatus || data.geoLookupStatus || "";
    const tpGeoErrCode = parsed.geoLookupErrorCode || data.geoLookupErrorCode || "";
    const tpGeoNote = hasDatabaseGeology(parsed)
      ? `Render DB geology: ${tpGeoAccepted} accepted, ${tpGeoHeld} held${parsed.geoCacheFallbackUsed ? " (profile fallback)" : ""}`
      : tpGeoStatus === "incomplete_error"
        ? `Render DB geology: lookup incomplete (${tpGeoErrCode || "db_query_error"})`
        : tpGeoStatus === "no_usable_geology"
          ? "Render DB geology: record has no usable geology"
          : tpGeoStatus === "no_candidates"
            ? "Render DB geology: not queried (no verified stone)"
            : tpGeoStatus === "no_match"
              ? "Render DB geology: no matching record"
              : "Render DB geology: unresolved";
    const tpNotes = [
      titleNote,
      hasDraftValue(parsed.stone_family) ? `Family: ${parsed.stone_family}` : "Stone Family: unresolved",
      hasDraftValue(parsed.origin_location) ? `Origin: ${parsed.origin_location}` : "Origin: unresolved",
      `Proposals: ${tpAcceptedCount + tpHeldCount} returned (${tpAcceptedCount} accepted, ${tpHeldCount} held)`,
      tpGeoNote
    ];
    setIntakeNotice(`Title parsed for "${tpPieceLabel}" — ${tpNotes.join(" | ")}. Review Drawers 4-12 below; nothing saved.`);
    showTimedTitleToast("Title parsed, proposals ready for review. Nothing saved.", false);
  }, [autoFillFetcher.state, autoFillFetcher.data, recordSharedSource, showTimedTitleToast]);

  useEffect(() => {
    if (descriptionFetcher.state !== "idle" || !descriptionFetcher.data) return;
    const data = descriptionFetcher.data;
    if (lastProcessedDescDataRef.current === data) return;
    const pending = pendingDescRef.current;
    const decision = descriptionResponseDecision(data, pending, descRevisionRef.current, latestPieces.current);
    if (decision === "ignore") return;
    lastProcessedDescDataRef.current = data;
    pendingDescRef.current = null;
    if (decision === "error") {
      setErrorMessage(data.error || data.message || "Description generation failed. Nothing was saved.");
      return;
    }
    const targetId = pending.pieceId;
    setPieces(previous => previous.map(piece => {
      if (piece.id !== targetId) return piece;
      const nextManualEdits = { ...(piece.manualPieceEdits || {}) };
      delete nextManualEdits.descriptionSuggestion;
      return {
        ...piece,
        manualPieceEdits: nextManualEdits,
        descriptionSuggestion: hasDraftValue(data.generated_description) ? String(data.generated_description) : ""
      };
    }));
  }, [descriptionFetcher.state, descriptionFetcher.data]);

  useEffect(() => {
    const stagedUrl = selectedPieceForTemplate?.stagedResourceUrls?.[0];
    (stagedUrl && stagedUrl !== "") && (() => {
      window.shopify?.toast?.show("Photo ready — tap Scan to generate description");
    })();
  }, [selectedPieceForTemplate?.stagedResourceUrls?.[0]]);

  let isSubmitting = false;
  (fetcher.state !== "idle" && fetcher.formData?.get("intent") === "createProduct") && (isSubmitting = true);

  let isDescLoading = false;
  (descriptionFetcher.state !== "idle" && pendingDescRef.current !== null) && (isDescLoading = true);

  const renderLabel = (text, key, val) => {
    const status = getFieldStatus(key, val, { primary_use: sharedFields.primary_use });
    const isFilled = status === "green";
    const isRequiredEmpty = status === "red";

    let dotColor = "#FFC453";
    isFilled && (dotColor = "#008060");
    isRequiredEmpty && (dotColor = "#D72C0D");

    return (
      <span style={{ fontSize: "14px", fontWeight: "600" }}>
        <span style={{ color: dotColor, fontSize: "18px", lineHeight: "18px", width: "18px", height: "18px", display: "inline-block", textAlign: "center", marginRight: "4px" }}>●</span>
        {text}
      </span>
    );
  };

  const filteredPieces = pieces.filter(piece =>
    String(piece.piece_name ?? "").toLowerCase().includes(searchQuery.toLowerCase()) ||
    String(piece.canonical_title ?? "").toLowerCase().includes(searchQuery.toLowerCase())
  );

  const currentWordCount = String(selectedPieceForTemplate?.native_description ?? "").trim().split(/\s+/).filter(Boolean).length;
  const wordCountTone = currentWordCount > 100 ? "critical" : "subdued";

  const formatValue = (val) => {
    if (val === null || val === undefined) return "";
    if (typeof val === "object") {
      try { return JSON.stringify(val); } catch(e) { return String(val); }
    }
    return String(val);
  };

  // ============================================================================
  // UNIFIED TAB 1 TEMPLATE ROW-DESCRIPTOR & AUDIT COUNT PIPELINE
  // Builds the exact rendered row descriptors for all 15 BENCH_V2_DRAWER_GROUPS
  // on the active piece so UI rendering and fieldSummary share the identical array.
  // ============================================================================
  const activePiecePhotoCount = selectedPieceForTemplate?.photoFiles?.length || 0;
  const templateGroupRenderModels = FIELD_GROUPS.map(group => ({
    ...group, logicalFields: group.fields,
    rowDescriptors: group.fields.map(field => ({ descriptorKey: field.destinationKey, field }))
  }));
  const templateAuditSummary = fieldSummary(templateGroupRenderModels);

  const renderTemplateFieldFromDescriptor = ({ descriptorKey, field }) => {
    const editable = hasValidSelectedPieceContext && isDraftEditable(field);
    const raw = draftValue(selectedPieceForTemplate, sharedFields, field);
    const value = typeof raw === "string" ? raw : String(raw ?? "");
    const onChange = next => {
      if (!editable) return;
      if (field.key === "stone_family") {
        handleStoneFamilyChange(next);
      } else if (
        PER_PIECE_KEYS.has(field.key) ||
        hasDraftValue(selectedPieceForTemplate?.[field.key]) ||
        Boolean(selectedPieceForTemplate?.manualPieceEdits?.[field.key])
      ) {
        handlePieceChange(selectedPieceForTemplate.id, field.key, next, true);
      } else {
        handleSharedFieldChange(field.key, next);
      }
    };
    const detail = field.namespace === "shopify"
      ? "Reference selection requires verified definitions, category eligibility and matching Metaobject IDs. No text-to-reference substitution."
      : field.destinationKey === "native_image_alt"
        ? "Photo alt text needs a separate value for each photo. The media save connection is not restored."
        : !editable ? "Read-only contract. No writes or deletions." : "Local intake draft only. Review required; not saved or live-type verified.";
    return <div key={descriptorKey} style={{ minHeight: "54px", background: "#ffffff", padding: "10px", borderRadius: "6px" }}>
      {editable && field.optionsKey ? <Select label={field.label} value={value} options={draftOptions(field, value)} onChange={onChange} /> :
        <TextField label={field.label} value={value} onChange={onChange} readOnly={!editable}
          onBlur={field.key === "piece_name" && editable ? event => handlePieceNameBlur(selectedPieceForTemplate.id, event?.target?.value ?? value) : undefined}
          multiline={field.control === "multiline" || field.expectedType === "multi_line_text_field" ? 3 : false} autoComplete="off" />}
      <Text as="p" variant="bodySm" tone="subdued">{detail}</Text>
      {DEV_SHOW_ALL_TEMPLATE_FIELDS && <Text as="p" variant="bodySm" tone="subdued">{field.owner}: {field.destinationKey} ({field.expectedType})</Text>}
    </div>;
  };

  const renderTemplateGroup = (groupModel) => {
    const logicalCount = groupModel.logicalFields.length;
    const renderedCount = groupModel.rowDescriptors.length;
    return (
      <div key={groupModel.heading} style={{ marginBottom: "24px", padding: "16px", background: "#202123", borderRadius: "8px", borderLeft: `4px solid ${groupModel.color || "#444"}` }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px", marginBottom: "16px" }}>
          <div style={{ fontWeight: "bold", color: "#ffffff", fontSize: "16px", textTransform: "uppercase", letterSpacing: "0.5px" }}>
            {DEV_SHOW_ALL_TEMPLATE_FIELDS
              ? `${groupModel.heading} (${logicalCount} logical / ${renderedCount} rendered template ${renderedCount === 1 ? "row" : "rows"})`
              : `${groupModel.heading} (${logicalCount})`}
          </div>
          {DEV_SHOW_ALL_TEMPLATE_FIELDS && (
            <Badge tone="info">DEV: Open & Unfiltered</Badge>
          )}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px" }}>
          {groupModel.rowDescriptors.map(descriptor => renderTemplateFieldFromDescriptor(descriptor))}
        </div>
      </div>
    );
  };

  const activePieceDisplayLabel = hasDraftValue(selectedPieceForTemplate.piece_name)
    ? String(selectedPieceForTemplate.piece_name)
    : selectedPieceForTemplate.id;

  const isAnyIntakeFetcherBusy = Boolean(
    preparingScanPieceId !== null ||
    autoFillFetcher.state !== "idle" ||
    geoFetcher.state !== "idle" ||
    visionFetcher.state !== "idle" ||
    descriptionFetcher.state !== "idle" ||
    repairStageFetcher.state !== "idle" ||
    verifyDraftFetcher.state !== "idle"
  );

  const { telemetrySyncStatus, handleSyncForSidekick } = useTab1LiveTelemetryPublisher({
    benchSessionId: tab1SessionIdRef.current,
    pieces,
    activePiece: validSelectedPiece,
    sharedFields,
    sharedRecordedSources: sharedRecordedSourcesRef.current,
    manualSharedEdits: manualSharedEditsRef.current,
    intakeNotice,
    errorMessage,
    statusMessage,
    isBusy: isAnyIntakeFetcherBusy,
    fetcherStates: {
      titleParse: autoFillFetcher.state,
      geoLookup: geoFetcher.state,
      visionScan: preparingScanPieceId !== null ? "preparing_photo" : visionFetcher.state,
      description: descriptionFetcher.state,
      repairStage: repairStageFetcher.state,
      draftVerify: verifyDraftFetcher.state
    },
    templateAuditSummary,
    lastCorrectionReceipt: correctionReceipt,
    lastRepairStageReceipt: repairStageReceipt,
    lastBindingReceipt: bindingReceipt
  });

  useEffect(() => {
    if (repairStageFetcher.state !== "idle" || !repairStageFetcher.data) return;
    const data = repairStageFetcher.data;
    if (lastProcessedRepairStageDataRef.current === data) return;
    lastProcessedRepairStageDataRef.current = data;
    if (data.ok === true && data.operation === "stage_batch" && data.batchId) {
      setRepairStageReceipt({
        ok: true,
        state: "staged_for_review_not_saved",
        batchId: data.batchId,
        itemCount: data.itemCount || 0,
        shopifySaved: false,
        reviewPath: "/app/repair-queue",
        message: data.message || `Staged batch ${data.batchId} (${data.itemCount || 0} item(s)) in Durable Repair Queue. No Shopify changes saved yet.`,
        completedAt: new Date().toISOString()
      });
    } else {
      lastStagedRepairFingerprintRef.current = null;
      setRepairStageReceipt({
        ok: false,
        state: "stage_rejected",
        batchId: null,
        itemCount: 0,
        shopifySaved: false,
        reviewPath: "/app/repair-queue",
        message: data.message || "Repair Queue staging did not complete. No Shopify changes made.",
        completedAt: new Date().toISOString()
      });
    }
  }, [repairStageFetcher.state, repairStageFetcher.data]);

  const handleApplyDraftCorrectionJson = useCallback(() => {
    if (!hasValidSelectedPieceContext || !validSelectedPiece) {
      setCorrectionReceipt({
        ok: false,
        status: "rejected",
        shopifySaved: false,
        reasons: ["Select an active piece before applying draft corrections."],
        completedAt: new Date().toISOString()
      });
      return;
    }
    if (isAnyIntakeFetcherBusy) {
      setCorrectionReceipt({
        ok: false,
        status: "rejected",
        shopifySaved: false,
        reasons: ["Wait for active AI/lookup/staging requests to finish before applying draft corrections."],
        completedAt: new Date().toISOString()
      });
      return;
    }
    const result = validateAndApplyTab1DraftCorrectionPacket({
      rawJsonText: correctionJsonText,
      expectedSessionId: tab1SessionIdRef.current,
      expectedPieceId: validSelectedPiece.id,
      currentAcknowledgedRevision: telemetrySyncStatus.acknowledgedRevision,
      currentObservedFingerprint: telemetrySyncStatus.observedFingerprint,
      appliedPacketIds: appliedCorrectionPacketIdsRef.current,
      piece: validSelectedPiece,
      sharedFields: latestShared.current,
      manualSharedEdits: manualSharedEditsRef.current
    });
    if (!result.ok) {
      setCorrectionReceipt(result.receipt);
      return;
    }
    appliedCorrectionPacketIdsRef.current.add(result.receipt.packetId);
    if (result.didUpdateShared) {
      result.sharedSourceUpdates.forEach(({ key, source, stage }) => recordSharedSource(key, source, stage));
      setSharedFields(result.nextSharedFields);
    }
    if (result.didUpdatePiece) {
      setPieces(previous => previous.map(p => p.id !== validSelectedPiece.id ? p : result.nextPiece));
    }
    setCorrectionReceipt(result.receipt);
    setIntakeNotice(`Applied draft correction packet ${result.receipt.packetId} (${result.receipt.appliedKeys.length} applied, ${result.receipt.heldManualKeys.length} manual lock(s) preserved). Local draft only — not saved to Shopify.`);
  }, [hasValidSelectedPieceContext, validSelectedPiece, isAnyIntakeFetcherBusy, correctionJsonText, telemetrySyncStatus.acknowledgedRevision, telemetrySyncStatus.observedFingerprint, recordSharedSource]);

  useEffect(() => {
    if (verifyDraftFetcher.state !== "idle" || !verifyDraftFetcher.data) return;
    const data = verifyDraftFetcher.data;
    if (lastProcessedDraftVerifyDataRef.current === data) return;
    const pending = pendingDraftVerifyRef.current;
    const decision = verifyDraftProductResponseDecision(data, pending, draftVerifyRevisionRef.current, latestPieces.current);
    if (decision === "ignore") return;
    lastProcessedDraftVerifyDataRef.current = data;
    pendingDraftVerifyRef.current = null;
    if (decision === "error") {
      setBindingReceipt({ ok: false, status: data.status || "verification_failed", productId: data.productId || pending.rawProductId, shopifySaved: false, reason: data.error || "Could not verify Draft product in Shopify. Local intake draft preserved.", completedAt: new Date().toISOString() });
      return;
    }
    const bound = bindDraftProductIdToTab1Piece({
      pieces: latestPieces.current,
      activePieceId: pending.pieceId,
      rawProductId: pending.rawProductId,
      verifiedProduct: data,
      expectedSessionId: pending.benchSessionId,
      currentSessionId: tab1SessionIdRef.current,
      expectedRevision: pending.draftRevision,
      currentRevision: draftVerifyRevisionRef.current,
      isBusy: false,
      rebindConfirmed: pending.rebindConfirmed,
      requestId: pending.requestId
    });
    setBindingReceipt(bound.receipt);
    if (bound.ok) {
      setPieces(bound.nextPieces);
      setRebindConfirmed(false);
      lastStagedRepairFingerprintRef.current = null;
      setIntakeNotice(`Verified DRAFT ${bound.receipt.productId} (${bound.receipt.productTitle || "Untitled"}) bound in-place. All typed fields, locks, blanks, zeros, and local photos preserved. Nothing saved to Shopify yet.`);
    }
  }, [verifyDraftFetcher.state, verifyDraftFetcher.data]);

  const handleVerifyAndBindDraftProduct = useCallback(() => {
    if (!hasValidSelectedPieceContext || !validSelectedPiece || isAnyIntakeFetcherBusy) return;
    const norm = normalizeDraftProductIdInput(draftProductIdInput);
    if (!norm.ok) {
      setBindingReceipt({ ok: false, status: "invalid_product_id", productId: null, shopifySaved: false, reason: norm.reason, completedAt: new Date().toISOString() });
      return;
    }
    draftVerifyRevisionRef.current += 1;
    const rev = draftVerifyRevisionRef.current;
    const reqId = `t1vrfy_${Date.now().toString(36)}`;
    pendingDraftVerifyRef.current = {
      requestId: reqId,
      draftRevision: rev,
      pieceId: validSelectedPiece.id,
      benchSessionId: tab1SessionIdRef.current,
      rawProductId: norm.productId,
      rebindConfirmed: Boolean(rebindConfirmed)
    };
    verifyDraftFetcher.submit({
      intent: "verifyDraftProduct",
      tab1IntakeRequest: "true",
      pieceId: String(validSelectedPiece.id),
      productId: norm.productId,
      requestId: reqId,
      draftRevision: String(rev)
    }, { method: "post", action: "/app/meta-injector-autofill" });
  }, [hasValidSelectedPieceContext, validSelectedPiece, isAnyIntakeFetcherBusy, draftProductIdInput, rebindConfirmed, verifyDraftFetcher]);

  const handleStageActivePieceToRepairQueue = useCallback(() => {
    if (repairStageFetcher.state !== "idle") return;
    if (!hasValidSelectedPieceContext || !validSelectedPiece) return;
    const built = buildTab1RepairQueueBatch({
      piece: validSelectedPiece,
      sharedFields: latestShared.current,
      benchSessionId: tab1SessionIdRef.current,
      acknowledgedRevision: telemetrySyncStatus.acknowledgedRevision,
      requireVerifiedDraft: true
    });
    if (!built.ok) {
      setRepairStageReceipt({
        ok: false,
        state: "blocked_precheck",
        batchId: null,
        itemCount: 0,
        shopifySaved: false,
        reviewPath: "/app/repair-queue",
        message: built.message,
        completedAt: new Date().toISOString()
      });
      return;
    }
    if (lastStagedRepairFingerprintRef.current === built.batchFingerprint) {
      setRepairStageReceipt({
        ok: false,
        state: "duplicate_blocked",
        batchId: repairStageReceipt?.batchId || null,
        itemCount: built.items.length,
        shopifySaved: false,
        reviewPath: "/app/repair-queue",
        message: "Identical repair payload was already staged in this session; duplicate submission blocked. Open /app/repair-queue to review or save.",
        completedAt: new Date().toISOString()
      });
      return;
    }
    lastStagedRepairFingerprintRef.current = built.batchFingerprint;
    const formData = new FormData();
    formData.set("intent", "stage_batch");
    formData.set("batchTitle", built.batchTitle);
    formData.set("summary", built.summary);
    formData.set("itemsJson", JSON.stringify(built.items));
    repairStageFetcher.submit(formData, { method: "post", action: "/app/repair-queue" });
  }, [repairStageFetcher, hasValidSelectedPieceContext, validSelectedPiece, telemetrySyncStatus.acknowledgedRevision, repairStageReceipt?.batchId]);

  return (
    <Frame>
      <BlockStack gap="600">
        <Banner title="Restored New Product Intake: review only" tone="warning">
          <Text as="p">Title parsing, photo scans, and description generation use the existing Gemini service. Review every proposal. Create and Publish are disabled because their old save connection is missing. Nothing entered here is saved to Shopify.</Text>
        </Banner>

        <Card padding="400">
          <BlockStack gap="400">
            <Text variant="headingMd" as="h2" style={{ fontSize: "16px", fontWeight: "bold" }}>
              Section A: Per-Piece Creation & Scan Workbench
            </Text>

            <div style={{ position: "relative", marginBottom: "8px" }}>
              <input
                type="text"
                placeholder="Search pieces by identifier or title..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{
                  width: "100%",
                  minHeight: "48px",
                  fontSize: "18px",
                  border: "2px solid #000",
                  borderRadius: "4px",
                  padding: "8px 40px 8px 16px",
                  boxSizing: "border-box"
                }}
              />
              {searchQuery !== "" && (
                <button
                  onClick={() => setSearchQuery("")}
                  style={{
                    position: "absolute",
                    right: "12px",
                    top: "50%",
                    transform: "translateY(-50%)",
                    background: "transparent",
                    border: "none",
                    fontSize: "20px",
                    cursor: "pointer",
                    padding: "4px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: "#5c5f62"
                  }}
                >✕</button>
              )}
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
              {filteredPieces.map((piece) => {
                let isScanning = false;
                (stageFetcher.state !== "idle" && stageFetcher.formData?.get("pieceId") === piece.id) && (isScanning = true);
                (visionFetcher.state !== "idle" && pendingVisionRef.current?.pieceId === piece.id) && (isScanning = true);
                (autoFillFetcher.state !== "idle" && pendingTitleParseRef.current?.pieceId === piece.id) && (isScanning = true);
                (preparingScanPieceId === piece.id) && (isScanning = true);
                (piece.isUploading) && (isScanning = true);

                let hasScanError = false;
                (piece.scanError && piece.scanError !== "") && (hasScanError = true);

                let hasPhotos = false;
                (piece.photoFiles && piece.photoFiles.length > 0) && (hasPhotos = true);

                let disableScan = !hasPhotos || isScanning;

                let rowTopDotColor = hasPhotos ? "#2E7D32" : "#C62828";
                const rowDescDotColor = hasDraftValue(piece.native_description) ? "#2E7D32" : "#C62828";

                const isStatusUpdating = statusFetcher.state !== "idle" && statusFetcher.formData?.get("pieceId") === piece.productId;
                const statusButtonLabel = piece.status === "ACTIVE" ? "Move to Draft" : "Publish";
                const isSelectedPiece = piece.id === selectedPieceForTemplate.id;
                const pieceWordCount = String(piece.native_description ?? "").trim().split(/\s+/).filter(Boolean).length;
                const displayNativeTitle = hasDraftValue(piece.native_title) ? String(piece.native_title) : String(piece.canonical_title ?? "");

                return (
                  <div
                    key={piece.id}
                    onClick={() => handleSelectActivePiece(piece.id)}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "16px",
                      padding: "16px",
                      borderRadius: "8px",
                      border: isSelectedPiece ? "2px solid #008060" : "1px solid #e1e3e5",
                      backgroundColor: isSelectedPiece ? "#f6fef9" : "#ffffff"
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                      <Badge tone={isSelectedPiece ? "success" : "info"}>
                        {isSelectedPiece ? "Active Piece in Template Below" : "Click to Inspect in Template Below"}
                      </Badge>
                      {hasDraftValue(piece.canonical_title) && (
                        <Text as="span" variant="bodySm" tone="subdued">
                          Assembled Title: <strong>{String(piece.canonical_title)}</strong>
                        </Text>
                      )}
                    </div>

                    <div style={{ display: "flex", alignItems: "end", gap: "16px", flexWrap: "wrap" }}>
                      <div style={{ flexGrow: 1, minHeight: "54px", minWidth: "260px" }}>
                        <TextField
                          label={renderLabel("Piece Name (Human Identifier or 3-Part Title Seed)", "piece_name", piece.piece_name)}
                          value={String(piece.piece_name ?? "")}
                          onChange={(v) => handlePieceChange(piece.id, "piece_name", v, true)}
                          onBlur={event => handlePieceNameBlur(piece.id, event?.target?.value ?? piece.piece_name)}
                          autoComplete="off"
                        />
                        <div style={{ marginTop: "4px" }}>
                          <Text variant="bodySm" tone="subdued" as="p">
                            Enter human ID (e.g. BQH-1, BQH-2, bob) or 3-part seed: Stone - Origin - Piece Name
                          </Text>
                        </div>
                      </div>

                      <div style={{ flexGrow: 1, minHeight: "54px", minWidth: "260px" }}>
                        <TextField
                          label={renderLabel("Native Product Title (Explicit Override)", "native_title", displayNativeTitle)}
                          value={displayNativeTitle}
                          onChange={(v) => handlePieceChange(piece.id, "canonical_title", v, true)}
                          autoComplete="off"
                          placeholder="Leave blank to assemble from Stone - Origin - Piece Name"
                        />
                      </div>

                      {piece.productId && (
                        <div style={{ minHeight: "54px", width: "140px" }}>
                          <Button
                            size="large"
                            fullWidth
                            onClick={() => handleToggleStatus(piece.id, piece.status, piece.productId)}
                            loading={isStatusUpdating}
                            disabled={true}
                            tone={piece.status === "ACTIVE" ? "critical" : "success"}
                          >
                            {statusButtonLabel}
                          </Button>
                        </div>
                      )}

                      <div style={{ minHeight: "54px", width: "120px" }}>
                        <Button
                          size="large"
                          tone="critical"
                          fullWidth
                          onClick={() => handleRemoveRow(piece.id)}
                          disabled={pieces.length <= 1}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px", marginTop: "8px" }}>
                      <svg width="18" height="18" viewBox="0 0 18 18" style={{ display: "inline-block" }}>
                        <circle cx="9" cy="9" r="9" fill={rowTopDotColor} />
                      </svg>
                      <Text variant="headingMd" as="h3" fontWeight="bold">Product Photos</Text>
                    </div>

                    <DropZone
                      accept="image/jpeg, image/png, image/webp, image/gif"
                      type="image"
                      allowMultiple
                      onDrop={(_dropFiles, acceptedFiles) => handleDropZoneDrop(piece.id, acceptedFiles)}
                    >
                      <DropZone.FileUpload actionTitle="Drop photos here or click to upload" />
                    </DropZone>

                    {hasPhotos && (
                      <div style={{ display: "flex", gap: "16px", marginTop: "12px", flexWrap: "wrap", paddingTop: "8px", paddingRight: "8px" }}>
                        {piece.photoPreviewUrls.map((url, i) => (
                          <div key={i} style={{ position: "relative", width: "80px", height: "80px" }}>
                            <img src={url} alt={`Preview ${i}`} style={{ width: "80px", height: "80px", objectFit: "cover", borderRadius: "6px" }} />
                            <button
                              onClick={(e) => {
                                e.preventDefault();
                                handleRemoveRowPhoto(piece.id, i);
                              }}
                              style={{
                                position: "absolute",
                                top: "-12px",
                                right: "-12px",
                                width: "48px",
                                height: "48px",
                                background: "#ffffff",
                                border: "1px solid #c9cccf",
                                borderRadius: "24px",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: "16px",
                                fontWeight: "bold",
                                color: "#202223",
                                boxShadow: "0 1px 3px rgba(0,0,0,0.1)",
                                zIndex: 10
                              }}
                            >✕</button>
                          </div>
                        ))}
                      </div>
                    )}

                    <Text as="p" style={{ fontSize: "14px", marginTop: "4px", color: "#6d7175" }}>
                      {piece.photoFiles.length} of 5 photos
                    </Text>

                    <div style={{ display: "flex", gap: "12px", minHeight: "48px", marginTop: "8px" }}>
                      <Button
                        onClick={() => handleScanGeminiPhotos(piece)}
                        loading={isScanning}
                        disabled={disableScan}
                      >
                        {isScanning && <Spinner size="small" />}
                        Scan with Gemini
                      </Button>
                      <Button
                        variant="primary"
                        tone="success"
                        onClick={() => handleFullRescan(piece)}
                        loading={isScanning && pendingVisionRef.current?.intent === "fullRescan"}
                        disabled={disableScan}
                      >
                        Full Rescan
                      </Button>
                    </div>

                    <div style={{ minHeight: "48px", marginTop: "8px" }}>
                      <TextField
                        label={
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }}>
                            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                              <svg width="18" height="18" viewBox="0 0 18 18" style={{ display: "inline-block" }}>
                                <circle cx="9" cy="9" r="9" fill={rowDescDotColor} />
                              </svg>
                              <Text variant="headingMd" as="h3">Native Description</Text>
                            </div>
                            <Text variant="bodySm" tone={pieceWordCount > 100 ? "critical" : "subdued"} as="span">
                              {pieceWordCount}/100 words {pieceWordCount > 100 && "(Exceeds 100-Word Law)"}
                            </Text>
                          </div>
                        }
                        value={String(piece.native_description ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "native_description", v, true)}
                        multiline={6}
                        autoComplete="off"
                        placeholder="Review the Gemini suggestion in Section C, or enter the native description here."
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginTop: "8px" }}>
                      <TextField
                        label={renderLabel("Native SEO Title", "native_seo_title", piece.native_seo_title)}
                        value={String(piece.native_seo_title ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "native_seo_title", v, true)}
                        autoComplete="off"
                        placeholder="Keyword-rich title for Google..."
                      />
                      <TextField
                        label={renderLabel("Native SEO Description (Under 160 chars)", "native_seo_description", piece.native_seo_description)}
                        value={String(piece.native_seo_description ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "native_seo_description", v, true)}
                        autoComplete="off"
                        placeholder="Poetic, spare, story-driven under 160 chars..."
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginTop: "8px" }}>
                      <TextField
                        label={renderLabel("Native Price", "native_price", piece.native_price)}
                        value={String(piece.native_price ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "native_price", v, true)}
                        autoComplete="off"
                        placeholder="e.g. 45.00"
                      />
                      <TextField
                        label={renderLabel("Stone Weight (grams)", "weight_grams", piece.weight_grams)}
                        value={String(piece.weight_grams ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "weight_grams", v, true)}
                        autoComplete="off"
                        placeholder="e.g. 14.5"
                      />
                      <TextField
                        label="Actual Whole-Product Weight (grams)"
                        value={String(piece.whole_product_weight_grams ?? "")}
                        onChange={value => handlePieceChange(piece.id, "whole_product_weight_grams", value, true)}
                        autoComplete="off"
                        helpText="Weigh the complete piece. No packaging; distinct from stone-only grams."
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginTop: "8px" }}>
                      <TextField
                        label={renderLabel("Dimensions (mm)", "dimensions_mm", piece.dimensions_mm)}
                        value={String(piece.dimensions_mm ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "dimensions_mm", v, true)}
                        autoComplete="off"
                      />
                      <TextField
                        label={renderLabel("Cut and Shape (Detailed)", "cut_and_shape", piece.cut_and_shape)}
                        value={String(piece.cut_and_shape ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "cut_and_shape", v, true)}
                        autoComplete="off"
                        placeholder="Detailed cut & contour"
                      />
                      <TextField
                        label={renderLabel("Stone Shape (Broad)", "stone_shape", piece.stone_shape)}
                        value={String(piece.stone_shape ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "stone_shape", v, true)}
                        autoComplete="off"
                        placeholder="e.g. Freeform, Oval, Teardrop"
                      />
                      <Select
                        label={renderLabel("Surface Finish", "surface_finish", piece.surface_finish)}
                        options={[{ label: "Select...", value: "" }, ...DROPDOWN_OPTIONS.surface_finish]}
                        value={String(piece.surface_finish ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "surface_finish", v, true)}
                      />
                      <TextField
                        label={renderLabel("Color", "color", piece.color)}
                        value={String(piece.color ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "color", v, true)}
                        autoComplete="off"
                        placeholder="Descriptive color summary"
                      />
                      <TextField
                        label={renderLabel("Primary Color", "primary_color", piece.primary_color)}
                        value={String(piece.primary_color ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "primary_color", v, true)}
                        autoComplete="off"
                        placeholder="Dominant hue"
                      />
                      <TextField
                        label={renderLabel("Color Pattern", "color_pattern", piece.color_pattern)}
                        value={String(piece.color_pattern ?? "")}
                        onChange={(v) => handlePieceChange(piece.id, "color_pattern", v, true)}
                        autoComplete="off"
                      />
                      <div style={{ gridColumn: "span 2" }}>
                        <TextField
                          label="Photo Alt Text (Media Connection Pending)"
                          value=""
                          readOnly
                          autoComplete="off"
                          helpText="No blanket alt text is copied to every photo. Per-photo attachment and saving remain disconnected."
                        />
                      </div>
                    </div>

                    {hasScanError && (
                      <Banner tone="critical" title="Scan Failed">
                        <Text as="p" style={{ fontSize: "14px" }}>{piece.scanError}</Text>
                      </Banner>
                    )}
                  </div>
                );
              })}
            </div>

            <div style={{ minHeight: "54px", marginTop: "16px" }}>
              <Button
                icon={PlusIcon}
                size="large"
                onClick={handleAddRow}
              >
                Add Row
              </Button>
            </div>
          </BlockStack>
        </Card>

        <Card padding="400">
          <BlockStack gap="400">
            <InlineGrid columns={2} alignItems="center">
              <Text variant="headingMd" as="h2" style={{ fontSize: "16px", fontWeight: "bold" }}>
                Section B: Creation Workflow Context (Source Context & Product Type)
              </Text>
              <Badge tone="info">AI Context & Native Product Type — Not Duplicated as Metafields</Badge>
            </InlineGrid>
            <Text as="p" variant="bodySm" tone="subdued">
              Origin Story and bench flaw notes below supply human context to Scan / Write Description with Gemini without creating duplicate or excluded custom metafields. Current fields are defined by Bench 2 below. Material and stone family, both OOAK fields, native/custom descriptions and SEO remain independent.
            </Text>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "24px" }}>
              <Select
                label={renderLabel("Native Product Type (Smart Switch)", "primary_use", sharedFields.primary_use)}
                options={[{ label: "Select...", value: "" }, ...productTypeOptions.map(o => ({ label: o, value: o }))]}
                value={String(sharedFields.primary_use ?? "")}
                onChange={(v) => handleSharedFieldChange("primary_use", v)}
              />
              <Select
                label={renderLabel("Quick Stone Family Selector", "stone_family", sharedFields.stone_family)}
                options={[{ label: "Select stone family...", value: "" }, ...DROPDOWN_OPTIONS.stone_family]}
                value={String(sharedFields.stone_family ?? "")}
                onChange={(v) => handleStoneFamilyChange(v)}
              />
              <div style={{ gridColumn: "span 2" }}>
                <TextField
                  label="Origin Story Source Context (Used by Gemini Scan / Description — Not Written as a Metafield)"
                  value={String(sharedFields.origin_story ?? "")}
                  onChange={(v) => handleSharedFieldChange("origin_story", v)}
                  autoComplete="off"
                  multiline={3}
                  helpText="Provides lived collecting/origin context for description generation. Single-item story/long-text repair lives in Tab 2."
                />
              </div>
              <div style={{ gridColumn: "span 2" }}>
                <TextField
                  label="Bench Flaws / Character Context for Active Piece (AI Context Only — Not Written as a Metafield)"
                  value={String(selectedPieceForTemplate.honest_flaws_and_character ?? "")}
                  onChange={(v) => {
                    if (!hasValidSelectedPieceContext) return;
                    handlePieceChange(selectedPieceForTemplate.id, "honest_flaws_and_character", v, true);
                  }}
                  disabled={!hasValidSelectedPieceContext}
                  autoComplete="off"
                  multiline={2}
                />
              </div>
            </div>
          </BlockStack>
        </Card>

        <Card padding="400">
          <BlockStack gap="400">
            <Text variant="headingMd" as="h2" style={{ fontSize: "16px", fontWeight: "bold" }}>Section C: Generate Description</Text>
            <div style={{ minHeight: "54px" }}>
              <Button
                size="large"
                variant="primary"
                icon={MagicIcon}
                disabled={!hasValidSelectedPieceContext}
                onClick={() => {
                  if (!hasValidSelectedPieceContext) return;
                  const targetPiece = latestPieces.current.find(p => p.id === selectedPieceForTemplate.id) || selectedPieceForTemplate;
                  const nextRevision = ++descRevisionRef.current;
                  const requestId = `t1desc_${Date.now()}_${nextRevision}`;
                  pendingDescRef.current = {
                    requestId,
                    draftRevision: nextRevision,
                    pieceId: targetPiece.id
                  };
                  setErrorMessage("");
                  handleGenerateDescription({
                    sharedFields: latestShared.current,
                    pieces: [targetPiece],
                    descFetcher: descriptionFetcher,
                    requestId,
                    draftRevision: nextRevision
                  });
                }}
                loading={isDescLoading}
              >
                Write Description with Gemini (Active Piece)
              </Button>
            </div>
            {hasDraftValue(selectedPieceForTemplate?.descriptionSuggestion) && (
              <BlockStack gap="200">
                <TextField
                  label="Gemini Description Suggestion (Review Before Using)"
                  value={String(selectedPieceForTemplate.descriptionSuggestion ?? "")}
                  onChange={value => {
                    invalidatePendingDescForPiece(selectedPieceForTemplate.id);
                    setPieces(previous => previous.map(piece => piece.id !== selectedPieceForTemplate.id ? piece : {
                      ...piece,
                      descriptionSuggestion: value,
                      manualPieceEdits: { ...(piece.manualPieceEdits || {}), descriptionSuggestion: true }
                    }));
                  }}
                  multiline={8}
                  autoComplete="off"
                />
                <Text as="p" variant="bodySm">Check every fact. Using this suggestion does not save a product or update the other description destination.</Text>
                <Button onClick={() => handlePieceChange(selectedPieceForTemplate.id, "native_description", selectedPieceForTemplate.descriptionSuggestion, true)}>Use Reviewed Text for Native Description</Button>
                <Button onClick={() => handlePieceChange(selectedPieceForTemplate.id, "generated_description", selectedPieceForTemplate.descriptionSuggestion, true)}>Use Reviewed Text for Custom Description</Button>
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        {intakeNotice !== "" && (
          <div style={{ minHeight: "54px" }}>
            <Banner tone="info" title="Intake Proposal Status (Review Only)" onDismiss={() => setIntakeNotice("")}>
              <Text as="p" style={{ fontSize: "14px" }}>{intakeNotice}</Text>
            </Banner>
          </div>
        )}

        {statusMessage !== "" && (
          <div style={{ minHeight: "54px" }}>
            <Banner tone="success" title="Operation Successful">
              <Text as="p" style={{ fontSize: "14px" }}>{statusMessage}</Text>
            </Banner>
          </div>
        )}

        {errorMessage !== "" && (
          <div style={{ minHeight: "54px" }}>
            <Banner tone="critical" title="Operation Failed">
              <Text as="p" style={{ fontSize: "14px" }}>{errorMessage}</Text>
            </Banner>
          </div>
        )}

        <Card padding="400">
          <BlockStack gap="300">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
              <Text variant="headingMd" as="h2" style={{ fontSize: "16px", fontWeight: "bold" }}>
                Sidekick Observation &amp; Connected Write Bridge
              </Text>
              <Badge tone={telemetrySyncStatus.state === "stored" ? "success" : telemetrySyncStatus.state === "error" ? "critical" : telemetrySyncStatus.state === "syncing" ? "info" : "attention"}>
                {telemetrySyncStatus.state === "stored"
                  ? `Synced rev ${telemetrySyncStatus.acknowledgedRevision} (RAM)`
                  : telemetrySyncStatus.state === "syncing"
                    ? "Syncing..."
                    : telemetrySyncStatus.state === "error"
                      ? "Sync Error"
                      : telemetrySyncStatus.state === "unsynced"
                        ? "Unsynced Local Draft"
                        : "Not Synced"}
              </Badge>
            </div>
            <Text as="p" variant="bodySm" tone="subdued">
              {telemetrySyncStatus.message} Session: {telemetrySyncStatus.benchSessionId}
              {telemetrySyncStatus.reportId ? ` | Report: ${telemetrySyncStatus.reportId}` : ""}
            </Text>
            <Text as="p" variant="bodySm" tone="subdued">
              Sidekick Visual Access: NO — local Tab 1 photos stay in browser RAM and are sent only to Gemini Vision when you click Scan. Image binaries are excluded from Sidekick telemetry.
            </Text>
            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
              <Button
                onClick={() => handleSyncForSidekick({ trigger: "manual" })}
                loading={telemetrySyncStatus.isSyncInFlight}
                disabled={!telemetrySyncStatus.canSyncCurrentPiece}
              >
                Sync for Sidekick
              </Button>
              <Button
                onClick={() => setIsCorrectionPanelOpen(prev => !prev)}
                disabled={!hasValidSelectedPieceContext}
              >
                {isCorrectionPanelOpen ? "Hide Draft Correction Import" : "Apply Draft Corrections (JSON)"}
              </Button>
              <Button
                onClick={handleStageActivePieceToRepairQueue}
                loading={repairStageFetcher.state !== "idle"}
                disabled={!hasValidSelectedPieceContext || !validSelectedPiece?.productId || validSelectedPiece?.draftBindingVerification?.verified !== true || validSelectedPiece?.draftBindingVerification?.productId !== validSelectedPiece?.productId || repairStageFetcher.state !== "idle"}
              >
                Stage to Durable Repair Queue
              </Button>
            </div>
            <BlockStack gap="200">
              <TextField
                label="Bind Verified Shopify Draft Product ID (create Draft in Shopify Admin or supported connector first)"
                value={draftProductIdInput}
                onChange={setDraftProductIdInput}
                placeholder="gid://shopify/Product/1234567890 or numeric ID"
                autoComplete="off"
                disabled={!hasValidSelectedPieceContext || isAnyIntakeFetcherBusy}
                helpText={validSelectedPiece?.draftBindingVerification?.verified ? `Bound verified DRAFT: ${validSelectedPiece.productId} (${validSelectedPiece.draftBindingVerification.productTitle || "Untitled"}). Staging writes nothing until executed/saved.` : "Verifies the product exists in this store and is DRAFT before binding in-place (preserves all typed fields, locks, blanks, zeros, and local photos)."}
              />
              <div style={{ display: "flex", gap: "12px", flexWrap: "wrap", alignItems: "center" }}>
                <Button onClick={handleVerifyAndBindDraftProduct} loading={verifyDraftFetcher.state !== "idle"} disabled={!hasValidSelectedPieceContext || isAnyIntakeFetcherBusy || !draftProductIdInput.trim()}>
                  Verify &amp; Bind Draft ID
                </Button>
                {validSelectedPiece?.productId && (
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px" }}>
                    <input type="checkbox" checked={rebindConfirmed} onChange={(e) => setRebindConfirmed(e.target.checked)} />
                    Confirm explicit rebind (replace {validSelectedPiece.productId})
                  </label>
                )}
              </div>
              {bindingReceipt && (
                <Banner tone={bindingReceipt.ok ? "success" : "warning"} title={bindingReceipt.ok ? "Verified Draft Bound In-Place (Not Saved to Shopify)" : "Draft Binding Check"} onDismiss={() => setBindingReceipt(null)}>
                  <Text as="p" variant="bodySm">{bindingReceipt.ok ? `Bound ${bindingReceipt.productId} (${bindingReceipt.productTitle || "DRAFT"}) — status: ${bindingReceipt.status}.` : bindingReceipt.reason}</Text>
                </Banner>
              )}
            </BlockStack>
            {isCorrectionPanelOpen && (
              <BlockStack gap="200">
                <TextField
                  label="Tab 1 Draft Correction Packet JSON (tab1_intake_draft_packet_v1 — Manual Import, Not an Assistant Auto-Write)"
                  value={correctionJsonText}
                  onChange={setCorrectionJsonText}
                  multiline={5}
                  autoComplete="off"
                  helpText={`Bind packet to benchSessionId "${telemetrySyncStatus.benchSessionId}", pieceId "${validSelectedPiece?.id || ""}", and expectedRevision ${telemetrySyncStatus.acknowledgedRevision}. Manual locks, explicit blanks, and zeros are preserved; applying updates local draft only (never saves to Shopify).`}
                />
                <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
                  <Button variant="primary" onClick={handleApplyDraftCorrectionJson} disabled={isAnyIntakeFetcherBusy || !correctionJsonText.trim()}>
                    Validate &amp; Apply to Active Draft
                  </Button>
                  <Button onClick={() => { setCorrectionJsonText(""); setCorrectionReceipt(null); }}>
                    Clear
                  </Button>
                </div>
              </BlockStack>
            )}
            {correctionReceipt && (
              <Banner tone={correctionReceipt.ok ? "info" : "critical"} title={correctionReceipt.ok ? "Draft Correction Applied (Local Draft Only — Not Saved to Shopify)" : "Draft Correction Rejected"} onDismiss={() => setCorrectionReceipt(null)}>
                <Text as="p" variant="bodySm">
                  {correctionReceipt.ok
                    ? `Packet ${correctionReceipt.packetId}: ${correctionReceipt.appliedKeys.length} field(s) applied, ${correctionReceipt.heldManualKeys.length} manual lock(s) preserved. shopifySaved: false.`
                    : (correctionReceipt.reasons || []).join(" | ")}
                </Text>
              </Banner>
            )}
            {repairStageReceipt && (
              <Banner tone={repairStageReceipt.ok ? "success" : "warning"} title={repairStageReceipt.ok ? "Staged in Durable Repair Queue (Not Yet Saved to Shopify)" : "Repair Queue Staging Notice"} onDismiss={() => setRepairStageReceipt(null)}>
                <Text as="p" variant="bodySm">
                  {repairStageReceipt.message}
                </Text>
              </Banner>
            )}
          </BlockStack>
        </Card>

        <div style={{ minHeight: "54px", marginBottom: "16px" }}>
          <Button
            size="large"
            tone="base"
            fullWidth
            onClick={handleCopyFieldReportTab1}
          >
            Copy Field Report
          </Button>
        </div>

        <div style={{ minHeight: "54px" }}>
          {statusMessage !== "" ? (
            <Button
              size="large"
              variant="primary"
              fullWidth
              onClick={handleStartNewBatch}
            >
              Start New Batch (Wipe Section A, Keep Shared Batch Context)
            </Button>
          ) : (
            <Button
              size="large"
              variant="primary"
              tone="success"
              fullWidth
              onClick={handleCreateAll}
              loading={isSubmitting}
              disabled={true}
            >
              Create Product (Save Connection Pending)
            </Button>
          )}
        </div>

        {DEV_SHOW_ALL_TEMPLATE_FIELDS && (
          <Card padding="400">
            <BlockStack gap="300">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                  <Badge tone="warning">DEV: Show All Template Fields</Badge>
                  <Text as="h3" variant="headingMd" fontWeight="bold">
                    Tab 1 Template Capability & Rendered Row Audit (Selected Piece Scope:{" "}
                    {isDevUnselectedPreview
                      ? "Unselected Read-Only Preview"
                      : `${activePieceDisplayLabel} — Piece ${pieces.findIndex(p => p.id === selectedPieceForTemplate.id) + 1} of ${pieces.length}`}
                    )
                  </Text>
                </div>
                <Badge tone={templateAuditSummary.measurementStatus === "complete" ? "success" : "attention"}>
                  {templateAuditSummary.measurementStatus === "complete"
                    ? `Measured (${templateAuditSummary.measuredGroupCount}/${templateAuditSummary.totalGroupCount} groups)`
                    : `Not measured (${templateAuditSummary.measuredGroupCount}/${templateAuditSummary.totalGroupCount} groups reported)`}
                </Badge>
              </div>

              <Text as="p" variant="bodySm" tone="subdued">
                <strong>Scope:</strong> Counts describe the current Bench 2 registry rows for the active intake piece, including read-only compatibility/protected rows. They do not prove live definitions, approvals, media connections or saved product data. Native image alt remains a read-only capability descriptor.
              </Text>

              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "13px" }}>
                  <thead>
                    <tr style={{ backgroundColor: "#f1f5f9", borderBottom: "2px solid #cbd5e1", textAlign: "left" }}>
                      <th style={{ padding: "8px 10px" }}>Template Group</th>
                      <th style={{ padding: "8px 10px" }}>Logical Capabilities</th>
                      <th style={{ padding: "8px 10px" }}>Running Logical Subtotal</th>
                      <th style={{ padding: "8px 10px" }}>Measured Rendered Template Rows</th>
                      <th style={{ padding: "8px 10px" }}>Running Rendered Subtotal</th>
                      <th style={{ padding: "8px 10px" }}>Notes / Media Expansion</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(() => {
                      let runningLogical = 0;
                      let runningRendered = 0;
                      let allMeasuredSoFar = true;

                      return templateAuditSummary.groupSubtotals.map((grp) => {
                        runningLogical += grp.logicalCount;
                        const isGrpMeasured = grp.measurementStatus === "measured" && typeof grp.renderedCount === "number";
                        if (isGrpMeasured) {
                          runningRendered += grp.renderedCount;
                        } else {
                          allMeasuredSoFar = false;
                        }

                        let rowNote = "1:1 canonical rows";
                        if (!isGrpMeasured) {
                          rowNote = "Not measured";
                        } else if (grp.logicalImageAltCount > 0) {
                          if (templateAuditSummary.mediaControlCount > 0) {
                            rowNote = `Includes ${templateAuditSummary.mediaControlCount} active per-piece media alt control (${activePiecePhotoCount} photo${activePiecePhotoCount === 1 ? "" : "s"} attached; no fabricated Shopify MediaImage GID)`;
                          } else if (templateAuditSummary.hasZeroImagePlaceholder) {
                            rowNote = "Includes 1 read-only zero-image placeholder row for native_image_alt (0 photos attached on active piece)";
                          }
                        } else if (grp.nonMediaDiscrepancy !== null && grp.nonMediaDiscrepancy !== 0) {
                          rowNote = `Non-media row delta: ${grp.nonMediaDiscrepancy > 0 ? `+${grp.nonMediaDiscrepancy}` : grp.nonMediaDiscrepancy}`;
                        }

                        return (
                          <tr key={grp.heading} style={{ borderBottom: "1px solid #e2e8f0" }}>
                            <td style={{ padding: "6px 10px", fontWeight: "600" }}>{grp.heading}</td>
                            <td style={{ padding: "6px 10px", fontFamily: "monospace" }}>{grp.logicalCount}</td>
                            <td style={{ padding: "6px 10px", fontFamily: "monospace", color: "#475569" }}>{runningLogical}</td>
                            <td style={{ padding: "6px 10px", fontFamily: "monospace", fontWeight: "600" }}>
                              {isGrpMeasured ? grp.renderedCount : "Not measured"}
                            </td>
                            <td style={{ padding: "6px 10px", fontFamily: "monospace", color: "#475569" }}>
                              {allMeasuredSoFar ? runningRendered : "Not measured"}
                            </td>
                            <td style={{ padding: "6px 10px", color: "#475569" }}>{rowNote}</td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                  <tfoot>
                    <tr style={{ backgroundColor: "#e2e8f0", fontWeight: "700", borderTop: "2px solid #94a3b8" }}>
                      <td style={{ padding: "8px 10px" }}>GRAND TOTAL ({templateAuditSummary.totalGroupCount} Groups)</td>
                      <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>{templateAuditSummary.totalLogicalCapabilities}</td>
                      <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>{templateAuditSummary.totalLogicalCapabilities}</td>
                      <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                        {templateAuditSummary.totalRenderedRows !== null
                          ? templateAuditSummary.totalRenderedRows
                          : "Not measured"}
                      </td>
                      <td style={{ padding: "8px 10px", fontFamily: "monospace" }}>
                        {templateAuditSummary.totalRenderedRows !== null
                          ? templateAuditSummary.totalRenderedRows
                          : "Not measured"}
                      </td>
                      <td style={{ padding: "8px 10px" }}>
                        {templateAuditSummary.mediaControlCount !== null
                          ? `Active-Piece Media Controls: ${templateAuditSummary.mediaControlCount} | Zero-Image Placeholder: ${templateAuditSummary.hasZeroImagePlaceholder ? "1 (Active)" : "0"}`
                          : "Media breakdown: Not measured"}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </BlockStack>
          </Card>
        )}

        <div style={{ background: "#1a1a1a", padding: "20px", borderRadius: "8px", marginTop: "16px" }}>
          <BlockStack gap="400">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: "8px" }}>
              <Text variant="headingMd" as="h2" style={{ fontSize: "20px", fontWeight: "bold", color: "#ffffff" }}>
                Current Product Fields ({templateAuditSummary.totalLogicalCapabilities} Logical Capabilities{templateAuditSummary.totalRenderedRows !== null ? ` / ${templateAuditSummary.totalRenderedRows} Rendered Template Rows` : ""})
              </Text>
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                {DEV_SHOW_ALL_TEMPLATE_FIELDS && (
                  <Badge tone={isDevUnselectedPreview ? "warning" : "info"}>
                    {isDevUnselectedPreview ? "DEV Read-Only Unselected Preview" : "DEV: All Canonical Groups Open"}
                  </Badge>
                )}
                <Badge tone="success">
                  {hasValidSelectedPieceContext
                    ? `Active Piece: ${activePieceDisplayLabel}`
                    : "No Active Piece Selected (Read-Only Preview)"}
                </Badge>
              </div>
            </div>
            {templateGroupRenderModels.map(groupModel => renderTemplateGroup(groupModel))}
          </BlockStack>
        </div>
      </BlockStack>
      {geoToast && <Toast content="Geo data loaded" onDismiss={() => setGeoToast(false)} />}
      {reportToastActive && <Toast content="Field Report Copied!" onDismiss={() => setReportToastActive(false)} />}
      {titleToastActive && (
        <Toast
          content={titleToastMsg}
          error={titleToastError}
          duration={3000}
          onDismiss={() => {
            if (titleToastTimerRef.current) {
              clearTimeout(titleToastTimerRef.current);
              titleToastTimerRef.current = null;
            }
            setTitleToastActive(false);
          }}
        />
      )}
    </Frame>
  );
}