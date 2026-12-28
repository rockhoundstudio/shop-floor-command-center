// ==========================================================================
// ROCKHOUND STUDIO — TAB 1: NEW PRODUCT INTAKE BENCH
// File: app/routes/app.meta-injector.injector.jsx
// (Universal 62-Capability Registry Alignment & Source-Context Workflow)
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
  buildTitleParseFormData,

} from "../utils/meta-injector.tab1-intake-draft.jsx";
import {
  FIELD_GROUPS, PER_PIECE_KEYS, CONTEXT_KEYS, contractForKey, isDraftEditable,
  initialSharedFields, initialPieceFields, draftValue, draftOptions, updateDraftField,
  mergeDraftCandidates, mergeTitleParseIntoTab1State, fieldSummary, fieldReport,
  handleScanPhoto, handleGenerateDescription
} from "../utils/meta-injector.tab1-bench-fields.jsx";

const PROTECTED_MANUAL_STORY_TITLES = [
  "the creek find",
  "the violet hour",
  "the statement"
];

function isManualStoryProtectedPiece(title, pieceName) {
  const combined = `${title || ""} ${pieceName || ""}`.toLowerCase();
  return PROTECTED_MANUAL_STORY_TITLES.some(protectedName => combined.includes(protectedName));
}

const PER_PIECE_CANONICAL_KEYS = PER_PIECE_KEYS;

