// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 HEADER, PICKER & BANNERS PRESENTATION MODULE
// File: app/utils/bench-v2.header-banners-view.jsx
// ==========================================================================

import React from "react";
import {
  BENCH_V2_CONTRACT_VERSION
} from "./bench-v2.contract.jsx";
import {
  BENCH_V2_FILTER_OPTIONS
} from "./bench-v2.field-filters.jsx";
import {
  DETAILS_PANEL_STYLE
} from "./bench-v2.drawers-view.jsx";

export const BENCH_V2_JSON_DRAFT_PACKET_SCHEMA = "bench_v2_json_draft_packet_v1";
export const BENCH_V2_JSON_DRAFT_MAX_BYTES = 262144; // 256 KB

export const BANNER_TONE_PALETTES = Object.freeze({
  error: Object.freeze({
    backgroundColor: "#fef2f2",
    border: "2px solid #b91c1c",
    color: "#7f1d1d"
  }),
  warning: Object.freeze({
    backgroundColor: "#fffbeb",
    border: "2px solid #b45309",
    color: "#78350f"
  }),
  info: Object.freeze({
    backgroundColor: "#eff6ff",
    border: "2px solid #1d4ed8",
    color: "#1e3a8a"
  }),
  success: Object.freeze({
    backgroundColor: "#f0fdf4",
    border: "2px solid #15803d",
    color: "#14532d"
  }),
  successNoColor: Object.freeze({
    backgroundColor: "#f0fdf4",
    border: "2px solid #15803d"
  }),
  errorNoColor: Object.freeze({
    backgroundColor: "#fef2f2",
    border: "2px solid #b91c1c"
  })
});

export function getBannerBoxStyle(tone, padding = "16px 20px") {
  const palette = BANNER_TONE_PALETTES[tone] || BANNER_TONE_PALETTES.error;
  return {
    ...palette,
    borderRadius: "10px",
    padding,
    marginBottom: "20px"
  };
}

export const DISMISS_BTN_STYLE = Object.freeze({
  backgroundColor: "#ffffff",
  color: "#0f172a",
  border: "1px solid #475569",
  borderRadius: "6px",
  padding: "4px 12px",
  cursor: "pointer",
  fontSize: "14px",
  fontWeight: 600
});

export const DRAWER_BULK_BTN_STYLE = Object.freeze({
  padding: "8px 14px",
  fontSize: "15px",
  fontWeight: 600,
  backgroundColor: "#f8fafc",
  color: "#0f172a",
  border: "1px solid #64748b",
  borderRadius: "6px",
  cursor: "pointer"
});

export const THUMBNAIL_WRAPPER_STYLE = Object.freeze({
  width: "120px",
  height: "120px",
  minWidth: "120px",
  minHeight: "120px",
  flex: "0 0 120px",
  flexShrink: 0,
  borderRadius: "8px",
  border: "2px solid #94a3b8",
  backgroundColor: "#f8fafc",
  overflow: "hidden",
  boxSizing: "border-box"
});

export const THUMBNAIL_IMG_STYLE = Object.freeze({
  width: "120px",
  height: "120px",
  minWidth: "120px",
  minHeight: "120px",
  objectFit: "cover",
  objectPosition: "center",
  display: "block"
});

export function getPagerButtonStyle(disabled) {
  return {
    padding: "8px 14px",
    fontSize: "15px",
    fontWeight: 600,
    backgroundColor: disabled ? "#e2e8f0" : "#ffffff",
    color: disabled ? "#64748b" : "#0f172a",
    border: "2px solid #64748b",
    borderRadius: "6px",
    cursor: disabled ? "not-allowed" : "pointer"
  };
}

const BENCH_V2_SPINNER_KEYFRAMES_CSS = `
@keyframes benchV2TaskSpinnerRotate {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}
.bench-v2-task-spinner-svg {
  animation: benchV2TaskSpinnerRotate 0.85s linear infinite;
  transform-origin: 50% 50%;
}
.bench-v2-task-spinner-static-mark {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .bench-v2-task-spinner-svg {
    animation: none !important;
  }
  .bench-v2-task-spinner-static-mark {
    display: block;
  }
}
`;

export function BenchV2TaskSpinner({
  size = 20,
  trackColor = "#cbd5e1",
  indicatorColor = "#1d4ed8",
  marginRight = "10px"
}) {
  return (
    <svg
      className="bench-v2-task-spinner-svg"
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      style={{
        display: "inline-block",
        verticalAlign: "middle",
        flexShrink: 0,
        marginRight
      }}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        stroke={trackColor}
        strokeWidth="3.25"
      />
      <path
        d="M12 3a9 9 0 1 1 -6.36 2.64"
        stroke={indicatorColor}
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <g className="bench-v2-task-spinner-static-mark">
        <line
          x1="12"
          y1="12"
          x2="12"
          y2="7.2"
          stroke={indicatorColor}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <line
          x1="12"
          y1="12"
          x2="15.6"
          y2="12"
          stroke={indicatorColor}
          strokeWidth="2.6"
          strokeLinecap="round"
        />
        <circle cx="12" cy="12" r="1.7" fill={indicatorColor} />
      </g>
    </svg>
  );
}

export function resolveBenchV2ForegroundTaskStatus({
  isWriterBusy = false,
  isSwitchingSelectedProduct = false,
  isBaselineReloading = false,
  isAiScanBusy = false,
  isRefChoicesBusy = false,
  isDraftHandoffPullBusy = false,
  isJsonImportBusy = false,
  isPickerLoading = false,
  activeProductTitle = ""
}) {
  const cleanTitle =
    typeof activeProductTitle === "string" && activeProductTitle.trim() !== ""
      ? activeProductTitle.trim()
      : "selected product";

  if (isWriterBusy) {
    return {
      taskKey: "saving",
      label: `Saving approved changes for ${cleanTitle} to Shopify...`
    };
  }
  if (isSwitchingSelectedProduct) {
    return {
      taskKey: "loading_selected_product",
      label: "Loading selected product baseline from Shopify..."
    };
  }
  if (isBaselineReloading) {
    return {
      taskKey: "reloading_baseline",
      label: `Reloading product baseline for ${cleanTitle} from Shopify...`
    };
  }
  if (isAiScanBusy && isRefChoicesBusy) {
    return {
      taskKey: "scanning_and_resolving_references",
      label: `Scanning product & DB geology and resolving standardized reference choices for ${cleanTitle}...`
    };
  }
  if (isAiScanBusy) {
    return {
      taskKey: "scanning",
      label: `Scanning product & DB geology for ${cleanTitle}...`
    };
  }
  if (isRefChoicesBusy) {
    return {
      taskKey: "resolving_references",
      label: `Resolving standardized reference choices for ${cleanTitle}...`
    };
  }
  if (isDraftHandoffPullBusy) {
    return {
      taskKey: "pulling_sidekick_drafts",
      label: `Claiming and validating Sidekick draft packet for ${cleanTitle}...`
    };
  }
  if (isJsonImportBusy) {
    return {
      taskKey: "importing_json_drafts",
      label: `Validating and staging JSON draft packet for ${cleanTitle}...`
    };
  }
  if (isPickerLoading) {
    return {
      taskKey: "picker_search",
      label: "Searching product inventory..."
    };
  }
  return null;
}

function parseIsoMsSafe(isoStr) {
  if (typeof isoStr !== "string" || !isoStr.trim()) return null;
  const ms = Date.parse(isoStr.trim());
  return Number.isFinite(ms) ? ms : null;
}

function formatOptionalReviewCountDisplay(rawCount, fallbackLabel = "pending") {
  if (typeof rawCount === "number" && Number.isFinite(rawCount) && rawCount >= 0) {
    return String(rawCount);
  }
  return fallbackLabel;
}

