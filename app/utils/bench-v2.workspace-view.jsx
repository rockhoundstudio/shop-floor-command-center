// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 STATELESS WORKSPACE PRESENTATION MODULE
// File: app/utils/bench-v2.workspace-view.jsx
//
// Controlled stateless workspace layout for Bench V2:
// - Renders BenchV2BrowserReviewLauncher (preserving exact `key={activeProductId}`),
//   BenchV2HeaderAndBannersView, clean non-error Preflight / No-Changes banners,
//   execution receipt & category-bypass disclosures, dirty-draft reconciliation
//   notices, Clone Test Fence / No-Write Preflight / On-Demand Freshness /
//   Cancellation controls, BenchV2ChannelFlowInspectorSection (preserving its
//   dedicated un-keyed component mount & hook lifecycle boundary), and
//   BenchV2DrawersView.
// - Zero local workspace state, effects, refs, fetchers, or route back-imports.
// ==========================================================================

import React from "react";
import BenchV2BrowserReviewLauncher from "./bench-v2.browser-review-launcher.jsx";
import {
  BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID,
  BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_FIXTURE_REMNANT_LIST,
  BENCH_V2_EXECUTION_MODES,
  describeRepairCancellationBounds
} from "./bench-v2.contract.jsx";
import {
  BenchV2HeaderAndBannersView
} from "./bench-v2.header-banners-view.jsx";
import {
  BenchV2ChannelFlowInspectorView
} from "./bench-v2.channel-flow-view.jsx";
import {
  useBenchV2ChannelFlowInspectorController
} from "./bench-v2.reporting-controller.jsx";
import {
  BenchV2DrawersView
} from "./bench-v2.drawers-view.jsx";

export function deriveBenchV2WorkspacePresentationMeta({
  activeProductId,
  currentBaseline,
  lastSaveReport,
  activeSaveReportForCurrentProduct,
  isWriterBusy
}) {
  // Non-error save/preflight outcome separation:
  // BenchV2HeaderAndBannersView stays untouched and renders any non-ALL_SUBMITTED_DESTINATIONS_VERIFIED
  // report in its red box. Suppress ONLY clean, zero-failure NO_WRITE_PREFLIGHT_PASSED and
  // NO_CHANGES_REQUIRED from the header's red box and render them in the dedicated non-error
  // banner below. Every failed, blocked, fence-rejected, precondition-blocked, partial, or
  // unconfirmed outcome remains in BenchV2HeaderAndBannersView's red error box unmasked.
  const isCleanNonErrorSaveOrPreflightOutcome = Boolean(
    lastSaveReport &&
      lastSaveReport.productId === activeProductId &&
      (lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED" ||
        lastSaveReport.overallOutcome === "NO_CHANGES_REQUIRED") &&
      Object.keys(lastSaveReport.blockedFields || {}).length === 0 &&
      Object.keys(lastSaveReport.unresolvedChanges || {}).length === 0 &&
      Object.keys(lastSaveReport.conflicts || {}).length === 0 &&
      (!Array.isArray(lastSaveReport.unconfirmedDestinations) ||
        lastSaveReport.unconfirmedDestinations.length === 0) &&
      (!Array.isArray(lastSaveReport.unsupportedKeys) ||
        lastSaveReport.unsupportedKeys.length === 0) &&
      (!Array.isArray(lastSaveReport.errors) || lastSaveReport.errors.length === 0)
  );

  const headerSaveReport = isCleanNonErrorSaveOrPreflightOutcome ? null : lastSaveReport;

  const currentCancellationBounds = isWriterBusy
    ? describeRepairCancellationBounds("request_in_flight")
    : activeSaveReportForCurrentProduct?.verifiedDestinations?.length > 0
      ? describeRepairCancellationBounds("post_save_completed")
      : describeRepairCancellationBounds("pre_submit");

  const isActiveProductAuthorizedTestClone =
    activeProductId === BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID;

  const presentCloneFixtureRemnants = Array.isArray(
    currentBaseline?.categoryMismatchTestBypass?.presentFixtureRemnantDestinations
  )
    ? currentBaseline.categoryMismatchTestBypass.presentFixtureRemnantDestinations
    : activeProductId === BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID &&
        currentBaseline?.currentMetafields
      ? BENCH_V2_CLONE_FIXTURE_REMNANT_LIST.filter((k) => {
          const v = currentBaseline.currentMetafields[k];
          return (
            v !== undefined &&
            v !== null &&
            String(v).trim() !== "" &&
            String(v).trim() !== "[]"
          );
        })
      : [];

  return {
    isCleanNonErrorSaveOrPreflightOutcome,
    headerSaveReport,
    currentCancellationBounds,
    isActiveProductAuthorizedTestClone,
    presentCloneFixtureRemnants
  };
}

/**
- Dedicated child component boundary for the Channel & Category Flow Inspector.
- Preserves the exact original un-keyed mount and hook isolation boundary from
- `app/routes/app.bench-v2.jsx` so Inspector hooks never shift `BenchV2Route`
- hook order and never reset unexpectedly across renders.
 */