const RETIRED_TAB1_KEYS = new Set([
  "artist_notes", "bench_notes", "handcrafted_by", "primary_use"
]);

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
  const visionFetcher = useFetcher();
  const descriptionFetcher = useFetcher();
  const descriptionTargetRef = useRef(null);

  const initialSharedState = initialSharedFields();

  const makeInitialPieceState = initialPieceFields;

  const [sharedFields, setSharedFields] = useState(initialSharedState);
  const [pieces, setPieces] = useState(() => [makeInitialPieceState()]);
  const [activePieceId, setActivePieceId] = useState("");

  const sharedRecordedSourcesRef = useRef({});
  const manualSharedEditsRef = useRef({});
  const latestPieces = useRef(pieces);
  const latestShared = useRef(sharedFields);
  const lastAutofilledTitle = useRef("");
  const titleParseRevisionRef = useRef(0);
  const pendingTitleParseRef = useRef(null);
  const lastProcessedTitleParseDataRef = useRef(null);

  useEffect(() => { latestPieces.current = pieces; }, [pieces]);
  useEffect(() => { latestShared.current = sharedFields; }, [sharedFields]);

  useEffect(() => {
    if (pieces.length > 0 && (!activePieceId || !pieces.some(p => p.id === activePieceId))) {
      setActivePieceId(pieces[0].id);
    }
  }, [pieces, activePieceId]);

  const [photoFiles, setPhotoFiles] = useState([]);
  const [photoPreviewUrls, setPhotoPreviewUrls] = useState([]);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [generatedDescription, setGeneratedDescription] = useState("");
  const [geoToast, setGeoToast] = useState(false);
  const [reportToastActive, setReportToastActive] = useState(false);

  const [titleToastActive, setTitleToastActive] = useState(false);
  const [titleToastMsg, setTitleToastMsg] = useState("");
  const [titleToastError, setTitleToastError] = useState(false);

  const [lastScannedPieceId, setLastScannedPieceId] = useState(null);

  const statusFetcher = useFetcher();

  const recordSharedSource = useCallback((key, source, stage) => {
    if (key) sharedRecordedSourcesRef.current[key] = { source, stage };
  }, []);

  const recordManualSharedEdit = useCallback((key) => {
    if (key) manualSharedEditsRef.current[key] = true;
  }, []);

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
    if (isManual && ["piece_name", "native_title", "canonical_title"].includes(key) && pendingTitleParseRef.current?.pieceId === id) {
      titleParseRevisionRef.current += 1;
      pendingTitleParseRef.current = null;
    }
    setPieces(previous => previous.map(piece => piece.id !== id ? piece : updateDraftField(
      piece, key, value, isManual, sourceOverride || (isManual ? "Manual" : "System"),
      stageOverride || (isManual ? "Tab1BenchEdit" : "Tab1Intake")
    )));
  }, []);

  const handleSharedFieldChange = useCallback((key, value, source = "Manual", stage = "Tab1SharedBatchEdit") => {
    if (!CONTEXT_KEYS.has(key) && !isDraftEditable(contractForKey(key))) return;
    if (source === "Manual") recordManualSharedEdit(key);
    recordSharedSource(key, source, stage);
    setSharedFields(previous => ({ ...previous, [key]: value }));
  }, [recordManualSharedEdit, recordSharedSource]);

  const handleStoneFamilyChange = useCallback((value) => {
    handleSharedFieldChange("stone_family", value);
  }, [handleSharedFieldChange]);

  const handleScanGeminiPhotos = useCallback((piece) => {
    if (!piece || (!piece.imageBase64 && !piece.photoFiles?.[0])) {
      setErrorMessage("Choose a photo before scanning.");
      return;
    }
    handleScanPhoto({
      piece,
      updatePiece: (pid, key, value) => handlePieceChange(pid, key, value, false, "Gemini / Vision", "visionScan"),
      visionFetcher,
      setErrorMessage,
      sharedFields: latestShared.current
    });
  }, [visionFetcher, handlePieceChange]);

  const handleFullRescan = useCallback((piece) => {
    handleScanPhoto({ piece, sharedFields: latestShared.current, visionFetcher, setErrorMessage, intent: "fullRescan" });
  }, [visionFetcher]);

  const handlePieceNameBlur = useCallback((id, value) => {
    const evalResult = evaluateThreePartSeedBlur(value, lastAutofilledTitle.current);
    if (!evalResult.shouldTrigger) return;

    const { normalizedSeed, extractedPieceId } = evalResult;
    titleParseRevisionRef.current += 1;
    const nextRevision = titleParseRevisionRef.current;
    const requestId = `t1parse_${Date.now()}_${nextRevision}`;

    pendingTitleParseRef.current = {
      requestId,
      draftRevision: nextRevision,
      pieceId: id,
      seedString: normalizedSeed,
      extractedPieceId
    };

    setPieces(prev => prev.map(p => {
      if (p.id !== id) return p;
      const manualEdits = p.manualPieceEdits || {};
      const hasExplicitTitleLock = Boolean(manualEdits.canonical_title || manualEdits.native_title);
      const nextCanonical = hasExplicitTitleLock
        ? (p.canonical_title || p.native_title || normalizedSeed)
        : normalizedSeed;
      const nextNative = hasExplicitTitleLock
        ? (p.native_title || p.canonical_title || normalizedSeed)
        : normalizedSeed;
      const nextSources = {
        ...(p.recordedSources || {}),
        piece_name: { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" }
      };
      if (!hasExplicitTitleLock) {
        nextSources.canonical_title = { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" };
        nextSources.native_title = { source: "Derived (3-Part Seed)", stage: "handlePieceNameBlur" };
      }
      return {
        ...p,
        canonical_title: nextCanonical,
        native_title: nextNative,
        piece_name: extractedPieceId || p.piece_name,
        recordedSources: nextSources
      };
    }));

    setLastScannedPieceId(id);
    lastAutofilledTitle.current = normalizedSeed;

    const formData = buildTitleParseFormData({
      pieceId: id,
      seedString: normalizedSeed,
      requestId,
      draftRevision: nextRevision
    });

    autoFillFetcher.submit(
      formData,
      { method: "post", action: "/app/meta-injector-autofill" }
    );
  }, [autoFillFetcher]);

  const handleTopDropZoneDrop = useCallback((dropFiles) => {
    setPhotoFiles(prev => {
      const combined = [...prev, ...dropFiles];
      const capped = combined.slice(0, 5);
      setPhotoPreviewUrls(capped.map(f => URL.createObjectURL(f)));
      return capped;
    });
    setPieces(prev => prev.map((p, i) => {
      let updated = { ...p };
      (i === 0) && (() => {
        const combined = [...p.photoFiles, ...dropFiles];
        const capped = combined.slice(0, 5);
        updated.photoFiles = capped;
        updated.photoPreviewUrls = capped.map(f => URL.createObjectURL(f));
      })();
      return updated;
    }));
  }, []);

  const handleRemoveTopPhoto = useCallback((index) => {
    setPhotoFiles(prev => {
      const updated = prev.filter((_, i) => i !== index);
      setPhotoPreviewUrls(updated.map(f => URL.createObjectURL(f)));
      return updated;
    });
  }, []);

  const handleDropZoneDrop = useCallback((id, dropFiles) => {
    setPieces(prev => prev.map(p => {
      let updated = { ...p };
      (p.id === id) && (() => {
        const combined = [...p.photoFiles, ...dropFiles];
        const capped = combined.slice(0, 5);
        updated.photoFiles = capped;
        updated.photos = capped;
        updated.photoPreviewUrls = capped.map(f => URL.createObjectURL(f));
        if (capped.length > 0) {
          updated.imageMimeType = capped[0].type;
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64String = reader.result.replace("data:", "").replace(/^.+,/, "");
            handlePieceChange(id, "imageBase64", base64String, false);
          };
          reader.readAsDataURL(capped[0]);
        } else {
          updated.imageBase64 = "";
          updated.imageMimeType = "";
        }
      })();
      return updated;
    }));
  }, [handlePieceChange]);

  const handleRemoveRowPhoto = useCallback((id, index) => {
    setPieces(prev => prev.map(p => {
      let updated = { ...p };
      (p.id === id) && (() => {
        const filtered = p.photoFiles.filter((_, i) => i !== index);
        updated.photoFiles = filtered;
        updated.photos = filtered;
        updated.photoPreviewUrls = filtered.map(f => URL.createObjectURL(f));
        if (filtered.length > 0) {
          updated.imageMimeType = filtered[0].type;
          const reader = new FileReader();
          reader.onloadend = () => {
            const base64String = reader.result.replace("data:", "").replace(/^.+,/, "");
            handlePieceChange(id, "imageBase64", base64String, false);
          };
          reader.readAsDataURL(filtered[0]);
        } else {
          updated.imageBase64 = "";
          updated.imageMimeType = "";
        }
      })();
      return updated;
    }));
  }, [handlePieceChange]);

  const handleAddRow = useCallback(() => {
    const newPiece = makeInitialPieceState(`_${Math.random().toString(36).slice(2, 7)}`);
    setPieces(prev => [...prev, newPiece]);
    setActivePieceId(newPiece.id);
  }, []);

  const handleRemoveRow = useCallback((id) => {
    if (pendingTitleParseRef.current && pendingTitleParseRef.current.pieceId === id) {
      titleParseRevisionRef.current += 1;
      pendingTitleParseRef.current = null;
    }
    setPieces(prev => prev.filter(p => p.id !== id));
  }, []);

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
    setErrorMessage("");
    titleParseRevisionRef.current += 1;
    pendingTitleParseRef.current = null;
    const freshPiece = makeInitialPieceState();
    setPieces([freshPiece]);
    setActivePieceId(freshPiece.id);
    setPhotoFiles([]);
    setPhotoPreviewUrls([]);
    setGeneratedDescription("");
    descriptionTargetRef.current = null;
    setLastScannedPieceId(null);
    lastAutofilledTitle.current = ""; 
  }, []);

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
          ( !hasVerifiedCreateEvidence
              ? "Product creation did not complete: backend returned no created product ID."
              : "An error occurred during product creation." );
        setErrorMessage(errStr);
        setStatusMessage("");
      })();
    })();
  }, [fetcher.state, fetcher.data, pieces.length, activePieceId]);

  useEffect(() => { /* Retired staged-upload handler intentionally disconnected. */ }, []);

  useEffect(() => {
    if (visionFetcher.state !== "idle" || !visionFetcher.data) return;
    const data = visionFetcher.data;
    if (!["visionScan", "fullRescan"].includes(data.intent)) return;
    const pieceId = data.tab2Data?.pieceId || data.pieceId || visionFetcher.formData?.get("pieceId");
    if (!pieceId || !latestPieces.current.some(piece => piece.id === pieceId)) return;
    if (data.success !== true) {
      setPieces(previous => previous.map(piece => piece.id !== pieceId ? piece : {
        ...piece, scanError: data.error || data.message || "Scan failed. Nothing was saved."
      }));
      return;
    }
    const fields = { ...data, ...(data.tab2Data || {}) };
    setPieces(previous => previous.map(piece => {
      if (piece.id !== pieceId) return piece;
      const merged = mergeDraftCandidates(piece, fields, {
        stage: data.intent, perPiece: true, manualEdits: piece.manualPieceEdits || {}
      }).next;
      return { ...merged, scanError: "", descriptionSuggestion: fields.generated_description || fields.description || piece.descriptionSuggestion || "" };
    }));
  }, [visionFetcher.state, visionFetcher.data]);

  useEffect(() => {
    if (autoFillFetcher.state !== "idle" || !autoFillFetcher.data?.geoFields) return;
    const geo = autoFillFetcher.data.geoFields;
    if (geo.geoSource === "none") return;
    const fields = { ...geo, mohs_hardness: geo.mohs_hardness ?? geo.hardness, fracture_pattern: geo.fracture_pattern ?? geo.fracture };
    setSharedFields(previous => {
      const merged = mergeDraftCandidates(previous, fields, { stage: "geoLookup", manualEdits: manualSharedEditsRef.current });
      merged.sourceUpdates.forEach(({ key, source, stage }) => recordSharedSource(key, source, stage));
      return merged.next;
    });
    setGeoToast(true);
  }, [autoFillFetcher.state, autoFillFetcher.data, recordSharedSource]);

  useEffect(() => {
    if (autoFillFetcher.state !== "idle" || !autoFillFetcher.data?.titleParse) return;
    if (lastProcessedTitleParseDataRef.current === autoFillFetcher.data) return;
    lastProcessedTitleParseDataRef.current = autoFillFetcher.data;

    const pendingReq = pendingTitleParseRef.current;
    // Reject stale responses if batch was reset, piece was removed, or piece_name was edited after blur
    if (!pendingReq || pendingReq.draftRevision !== titleParseRevisionRef.current) {
      return;
    }

    const parsed = autoFillFetcher.data.titleParse;
    const responsePieceId =
      autoFillFetcher.data.pieceId ||
      pendingReq.pieceId ||
      lastScannedPieceId;

    if (responsePieceId && pendingReq.pieceId && responsePieceId !== pendingReq.pieceId) {
      return;
    }

    const currentTargetPiece =
      latestPieces.current.find((p, i) => (responsePieceId ? p.id === responsePieceId : i === 0)) ||
      null;
    if (!currentTargetPiece) {
      return;
    }

    const currentPieceManualEdits = currentTargetPiece.manualPieceEdits || {};
    const explicitTitleOverride =
      currentPieceManualEdits.canonical_title || currentPieceManualEdits.native_title
        ? (currentTargetPiece.canonical_title || currentTargetPiece.native_title || "")
        : "";

    const { nextSharedFields, sharedSourceUpdates } = mergeTitleParseIntoTab1State({
      parsed,
      sharedFields: latestShared.current,
      piece: currentTargetPiece,
      manualSharedEdits: manualSharedEditsRef.current,
      manualPieceEdits: currentPieceManualEdits,
      explicitTitleOverride
    });

    sharedSourceUpdates.forEach(({ key, source, stage }) => {
      recordSharedSource(key, source, stage);
    });

    setSharedFields(nextSharedFields);

    if (parsed.canonical_title || parsed.product_title || parsed.seo_title || parsed.piece_name) {
      setPieces(prev => prev.map((p, i) => {
        const isTargetRow = responsePieceId ? p.id === responsePieceId : i === 0;
        if (!isTargetRow) return p;

        const rowManualEdits = p.manualPieceEdits || {};
        const rowExplicitTitleOverride =
          rowManualEdits.canonical_title || rowManualEdits.native_title
            ? (p.canonical_title || p.native_title || "")
            : "";

        const mergedForRow = mergeTitleParseIntoTab1State({
          parsed,
          sharedFields: nextSharedFields,
          piece: p,
          manualSharedEdits: manualSharedEditsRef.current,
          manualPieceEdits: rowManualEdits,
          explicitTitleOverride: rowExplicitTitleOverride
        });

        return mergedForRow.nextPiece;
      }));
    }

    if (parsed.needs_new_origin_page) {
      setTitleToastMsg("⚠️ No origin page found — create one for: " + parsed.origin_name);
      setTitleToastError(true);
      setTitleToastActive(true); setTimeout(() => setTitleToastActive(false), 3000);
    } else {
      setTitleToastMsg("Title parsed — fields pre-filled");
      setTitleToastError(false);
      setTitleToastActive(true); setTimeout(() => setTitleToastActive(false), 3000);
    }

  }, [autoFillFetcher.state, autoFillFetcher.data, lastScannedPieceId, recordSharedSource]);

  useEffect(() => {
    if (descriptionFetcher.state !== "idle" || !descriptionFetcher.data) return;
    const data = descriptionFetcher.data;
    if (data.intent !== "generateDescription") return;
    if (data.success !== true) {
      setErrorMessage(data.error || data.message || "Description generation failed. Nothing was saved.");
      return;
    }
    const targetId = data.pieceId || descriptionTargetRef.current;
    if (!targetId) return;
    setPieces(previous => previous.map(piece => piece.id !== targetId ? piece : {
      ...piece, descriptionSuggestion: data.generated_description || ""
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
  (descriptionFetcher.state !== "idle") && (isDescLoading = true);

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
    (piece.piece_name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
    (piece.canonical_title || "").toLowerCase().includes(searchQuery.toLowerCase())
  );

  const currentWordCount = (selectedPieceForTemplate?.native_description || "").trim().split(/\s+/).filter(Boolean).length;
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
  // Builds the exact rendered row descriptors for all 10 PRODUCT_TEMPLATE_GROUPS
  // on the active piece so UI rendering and computeTemplateAuditCounts share the
  // identical array.
  //
  // Image-Alt Accounting for Tab 1 (Pre-Creation Intake):
  // - Local/staged uploads do not have Shopify MediaImage GIDs prior to product creation;
  //   we never fabricate MediaImage GIDs.
  // - When the active piece has at least 1 uploaded/staged photo, Tab 1 supports a single
  //   per-piece image alt control (sent as payload.alt_text on createProduct), which is
  //   counted as 1 active media control (`native_image_alts_active_piece_media_1`).
  // - When the active piece has 0 photos (or no valid piece is selected), Tab 1 renders
  //   1 explicit non-writable zero-image placeholder (`native_image_alt`).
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
      if (PER_PIECE_KEYS.has(field.key)) handlePieceChange(selectedPieceForTemplate.id, field.key, next, true);
      else handleSharedFieldChange(field.key, next);
    };
    const detail = field.namespace === "shopify"
      ? "Reference selection requires verified definitions, category eligibility and matching Metaobject IDs. No text-to-reference substitution."
      : field.destinationKey === "native_image_alt"
        ? "Photo alt text needs a separate value for each photo. The media save connection is not restored."
        : !editable ? "Read-only contract. No writes or deletions." : "Local intake draft only. Review required; not saved or live-type verified.";
    return <div key={descriptorKey} style={{ minHeight: "54px", background: "#ffffff", padding: "10px", borderRadius: "6px" }}>
      {editable && field.optionsKey ? <Select label={field.label} value={value} options={draftOptions(field, value)} onChange={onChange} /> :
        <TextField label={field.label} value={value} onChange={onChange} readOnly={!editable}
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
                (visionFetcher.state !== "idle" && visionFetcher.formData?.get("pieceId") === piece.id) && (isScanning = true);
                (autoFillFetcher.state !== "idle" && autoFillFetcher.formData?.get("pieceId") === piece.id) && (isScanning = true);
                (piece.isUploading) && (isScanning = true);

                let hasScanError = false;
                (piece.scanError && piece.scanError !== "") && (hasScanError = true);

                let hasPhotos = false;
                (piece.photoFiles && piece.photoFiles.length > 0) && (hasPhotos = true);

                let disableScan = !hasPhotos;

                let rowTopDotColor = hasPhotos ? "#2E7D32" : "#C62828";
                const rowDescDotColor = piece.native_description ? "#2E7D32" : "#C62828";

                const isStatusUpdating = statusFetcher.state !== "idle" && statusFetcher.formData?.get("pieceId") === piece.productId;
                const statusButtonLabel = piece.status === "ACTIVE" ? "Move to Draft" : "Publish";
                const isSelectedPiece = piece.id === selectedPieceForTemplate.id;
                const pieceWordCount = (piece.native_description || "").trim().split(/\s+/).filter(Boolean).length;

                return (
                  <div
                    key={piece.id}
                    onClick={() => setActivePieceId(piece.id)}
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
                      {piece.canonical_title && (
                        <Text as="span" variant="bodySm" tone="subdued">
                          Assembled Title: <strong>{piece.canonical_title}</strong>
                        </Text>
                      )}
                    </div>

                    <div style={{ display: "flex", alignItems: "end", gap: "16px", flexWrap: "wrap" }}>
                      <div style={{ flexGrow: 1, minHeight: "54px", minWidth: "260px" }}>
                        <TextField
                          label={renderLabel("Piece Name (Human Identifier or 3-Part Title Seed)", "piece_name", piece.piece_name)}
                          value={piece.piece_name}
                          onChange={(v) => handlePieceChange(piece.id, "piece_name", v, true)}
                          onBlur={() => handlePieceNameBlur(piece.id, piece.piece_name)}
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
                          label={renderLabel("Native Product Title (Explicit Override)", "native_title", piece.canonical_title || piece.native_title)}
                          value={piece.canonical_title || piece.native_title || ""}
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
                      accept="image/jpeg, image/png, image/gif" 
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
                        loading={isScanning && visionFetcher.formData?.get("intent") === "fullRescan"}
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
                        value={piece.native_description || ""}
                        onChange={(v) => handlePieceChange(piece.id, "native_description", v, true)}
                        multiline={6}
                        autoComplete="off"
                        placeholder="Review the Gemini suggestion in Section C, or enter the native description here."
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "16px", marginTop: "8px" }}>
                      <TextField
                        label={renderLabel("Native SEO Title", "native_seo_title", piece.seo_title)}
                        value={piece.native_seo_title || ""}
                        onChange={(v) => handlePieceChange(piece.id, "native_seo_title", v, true)}
                        autoComplete="off"
                        placeholder="Keyword-rich title for Google..."
                      />
                      <TextField
                        label={renderLabel("Native SEO Description (Under 160 chars)", "native_seo_description", piece.native_seo_description)}
                        value={piece.native_seo_description}
                        onChange={(v) => handlePieceChange(piece.id, "native_seo_description", v, true)}
                        autoComplete="off"
                        placeholder="Poetic, spare, story-driven under 160 chars..."
                      />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginTop: "8px" }}>
                      <TextField
                        label={renderLabel("Native Price", "native_price", piece.price)}
                        value={piece.native_price || ""}
                        onChange={(v) => handlePieceChange(piece.id, "native_price", v, true)}
                        autoComplete="off"
                        placeholder="e.g. 45.00"
                      />
                      <TextField
                        label={renderLabel("Stone Weight (grams)", "weight_grams", piece.weight_grams)}
                        value={piece.weight_grams}
                        onChange={(v) => handlePieceChange(piece.id, "weight_grams", v, true)}
                        autoComplete="off"
                        placeholder="e.g. 14.5"
                      />
                      <TextField
    label="Actual Whole-Product Weight (grams)" value={piece.whole_product_weight_grams || ""}
    onChange={value => handlePieceChange(piece.id, "whole_product_weight_grams", value, true)}
    autoComplete="off" helpText="Weigh the complete piece. No packaging; distinct from stone-only grams." />
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "16px", marginTop: "8px" }}>
                      <TextField
                        label={renderLabel("Dimensions (mm)", "dimensions_mm", piece.dimensions_mm)}
                        value={piece.dimensions_mm}
                        onChange={(v) => handlePieceChange(piece.id, "dimensions_mm", v, true)}
                        autoComplete="off"
                      />
                      <TextField
                        label={renderLabel("Cut and Shape (Detailed)", "cut_and_shape", piece.cut_and_shape)}
                        value={piece.cut_and_shape}
                        onChange={(v) => handlePieceChange(piece.id, "cut_and_shape", v, true)}
                        autoComplete="off"
                        placeholder="Detailed cut & contour"
                      />
                      <TextField
                        label={renderLabel("Stone Shape (Broad)", "stone_shape", piece.stone_shape)}
                        value={piece.stone_shape}
                        onChange={(v) => handlePieceChange(piece.id, "stone_shape", v, true)}
                        autoComplete="off"
                        placeholder="e.g. Freeform, Oval, Teardrop"
                      />
                      <Select
                        label={renderLabel("Surface Finish", "surface_finish", piece.surface_finish)}
                        options={[{ label: "Select...", value: "" }, ...DROPDOWN_OPTIONS.surface_finish]}
                        value={piece.surface_finish}
                        onChange={(v) => handlePieceChange(piece.id, "surface_finish", v, true)}
                      />
                      <TextField
                        label={renderLabel("Color", "color", piece.color)}
                        value={piece.color}
                        onChange={(v) => handlePieceChange(piece.id, "color", v, true)}
                        autoComplete="off"
                        placeholder="Descriptive color summary"
                      />
                      <TextField
                        label={renderLabel("Primary Color", "primary_color", piece.primary_color)}
                        value={piece.primary_color}
                        onChange={(v) => handlePieceChange(piece.id, "primary_color", v, true)}
                        autoComplete="off"
                        placeholder="Dominant hue"
                      />
                      <TextField
                        label={renderLabel("Color Pattern", "color_pattern", piece.color_pattern)}
                        value={piece.color_pattern}
                        onChange={(v) => handlePieceChange(piece.id, "color_pattern", v, true)}
                        autoComplete="off"
                      />
                      <div style={{ gridColumn: "span 2" }}>
                        <TextField label="Photo Alt Text (Media Connection Pending)" value="" readOnly autoComplete="off"
    helpText="No blanket alt text is copied to every photo. Per-photo attachment and saving remain disconnected." />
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
                value={sharedFields.primary_use}
                onChange={(v) => handleSharedFieldChange("primary_use", v)}
              />
              <Select
                label={renderLabel("Quick Stone Family Selector", "stone_family", sharedFields.stone_family)}
                options={[{ label: "Select stone family...", value: "" }, ...DROPDOWN_OPTIONS.stone_family]}
                value={sharedFields.stone_family || ""}
                onChange={(v) => handleStoneFamilyChange(v)}
              />
              <div style={{ gridColumn: "span 2" }}>
                <TextField
                  label="Origin Story Source Context (Used by Gemini Scan / Description — Not Written as a Metafield)"
                  value={sharedFields.origin_story}
                  onChange={(v) => handleSharedFieldChange("origin_story", v)}
                  autoComplete="off"
                  multiline={3}
                  helpText="Provides lived collecting/origin context for description generation. Single-item story/long-text repair lives in Tab 2."
                />
              </div>
              <div style={{ gridColumn: "span 2" }}>
                <TextField
                  label="Bench Flaws / Character Context for Active Piece (AI Context Only — Not Written as a Metafield)"
                  value={selectedPieceForTemplate.honest_flaws_and_character || ""}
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
                  descriptionTargetRef.current = selectedPieceForTemplate.id;
                  handleGenerateDescription({
                    sharedFields,
                    pieces: [selectedPieceForTemplate],
                    descFetcher: descriptionFetcher
                  });
                }}
                loading={isDescLoading}
              >
                Write Description with Gemini (Active Piece)
              </Button>
            </div>
            {(selectedPieceForTemplate?.descriptionSuggestion || "") !== "" && (
              <BlockStack gap="200">
                <TextField label="Gemini Description Suggestion (Review Before Using)"
                  value={selectedPieceForTemplate.descriptionSuggestion || ""}
                  onChange={value => setPieces(previous => previous.map(piece => piece.id === selectedPieceForTemplate.id ? { ...piece, descriptionSuggestion: value } : piece))}
                  multiline={8} autoComplete="off" />
                <Text as="p" variant="bodySm">Check every fact. Using this suggestion does not save a product or update the other description destination.</Text>
                <Button onClick={() => handlePieceChange(selectedPieceForTemplate.id, "native_description", selectedPieceForTemplate.descriptionSuggestion, true)}>Use Reviewed Text for Native Description</Button>
                <Button onClick={() => handlePieceChange(selectedPieceForTemplate.id, "generated_description", selectedPieceForTemplate.descriptionSuggestion, true)}>Use Reviewed Text for Custom Description</Button>
              </BlockStack>
            )}
          </BlockStack>
        </Card>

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
                      : `${selectedPieceForTemplate.piece_name || selectedPieceForTemplate.id} — Piece ${pieces.findIndex(p => p.id === selectedPieceForTemplate.id) + 1} of ${pieces.length}`}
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
                    ? `Active Piece: ${selectedPieceForTemplate.piece_name || selectedPieceForTemplate.id}`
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
          onDismiss={() => setTitleToastActive(false)}
        />
      )}
    </Frame>
  );
}