function deriveSidekickSyncPresentation({
  syncStatus,
  isCurrentBaselineBoundToActiveProduct,
  isSwitchingSelectedProduct,
  isBaselineReloading,
  isWriterBusy,
  isJsonImportBusy,
  isAiScanBusy,
  isRefChoicesBusy,
  hasSyncCallback
}) {
  const safeSync = syncStatus && typeof syncStatus === "object" ? syncStatus : {};
  const rawState =
    typeof safeSync.state === "string" && safeSync.state.trim()
      ? safeSync.state.trim()
      : "not_synced";
  const hasUnsyncedChanges = Boolean(safeSync.hasUnsyncedChanges);
  const isSyncInFlight = Boolean(
    safeSync.isSyncInFlight || rawState === "syncing"
  );
  const ackRev =
    typeof safeSync.acknowledgedRevision === "number" &&
    safeSync.acknowledgedRevision > 0
      ? safeSync.acknowledgedRevision
      : typeof safeSync.benchRevision === "number" &&
          safeSync.benchRevision > 0
        ? safeSync.benchRevision
        : null;

  const expiresAtIso =
    typeof safeSync.expiresAt === "string" && safeSync.expiresAt.trim()
      ? safeSync.expiresAt.trim()
      : null;
  const expiresAtMs = parseIsoMsSafe(expiresAtIso);
  const isAckExpiredByServerExpiry = Boolean(
    !hasUnsyncedChanges &&
      rawState === "stored" &&
      expiresAtMs !== null &&
      Date.now() >= expiresAtMs
  );

  const errorCode =
    typeof safeSync.errorCode === "string" && safeSync.errorCode.trim()
      ? safeSync.errorCode.trim()
      : null;
  const isClearUncertaintyNotice = Boolean(
    !isSyncInFlight &&
      errorCode &&
      (errorCode === "clearing_previous_slot" ||
        errorCode.startsWith("clear_"))
  );

  let badgeLabel = "Not Synced Yet";
  let badgeTone = "warning";
  let badgeBg = "#fffbeb";
  let badgeBorder = "#d97706";
  let badgeColor = "#78350f";

  if (isSyncInFlight) {
    badgeLabel = "Syncing...";
    badgeTone = "info";
    badgeBg = "#eff6ff";
    badgeBorder = "#1d4ed8";
    badgeColor = "#1e3a8a";
  } else if (hasUnsyncedChanges) {
    badgeLabel =
      ackRev !== null
        ? `Unsynced Local Edits (Last Synced: rev ${ackRev})`
        : "Unsynced Local Edits";
    badgeTone = "warning";
    badgeBg = "#fffbeb";
    badgeBorder = "#b45309";
    badgeColor = "#78350f";
  } else if (isAckExpiredByServerExpiry) {
    badgeLabel =
      ackRev !== null
        ? `Cache Expired (rev ${ackRev})`
        : "Cache Expired";
    badgeTone = "warning";
    badgeBg = "#fffbeb";
    badgeBorder = "#b45309";
    badgeColor = "#78350f";
  } else if (rawState === "stored" && ackRev !== null) {
    badgeLabel = `Synced (rev ${ackRev})`;
    badgeTone = "success";
    badgeBg = "#f0fdf4";
    badgeBorder = "#15803d";
    badgeColor = "#166534";
  } else if (rawState === "error") {
    badgeLabel = isClearUncertaintyNotice
      ? "Previous Slot Clear Unconfirmed"
      : errorCode
        ? `Sync Failed (${errorCode})`
        : "Sync Failed";
    badgeTone = "critical";
    badgeBg = "#fef2f2";
    badgeBorder = "#b91c1c";
    badgeColor = "#7f1d1d";
  } else if (!isCurrentBaselineBoundToActiveProduct) {
    badgeLabel = isSwitchingSelectedProduct
      ? "Switching Product..."
      : "Baseline Not Ready";
    badgeTone = "info";
    badgeBg = "#f1f5f9";
    badgeBorder = "#64748b";
    badgeColor = "#334155";
  }

  const canSyncFromProp =
    typeof safeSync.canSyncCurrentProduct === "boolean"
      ? safeSync.canSyncCurrentProduct
      : isCurrentBaselineBoundToActiveProduct;

  const isSyncButtonDisabled = Boolean(
    !hasSyncCallback ||
      isSyncInFlight ||
      isSwitchingSelectedProduct ||
      isBaselineReloading ||
      isWriterBusy ||
      isJsonImportBusy ||
      isAiScanBusy ||
      isRefChoicesBusy ||
      !isCurrentBaselineBoundToActiveProduct ||
      !canSyncFromProp
  );

  const summaryText =
    typeof safeSync.message === "string" && safeSync.message.trim()
      ? safeSync.message.trim()
      : badgeLabel;

  return {
    rawState,
    hasUnsyncedChanges,
    isSyncInFlight,
    ackRev,
    expiresAtIso,
    isAckExpiredByServerExpiry,
    isClearUncertaintyNotice,
    badgeLabel,
    badgeTone,
    badgeBg,
    badgeBorder,
    badgeColor,
    isSyncButtonDisabled,
    summaryText
  };
}