export function BenchV2ChannelFlowInspectorSection(props) {
  const inspectorViewProps = useBenchV2ChannelFlowInspectorController(props);
  return <BenchV2ChannelFlowInspectorView {...inspectorViewProps} />;
}

export function BenchV2WorkspaceView({
  activeProductId,
  activeProductTitle,
  activeProductPieceName,
  activeProductHeadline,
  activeProductMediaItems,
  benchSessionId,
  currentBaseline,
  currentFlowBaselineRevisionKey,
  serverChannelFlowTelemetryMeta = null,
  stagedProposalRowsCount,
  validApprovedRowsCount,
  keepOriginalRowsCount,
  heldAiAlternativesCount,
  totalVisibleFilteredRowCount,
  allEvaluatedRowsCount,
  visibleDrawerGroups,
  openDrawersById,
  activeFilter,
  setActiveFilter,
  isAnyOperationBusy,
  isMutatingOrSwitchingBusy,
  isForegroundProductSwitchLoading,
  isAiScanBusy,
  isWriterBusy,
  isBaselineReloading,
  isPickerLoading,
  isRefChoicesBusy,
  isJsonImportBusy,
  isFreshnessProbeBusy,
  canRetryRefChoicesForCurrentProduct,
  isCurrentRefChoicesBoundAndFresh,
  currentRefChoicesRecord,
  dismissCurrentRefChoicesRecord,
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
  currentProposedMap,
  currentApprovalsMap,
  telemetrySyncStatus,
  handleSyncForSidekick,
  hasBaselineErrors,
  selectionError,
  pickerPageError,
  loadError,
  currentAiScanReport,
  handleDismissAiScanReport,
  clientPrevalidationBanner,
  setClientPrevalidationBanner,
  lastSaveReport,
  setLastSaveReport,
  activeSaveReportForCurrentProduct,
  isJsonImportPanelOpen,
  setIsJsonImportPanelOpen,
  jsonImportPasteText,
  setJsonImportPasteText,
  currentJsonImportReport,
  handleJsonDraftFileSelect,
  handleApplyPastedJsonDraftPacket,
  handleClearJsonImportPasteText,
  handleDismissJsonImportReport,
  isCloneTestModeEnabled,
  onToggleCloneTestMode,
  allowClonePolicyHeldFieldsFlag,
  onToggleAllowClonePolicyHeldFields,
  allowCloneTestTitleUpdate,
  setAllowCloneTestTitleUpdate,
  cloneTestJobIdInput,
  setCloneTestJobIdInput,
  cloneTestAllowedDestinationsInput,
  setCloneTestAllowedDestinationsInput,
  cloneTestAllowedDestinationsValidation,
  parsedActiveCloneTestContext,
  effectiveClonePolicyContext,
  effectiveAllowClonePolicyHeldFields,
  currentFreshnessStatus,
  handleCheckProductFreshness,
  currentReconciliationNotice,
  onDismissReconciliationNotice,
  handleExplicitNoWritePreflightApprovedChanges,
  inspectSaveCancellationBounds,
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
  handleToggleDrawer,
  handleStageVerifiedFlowReferenceRemedy,
  handleFieldEditorFocus,
  handleFieldEditorBlur,
  handleSelectPresetOption,
  handleRemoveReferenceChoiceGid,
  handleManualProposalChange,
  handleClearDraftProposal,
  handleAcceptAiAlternative,
  handleDismissAiAlternative,
  handleToggleApproval,
  handleToggleKeepOriginal,
  // Optional root-owned hardware visibility & review count props (safe backward-compatible defaults)
  showHardwareFields = true,
  onToggleShowHardwareFields = null,
  overallNeedsReviewCount = null,
  hardwareNeedsReviewCount = null,
  missingApplicableCount = null,
  unresolvedApplicabilityCount = null,
  hiddenHardwareRowCount = null,
  onSelectFilterAndOpenNextDrawer = null
}) {
  const {
    isCleanNonErrorSaveOrPreflightOutcome,
    headerSaveReport,
    currentCancellationBounds,
    isActiveProductAuthorizedTestClone,
    presentCloneFixtureRemnants
  } = deriveBenchV2WorkspacePresentationMeta({
    activeProductId,
    currentBaseline,
    lastSaveReport,
    activeSaveReportForCurrentProduct,
    isWriterBusy
  });

  const isAnyWorkspaceOperationOrImportBusy = Boolean(
    isAnyOperationBusy || isJsonImportBusy
  );

  return (
    <div
      style={{
        fontFamily:
          "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        backgroundColor: "#f1f5f9",
        color: "#0f172a",
        minHeight: "100vh",
        padding: "24px 20px 80px 20px",
        fontSize: "16px",
        lineHeight: 1.6
      }}
    >
      <div style={{ maxWidth: "1140px", margin: "0 auto" }}>
        <BenchV2BrowserReviewLauncher
          key={activeProductId}
          activeProductId={activeProductId}
          isAnyOperationBusy={isAnyOperationBusy}
        />

        <BenchV2HeaderAndBannersView
          activeProductId={activeProductId}
          activeProductTitle={activeProductTitle}
          activeProductPieceName={activeProductPieceName}
          activeProductHeadline={activeProductHeadline}
          activeProductMediaItems={activeProductMediaItems}
          stagedProposalRowsCount={stagedProposalRowsCount}
          validApprovedRowsCount={validApprovedRowsCount}
          keepOriginalRowsCount={keepOriginalRowsCount}
          heldAiAlternativesCount={heldAiAlternativesCount}
          totalVisibleFilteredRowCount={totalVisibleFilteredRowCount}
          allEvaluatedRowsCount={allEvaluatedRowsCount}
          isAnyOperationBusy={isAnyOperationBusy}
          isMutatingOrSwitchingBusy={isMutatingOrSwitchingBusy}
          isSwitchingSelectedProduct={isForegroundProductSwitchLoading}
          isAiScanBusy={isAiScanBusy}
          isWriterBusy={isWriterBusy}
          isBaselineReloading={isBaselineReloading}
          isPickerLoading={isPickerLoading}
          isRefChoicesBusy={isRefChoicesBusy}
          currentBaseline={currentBaseline}
          canRetryRefChoicesForCurrentProduct={canRetryRefChoicesForCurrentProduct}
          isCurrentRefChoicesBoundAndFresh={isCurrentRefChoicesBoundAndFresh}
          searchInputText={searchInputText}
          setSearchInputText={setSearchInputText}
          committedSearchQuery={committedSearchQuery}
          isProductPickerOpen={isProductPickerOpen}
          setIsProductPickerOpen={setIsProductPickerOpen}
          pickerItems={pickerItems}
          pickerCursorHistoryLength={pickerCursorHistoryLength}
          isSelectedProductInCurrentPickerPage={isSelectedProductInCurrentPickerPage}
          prevPageDisabled={prevPageDisabled}
          nextPageDisabled={nextPageDisabled}
          proposedByProduct={proposedByProduct}
          approvalsByProduct={approvalsByProduct}
          activeFilter={activeFilter}
          setActiveFilter={setActiveFilter}
          telemetrySyncStatus={telemetrySyncStatus}
          handleSyncForSidekick={handleSyncForSidekick}
          hasBaselineErrors={hasBaselineErrors}
          selectionError={selectionError}
          pickerPageError={pickerPageError}
          loadError={loadError}
          currentRefChoicesRecord={currentRefChoicesRecord}
          currentAiScanReport={currentAiScanReport}
          clientPrevalidationBanner={clientPrevalidationBanner}
          setClientPrevalidationBanner={setClientPrevalidationBanner}
          lastSaveReport={headerSaveReport}
          setLastSaveReport={setLastSaveReport}
          handleExplicitAiScanProduct={handleExplicitAiScanProduct}
          handleLoadStandardizedReferenceChoices={handleLoadStandardizedReferenceChoices}
          handleReloadProduct={handleReloadProduct}
          handleExplicitSaveApprovedChanges={handleExplicitSaveApprovedChanges}
          handleSearchFormSubmit={handleSearchFormSubmit}
          handleClearProductSearch={handleClearProductSearch}
          handlePreviousProductPage={handlePreviousProductPage}
          handleNextProductPage={handleNextProductPage}
          handleSelectProductGid={handleSelectProductGid}
          handleSetAllDrawers={handleSetAllDrawers}
          dismissCurrentRefChoicesRecord={dismissCurrentRefChoicesRecord}
          handleDismissAiScanReport={handleDismissAiScanReport}
          isJsonImportPanelOpen={isJsonImportPanelOpen}
          setIsJsonImportPanelOpen={setIsJsonImportPanelOpen}
          jsonImportPasteText={jsonImportPasteText}
          setJsonImportPasteText={setJsonImportPasteText}
          isJsonImportBusy={isJsonImportBusy}
          currentJsonImportReport={currentJsonImportReport}
          handleJsonDraftFileSelect={handleJsonDraftFileSelect}
          handleApplyPastedJsonDraftPacket={handleApplyPastedJsonDraftPacket}
          handleClearJsonImportPasteText={handleClearJsonImportPasteText}
          handleDismissJsonImportReport={handleDismissJsonImportReport}
          showHardwareFields={showHardwareFields}
          onToggleShowHardwareFields={onToggleShowHardwareFields}
          overallNeedsReviewCount={overallNeedsReviewCount}
          hardwareNeedsReviewCount={hardwareNeedsReviewCount}
          missingApplicableCount={missingApplicableCount}
          unresolvedApplicabilityCount={unresolvedApplicabilityCount}
          hiddenHardwareRowCount={hiddenHardwareRowCount}
          onSelectFilterAndOpenNextDrawer={onSelectFilterAndOpenNextDrawer}
        />

        {/* NON-ERROR BANNER FOR GENUINE NO-WRITE PREFLIGHT PASSED OR NO CHANGES REQUIRED */}
        {isCleanNonErrorSaveOrPreflightOutcome && lastSaveReport && (
          <div
            role="region"
            aria-label={
              lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                ? "No-Write Preflight Passed"
                : "No Changes Required"
            }
            style={{
              backgroundColor:
                lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                  ? "#eff6ff"
                  : "#f0fdf4",
              border:
                lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                  ? "2px solid #1d4ed8"
                  : "2px solid #15803d",
              color:
                lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                  ? "#1e3a8a"
                  : "#14532d",
              borderRadius: "10px",
              padding: "18px 22px",
              marginBottom: "20px"
            }}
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
                  {lastSaveReport.overallOutcome === "NO_WRITE_PREFLIGHT_PASSED"
                    ? `No-Write Preflight Passed (${
                        Array.isArray(lastSaveReport.preflightValidatedDestinations)
                          ? lastSaveReport.preflightValidatedDestinations.length
                          : 0
                      } field${
                        lastSaveReport.preflightValidatedDestinations?.length === 1 ? "" : "s"
                      } validated — 0 Shopify writes executed)`
                    : "No Changes Required (0 Shopify writes executed)"}
                </div>
                <div style={{ marginTop: "4px", fontSize: "15px", color: "#0f172a" }}>
                  {lastSaveReport.message}
                </div>
                {lastSaveReport.outcomeReceipt?.categoryBypassDisclosure?.active && (
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "8px 10px",
                      borderRadius: "6px",
                      backgroundColor: "#fffbeb",
                      border: "1px solid #d97706",
                      color: "#78350f",
                      fontSize: "13px"
                    }}
                  >
                    <strong>Test-Fixture Category Bypass Disclosure:</strong>{" "}
                    {lastSaveReport.outcomeReceipt.categoryBypassDisclosure.note}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLastSaveReport(null)}
                style={{
                  backgroundColor: "#ffffff",
                  color: "#0f172a",
                  border: "1px solid #475569",
                  borderRadius: "6px",
                  padding: "6px 12px",
                  cursor: "pointer",
                  fontSize: "14px",
                  fontWeight: 600
                }}
              >
                Close
              </button>
            </div>
            <details style={{ marginTop: "10px", fontSize: "14px", color: "#334155" }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                Preflight &amp; Receipt Technical Details
              </summary>
              <div style={{ marginTop: "6px" }}>
                <div>
                  <strong>Product GID:</strong> <code>{lastSaveReport.productId}</code> |
                  <strong> Execution Mode:</strong>{" "}
                  <code>{lastSaveReport.executionMode || BENCH_V2_EXECUTION_MODES.EXECUTE_WRITE}</code>{" "}
                  | <strong>Clone Test Mode:</strong> {String(Boolean(lastSaveReport.isTestContextActive))} |
                  <strong> Writes Executed:</strong> {String(Boolean(lastSaveReport.writesExecuted))}
                </div>
                <div>
                  <strong>Preflight Validated:</strong>{" "}
                  {Array.isArray(lastSaveReport.preflightValidatedDestinations) &&
                  lastSaveReport.preflightValidatedDestinations.length > 0
                    ? lastSaveReport.preflightValidatedDestinations.join(", ")
                    : "None"}{" "}
                  | <strong>Unchanged:</strong>{" "}
                  {Array.isArray(lastSaveReport.unchanged) && lastSaveReport.unchanged.length > 0
                    ? lastSaveReport.unchanged.join(", ")
                    : "None"}
                </div>
                {lastSaveReport.telemetryReceiptMeta?.reportId && (
                  <div>
                    <strong>Telemetry Receipt ID:</strong>{" "}
                    <code>{lastSaveReport.telemetryReceiptMeta.reportId}</code>
                  </div>
                )}
                <div style={{ marginTop: "4px" }}>
                  <strong>Cancellation Bounds:</strong>{" "}
                  {lastSaveReport.cancellationBounds?.summary || currentCancellationBounds.summary}
                </div>
              </div>
            </details>
          </div>
        )}

        {/* REMAINING RECEIPT / BYPASS DISCLOSURE SUPPLEMENT FOR REAL SAVES OR BLOCKED RUNS */}
        {!isCleanNonErrorSaveOrPreflightOutcome &&
          activeSaveReportForCurrentProduct &&
          (activeSaveReportForCurrentProduct.outcomeReceipt?.categoryBypassDisclosure?.active ||
            activeSaveReportForCurrentProduct.telemetryReceiptMeta?.reportId ||
            activeSaveReportForCurrentProduct.isTestContextActive) && (
            <div
              role="region"
              aria-label="Execution Receipt & Clone Test Disclosures"
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #94a3b8",
                borderRadius: "8px",
                padding: "12px 16px",
                marginBottom: "16px",
                fontSize: "14px",
                color: "#1e293b"
              }}
            >
              <div>
                <strong>Receipt Classification:</strong>{" "}
                <code>
                  {activeSaveReportForCurrentProduct.outcomeReceipt?.outcomeClass ||
                    activeSaveReportForCurrentProduct.overallOutcome}
                </code>{" "}
                | <strong>Clone Test Mode:</strong>{" "}
                {activeSaveReportForCurrentProduct.isTestContextActive ? "ON" : "OFF"}
                {activeSaveReportForCurrentProduct.telemetryReceiptMeta?.reportId && (
                  <>
                    {" "}
                    | <strong>Sidekick Receipt ID:</strong>{" "}
                    <code>{activeSaveReportForCurrentProduct.telemetryReceiptMeta.reportId}</code>
                  </>
                )}
              </div>
              {activeSaveReportForCurrentProduct.outcomeReceipt?.categoryBypassDisclosure
                ?.active && (
                <div style={{ marginTop: "4px", color: "#92400e", fontWeight: 600 }}>
                  {activeSaveReportForCurrentProduct.outcomeReceipt.categoryBypassDisclosure.note}
                </div>
              )}
            </div>
          )}

        {/* DIRTY-DRAFT RECONCILIATION NOTICE BANNER */}
        {currentReconciliationNotice && (
          <div
            role="status"
            style={{
              backgroundColor: "#fffbeb",
              border: "2px solid #b45309",
              color: "#78350f",
              borderRadius: "10px",
              padding: "14px 18px",
              marginBottom: "20px",
              fontSize: "15px"
            }}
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
                <strong>
                  Baseline Reconciled Safely (Preserved {currentReconciliationNotice.preservedDraftCount} Local Draft
                  {currentReconciliationNotice.preservedDraftCount === 1 ? "" : "s"})
                </strong>
                <div style={{ marginTop: "4px", color: "#0f172a", fontSize: "14px" }}>
                  {currentReconciliationNotice.externallyChangedDestinations.length > 0 && (
                    <div>
                      &bull; <strong>Changed on Shopify:</strong>{" "}
                      {currentReconciliationNotice.externallyChangedDestinations.join(", ")}
                    </div>
                  )}
                  {currentReconciliationNotice.invalidatedApprovalDestinations.length > 0 && (
                    <div>
                      &bull; <strong>Drifted Approvals Retired for Re-Review (Draft Text Kept):</strong>{" "}
                      {currentReconciliationNotice.invalidatedApprovalDestinations.join(", ")}
                    </div>
                  )}
                  {currentReconciliationNotice.invalidatedKeepOriginalDestinations.length > 0 && (
                    <div>
                      &bull; <strong>Drifted Keep-Original Decisions Cleared:</strong>{" "}
                      {currentReconciliationNotice.invalidatedKeepOriginalDestinations.join(", ")}
                    </div>
                  )}
                  {currentReconciliationNotice.draftsNowMatchingSavedDestinations.length > 0 && (
                    <div>
                      &bull; <strong>Local Drafts Now Matching Saved Value:</strong>{" "}
                      {currentReconciliationNotice.draftsNowMatchingSavedDestinations.join(", ")}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={onDismissReconciliationNotice}
                style={{
                  backgroundColor: "#ffffff",
                  color: "#0f172a",
                  border: "1px solid #475569",
                  borderRadius: "6px",
                  padding: "4px 10px",
                  cursor: "pointer",
                  fontSize: "13px",
                  fontWeight: 600
                }}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* STEP 5 OPERATOR CONTROLS: CLONE TEST FENCE, NO-WRITE PREFLIGHT, CANCELLATION & ON-DEMAND FRESHNESS */}
        <section
          aria-label="Clone Test Fence, No-Write Preflight, and Freshness Controls"
          style={{
            backgroundColor: isCloneTestModeEnabled ? "#fffbeb" : "#ffffff",
            border: isCloneTestModeEnabled ? "2px solid #d97706" : "1px solid #cbd5e1",
            borderRadius: "10px",
            padding: "14px 18px",
            marginBottom: "20px"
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
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px" }}>
              <label
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "8px",
                  fontWeight: 700,
                  fontSize: "15px",
                  color: "#0f172a",
                  cursor: isWriterBusy ? "not-allowed" : "pointer"
                }}
              >
                <input
                  type="checkbox"
                  checked={isCloneTestModeEnabled}
                  disabled={isWriterBusy}
                  onChange={(e) => onToggleCloneTestMode(e.target.checked)}
                  style={{ width: "18px", height: "18px" }}
                />
                <span>
                  Clone Test Mode ({
                    isCloneTestModeEnabled
                      ? "ACTIVE — Locked to Stage Test Clone 15455045550331 (Draft Only)"
                      : "OFF — Normal Catalog Mode"
                  })
                </span>
              </label>

              {isCloneTestModeEnabled && (
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontWeight: 600,
                    fontSize: "14px",
                    color: "#0f172a",
                    cursor:
                      isWriterBusy ||
                      activeProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
                        ? "not-allowed"
                        : "pointer"
                  }}
                >
                  <input
                    type="checkbox"
                    checked={
                      activeProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID &&
                      allowClonePolicyHeldFieldsFlag === true
                    }
                    disabled={
                      isWriterBusy ||
                      activeProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
                    }
                    onChange={(e) =>
                      onToggleAllowClonePolicyHeldFields(e.target.checked)
                    }
                  />
                  <span>
                    Allow 10 Clone Policy-Held Fields (15455045550331 only)
                  </span>
                </label>
              )}

              {!isActiveProductAuthorizedTestClone && (
                <button
                  type="button"
                  onClick={() => handleSelectProductGid(BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID)}
                  disabled={isAnyWorkspaceOperationOrImportBusy}
                  style={{
                    padding: "6px 12px",
                    fontSize: "13px",
                    fontWeight: 700,
                    borderRadius: "6px",
                    border: "1px solid #334155",
                    backgroundColor: isAnyWorkspaceOperationOrImportBusy
                      ? "#cbd5e1"
                      : "#f8fafc",
                    color: "#0f172a",
                    cursor: isAnyWorkspaceOperationOrImportBusy
                      ? "not-allowed"
                      : "pointer"
                  }}
                >
                  Load Stage Test Clone (15455045550331)
                </button>
              )}
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px", alignItems: "center" }}>
              <button
                type="button"
                onClick={() => handleExplicitNoWritePreflightApprovedChanges()}
                disabled={
                  isAnyWorkspaceOperationOrImportBusy ||
                  validApprovedRowsCount === 0
                }
                style={{
                  padding: "8px 14px",
                  fontSize: "14px",
                  fontWeight: 700,
                  borderRadius: "8px",
                  border: "2px solid #1d4ed8",
                  backgroundColor:
                    isAnyWorkspaceOperationOrImportBusy || validApprovedRowsCount === 0
                      ? "#cbd5e1"
                      : "#eff6ff",
                  color:
                    isAnyWorkspaceOperationOrImportBusy || validApprovedRowsCount === 0
                      ? "#475569"
                      : "#1e3a8a",
                  cursor:
                    isAnyWorkspaceOperationOrImportBusy || validApprovedRowsCount === 0
                      ? "not-allowed"
                      : "pointer"
                }}
              >
                {`Run No-Write Preflight (${validApprovedRowsCount})`}
              </button>

              <button
                type="button"
                onClick={handleCheckProductFreshness}
                disabled={
                  isFreshnessProbeBusy ||
                  isWriterBusy ||
                  isBaselineReloading ||
                  isForegroundProductSwitchLoading ||
                  !currentBaseline ||
                  currentBaseline.productId !== activeProductId
                }
                style={{
                  padding: "8px 14px",
                  fontSize: "14px",
                  fontWeight: 700,
                  borderRadius: "8px",
                  border: "2px solid #0f766e",
                  backgroundColor:
                    isFreshnessProbeBusy ||
                    isWriterBusy ||
                    isBaselineReloading ||
                    !currentBaseline
                      ? "#cbd5e1"
                      : "#f0fdfa",
                  color: "#0f172a",
                  cursor:
                    isFreshnessProbeBusy ||
                    isWriterBusy ||
                    isBaselineReloading ||
                    !currentBaseline
                      ? "not-allowed"
                      : "pointer"
                }}
              >
                {isFreshnessProbeBusy ? "Checking Freshness…" : "Check Shopify Freshness"}
              </button>

              {isWriterBusy && (
                <button
                  type="button"
                  onClick={() => inspectSaveCancellationBounds({ showBannerIfInFlight: true })}
                  style={{
                    padding: "8px 12px",
                    fontSize: "13px",
                    fontWeight: 700,
                    borderRadius: "8px",
                    border: "2px solid #b45309",
                    backgroundColor: "#fffbeb",
                    color: "#78350f",
                    cursor: "pointer"
                  }}
                >
                  In-Flight Save Cannot Be Rolled Back (Why?)
                </button>
              )}
            </div>
          </div>

          {/* Active Clone Test Fence Warnings & Scoped Options */}
          {isCloneTestModeEnabled && (
            <div
              style={{
                marginTop: "12px",
                paddingTop: "10px",
                borderTop: "1px solid #fcd34d",
                fontSize: "13px",
                color: "#78350f",
                display: "flex",
                flexDirection: "column",
                gap: "8px"
              }}
            >
              {!isActiveProductAuthorizedTestClone && (
                <div
                  style={{
                    padding: "8px 10px",
                    borderRadius: "6px",
                    backgroundColor: "#fef2f2",
                    border: "1px solid #b91c1c",
                    color: "#7f1d1d",
                    fontWeight: 700
                  }}
                >
                  {activeProductId === BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID
                    ? `Active product is the protected original Canyon Red sale listing (${BENCH_V2_CANYON_RED_SOURCE_PRODUCT_GID}). Clone Test Fence will fail closed and block any preflight/save here.`
                    : `Active product (${activeProductId}) is outside the Clone Test allowlist (${BENCH_V2_STAGE_TEST_CLONE_PRODUCT_GID}). Clone Test Fence will fail closed until you load the Stage Test clone or turn Clone Test Mode OFF.`}
                </div>
              )}

              {(!cloneTestAllowedDestinationsValidation.valid ||
                !parsedActiveCloneTestContext.contextValid) && (
                <div
                  role="alert"
                  style={{
                    padding: "8px 10px",
                    borderRadius: "6px",
                    backgroundColor: "#fef2f2",
                    border: "1px solid #b91c1c",
                    color: "#7f1d1d",
                    fontWeight: 700
                  }}
                >
                  {cloneTestAllowedDestinationsValidation.errorMessage ||
                    `Invalid Clone Test configuration: ${parsedActiveCloneTestContext.errorMessage}`}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  alignItems: "center"
                }}
              >
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <input
                    type="checkbox"
                    checked={allowCloneTestTitleUpdate}
                    disabled={isWriterBusy}
                    onChange={(e) => setAllowCloneTestTitleUpdate(e.target.checked)}
                  />
                  <span>
                    Allow <code>native_title</code> test edit (must keep{" "}
                    <code>TEST</code>, <code>Not for Sale</code>, and <code>[Stage Test]</code>)
                  </span>
                </label>

                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px" }}>
                  <span>Optional Job ID:</span>
                  <input
                    type="text"
                    value={cloneTestJobIdInput}
                    disabled={isWriterBusy}
                    onChange={(e) => setCloneTestJobIdInput(e.target.value)}
                    placeholder="e.g. step5-clone-check"
                    style={{
                      padding: "4px 8px",
                      borderRadius: "6px",
                      border: "1px solid #94a3b8",
                      fontSize: "13px",
                      width: "170px"
                    }}
                  />
                </label>

                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", flex: "1 1 280px" }}>
                  <span>Optional Allowed Destinations (comma-separated):</span>
                  <input
                    type="text"
                    value={cloneTestAllowedDestinationsInput}
                    disabled={isWriterBusy}
                    onChange={(e) => setCloneTestAllowedDestinationsInput(e.target.value)}
                    placeholder="All Batch 1 writable clone fields when blank"
                    style={{
                      padding: "4px 8px",
                      borderRadius: "6px",
                      border: "1px solid #94a3b8",
                      fontSize: "13px",
                      flex: "1 1 200px"
                    }}
                  />
                </label>
              </div>
            </div>
          )}

          {/* Fixture-Only Non-Specimen Fields Disclosure on Stage Test Clone */}
          {isActiveProductAuthorizedTestClone && presentCloneFixtureRemnants.length > 0 && (
            <div
              style={{
                marginTop: "10px",
                padding: "8px 12px",
                borderRadius: "6px",
                backgroundColor: "#f8fafc",
                border: "1px solid #94a3b8",
                fontSize: "13px",
                color: "#334155"
              }}
            >
              <strong>Stage Test Clone Non-Specimen Fixture Remnants ({presentCloneFixtureRemnants.length}):</strong>{" "}
              <code>{presentCloneFixtureRemnants.join(", ")}</code> — preserved pending explicit owner deletion approval; do not treat fixture-only measurements as Canyon Red specimen facts.
            </div>
          )}

          {/* On-Demand Freshness Probe Status & Truthful Cancellation Summary */}
          <div
            style={{
              marginTop: "10px",
              paddingTop: "8px",
              borderTop: "1px solid #e2e8f0",
              fontSize: "13px",
              color: "#475569",
              display: "flex",
              flexDirection: "column",
              gap: "6px"
            }}
          >
            <div>
              <strong>Baseline Revision Token:</strong>{" "}
              <code>{currentBaseline?.baselineRevisionToken || "Pending full baseline reload"}</code>{" "}
              | <strong>Product Status:</strong>{" "}
              <code>{currentBaseline?.productStatus || currentBaseline?.nativeTargets?.status || "Unknown"}</code>{" "}
              | <strong>Freshness Scope:</strong> Manual on-demand probe (not automatic background external-save sync).
            </div>
            {currentFreshnessStatus && (
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "8px",
                  padding: "6px 10px",
                  borderRadius: "6px",
                  backgroundColor:
                    currentFreshnessStatus.state === "drift_detected"
                      ? "#fef2f2"
                      : currentFreshnessStatus.state === "up_to_date" ||
                          currentFreshnessStatus.state === "fresh_reconciled"
                        ? "#f0fdf4"
                        : "#f8fafc",
                  border:
                    currentFreshnessStatus.state === "drift_detected"
                      ? "1px solid #fca5a5"
                      : "1px solid #cbd5e1",
                  color:
                    currentFreshnessStatus.state === "drift_detected"
                      ? "#991b1b"
                      : "#1e293b"
                }}
              >
                <span>
                  <strong>Freshness Check:</strong> {currentFreshnessStatus.summary}
                  {currentFreshnessStatus.probedAt ? ` (${currentFreshnessStatus.probedAt})` : ""}
                </span>
                {(currentFreshnessStatus.state === "drift_detected" ||
                  currentFreshnessStatus.state === "reference_token_missing") && (
                  <button
                    type="button"
                    onClick={handleReloadProduct}
                    disabled={isAnyWorkspaceOperationOrImportBusy}
                    style={{
                      padding: "5px 10px",
                      fontSize: "12px",
                      fontWeight: 700,
                      borderRadius: "6px",
                      border: "1px solid #0f172a",
                      backgroundColor: "#0f172a",
                      color: "#ffffff",
                      cursor: isAnyWorkspaceOperationOrImportBusy
                        ? "not-allowed"
                        : "pointer"
                    }}
                  >
                    Reload &amp; Reconcile Baseline (Keep Drafts)
                  </button>
                )}
              </div>
            )}
            <div>
              <strong>Cancellation Bounds ({currentCancellationBounds.stage}):</strong>{" "}
              {currentCancellationBounds.summary}
            </div>
          </div>
        </section>

        <BenchV2ChannelFlowInspectorSection
          activeProductId={activeProductId}
          activeProductHeadline={activeProductHeadline}
          currentBaseline={currentBaseline}
          baselineRevisionKey={currentFlowBaselineRevisionKey}
          serverChannelFlowTelemetryMeta={serverChannelFlowTelemetryMeta}
          isCurrentRefChoicesBoundAndFresh={isCurrentRefChoicesBoundAndFresh}
          canRetryRefChoicesForCurrentProduct={canRetryRefChoicesForCurrentProduct}
          isRefChoicesBusy={isRefChoicesBusy}
          isAnyOperationBusy={isAnyWorkspaceOperationOrImportBusy}
          isSwitchingSelectedProduct={isForegroundProductSwitchLoading}
          currentProposedMap={currentProposedMap}
          currentApprovalsMap={currentApprovalsMap}
          currentAiScanReport={currentAiScanReport}
          onLoadReferenceChoices={handleLoadStandardizedReferenceChoices}
          onStageVerifiedReferenceRemedy={handleStageVerifiedFlowReferenceRemedy}
        />

        <BenchV2DrawersView
          activeFilter={activeFilter}
          setActiveFilter={setActiveFilter}
          totalVisibleFilteredRowCount={totalVisibleFilteredRowCount}
          activeProductId={activeProductId}
          activeProductTitle={activeProductTitle}
          benchSessionId={benchSessionId}
          telemetrySyncStatus={telemetrySyncStatus}
          validApprovedRowsCount={validApprovedRowsCount}
          keepOriginalRowsCount={keepOriginalRowsCount}
          visibleDrawerGroups={visibleDrawerGroups}
          openDrawersById={openDrawersById}
          canRetryRefChoicesForCurrentProduct={canRetryRefChoicesForCurrentProduct}
          isAnyOperationBusy={isAnyWorkspaceOperationOrImportBusy}
          isMutatingOrSwitchingBusy={isMutatingOrSwitchingBusy}
          currentBaseline={currentBaseline}
          isRefChoicesBusy={isRefChoicesBusy}
          isCurrentRefChoicesBoundAndFresh={isCurrentRefChoicesBoundAndFresh}
          currentRefChoicesRecord={currentRefChoicesRecord}
          handleToggleDrawer={handleToggleDrawer}
          handleLoadStandardizedReferenceChoices={handleLoadStandardizedReferenceChoices}
          handleFieldEditorFocus={handleFieldEditorFocus}
          handleFieldEditorBlur={handleFieldEditorBlur}
          handleSelectPresetOption={handleSelectPresetOption}
          handleRemoveReferenceChoiceGid={handleRemoveReferenceChoiceGid}
          handleManualProposalChange={handleManualProposalChange}
          handleClearDraftProposal={handleClearDraftProposal}
          handleAcceptAiAlternative={handleAcceptAiAlternative}
          handleDismissAiAlternative={handleDismissAiAlternative}
          handleToggleApproval={handleToggleApproval}
          handleToggleKeepOriginal={handleToggleKeepOriginal}
          policyContext={effectiveClonePolicyContext}
          allowClonePolicyHeldFields={
            effectiveAllowClonePolicyHeldFields ? true : undefined
          }
          showHardwareFields={showHardwareFields}
          overallNeedsReviewCount={overallNeedsReviewCount}
          hardwareNeedsReviewCount={hardwareNeedsReviewCount}
          hiddenHardwareRowCount={hiddenHardwareRowCount}
          unresolvedApplicabilityRowsCount={unresolvedApplicabilityCount}
        />
      </div>
    </div>
  );
}