export function BenchV2HeaderAndBannersView({
  activeProductId,
  activeProductTitle,
  activeProductPieceName,
  activeProductHeadline,
  activeProductMediaItems,
  stagedProposalRowsCount,
  validApprovedRowsCount,
  keepOriginalRowsCount,
  heldAiAlternativesCount,
  totalVisibleFilteredRowCount,
  allEvaluatedRowsCount,
  isAnyOperationBusy,
  isMutatingOrSwitchingBusy = undefined,
  isSwitchingSelectedProduct = false,
  isAiScanBusy,
  isWriterBusy,
  isBaselineReloading,
  isPickerLoading,
  isRefChoicesBusy,
  currentBaseline,
  canRetryRefChoicesForCurrentProduct,
  isCurrentRefChoicesBoundAndFresh,
  searchInputText,
  setSearchInputText,
  committedSearchQuery,
  isProductPickerOpen,
  setIsProductPickerOpen,
  pickerItems,
  pickerCursorHistoryLength,
  isSelectedProductInCurrentPickerPage,
  prevPageDisabled,
  nextPageDisabled,
  proposedByProduct,
  approvalsByProduct,
  activeFilter,
  setActiveFilter,
  telemetrySyncStatus,
  handleSyncForSidekick = null,
  hasBaselineErrors,
  selectionError,
  pickerPageError,
  loadError,
  currentRefChoicesRecord,
  currentAiScanReport,
  clientPrevalidationBanner,
  setClientPrevalidationBanner,
  lastSaveReport,
  setLastSaveReport,
  handleExplicitAiScanProduct,
  handleLoadStandardizedReferenceChoices,
  handleReloadProduct,
  handleExplicitSaveApprovedChanges,
  handleSearchFormSubmit,
  handleClearProductSearch,
  handlePreviousProductPage,
  handleNextProductPage,
  handleSelectProductGid,
  handleSetAllDrawers,
  dismissCurrentRefChoicesRecord,
  handleDismissAiScanReport,
  // JSON Draft Importer props (safe backward-compatible defaults until route connection is complete)
  isJsonImportPanelOpen = false,
  setIsJsonImportPanelOpen = null,
  jsonImportPasteText = "",
  setJsonImportPasteText = null,
  isJsonImportBusy = false,
  currentJsonImportReport = null,
  handleJsonDraftFileSelect = null,
  handleApplyPastedJsonDraftPacket = null,
  handleClearJsonImportPasteText = null,
  handleDismissJsonImportReport = null,
  // Authorized Sidekick Draft Handoff Pull props (safe backward-compatible defaults)
  isDraftHandoffPullBusy = false,
  currentDraftHandoffStatus = null,
  handlePullSidekickDrafts = null,
  handleDismissDraftHandoffStatus = null,
  // Optional controlled hardware visibility & review count props (safe backward-compatible defaults)
  showHardwareFields = true,
  onToggleShowHardwareFields = null,
  overallNeedsReviewCount = null,
  hardwareNeedsReviewCount = null,
  missingApplicableCount = null,
  unresolvedApplicabilityCount = null,
  hiddenHardwareRowCount = null,
  onSelectFilterAndOpenNextDrawer = null
}) {
  const isHardwareFieldsShown = showHardwareFields !== false;
  const hasHardwareToggleCallback = typeof onToggleShowHardwareFields === "function";

  const hasOverallNeedsReview =
    typeof overallNeedsReviewCount === "number" &&
    Number.isFinite(overallNeedsReviewCount) &&
    overallNeedsReviewCount >= 0;
  const hasHardwareNeedsReview =
    typeof hardwareNeedsReviewCount === "number" &&
    Number.isFinite(hardwareNeedsReviewCount) &&
    hardwareNeedsReviewCount >= 0;
  const hasMissingApplicable =
    typeof missingApplicableCount === "number" &&
    Number.isFinite(missingApplicableCount) &&
    missingApplicableCount >= 0;
  const hasUnresolvedApplicability =
    typeof unresolvedApplicabilityCount === "number" &&
    Number.isFinite(unresolvedApplicabilityCount) &&
    unresolvedApplicabilityCount >= 0;
  const hasHiddenHardwareCount =
    typeof hiddenHardwareRowCount === "number" &&
    Number.isFinite(hiddenHardwareRowCount) &&
    hiddenHardwareRowCount >= 0;

  const hardwareNeedsReviewDisplay = formatOptionalReviewCountDisplay(
    hardwareNeedsReviewCount,
    "pending"
  );
  const overallNeedsReviewDisplay = formatOptionalReviewCountDisplay(
    overallNeedsReviewCount,
    "pending"
  );
  const missingApplicableDisplay = formatOptionalReviewCountDisplay(
    missingApplicableCount,
    "pending"
  );
  const unresolvedApplicabilityDisplay = formatOptionalReviewCountDisplay(
    unresolvedApplicabilityCount,
    "pending"
  );

  const hasJsonImportWiring = Boolean(
    typeof setIsJsonImportPanelOpen === "function" &&
      typeof setJsonImportPasteText === "function" &&
      typeof handleJsonDraftFileSelect === "function" &&
      typeof handleApplyPastedJsonDraftPacket === "function"
  );

  const hasDraftHandoffPullWiring = typeof handlePullSidekickDrafts === "function";
  const isImportOrHandoffBusy = Boolean(isJsonImportBusy || isDraftHandoffPullBusy);

  const isExclusiveOperationBusy =
    typeof isMutatingOrSwitchingBusy === "boolean"
      ? Boolean(
          isMutatingOrSwitchingBusy ||
            isWriterBusy ||
            isBaselineReloading ||
            isImportOrHandoffBusy
        )
      : Boolean(isWriterBusy || isBaselineReloading || isImportOrHandoffBusy);

  const isCurrentBaselineBoundToActiveProduct = Boolean(
    currentBaseline && currentBaseline.productId === activeProductId
  );

  const isAiScanControlDisabled = Boolean(
    isExclusiveOperationBusy ||
      isAiScanBusy ||
      !isCurrentBaselineBoundToActiveProduct
  );

  const isRefChoicesRetryControlDisabled = Boolean(
    isExclusiveOperationBusy ||
      isRefChoicesBusy ||
      !canRetryRefChoicesForCurrentProduct ||
      !isCurrentBaselineBoundToActiveProduct
  );

  const isJsonImportControlDisabled = Boolean(
    !hasJsonImportWiring ||
      isAnyOperationBusy ||
      isImportOrHandoffBusy ||
      !currentBaseline ||
      currentBaseline.productId !== activeProductId
  );

  const isPullSidekickDraftsDisabled = Boolean(
    !hasDraftHandoffPullWiring ||
      isAnyOperationBusy ||
      isImportOrHandoffBusy ||
      isSwitchingSelectedProduct ||
      !isCurrentBaselineBoundToActiveProduct
  );

  const safePasteText =
    typeof jsonImportPasteText === "string" ? jsonImportPasteText : "";

  const shouldShowRefChoicesBanner = Boolean(
    isRefChoicesBusy ||
      (currentRefChoicesRecord && !currentRefChoicesRecord.bannerDismissed)
  );

  // Foreground task status strictly reflects active in-flight foreground operations
  // (never Sidekick sync and never missing/mismatched baseline alone).
  const activeForegroundTask = resolveBenchV2ForegroundTaskStatus({
    isWriterBusy: Boolean(isWriterBusy),
    isSwitchingSelectedProduct: Boolean(isSwitchingSelectedProduct),
    isBaselineReloading: Boolean(isBaselineReloading),
    isAiScanBusy: Boolean(isAiScanBusy),
    isRefChoicesBusy: Boolean(isRefChoicesBusy),
    isDraftHandoffPullBusy: Boolean(isDraftHandoffPullBusy),
    isJsonImportBusy: Boolean(isJsonImportBusy),
    isPickerLoading: Boolean(isPickerLoading),
    activeProductTitle
  });

  const hasSyncCallback = typeof handleSyncForSidekick === "function";
  const syncView = deriveSidekickSyncPresentation({
    syncStatus: telemetrySyncStatus,
    isCurrentBaselineBoundToActiveProduct,
    isSwitchingSelectedProduct: Boolean(isSwitchingSelectedProduct),
    isBaselineReloading: Boolean(isBaselineReloading),
    isWriterBusy: Boolean(isWriterBusy),
    isJsonImportBusy: isImportOrHandoffBusy,
    isAiScanBusy: Boolean(isAiScanBusy),
    isRefChoicesBusy: Boolean(isRefChoicesBusy),
    hasSyncCallback
  });

  const isThumbnailStripActivelyLoading = Boolean(
    isSwitchingSelectedProduct || isBaselineReloading
  );

  const isReloadOrSwitchActive = Boolean(
    isBaselineReloading || isSwitchingSelectedProduct
  );
  const isReloadButtonDisabled = Boolean(
    isAnyOperationBusy || isImportOrHandoffBusy || isSwitchingSelectedProduct
  );
  const isSaveButtonDisabled = Boolean(
    isAnyOperationBusy || isImportOrHandoffBusy || validApprovedRowsCount === 0
  );
  const isSearchButtonDisabled = Boolean(
    isAnyOperationBusy || isImportOrHandoffBusy || isPickerLoading
  );
  const isValidatePasteButtonDisabled = Boolean(
    isJsonImportControlDisabled || safePasteText.trim() === ""
  );

  const handleFilterSelectChange = (e) => {
    const nextFilterVal = e?.target?.value ?? "All";
    if (typeof setActiveFilter === "function") {
      setActiveFilter(nextFilterVal);
    }
    if (typeof onSelectFilterAndOpenNextDrawer === "function") {
      onSelectFilterAndOpenNextDrawer(nextFilterVal);
    }
  };

  const handleHardwareToggleChange = (e) => {
    if (!hasHardwareToggleCallback) return;
    onToggleShowHardwareFields(Boolean(e?.target?.checked));
  };

  const handleRevealHardwareFieldsClick = () => {
    if (!hasHardwareToggleCallback) return;
    onToggleShowHardwareFields(true);
  };

  return (
    <>
      <style>{BENCH_V2_SPINNER_KEYFRAMES_CSS}</style>

      {/* SINGLE VIEWPORT-FIXED FOREGROUND TASK STATUS STRIP (STAYS VISIBLE WHILE SCROLLING DRAWERS) */}
      {activeForegroundTask && (
        <div
          role="status"
          aria-live="polite"
          aria-busy="true"
          style={{
            position: "fixed",
            bottom: "16px",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 9999,
            width: "max-content",
            maxWidth: "calc(100vw - 32px)",
            boxSizing: "border-box",
            pointerEvents: "none",
            display: "flex",
            alignItems: "center",
            gap: "12px",
            backgroundColor: "#ffffff",
            border: "3px solid #1d4ed8",
            borderRadius: "12px",
            padding: "12px 20px",
            boxShadow: "0 10px 25px rgba(15, 23, 42, 0.28)",
            color: "#0f172a",
            fontSize: "18px",
            fontWeight: 700,
            lineHeight: 1.4
          }}
        >
          <BenchV2TaskSpinner
            size={28}
            trackColor="#93c5fd"
            indicatorColor="#1d4ed8"
            marginRight="2px"
          />
          <span
            style={{
              backgroundColor: "#1d4ed8",
              color: "#ffffff",
              fontSize: "13px",
              fontWeight: 800,
              padding: "2px 8px",
              borderRadius: "6px",
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              flexShrink: 0
            }}
          >
            Working
          </span>
          <span style={{ wordBreak: "break-word" }}>
            {activeForegroundTask.label}
          </span>
        </div>
      )}

      {/* TOP SUMMARY BAR + ACCESSIBLE PRODUCT SEARCH / PICKER + 120x120 THUMBNAILS + DRAWER FILTER */}
      <header
        style={{
          backgroundColor: "#ffffff",
          border: "2px solid #94a3b8",
          borderRadius: "10px",
          padding: "20px 24px",
          marginBottom: "20px"
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "16px"
          }}
        >
          <div style={{ minWidth: 0, flex: "1 1 420px" }}>
            <div
              style={{
                fontSize: "14px",
                fontWeight: 700,
                color: "#15803d",
                marginBottom: "2px"
              }}
            >
              Selected Product on Bench
            </div>
            <h1
              style={{
                margin: "0 0 6px 0",
                fontSize: "24px",
                fontWeight: 700,
                wordBreak: "break-word"
              }}
            >
              {activeProductHeadline}
            </h1>
            <div style={{ fontSize: "16px", color: "#1e293b" }}>
              Drafts staged: <strong>{stagedProposalRowsCount}</strong> &nbsp;|&nbsp; Approved
              to save: <strong>{validApprovedRowsCount}</strong>
              {keepOriginalRowsCount > 0 && (
                <span>
                  {" "}
                  &nbsp;|&nbsp; Keep Original: <strong>{keepOriginalRowsCount}</strong>
                </span>
              )}
              {heldAiAlternativesCount > 0 && (
                <span>
                  {" "}
                  &nbsp;|&nbsp; AI Alternatives Held:{" "}
                  <strong>{heldAiAlternativesCount}</strong>
                </span>
              )}
            </div>

            {/* TRUTHFUL PRE-VISIBILITY REVIEW SUMMARY & ALWAYS-VISIBLE HARDWARE REVIEW INDICATOR */}
            <div
              aria-label="Review Summary and Hardware Review Indicator"
              style={{
                marginTop: "8px",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "8px",
                fontSize: "14px",
                color: "#1e293b"
              }}
            >
              <span
                role="status"
                aria-live="polite"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "3px 10px",
                  borderRadius: "999px",
                  fontWeight: 700,
                  backgroundColor:
                    hasHardwareNeedsReview && hardwareNeedsReviewCount > 0
                      ? "#fff7ed"
                      : "#f1f5f9",
                  color:
                    hasHardwareNeedsReview && hardwareNeedsReviewCount > 0
                      ? "#9a3412"
                      : "#334155",
                  border:
                    hasHardwareNeedsReview && hardwareNeedsReviewCount > 0
                      ? "1px solid #fdba74"
                      : "1px solid #cbd5e1"
                }}
              >
                {`Hardware: ${hardwareNeedsReviewDisplay} needs review`}
              </span>

              <span>
                Overall needs review (pre-visibility union):{" "}
                <strong>{overallNeedsReviewDisplay}</strong>
                {!hasOverallNeedsReview ? " (pending filter counts)" : ""}
              </span>
              <span>&bull;</span>
              <span>
                Missing applicable: <strong>{missingApplicableDisplay}</strong>
                {!hasMissingApplicable ? " (pending filter counts)" : ""}
              </span>
              <span>&bull;</span>
              <span>
                Applicability unresolved: <strong>{unresolvedApplicabilityDisplay}</strong>
                {!hasUnresolvedApplicability ? " (pending filter counts)" : ""}
              </span>
            </div>

            <div style={{ marginTop: "4px", fontSize: "13px", color: "#475569" }}>
              Review counts reflect unique evaluated destinations across overlapping reasons
              (not an additive partition) and remain active even when work is pending or
              hardware fields are hidden.
            </div>

            {!isHardwareFieldsShown && (
              <div
                role="status"
                style={{
                  marginTop: "8px",
                  padding: "8px 12px",
                  borderRadius: "8px",
                  backgroundColor: "#fffbeb",
                  border: "1px solid #d97706",
                  color: "#78350f",
                  fontSize: "14px",
                  fontWeight: 600,
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "10px"
                }}
              >
                <span>
                  Hardware fields are currently <strong>HIDDEN</strong> in display
                  {hasHiddenHardwareCount
                    ? ` (${hiddenHardwareRowCount} hardware row${hiddenHardwareRowCount === 1 ? "" : "s"} hidden; ${hardwareNeedsReviewDisplay} hardware need${hardwareNeedsReviewCount === 1 ? "" : "s"} review)`
                    : ` (${hardwareNeedsReviewDisplay} hardware need${hardwareNeedsReviewCount === 1 ? "" : "s"} review)`}
                  . Underlying values, applicability, drafts, approvals, Keep Original, and
                  saveability are unchanged.
                </span>
                {hasHardwareToggleCallback && (
                  <button
                    type="button"
                    onClick={handleRevealHardwareFieldsClick}
                    style={{
                      padding: "4px 12px",
                      fontSize: "13px",
                      fontWeight: 700,
                      backgroundColor: "#ffffff",
                      color: "#0f172a",
                      border: "1px solid #b45309",
                      borderRadius: "6px",
                      cursor: "pointer"
                    }}
                  >
                    Show Hardware Fields
                  </button>
                )}
              </div>
            )}
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: "12px", alignItems: "center" }}>
            <div
              style={{
                display: "inline-flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "8px",
                padding: "4px 8px",
                backgroundColor: "#f8fafc",
                border: "1px solid #cbd5e1",
                borderRadius: "10px"
              }}
            >
              <button
                type="button"
                onClick={() => {
                  if (syncView.isSyncButtonDisabled || !hasSyncCallback) return;
                  handleSyncForSidekick();
                }}
                disabled={syncView.isSyncButtonDisabled}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "8px 14px",
                  fontSize: "15px",
                  fontWeight: 700,
                  backgroundColor: syncView.isSyncInFlight
                    ? "#1e3a8a"
                    : syncView.isSyncButtonDisabled
                      ? "#cbd5e1"
                      : "#ffffff",
                  color: syncView.isSyncInFlight
                    ? "#ffffff"
                    : syncView.isSyncButtonDisabled
                      ? "#334155"
                      : "#0f172a",
                  border: "2px solid #1d4ed8",
                  borderRadius: "8px",
                  cursor: syncView.isSyncButtonDisabled ? "not-allowed" : "pointer"
                }}
              >
                {syncView.isSyncInFlight && (
                  <BenchV2TaskSpinner
                    size={18}
                    trackColor="#93c5fd"
                    indicatorColor="#ffffff"
                    marginRight="6px"
                  />
                )}
                {syncView.isSyncInFlight ? "Syncing..." : "Sync for Sidekick"}
              </button>

              <span
                role="status"
                aria-live="polite"
                data-tone={syncView.badgeTone}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "4px 10px",
                  fontSize: "13px",
                  fontWeight: 700,
                  backgroundColor: syncView.badgeBg,
                  color: syncView.badgeColor,
                  border: `1px solid ${syncView.badgeBorder}`,
                  borderRadius: "999px"
                }}
              >
                {syncView.badgeLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                if (isPullSidekickDraftsDisabled || !hasDraftHandoffPullWiring) return;
                handlePullSidekickDrafts();
              }}
              disabled={isPullSidekickDraftsDisabled}
              title={
                !hasDraftHandoffPullWiring
                  ? "Sidekick draft handoff pull pending route connection."
                  : "Claim and validate pending Sidekick draft packet for this product and Bench session (stages unapproved drafts only)."
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 18px",
                fontSize: "16px",
                fontWeight: 700,
                backgroundColor: isDraftHandoffPullBusy
                  ? "#0f766e"
                  : isPullSidekickDraftsDisabled
                    ? "#cbd5e1"
                    : "#f0fdfa",
                color: isDraftHandoffPullBusy
                  ? "#ffffff"
                  : isPullSidekickDraftsDisabled
                    ? "#334155"
                    : "#115e59",
                border: "2px solid #0f766e",
                borderRadius: "8px",
                cursor: isPullSidekickDraftsDisabled ? "not-allowed" : "pointer"
              }}
            >
              {isDraftHandoffPullBusy && (
                <BenchV2TaskSpinner
                  size={20}
                  trackColor="#5eead4"
                  indicatorColor="#ffffff"
                  marginRight="8px"
                />
              )}
              {isDraftHandoffPullBusy ? "Pulling Drafts..." : "Pull Sidekick Drafts"}
            </button>

            <button
              type="button"
              onClick={handleExplicitAiScanProduct}
              disabled={isAiScanControlDisabled}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 18px",
                fontSize: "16px",
                fontWeight: 700,
                backgroundColor: isAiScanBusy
                  ? "#1e3a8a"
                  : isAiScanControlDisabled
                    ? "#cbd5e1"
                    : "#1d4ed8",
                color: isAiScanBusy
                  ? "#ffffff"
                  : isAiScanControlDisabled
                    ? "#334155"
                    : "#ffffff",
                border: "2px solid #1e3a8a",
                borderRadius: "8px",
                cursor: isAiScanControlDisabled ? "not-allowed" : "pointer"
              }}
            >
              {isAiScanBusy && (
                <BenchV2TaskSpinner
                  size={20}
                  trackColor="#93c5fd"
                  indicatorColor="#ffffff"
                  marginRight="8px"
                />
              )}
              {isAiScanBusy ? "Scanning Product..." : "AI Scan Product"}
            </button>

            <button
              type="button"
              aria-expanded={Boolean(isJsonImportPanelOpen && hasJsonImportWiring)}
              onClick={() => {
                if (!hasJsonImportWiring) return;
                setIsJsonImportPanelOpen((prev) => !prev);
              }}
              disabled={
                !hasJsonImportWiring ||
                isAnyOperationBusy ||
                isImportOrHandoffBusy ||
                !currentBaseline
              }
              title={
                !hasJsonImportWiring
                  ? "JSON draft import wiring pending route connection."
                  : "Stage unapproved test/review drafts from a verified Bench V2 JSON packet."
              }
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 18px",
                fontSize: "16px",
                fontWeight: 700,
                backgroundColor: isJsonImportBusy
                  ? "#1e293b"
                  : !hasJsonImportWiring ||
                    isAnyOperationBusy ||
                    isDraftHandoffPullBusy ||
                    !currentBaseline
                    ? "#cbd5e1"
                    : isJsonImportPanelOpen
                      ? "#334155"
                      : "#f8fafc",
                color: isJsonImportBusy
                  ? "#ffffff"
                  : !hasJsonImportWiring ||
                    isAnyOperationBusy ||
                    isDraftHandoffPullBusy ||
                    !currentBaseline
                    ? "#334155"
                    : isJsonImportPanelOpen
                      ? "#ffffff"
                      : "#0f172a",
                border: "2px solid #334155",
                borderRadius: "8px",
                cursor:
                  !hasJsonImportWiring ||
                  isAnyOperationBusy ||
                  isImportOrHandoffBusy ||
                  !currentBaseline
                    ? "not-allowed"
                    : "pointer"
              }}
            >
              {isJsonImportBusy && (
                <BenchV2TaskSpinner
                  size={20}
                  trackColor="#94a3b8"
                  indicatorColor="#ffffff"
                  marginRight="8px"
                />
              )}
              {isJsonImportBusy
                ? "Reading JSON..."
                : isJsonImportPanelOpen && hasJsonImportWiring
                  ? "Hide JSON Import"
                  : "Import JSON Drafts"}
            </button>

            {(canRetryRefChoicesForCurrentProduct || isRefChoicesBusy) && (
              <button
                type="button"
                onClick={handleLoadStandardizedReferenceChoices}
                disabled={isRefChoicesRetryControlDisabled}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "10px 18px",
                  fontSize: "16px",
                  fontWeight: 700,
                  backgroundColor: isRefChoicesBusy
                    ? "#115e59"
                    : isRefChoicesRetryControlDisabled
                      ? "#cbd5e1"
                      : "#0f766e",
                  color: isRefChoicesBusy
                    ? "#ffffff"
                    : isRefChoicesRetryControlDisabled
                      ? "#334155"
                      : "#ffffff",
                  border: "2px solid #115e59",
                  borderRadius: "8px",
                  cursor: isRefChoicesRetryControlDisabled
                    ? "not-allowed"
                    : "pointer"
                }}
              >
                {isRefChoicesBusy && (
                  <BenchV2TaskSpinner
                    size={20}
                    trackColor="#5eead4"
                    indicatorColor="#ffffff"
                    marginRight="8px"
                  />
                )}
                {isRefChoicesBusy ? "Resolving References..." : "Retry Reference Choices"}
              </button>
            )}

            <button
              type="button"
              onClick={handleReloadProduct}
              disabled={isReloadButtonDisabled}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 18px",
                fontSize: "16px",
                fontWeight: isReloadOrSwitchActive ? 700 : 600,
                backgroundColor: isReloadOrSwitchActive
                  ? "#1e293b"
                  : isReloadButtonDisabled
                    ? "#cbd5e1"
                    : "#ffffff",
                color: isReloadOrSwitchActive
                  ? "#ffffff"
                  : isReloadButtonDisabled
                    ? "#334155"
                    : "#0f172a",
                border: "2px solid #475569",
                borderRadius: "8px",
                cursor: isReloadButtonDisabled ? "not-allowed" : "pointer"
              }}
            >
              {isReloadOrSwitchActive && (
                <BenchV2TaskSpinner
                  size={20}
                  trackColor="#94a3b8"
                  indicatorColor="#ffffff"
                  marginRight="8px"
                />
              )}
              {isReloadOrSwitchActive ? "Loading..." : "Reload Product"}
            </button>

            <button
              type="button"
              onClick={handleExplicitSaveApprovedChanges}
              disabled={isSaveButtonDisabled}
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                padding: "10px 22px",
                fontSize: "16px",
                fontWeight: 700,
                backgroundColor: isWriterBusy
                  ? "#14532d"
                  : isSaveButtonDisabled
                    ? "#cbd5e1"
                    : "#15803d",
                color: isWriterBusy
                  ? "#ffffff"
                  : isSaveButtonDisabled
                    ? "#334155"
                    : "#ffffff",
                border: "2px solid #14532d",
                borderRadius: "8px",
                cursor: isSaveButtonDisabled ? "not-allowed" : "pointer"
              }}
            >
              {isWriterBusy && (
                <BenchV2TaskSpinner
                  size={20}
                  trackColor="#86efac"
                  indicatorColor="#ffffff"
                  marginRight="8px"
                />
              )}
              {isWriterBusy
                ? "Saving..."
                : `Save Approved (${validApprovedRowsCount})`}
            </button>
          </div>
        </div>

        {/* COLLAPSIBLE JSON DRAFT IMPORTER PANEL (FILE UPLOAD + PASTE) */}
        {isJsonImportPanelOpen && hasJsonImportWiring && (
          <div
            role="region"
            aria-label="Import JSON Drafts Panel"
            style={{
              marginTop: "16px",
              padding: "16px 18px",
              backgroundColor: "#f8fafc",
              border: "2px solid #475569",
              borderRadius: "10px"
            }}
          >
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "baseline",
                gap: "10px",
                marginBottom: "10px"
              }}
            >
              <div style={{ fontSize: "17px", fontWeight: 700, color: "#0f172a" }}>
                Stage Unapproved Drafts from JSON Packet ({BENCH_V2_JSON_DRAFT_PACKET_SCHEMA})
              </div>
              <div style={{ fontSize: "14px", color: "#334155" }}>
                Target Product: <code>{activeProductId}</code> &bull; Max 256 KB &bull; Stages{" "}
                <strong>unapproved</strong> drafts only (never auto-approves or saves)
              </div>
            </div>

            <div
              style={{
                fontSize: "14px",
                color: "#334155",
                marginBottom: "12px"
              }}
            >
              All packet entries are validated atomically against the active product GID,
              single-variant GID, product category, verified Metaobject reference choices,
              and per-field baseline preconditions before any draft is staged. Existing
              manual drafts, exact approvals, and Keep Original decisions are protected.
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "12px",
                marginBottom: "12px"
              }}
            >
              <label
                htmlFor="bench-v2-json-draft-file-input"
                style={{ fontWeight: 700, fontSize: "15px", color: "#0f172a" }}
              >
                Load .json File:
              </label>
              <input
                id="bench-v2-json-draft-file-input"
                type="file"
                accept=".json,application/json"
                disabled={isJsonImportControlDisabled}
                onChange={handleJsonDraftFileSelect}
                style={{
                  fontSize: "15px",
                  color: "#0f172a"
                }}
              />
            </div>

            <div>
              <label
                htmlFor="bench-v2-json-draft-paste-textarea"
                style={{
                  display: "block",
                  fontWeight: 700,
                  fontSize: "15px",
                  color: "#0f172a",
                  marginBottom: "6px"
                }}
              >
                Or Paste JSON Packet Content:
              </label>
              <textarea
                id="bench-v2-json-draft-paste-textarea"
                rows={6}
                value={safePasteText}
                disabled={isJsonImportControlDisabled}
                onChange={(e) => setJsonImportPasteText(e.target.value)}
                placeholder={`Paste ${BENCH_V2_JSON_DRAFT_PACKET_SCHEMA} JSON for ${activeProductTitle} (${activeProductId})...`}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  fontSize: "14px",
                  lineHeight: 1.45,
                  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                  border: "2px solid #475569",
                  borderRadius: "8px",
                  backgroundColor: "#ffffff",
                  color: "#0f172a",
                  boxSizing: "border-box",
                  resize: "vertical"
                }}
              />
            </div>

            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "10px",
                alignItems: "center",
                marginTop: "12px"
              }}
            >
              <button
                type="button"
                onClick={handleApplyPastedJsonDraftPacket}
                disabled={isValidatePasteButtonDisabled}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "9px 18px",
                  fontSize: "15px",
                  fontWeight: 700,
                  backgroundColor: isJsonImportBusy
                    ? "#1e3a8a"
                    : isValidatePasteButtonDisabled
                      ? "#cbd5e1"
                      : "#1d4ed8",
                  color: isJsonImportBusy
                    ? "#ffffff"
                    : isValidatePasteButtonDisabled
                      ? "#334155"
                      : "#ffffff",
                  border: "2px solid #1e3a8a",
                  borderRadius: "8px",
                  cursor: isValidatePasteButtonDisabled ? "not-allowed" : "pointer"
                }}
              >
                {isJsonImportBusy && (
                  <BenchV2TaskSpinner
                    size={20}
                    trackColor="#93c5fd"
                    indicatorColor="#ffffff"
                    marginRight="8px"
                  />
                )}
                {isJsonImportBusy ? "Validating & Staging..." : "Validate & Stage JSON Drafts"}
              </button>

              {safePasteText !== "" && (
                <button
                  type="button"
                  onClick={() => {
                    if (typeof handleClearJsonImportPasteText === "function") {
                      handleClearJsonImportPasteText();
                    } else if (typeof setJsonImportPasteText === "function") {
                      setJsonImportPasteText("");
                    }
                  }}
                  disabled={isJsonImportControlDisabled}
                  style={{
                    padding: "9px 14px",
                    fontSize: "15px",
                    fontWeight: 600,
                    backgroundColor: "#ffffff",
                    color: "#0f172a",
                    border: "1px solid #475569",
                    borderRadius: "8px",
                    cursor: isJsonImportControlDisabled ? "not-allowed" : "pointer"
                  }}
                >
                  Clear JSON Text
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsJsonImportPanelOpen(false)}
                style={{
                  padding: "9px 14px",
                  fontSize: "15px",
                  fontWeight: 600,
                  backgroundColor: "#ffffff",
                  color: "#0f172a",
                  border: "1px solid #475569",
                  borderRadius: "8px",
                  cursor: "pointer"
                }}
              >
                Close Panel
              </button>
            </div>
          </div>
        )}

        {/* 120px BY 120px PRODUCT THUMBNAIL STRIP NEAR PRODUCT CONTROLS */}
        <div
          aria-label="Selected Product Photos"
          style={{
            marginTop: "14px",
            paddingTop: "14px",
            borderTop: "1px solid #cbd5e1"
          }}
        >
          {!currentBaseline || currentBaseline.productId !== activeProductId ? (
            <div style={{ fontSize: "15px", color: "#475569" }}>
              {isThumbnailStripActivelyLoading
                ? "Loading photos for selected product..."
                : "Product baseline and photos are not currently loaded."}
            </div>
          ) : activeProductMediaItems.length === 0 ? (
            <div style={{ fontSize: "15px", color: "#475569" }}>
              No product photos available on this product.
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "12px",
                alignItems: "center"
              }}
            >
              {activeProductMediaItems.map((mediaItem, idx) => {
                const accessibleAlt =
                  mediaItem.alt && mediaItem.alt.trim() !== ""
                    ? mediaItem.alt.trim()
                    : `${activeProductTitle} — Photo ${idx + 1}`;
                return (
                  <div
                    key={`${activeProductId}_${mediaItem.id}_${idx}`}
                    style={THUMBNAIL_WRAPPER_STYLE}
                  >
                    <img
                      src={mediaItem.url}
                      alt={accessibleAlt}
                      title={accessibleAlt}
                      width={120}
                      height={120}
                      style={THUMBNAIL_IMG_STYLE}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* ACCESSIBLE PRODUCT SEARCH & READABLE PICKER */}
        <div
          style={{
            marginTop: "16px",
            paddingTop: "16px",
            borderTop: "2px solid #cbd5e1"
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px"
            }}
          >
            <form
              onSubmit={handleSearchFormSubmit}
              style={{
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                gap: "10px",
                flex: "1 1 520px"
              }}
            >
              <label
                htmlFor="bench-v2-product-search-input"
                style={{ fontWeight: 700, fontSize: "17px", color: "#0f172a" }}
              >
                Find Product:
              </label>

              <input
                id="bench-v2-product-search-input"
                type="text"
                value={searchInputText}
                disabled={isAnyOperationBusy || isImportOrHandoffBusy}
                placeholder="Type product or stone name, then press Enter or Search..."
                onChange={(e) => setSearchInputText(e.target.value)}
                style={{
                  flex: "1 1 260px",
                  padding: "10px 14px",
                  fontSize: "16px",
                  border: "2px solid #475569",
                  borderRadius: "8px",
                  backgroundColor: "#ffffff",
                  color: "#0f172a"
                }}
              />

              <button
                type="submit"
                disabled={isSearchButtonDisabled}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  padding: "10px 18px",
                  fontSize: "16px",
                  fontWeight: 700,
                  backgroundColor: isPickerLoading
                    ? "#0f172a"
                    : isSearchButtonDisabled
                      ? "#cbd5e1"
                      : "#0f172a",
                  color: isPickerLoading
                    ? "#ffffff"
                    : isSearchButtonDisabled
                      ? "#334155"
                      : "#ffffff",
                  border: "2px solid #0f172a",
                  borderRadius: "8px",
                  cursor: isSearchButtonDisabled ? "not-allowed" : "pointer"
                }}
              >
                {isPickerLoading && (
                  <BenchV2TaskSpinner
                    size={20}
                    trackColor="#94a3b8"
                    indicatorColor="#ffffff"
                    marginRight="8px"
                  />
                )}
                {isPickerLoading ? "Searching..." : "Search"}
              </button>

              {(searchInputText !== "" || committedSearchQuery !== "") && (
                <button
                  type="button"
                  onClick={handleClearProductSearch}
                  disabled={isSearchButtonDisabled}
                  style={{
                    padding: "10px 16px",
                    fontSize: "16px",
                    fontWeight: 600,
                    backgroundColor: "#f8fafc",
                    color: "#0f172a",
                    border: "2px solid #64748b",
                    borderRadius: "8px",
                    cursor: isSearchButtonDisabled ? "not-allowed" : "pointer"
                  }}
                >
                  Clear Search
                </button>
              )}
            </form>

            <button
              type="button"
              aria-expanded={isProductPickerOpen}
              onClick={() => setIsProductPickerOpen((prev) => !prev)}
              style={{
                padding: "10px 16px",
                fontSize: "16px",
                fontWeight: 700,
                backgroundColor: isProductPickerOpen ? "#334155" : "#f1f5f9",
                color: isProductPickerOpen ? "#ffffff" : "#0f172a",
                border: "2px solid #334155",
                borderRadius: "8px",
                cursor: "pointer"
              }}
            >
              {isProductPickerOpen
                ? "Hide Product List"
                : `Browse Product List (${pickerItems.length} on Page ${
                    pickerCursorHistoryLength + 1
                  })`}
            </button>
          </div>

          {!isSelectedProductInCurrentPickerPage && (
            <div
              style={{
                marginTop: "10px",
                padding: "10px 14px",
                backgroundColor: "#f0fdf4",
                border: "1px solid #86efac",
                borderRadius: "8px",
                fontSize: "15px",
                color: "#14532d"
              }}
            >
              <strong>Currently Selected on Bench:</strong>{" "}
              {activeProductPieceName ? (
                <>
                  <strong>{activeProductPieceName}</strong> ({activeProductTitle})
                </>
              ) : (
                <strong>{activeProductTitle}</strong>
              )}{" "}
              — stays loaded while you search or browse other pages.
            </div>
          )}

          {isProductPickerOpen && (
            <div
              role="region"
              aria-label="Product Search Results"
              style={{
                marginTop: "14px",
                padding: "16px",
                backgroundColor: "#f8fafc",
                border: "2px solid #94a3b8",
                borderRadius: "10px"
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "12px",
                  marginBottom: "12px"
                }}
              >
                <div style={{ fontSize: "16px", fontWeight: 700, color: "#0f172a" }}>
                  {committedSearchQuery
                    ? `Search Results for "${committedSearchQuery}" (${pickerItems.length} shown on Page ${
                        pickerCursorHistoryLength + 1
                      })`
                    : `Product Inventory — Page ${pickerCursorHistoryLength + 1} (${pickerItems.length} products)`}
                </div>

                <div style={{ display: "flex", gap: "10px", alignItems: "center" }}>
                  <button
                    type="button"
                    onClick={handlePreviousProductPage}
                    disabled={prevPageDisabled || isImportOrHandoffBusy}
                    style={getPagerButtonStyle(prevPageDisabled || isImportOrHandoffBusy)}
                  >
                    Previous 50
                  </button>

                  <span style={{ fontSize: "15px", fontWeight: 700, color: "#1e293b" }}>
                    Page {pickerCursorHistoryLength + 1}
                  </span>

                  <button
                    type="button"
                    onClick={handleNextProductPage}
                    disabled={nextPageDisabled || isImportOrHandoffBusy}
                    style={getPagerButtonStyle(nextPageDisabled || isImportOrHandoffBusy)}
                  >
                    Next 50
                  </button>
                </div>
              </div>

              {pickerItems.length === 0 ? (
                <div
                  style={{
                    padding: "18px",
                    backgroundColor: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: "8px",
                    fontSize: "16px",
                    color: "#334155"
                  }}
                >
                  No products matched{" "}
                  {committedSearchQuery ? `"${committedSearchQuery}"` : "this page"}. Click{" "}
                  <strong>Clear Search</strong> to browse all products.
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    maxHeight: "420px",
                    overflowY: "auto",
                    paddingRight: "4px"
                  }}
                >
                  {pickerItems.map((item) => {
                    const isCurrent = item.id === activeProductId;
                    const stagedCountForItem = Object.keys(
                      proposedByProduct[item.id] || {}
                    ).length;
                    const approvedCountForItem = Object.keys(
                      approvalsByProduct[item.id] || {}
                    ).length;
                    const hasDistinctPieceName = Boolean(
                      item.pieceName && item.pieceName !== item.title
                    );
                    const primaryDisplayLabel = item.pieceName || item.title;

                    return (
                      <div
                        key={item.id}
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "12px",
                          padding: "12px 16px",
                          backgroundColor: isCurrent ? "#f0fdf4" : "#ffffff",
                          border: isCurrent
                            ? "2px solid #15803d"
                            : "1px solid #94a3b8",
                          borderRadius: "8px"
                        }}
                      >
                        <div style={{ minWidth: 0, flex: "1 1 360px" }}>
                          <div
                            style={{
                              fontSize: "18px",
                              fontWeight: 700,
                              color: "#0f172a",
                              wordBreak: "break-word"
                            }}
                          >
                            {primaryDisplayLabel}
                            {isCurrent && (
                              <span
                                style={{
                                  marginLeft: "10px",
                                  fontSize: "14px",
                                  fontWeight: 700,
                                  color: "#15803d"
                                }}
                              >
                                (Selected on Bench)
                              </span>
                            )}
                            {stagedCountForItem > 0 && (
                              <span
                                style={{
                                  marginLeft: "10px",
                                  fontSize: "14px",
                                  fontWeight: 600,
                                  color: "#1d4ed8"
                                }}
                              >
                                &bull; {stagedCountForItem} draft
                                {stagedCountForItem === 1 ? "" : "s"}
                                {approvedCountForItem > 0
                                  ? ` (${approvedCountForItem} approved)`
                                  : ""}
                              </span>
                            )}
                          </div>

                          {hasDistinctPieceName && (
                            <div
                              style={{
                                fontSize: "15px",
                                color: "#334155",
                                marginTop: "4px",
                                wordBreak: "break-word"
                              }}
                            >
                              Full Product Title: {item.title}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isAnyOperationBusy || isImportOrHandoffBusy || isCurrent}
                          onClick={() => handleSelectProductGid(item.id)}
                          style={{
                            padding: "9px 18px",
                            fontSize: "16px",
                            fontWeight: 700,
                            backgroundColor: isCurrent
                              ? "#15803d"
                              : isAnyOperationBusy || isImportOrHandoffBusy
                                ? "#cbd5e1"
                                : "#0f172a",
                            color:
                              isCurrent || (!isAnyOperationBusy && !isImportOrHandoffBusy)
                                ? "#ffffff"
                                : "#334155",
                            border: isCurrent
                              ? "2px solid #14532d"
                              : "2px solid #0f172a",
                            borderRadius: "8px",
                            cursor:
                              isAnyOperationBusy || isImportOrHandoffBusy || isCurrent
                                ? "not-allowed"
                                : "pointer",
                            flexShrink: 0
                          }}
                        >
                          {isCurrent ? "Selected" : "Select Product"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* RESTORED TAB 3 DRAWER FILTER BAR + HARDWARE VISIBILITY CONTROL + DRAWER EXPAND/COLLAPSE CONTROLS */}
        <div
          style={{
            marginTop: "16px",
            paddingTop: "14px",
            borderTop: "1px solid #cbd5e1",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "14px"
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "12px"
            }}
          >
            <label
              htmlFor="bench-v2-field-filter"
              style={{ fontWeight: 700, fontSize: "16px", color: "#0f172a" }}
            >
              Filter Fields:
            </label>

            <select
              id="bench-v2-field-filter"
              aria-label="Filter Fields"
              value={activeFilter}
              onChange={handleFilterSelectChange}
              style={{
                padding: "8px 12px",
                fontSize: "16px",
                fontWeight: 600,
                backgroundColor: "#ffffff",
                color: "#0f172a",
                border: "2px solid #475569",
                borderRadius: "8px",
                cursor: "pointer"
              }}
            >
              {BENCH_V2_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <label
              htmlFor="bench-v2-show-hardware-fields-checkbox"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "8px",
                padding: "6px 12px",
                fontSize: "15px",
                fontWeight: 600,
                backgroundColor: "#f8fafc",
                color: hasHardwareToggleCallback ? "#0f172a" : "#475569",
                border: "1px solid #64748b",
                borderRadius: "8px",
                cursor: hasHardwareToggleCallback ? "pointer" : "default"
              }}
            >
              <input
                id="bench-v2-show-hardware-fields-checkbox"
                type="checkbox"
                checked={isHardwareFieldsShown}
                disabled={!hasHardwareToggleCallback}
                onChange={handleHardwareToggleChange}
                style={{
                  width: "16px",
                  height: "16px",
                  cursor: hasHardwareToggleCallback ? "pointer" : "not-allowed"
                }}
              />
              <span>Show hardware fields</span>
            </label>

            {activeFilter !== "All" && (
              <button
                type="button"
                onClick={() => setActiveFilter("All")}
                style={{
                  padding: "8px 14px",
                  fontSize: "15px",
                  fontWeight: 700,
                  backgroundColor: "#eff6ff",
                  color: "#1e3a8a",
                  border: "2px solid #1d4ed8",
                  borderRadius: "8px",
                  cursor: "pointer"
                }}
              >
                Return to All Fields
              </button>
            )}

            <span style={{ fontSize: "15px", color: "#334155" }}>
              Showing <strong>{totalVisibleFilteredRowCount}</strong> of{" "}
              <strong>{allEvaluatedRowsCount}</strong> fields
              {!isHardwareFieldsShown && hasHiddenHardwareCount
                ? ` (${hiddenHardwareRowCount} hardware hidden in presentation)`
                : ""}
            </span>
          </div>

          <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => handleSetAllDrawers(true)}
              style={DRAWER_BULK_BTN_STYLE}
            >
              Open All Drawers
            </button>
            <button
              type="button"
              onClick={() => handleSetAllDrawers(false)}
              style={DRAWER_BULK_BTN_STYLE}
            >
              Close All Drawers
            </button>
          </div>
        </div>

        <div
          style={{
            marginTop: "10px",
            fontSize: "15px",
            color: "#334155"
          }}
        >
          Connected fields in Drawers 1 to 13 unlock for manual edit and exact-value approval
          only when live Shopify owner/type/completeness evidence (or an explicit reviewed
          exact PRODUCT contract on <code>custom.*</code>) is verified. In Drawers 1 and 2
          (Manual Measurements &amp; Price), 6 physical measurements and single-variant USD{" "}
          <code>native_price</code> are manual-only while shipping weights remain
          task-restricted read-only. In Drawers 11 and 12 (Geology), all 12 detailed{" "}
          <code>custom.*</code> geology paths (including <code>custom.geological_age</code>)
          and 4 standardized <code>shopify.*</code> geology companions are connected. In
          Drawer 13 (Channel &amp; Demographic Attributes),{" "}
          <code>custom.google_product_category</code> (PRODUCT) and manual/preset
          single-variant <code>mm-google-shopping.age_group</code>, <code>condition</code>,
          and <code>gender</code> (PRODUCTVARIANT) are wired when single-variant readiness
          passes, while <code>mm-google-shopping.custom_product</code> remains held. Across
          the drawers, all 15 retained <code>shopify.*</code> reference attributes (including{" "}
          <code>shopify.jewelry-type</code>, <code>shopify.material</code>, and{" "}
          <code>shopify.color-pattern</code>) are connected with automatic read-only
          reference choice loading, product category constraint eligibility, and verified
          Metaobject definition membership.
        </div>

        <details style={{ marginTop: "10px", fontSize: "14px", color: "#334155" }}>
          <summary style={{ cursor: "pointer", fontWeight: 600 }}>
            System and Product Details
          </summary>
          <div style={DETAILS_PANEL_STYLE}>
            <div>
              <strong>Product GID:</strong> <code>{activeProductId}</code>
            </div>
            {activeProductPieceName && (
              <div>
                <strong>Saved Piece Name (custom.piece_name):</strong>{" "}
                <code>{activeProductPieceName}</code>
              </div>
            )}
            <div>
              <strong>Category:</strong>{" "}
              {currentBaseline?.productCategory?.fullName
                ? `${currentBaseline.productCategory.fullName} (${currentBaseline.productCategory.id})`
                : "None / Unassigned"}
            </div>
            <div>
              <strong>Single-Variant Target:</strong>{" "}
              {currentBaseline?.primaryVariantId ? (
                <code>{currentBaseline.primaryVariantId}</code>
              ) : (
                <span>None ({currentBaseline?.variantTargetStatus || "unknown"})</span>
              )}{" "}
              | <strong>Variant Count:</strong>{" "}
              {currentBaseline?.variantCount !== null &&
              currentBaseline?.variantCount !== undefined
                ? String(currentBaseline.variantCount)
                : "Unknown"}
            </div>
            <div>
              <strong>Read Completeness:</strong> Product Metafields={" "}
              {String(currentBaseline?.metafieldsReadComplete)} | Product Definitions={" "}
              {String(currentBaseline?.defsReadComplete)} | Variants={" "}
              {String(currentBaseline?.variantsReadComplete)} | Variant Metafields={" "}
              {String(currentBaseline?.variantMetafieldsReadComplete)} | Variant Definitions={" "}
              {String(currentBaseline?.variantDefsReadComplete)} | Native={" "}
              {String(currentBaseline?.nativeTargets?.isComplete)}
            </div>
            <div>
              <strong>Loaded At:</strong> {currentBaseline?.loadedAt || "Not loaded"} |{" "}
              <strong>Contract:</strong> {BENCH_V2_CONTRACT_VERSION}
            </div>
            <div style={{ marginTop: "4px", paddingTop: "4px", borderTop: "1px solid #e2e8f0" }}>
              <strong>Sidekick Live Snapshot Sync:</strong>{" "}
              {syncView.badgeLabel} | <strong>Session:</strong>{" "}
              <code>{telemetrySyncStatus?.benchSessionId || "Not available"}</code>
              {telemetrySyncStatus?.reportId && (
                <>
                  {" "}
                  | <strong>Report ID:</strong> <code>{telemetrySyncStatus.reportId}</code>
                </>
              )}
              {telemetrySyncStatus?.clientStateChangedAt && (
                <>
                  {" "}
                  | <strong>State Changed At:</strong>{" "}
                  {telemetrySyncStatus.clientStateChangedAt}
                </>
              )}
              {telemetrySyncStatus?.capturedAt && (
                <>
                  {" "}
                  | <strong>Captured At:</strong> {telemetrySyncStatus.capturedAt}
                </>
              )}
              {telemetrySyncStatus?.serverReceivedAt && (
                <>
                  {" "}
                  | <strong>Server Received At:</strong>{" "}
                  {telemetrySyncStatus.serverReceivedAt}
                </>
              )}
              {syncView.expiresAtIso && (
                <>
                  {" "}
                  | <strong>Expires At:</strong> {syncView.expiresAtIso}
                </>
              )}
              <div style={{ fontSize: "13px", color: "#475569", marginTop: "2px" }}>
                {syncView.summaryText}
              </div>
            </div>
          </div>
        </details>
      </header>

      {/* IMPORTANT BASELINE / SELECTOR ERRORS */}
      {hasBaselineErrors && (
        <div
          role="alert"
          style={getBannerBoxStyle("error", "16px 20px")}
        >
          <div style={{ fontWeight: 700, fontSize: "17px", marginBottom: "6px" }}>
            Product Read Warning
          </div>
          {selectionError && <div>{selectionError}</div>}
          {pickerPageError && <div>{pickerPageError}</div>}
          {loadError && <div>{loadError}</div>}
          {Array.isArray(currentBaseline?.errors) &&
            currentBaseline.errors.map((errMsg, idx) => (
              <div key={idx} style={{ marginTop: "4px" }}>
                &bull; {errMsg}
              </div>
            ))}
        </div>
      )}

      {/* DISMISSIBLE SIDEKICK DRAFT HANDOFF PULL STATUS BANNER */}
      {currentDraftHandoffStatus && (
        <div
          role="region"
          aria-label="Sidekick Draft Handoff Status"
          style={getBannerBoxStyle(
            currentDraftHandoffStatus.tone === "success"
              ? "success"
              : currentDraftHandoffStatus.tone === "warning"
                ? "warning"
                : currentDraftHandoffStatus.tone === "info"
                  ? "info"
                  : "error",
            "16px 20px"
          )}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "12px"
            }}
          >
            <div>
              <div style={{ fontSize: "17px", fontWeight: 700 }}>
                {currentDraftHandoffStatus.title || "Sidekick Draft Handoff Status"}
              </div>
              <div style={{ marginTop: "4px", fontSize: "15px", color: "#0f172a" }}>
                {currentDraftHandoffStatus.message}
              </div>
              {(currentDraftHandoffStatus.handoffId ||
                currentDraftHandoffStatus.packetId ||
                currentDraftHandoffStatus.errorCode) && (
                <div style={{ marginTop: "6px", fontSize: "13px", color: "#334155" }}>
                  {currentDraftHandoffStatus.handoffId && (
                    <>
                      Handoff ID: <code>{currentDraftHandoffStatus.handoffId}</code>
                    </>
                  )}
                  {currentDraftHandoffStatus.packetId && (
                    <>
                      {currentDraftHandoffStatus.handoffId ? " | " : ""}
                      Packet ID: <code>{currentDraftHandoffStatus.packetId}</code>
                    </>
                  )}
                  {currentDraftHandoffStatus.sourceLabel && (
                    <>
                      {" "}
                      | Source: {currentDraftHandoffStatus.sourceLabel}
                    </>
                  )}
                  {" | "}Approved: <code>false</code> | Saved: <code>false</code>
                  {currentDraftHandoffStatus.errorCode && (
                    <>
                      {" "}
                      | Code: <code>{currentDraftHandoffStatus.errorCode}</code>
                    </>
                  )}
                </div>
              )}
              {currentDraftHandoffStatus.receiptStatusNote && (
                <div style={{ marginTop: "4px", fontSize: "13px", color: "#475569" }}>
                  {currentDraftHandoffStatus.receiptStatusNote}
                </div>
              )}
            </div>
            {typeof handleDismissDraftHandoffStatus === "function" && (
              <button
                type="button"
                onClick={handleDismissDraftHandoffStatus}
                style={DISMISS_BTN_STYLE}
              >
                Dismiss
              </button>
            )}
          </div>

          {Array.isArray(currentDraftHandoffStatus.stagedDestinations) &&
            currentDraftHandoffStatus.stagedDestinations.length > 0 && (
              <details style={{ marginTop: "8px", fontSize: "14px", color: "#0f172a" }}>
                <summary style={{ cursor: "pointer", fontWeight: 700 }}>
                  Pulled Unapproved Destinations (
                  {currentDraftHandoffStatus.stagedDestinations.length})
                </summary>
                <div style={{ marginTop: "4px" }}>
                  <code>{currentDraftHandoffStatus.stagedDestinations.join(", ")}</code>
                </div>
              </details>
            )}
        </div>
      )}

      {/* HONEST STANDARDIZED REFERENCE CHOICES STATUS BANNER */}
      {shouldShowRefChoicesBanner && (
        <div
          role="region"
          aria-label="Standardized Reference Choices Status"
          style={getBannerBoxStyle(
            isRefChoicesBusy
              ? "info"
              : !isCurrentRefChoicesBoundAndFresh
                ? "warning"
                : currentRefChoicesRecord.ok
                  ? "info"
                  : currentRefChoicesRecord.eligibleWithChoicesCount > 0
                    ? "warning"
                    : "error",
            "16px 20px"
          )}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "12px"
            }}
          >
            <div>
              <div
                style={{
                  fontSize: "17px",
                  fontWeight: 700,
                  display: "flex",
                  alignItems: "center"
                }}
              >
                {isRefChoicesBusy && (
                  <BenchV2TaskSpinner
                    size={20}
                    trackColor="#93c5fd"
                    indicatorColor="#1d4ed8"
                    marginRight="10px"
                  />
                )}
                <span>
                  {isRefChoicesBusy
                    ? "Loading Standardized Reference Choices..."
                    : !isCurrentRefChoicesBoundAndFresh
                      ? "Reference Choices Out of Date (Baseline Changed)"
                      : currentRefChoicesRecord.ok
                        ? "Standardized Reference Choices Loaded"
                        : currentRefChoicesRecord.eligibleWithChoicesCount > 0
                          ? "Standardized Reference Choices Partially Loaded (Some Attributes Held)"
                          : "Standardized Reference Choices Warning"}
                </span>
              </div>
              <div style={{ marginTop: "4px", fontSize: "15px", color: "#0f172a" }}>
                {isRefChoicesBusy
                  ? `Querying live Shopify Metaobject definitions and verifying allowed reference entries for ${activeProductTitle}...`
                  : !isCurrentRefChoicesBoundAndFresh
                    ? "Product baseline or category changed since reference choices were loaded."
                    : currentRefChoicesRecord.summary}
              </div>
            </div>
            {!isRefChoicesBusy && currentRefChoicesRecord && (
              <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                {canRetryRefChoicesForCurrentProduct && (
                  <button
                    type="button"
                    onClick={handleLoadStandardizedReferenceChoices}
                    disabled={isRefChoicesRetryControlDisabled}
                    style={{
                      padding: "4px 12px",
                      fontSize: "14px",
                      fontWeight: 700,
                      backgroundColor: isRefChoicesRetryControlDisabled
                        ? "#cbd5e1"
                        : "#0f766e",
                      color: isRefChoicesRetryControlDisabled
                        ? "#334155"
                        : "#ffffff",
                      border: "1px solid #115e59",
                      borderRadius: "6px",
                      cursor: isRefChoicesRetryControlDisabled
                        ? "not-allowed"
                        : "pointer"
                    }}
                  >
                    Retry Reference Choices
                  </button>
                )}
                <button
                  type="button"
                  onClick={dismissCurrentRefChoicesRecord}
                  style={DISMISS_BTN_STYLE}
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>
          {!isRefChoicesBusy &&
            currentRefChoicesRecord &&
            Array.isArray(currentRefChoicesRecord.errors) &&
            currentRefChoicesRecord.errors.length > 0 && (
              <ul style={{ margin: "8px 0 0 0", paddingLeft: "20px", fontSize: "14px" }}>
                {currentRefChoicesRecord.errors.map((errText, idx) => (
                  <li key={idx}>{errText}</li>
                ))}
              </ul>
            )}
        </div>
      )}

      {/* DISMISSIBLE JSON DRAFT IMPORT REPORT BANNER */}
      {currentJsonImportReport && (
        <div
          role="region"
          aria-label="JSON Draft Import Report"
          style={getBannerBoxStyle(
            currentJsonImportReport.ok ? "info" : "error",
            "16px 20px"
          )}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "12px"
            }}
          >
            <div>
              <div style={{ fontSize: "17px", fontWeight: 700 }}>
                {currentJsonImportReport.ok
                  ? `JSON Draft Packet Staged (${currentJsonImportReport.stagedCount || 0} Unapproved Draft${
                      currentJsonImportReport.stagedCount === 1 ? "" : "s"
                    })`
                  : "JSON Draft Packet Rejected (0 Drafts Staged — Atomic Precheck Failed)"}
              </div>
              <div style={{ marginTop: "4px", fontSize: "15px", color: "#0f172a" }}>
                {currentJsonImportReport.summary}
              </div>
              {currentJsonImportReport.packetId && (
                <div style={{ marginTop: "4px", fontSize: "13px", color: "#334155" }}>
                  Packet ID: <code>{currentJsonImportReport.packetId}</code>
                  {currentJsonImportReport.sourceName
                    ? ` | Source: ${currentJsonImportReport.sourceName}`
                    : ""}
                  {currentJsonImportReport.completedAt
                    ? ` | Imported At: ${currentJsonImportReport.completedAt}`
                    : ""}
                </div>
              )}
            </div>
            {typeof handleDismissJsonImportReport === "function" && (
              <button
                type="button"
                onClick={handleDismissJsonImportReport}
                style={DISMISS_BTN_STYLE}
              >
                Dismiss
              </button>
            )}
          </div>

          {Array.isArray(currentJsonImportReport.rejectionReasons) &&
            currentJsonImportReport.rejectionReasons.length > 0 && (
              <div style={{ marginTop: "10px", color: "#7f1d1d" }}>
                <strong>Atomic Rejection Reasons (Nothing Applied):</strong>
                <ul style={{ margin: "4px 0 0 0", paddingLeft: "20px", fontSize: "14px" }}>
                  {currentJsonImportReport.rejectionReasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}

          {Array.isArray(currentJsonImportReport.stagedDetails) &&
            currentJsonImportReport.stagedDetails.length > 0 && (
              <details style={{ marginTop: "10px", fontSize: "14px", color: "#0f172a" }}>
                <summary style={{ cursor: "pointer", fontWeight: 700 }}>
                  Staged Unapproved Drafts ({currentJsonImportReport.stagedDetails.length})
                </summary>
                <ul style={{ margin: "6px 0 0 0", paddingLeft: "20px" }}>
                  {currentJsonImportReport.stagedDetails.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              </details>
            )}

          {Array.isArray(currentJsonImportReport.confirmedExpectedBlocks) &&
            currentJsonImportReport.confirmedExpectedBlocks.length > 0 && (
              <details style={{ marginTop: "8px", fontSize: "14px", color: "#334155" }}>
                <summary style={{ cursor: "pointer", fontWeight: 700 }}>
                  Confirmed Expected Blocks / Not Covered ({
                    currentJsonImportReport.confirmedExpectedBlocks.length
                  })
                </summary>
                <ul style={{ margin: "6px 0 0 0", paddingLeft: "20px" }}>
                  {currentJsonImportReport.confirmedExpectedBlocks.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              </details>
            )}
        </div>
      )}

      {/* HONEST COMPACT AI SCAN REPORT BANNER */}
      {currentAiScanReport && (
        <div
          role="region"
          aria-label="AI Scan Result"
          style={getBannerBoxStyle(
            currentAiScanReport.ok ? "info" : "error",
            "16px 20px"
          )}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "12px"
            }}
          >
            <div>
              <div style={{ fontSize: "17px", fontWeight: 700 }}>
                {currentAiScanReport.ok ? "AI Scan Result" : "AI Scan Error"}
              </div>
              <div style={{ marginTop: "4px", fontSize: "15px", color: "#0f172a" }}>
                {currentAiScanReport.summary}
              </div>
            </div>
            <button
              type="button"
              onClick={handleDismissAiScanReport}
              style={DISMISS_BTN_STYLE}
            >
              Dismiss
            </button>
          </div>

          {currentAiScanReport.diagnostics &&
            Object.keys(currentAiScanReport.diagnostics).length > 0 && (
              <div style={{ marginTop: "8px", fontSize: "14px", color: "#9a3412" }}>
                {Object.entries(currentAiScanReport.diagnostics).map(([k, msg]) => (
                  <div key={k}>
                    &bull; <strong>{k}:</strong> {String(msg)}
                  </div>
                ))}
              </div>
            )}

          {Array.isArray(currentAiScanReport.details) &&
            currentAiScanReport.details.length > 0 && (
              <details style={{ marginTop: "8px", fontSize: "14px", color: "#334155" }}>
                <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                  AI Scan Field Breakdown ({currentAiScanReport.details.length})
                </summary>
                <ul style={{ margin: "6px 0 0 0", paddingLeft: "20px" }}>
                  {currentAiScanReport.details.map((line, idx) => (
                    <li key={idx}>{line}</li>
                  ))}
                </ul>
              </details>
            )}
        </div>
      )}

      {/* ACTIONABLE PREVALIDATION / APPROVAL MESSAGE BANNER */}
      {clientPrevalidationBanner && (
        <div
          role="alert"
          style={getBannerBoxStyle(
            clientPrevalidationBanner.tone === "error" ? "error" : "warning",
            "16px 20px"
          )}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px"
            }}
          >
            <strong style={{ fontSize: "17px" }}>{clientPrevalidationBanner.title}</strong>
            <button
              type="button"
              onClick={() => setClientPrevalidationBanner(null)}
              style={DISMISS_BTN_STYLE}
            >
              Dismiss
            </button>
          </div>
          <ul style={{ margin: "8px 0 0 0", paddingLeft: "22px", fontSize: "15px" }}>
            {clientPrevalidationBanner.reasons.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      {/* SAVE RESULT BANNER */}
      {lastSaveReport && (
        <div
          role="region"
          aria-label="Last Save Result"
          style={getBannerBoxStyle(
            lastSaveReport.overallOutcome === "ALL_SUBMITTED_DESTINATIONS_VERIFIED"
              ? "successNoColor"
              : "errorNoColor",
            "18px 22px"
          )}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              gap: "12px"
            }}
          >
            <div>
              <div style={{ fontSize: "18px", fontWeight: 700 }}>
                {lastSaveReport.overallOutcome === "ALL_SUBMITTED_DESTINATIONS_VERIFIED"
                  ? `Saved and verified (${lastSaveReport.verifiedDestinations.length} field${
                      lastSaveReport.verifiedDestinations.length === 1 ? "" : "s"
                    })`
                  : "Save needs attention"}
              </div>
              <div style={{ marginTop: "4px", fontSize: "15px" }}>{lastSaveReport.message}</div>
            </div>
            <button
              type="button"
              onClick={() => setLastSaveReport(null)}
              style={{
                ...DISMISS_BTN_STYLE,
                padding: "6px 12px"
              }}
            >
              Close
            </button>
          </div>

          {Object.keys(lastSaveReport.blockedFields || {}).length > 0 && (
            <div style={{ marginTop: "10px", color: "#7f1d1d" }}>
              <strong>Blocked:</strong>
              <ul style={{ margin: "4px 0 0 0", paddingLeft: "20px" }}>
                {Object.entries(lastSaveReport.blockedFields).map(([k, v]) => (
                  <li key={k}>
                    <code>{k}</code>: {String(v)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {Object.keys(lastSaveReport.unresolvedChanges || {}).length > 0 && (
            <div style={{ marginTop: "10px", color: "#7f1d1d" }}>
              <strong>Unresolved on read-back:</strong>
              <ul style={{ margin: "4px 0 0 0", paddingLeft: "20px" }}>
                {Object.entries(lastSaveReport.unresolvedChanges).map(([k, v]) => (
                  <li key={k}>
                    <code>{k}</code>: {JSON.stringify(v)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {Array.isArray(lastSaveReport.errors) && lastSaveReport.errors.length > 0 && (
            <div style={{ marginTop: "10px", color: "#7f1d1d" }}>
              <strong>Errors:</strong>
              <ul style={{ margin: "4px 0 0 0", paddingLeft: "20px" }}>
                {lastSaveReport.errors.map((errObj, i) => (
                  <li key={i}>
                    {errObj?.destination ? `[${errObj.destination}] ` : ""}
                    {errObj?.message || JSON.stringify(errObj)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <details style={{ marginTop: "10px", fontSize: "14px" }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>
              Save Technical Details
            </summary>
            <div style={{ marginTop: "6px", color: "#334155" }}>
              <div>
                <strong>Product GID:</strong> <code>{lastSaveReport.productId}</code>
                {lastSaveReport.variantTargetId && (
                  <>
                    {" "}
                    | <strong>Submitted Variant GID:</strong>{" "}
                    <code>{lastSaveReport.variantTargetId}</code>
                  </>
                )}{" "}
                | <strong>Submission ID:</strong> {lastSaveReport.submissionId} |{" "}
                <strong>Writer Status:</strong> {lastSaveReport.writerStatus} |{" "}
                <strong>Read-Back Verified:</strong> {String(lastSaveReport.readBackVerified)}
              </div>
              <div>
                <strong>Submitted:</strong>{" "}
                {lastSaveReport.submittedDestinations.join(", ") || "None"}
              </div>
              <div>
                <strong>Verified:</strong>{" "}
                {lastSaveReport.verifiedDestinations.join(", ") || "None"}
              </div>
              <div>
                <strong>Skipped:</strong> {lastSaveReport.skippedKeys.join(", ") || "None"}
              </div>
              <div>
                <strong>Unconfirmed:</strong>{" "}
                {lastSaveReport.unconfirmedDestinations.join(", ") || "None"}
              </div>
            </div>
          </details>
        </div>
      )}
    </>
  );
}