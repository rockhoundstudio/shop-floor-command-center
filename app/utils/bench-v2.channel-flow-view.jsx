// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 CHANNEL & CATEGORY FLOW INSPECTOR VIEW
// File: app/utils/bench-v2.channel-flow-view.jsx
//
// Pure stateless controlled display component and formatting helpers for the
// Bench V2 Collapsible Channel & Category Flow Inspector.
// - Zero React hooks/effects, zero network/storage calls, zero dynamic eval,
//   zero automatic staging/approvals/writes, and zero route back-imports.
// - Displays truthful non-additive denominator and partition counters from
//   dynamic `flowEvaluation.summaryCounts`, clearly marks overlapping verified
//   reference remedy candidates, and distinguishes approved-unsaved drawer
//   drafts from saved Shopify facts.
// ==========================================================================

import React from "react";
import {
  BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE
} from "./bench-v2.contract.jsx";
import {
  CHANNEL_FLOW_CONSUMERS,
  CHANNEL_FLOW_EPISTEMIC_STAGES,
  CHANNEL_FLOW_SOURCE_STATES,
  INITIAL_CHANNEL_MAPPING_SNAPSHOT_REGISTRY
} from "./meta-injector.constants.jsx";
import {
  getProposalValueString
} from "./bench-v2.json-draft-importer.jsx";

export function formatFlowValuePreview(fact) {
  if (!fact.readComplete) {
    return "UNKNOWN (Unread / Incomplete)";
  }
  if (fact.namespace === "shopify") {
    if (fact.referenceParseError) {
      return `Parse Error (${fact.referenceParseError})`;
    }
    if (Array.isArray(fact.savedReferenceGids) && fact.savedReferenceGids.length > 0) {
      return `${fact.savedReferenceGids.length} saved Metaobject GID(s): ${fact.savedReferenceGids.join(", ")}`;
    }
    return "Unassigned ([])";
  }
  if (fact.rawValue === null || fact.rawValue === undefined || fact.rawValue === "") {
    return "Blank / Absent";
  }
  const str = String(fact.rawValue);
  if (fact.destinationKey === "native_description") {
    return `HTML (${str.length} chars)`;
  }
  return str.length > 140 ? `${str.slice(0, 140)}… (${str.length} chars)` : str;
}

export function getSourceStatePillStyle(sourceState) {
  switch (sourceState) {
    case CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT:
      return { bg: "#dcfce7", fg: "#166534", border: "#86efac", label: "SAVED AT SOURCE" };
    case CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION:
      return { bg: "#fef9c3", fg: "#854d0e", border: "#fde047", label: "SAVED (QUALIFIED / PRESERVED)" };
    case CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED:
      return { bg: "#dbeafe", fg: "#1e40af", border: "#93c5fd", label: "SAVED REFS RETAINED" };
    case CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA:
      return { bg: "#f1f5f9", fg: "#334155", border: "#cbd5e1", label: "EXPLICIT NONE / N/A" };
    case CHANNEL_FLOW_SOURCE_STATES.DOCUMENTED_HOLD_OR_PARKED:
      return { bg: "#f3e8ff", fg: "#6b21a8", border: "#d8b4fe", label: "DOCUMENTED HOLD" };
    case CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED:
      return { bg: "#f8fafc", fg: "#475569", border: "#e2e8f0", label: "CONFIRMED INAPPLICABLE" };
    case CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY:
      return { bg: "#fff7ed", fg: "#9a3412", border: "#fed7aa", label: "BLANK (APPLICABILITY UNKNOWN)" };
    case CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE:
      return { bg: "#fee2e2", fg: "#991b1b", border: "#fca5a5", label: "MISSING APPLICABLE FACT" };
    case CHANNEL_FLOW_SOURCE_STATES.UNREAD_OR_INCOMPLETE:
    default:
      return { bg: "#e2e8f0", fg: "#1e293b", border: "#94a3b8", label: "UNKNOWN (UNREAD)" };
  }
}

export function getEpistemicStagePillStyle(stage) {
  if (stage === CHANNEL_FLOW_EPISTEMIC_STAGES.PRESENT_IN_MAPPED_SOURCE) {
    return { bg: "#dcfce7", fg: "#166534", border: "#86efac" };
  }
  if (stage === CHANNEL_FLOW_EPISTEMIC_STAGES.SIMULATED_SOURCE_OUTPUT) {
    return { bg: "#e0f2fe", fg: "#075985", border: "#7dd3fc" };
  }
  if (stage === CHANNEL_FLOW_EPISTEMIC_STAGES.SAVED_AT_SOURCE) {
    return { bg: "#f1f5f9", fg: "#334155", border: "#cbd5e1" };
  }
  return { bg: "#fef3c7", fg: "#92400e", border: "#fcd34d" };
}

export function computeChannelFlowOtherStatusCount(summaryCounts) {
  if (!summaryCounts || typeof summaryCounts !== "object") {
    return 0;
  }
  return (
    (summaryCounts.documentedHoldCount || 0) +
    (summaryCounts.absentConfirmedInapplicableCount || 0) +
    (summaryCounts.absentUnknownApplicabilityCount || 0) +
    (summaryCounts.unreadOrIncompleteCount || 0)
  );
}

const PILL_BASE_STYLE = Object.freeze({
  display: "inline-block",
  padding: "2px 8px",
  borderRadius: "999px",
  fontSize: "12px",
  fontWeight: 600,
  lineHeight: 1.4
});

export function BenchV2ChannelFlowInspectorView({
  activeProductId,
  activeProductHeadline,
  currentBaseline,
  serverChannelFlowTelemetryMeta = null,
  flowEvaluation = null,
  isCurrentRefChoicesBoundAndFresh,
  canRetryRefChoicesForCurrentProduct,
  isRefChoicesBusy,
  isAnyOperationBusy,
  isSwitchingSelectedProduct,
  currentProposedMap,
  currentApprovalsMap,
  isInspectorOpen,
  dryRunExpressionInput,
  snapshotJsonInput,
  snapshotFeedback,
  remedyActionNotice,
  sessionFlowPublishState,
  hasUnpublishedSessionInspectorChanges,
  openFactGroups,
  showFullConsumerMatrix,
  onToggleInspectorOpen,
  onLoadReferenceChoices,
  onPublishSessionFlowReport,
  onDryRunExpressionChange,
  onSnapshotJsonInputChange,
  onApplySnapshotJson,
  onResetSnapshots,
  onClickStageRemedy,
  onToggleFactGroup,
  onToggleShowFullConsumerMatrix
}) {
  const summaryCounts = flowEvaluation?.summaryCounts || null;
  const otherStatusCount = computeChannelFlowOtherStatusCount(summaryCounts);
  const cohort = flowEvaluation?.cohort || null;
  const completeness = flowEvaluation?.completenessFlags || null;
  const dryRunSim = flowEvaluation?.customSimulations?.operator_dry_run || null;
  const safeSessionFlowPublishState =
    sessionFlowPublishState && typeof sessionFlowPublishState === "object"
      ? sessionFlowPublishState
      : { status: "idle", productId: null, message: null };
  const safeOpenFactGroups =
    openFactGroups && typeof openFactGroups === "object" ? openFactGroups : {};

  return (
    <section
      aria-label="Channel and Category Flow Inspector"
      style={{
        backgroundColor: "#ffffff",
        border: "1px solid #cbd5e1",
        borderRadius: "10px",
        marginBottom: "20px",
        boxShadow: "0 1px 2px rgba(15, 23, 42, 0.05)"
      }}
    >
      {/* Collapsible Header Bar */}
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
          padding: "14px 18px",
          backgroundColor: isInspectorOpen ? "#f8fafc" : "#ffffff",
          borderBottom: isInspectorOpen ? "1px solid #e2e8f0" : "none",
          borderRadius: isInspectorOpen ? "10px 10px 0 0" : "10px"
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "4px", minWidth: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
            <span
              style={{
                ...PILL_BASE_STYLE,
                backgroundColor: "#0f766e",
                color: "#ffffff",
                border: "1px solid #0f766e"
              }}
            >
              Stone Art Channel Flow
            </span>
            <strong style={{ fontSize: "16px", color: "#0f172a" }}>
              Category, Constraint &amp; Multi-Consumer Flow Inspector
            </strong>
            {cohort && (
              <span
                style={{
                  ...PILL_BASE_STYLE,
                  backgroundColor:
                    cohort.cohortId === "gemstones_finished_stone_artwork"
                      ? "#dcfce7"
                      : cohort.isEvidenceComplete
                        ? "#e0f2fe"
                        : "#fef3c7",
                  color:
                    cohort.cohortId === "gemstones_finished_stone_artwork"
                      ? "#166534"
                      : cohort.isEvidenceComplete
                        ? "#075985"
                        : "#92400e",
                  border: "1px solid #cbd5e1"
                }}
              >
                {`Cohort: ${cohort.cohortId}`}
              </span>
            )}
          </div>
          <div style={{ fontSize: "13px", color: "#475569" }}>
            Traces saved Geology + Wearable/Hardware facts across live PRODUCT/VARIANT constraints, description prose, and 8 separate consumers without category flips, auto-writes, or assumed external receipt.
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px" }}>
          {summaryCounts && (
            <>
              <span
                style={{
                  ...PILL_BASE_STYLE,
                  backgroundColor: "#f1f5f9",
                  color: "#0f172a",
                  border: "1px solid #94a3b8"
                }}
              >
                {`Facts Checked: ${summaryCounts.totalFactsInspected}`}
              </span>
              <span
                style={{
                  ...PILL_BASE_STYLE,
                  backgroundColor: "#dcfce7",
                  color: "#166534",
                  border: "1px solid #86efac"
                }}
              >
                {`Saved / Qualified: ${summaryCounts.savedOrQualifiedCount}`}
              </span>
              {summaryCounts.genuinelyMissingApplicableCount > 0 && (
                <span
                  style={{
                    ...PILL_BASE_STYLE,
                    backgroundColor: "#fee2e2",
                    color: "#991b1b",
                    border: "1px solid #fca5a5"
                  }}
                >
                  {`Missing Applicable: ${summaryCounts.genuinelyMissingApplicableCount}`}
                </span>
              )}
              {otherStatusCount > 0 && (
                <span
                  style={{
                    ...PILL_BASE_STYLE,
                    backgroundColor:
                      summaryCounts.unreadOrIncompleteCount > 0 ? "#fef3c7" : "#f8fafc",
                    color:
                      summaryCounts.unreadOrIncompleteCount > 0 ? "#92400e" : "#334155",
                    border:
                      summaryCounts.unreadOrIncompleteCount > 0
                        ? "1px solid #fcd34d"
                        : "1px solid #cbd5e1"
                  }}
                >
                  {summaryCounts.unreadOrIncompleteCount > 0
                    ? `Other Status (Holds / N/A / Unread: ${summaryCounts.unreadOrIncompleteCount}): ${otherStatusCount}`
                    : `Other Status (Holds / N/A / Unconfirmed Blank): ${otherStatusCount}`}
                </span>
              )}
              {summaryCounts.inertRemedyCandidateCount > 0 && (
                <span
                  style={{
                    ...PILL_BASE_STYLE,
                    backgroundColor: "#dbeafe",
                    color: "#1e40af",
                    border: "1px solid #93c5fd"
                  }}
                >
                  {`Verified Ref Remedy Candidates: ${summaryCounts.inertRemedyCandidateCount} (overlaps above)`}
                </span>
              )}
            </>
          )}

          <button
            type="button"
            onClick={onToggleInspectorOpen}
            aria-expanded={Boolean(isInspectorOpen)}
            style={{
              padding: "8px 14px",
              borderRadius: "6px",
              border: "1px solid #334155",
              backgroundColor: isInspectorOpen ? "#0f172a" : "#ffffff",
              color: isInspectorOpen ? "#ffffff" : "#0f172a",
              fontWeight: 600,
              fontSize: "13px",
              cursor: "pointer"
            }}
          >
            {isInspectorOpen ? "Hide Channel Flow Inspector" : "Inspect Channel & Category Flow"}
          </button>
        </div>
      </div>

      {/* Collapsible Body */}
      {isInspectorOpen && (
        <div style={{ padding: "18px", display: "flex", flexDirection: "column", gap: "16px" }}>
          {!flowEvaluation || isSwitchingSelectedProduct ? (
            <div
              style={{
                padding: "14px",
                borderRadius: "8px",
                backgroundColor: "#fef3c7",
                border: "1px solid #fcd34d",
                color: "#92400e",
                fontSize: "14px"
              }}
            >
              {isSwitchingSelectedProduct
                ? "Switching active product — holding flow evaluation until the new product baseline finishes loading."
                : `Baseline snapshot is not loaded for ${activeProductId}. Click "Reload Baseline" above to inspect live product, variant, and definition constraints.`}
            </div>
          ) : (
            <>
              {/* 1. Governing Cohort, Category & Baseline Completeness Summary */}
              <div
                style={{
                  padding: "14px",
                  borderRadius: "8px",
                  backgroundColor: "#f8fafc",
                  border: "1px solid #e2e8f0",
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px"
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                  <div>
                    <strong style={{ fontSize: "14px", color: "#0f172a" }}>
                      Active Product: {activeProductHeadline} (<code>{flowEvaluation.productId}</code>)
                    </strong>
                    <div style={{ fontSize: "13px", color: "#334155", marginTop: "2px" }}>
                      <strong>Shopify Taxonomy Category:</strong>{" "}
                      {flowEvaluation.productCategoryReadComplete
                        ? flowEvaluation.productCategory?.fullName
                          ? `${flowEvaluation.productCategory.fullName} (${flowEvaluation.productCategory.id || "no-id"})`
                          : "Unassigned"
                        : "UNKNOWN (Category Read Incomplete)"}
                    </div>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                    <span
                      style={{
                        ...PILL_BASE_STYLE,
                        backgroundColor: isCurrentRefChoicesBoundAndFresh ? "#dcfce7" : "#fef3c7",
                        color: isCurrentRefChoicesBoundAndFresh ? "#166534" : "#92400e",
                        border: "1px solid #cbd5e1"
                      }}
                    >
                      {isCurrentRefChoicesBoundAndFresh
                        ? "Reference Choices: Bound & Fresh"
                        : "Reference Choices: Not Loaded / Stale"}
                    </span>
                    <button
                      type="button"
                      onClick={onLoadReferenceChoices}
                      disabled={!canRetryRefChoicesForCurrentProduct || isAnyOperationBusy}
                      style={{
                        padding: "6px 12px",
                        borderRadius: "6px",
                        border: "1px solid #0284c7",
                        backgroundColor:
                          !canRetryRefChoicesForCurrentProduct || isAnyOperationBusy
                            ? "#e2e8f0"
                            : "#0284c7",
                        color:
                          !canRetryRefChoicesForCurrentProduct || isAnyOperationBusy
                            ? "#64748b"
                            : "#ffffff",
                        fontSize: "12px",
                        fontWeight: 600,
                        cursor:
                          !canRetryRefChoicesForCurrentProduct || isAnyOperationBusy
                            ? "not-allowed"
                            : "pointer"
                      }}
                    >
                      {isRefChoicesBusy
                        ? "Loading Reference Choices…"
                        : "Load / Refresh Reference Choices"}
                    </button>
                  </div>
                </div>

                <div style={{ fontSize: "13px", color: "#334155" }}>
                  <strong>Cohort Contract:</strong> {cohort.reason}
                </div>

                {/* Provenance-Separated Channel Flow Telemetry Publication Bar */}
                <div
                  style={{
                    padding: "10px 12px",
                    backgroundColor: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: "6px",
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "10px",
                    fontSize: "12px",
                    color: "#334155"
                  }}
                >
                  <div style={{ flex: "1 1 460px", minWidth: 0 }}>
                    <div>
                      <strong>Sidekick Channel Flow Cache (<code>{BENCH_V2_CHANNEL_FLOW_TELEMETRY_MODE}</code>, chunk view):</strong>{" "}
                      Server Baseline Report:{" "}
                      {serverChannelFlowTelemetryMeta?.published && serverChannelFlowTelemetryMeta?.productId === activeProductId ? (
                        <code>{serverChannelFlowTelemetryMeta.reportId}</code>
                      ) : (
                        <span>
                          {serverChannelFlowTelemetryMeta?.note || "Not published on this load"}
                        </span>
                      )}
                      {" | "}
                      <strong>Baseline Revision Token:</strong>{" "}
                      <code>{currentBaseline?.baselineRevisionToken || "Unverified / Pending Reload"}</code>
                    </div>
                    <div style={{ marginTop: "3px", color: "#475569" }}>
                      <strong>Provenance Boundary:</strong> Server loader auto-publishes{" "}
                      <code>SAVED_AT_SOURCE</code> baseline facts on load. Session-local mapping JSON overrides and dry-run{" "}
                      <code>SIMULATED_SOURCE_OUTPUT</code> edits publish when you apply snapshots or click{" "}
                      <strong>Publish Session Flow View</strong> (not auto-streamed per keystroke; external channel{" "}
                      <code>SENT/RECEIVED/APPROVED/DISPLAYED</code> remains <strong>UNKNOWN</strong>).
                    </div>
                    {safeSessionFlowPublishState.productId === activeProductId &&
                      safeSessionFlowPublishState.message && (
                        <div
                          style={{
                            marginTop: "4px",
                            fontWeight: 600,
                            color:
                              safeSessionFlowPublishState.status === "error"
                                ? "#991b1b"
                                : safeSessionFlowPublishState.status === "stored"
                                  ? "#166534"
                                  : "#1e3a8a"
                          }}
                        >
                          {safeSessionFlowPublishState.message}
                          {hasUnpublishedSessionInspectorChanges &&
                            safeSessionFlowPublishState.status === "stored" &&
                            " (Local dry-run/override text edited since last session publish.)"}
                        </div>
                      )}
                  </div>
                  <button
                    type="button"
                    onClick={onPublishSessionFlowReport}
                    disabled={
                      isAnyOperationBusy ||
                      safeSessionFlowPublishState.status === "publishing"
                    }
                    style={{
                      padding: "7px 12px",
                      borderRadius: "6px",
                      border: "1px solid #0f766e",
                      backgroundColor:
                        isAnyOperationBusy || safeSessionFlowPublishState.status === "publishing"
                          ? "#cbd5e1"
                          : "#0f766e",
                      color:
                        isAnyOperationBusy || safeSessionFlowPublishState.status === "publishing"
                          ? "#475569"
                          : "#ffffff",
                      fontWeight: 700,
                      fontSize: "12px",
                      cursor:
                        isAnyOperationBusy || safeSessionFlowPublishState.status === "publishing"
                          ? "not-allowed"
                          : "pointer"
                    }}
                  >
                    {safeSessionFlowPublishState.status === "publishing"
                      ? "Publishing Flow View…"
                      : "Publish Session Flow View to Sidekick"}
                  </button>
                </div>

                {/* Truthful Non-Additive Fact Partition & Overlapping Remedy Summary */}
                <div style={{ fontSize: "12px", color: "#334155" }}>
                  <strong>Saved Baseline Fact Partition ({summaryCounts.totalFactsInspected} Facts Checked — excludes unsaved Bench drafts):</strong>{" "}
                  {summaryCounts.savedOrQualifiedCount} Saved / Qualified +{" "}
                  {summaryCounts.genuinelyMissingApplicableCount} Missing Applicable +{" "}
                  {otherStatusCount} Other Status (holds, confirmed N/A, unconfirmed blanks, or unread).{" "}
                  {summaryCounts.inertRemedyCandidateCount > 0 && (
                    <span>
                      <strong>Verified Ref Remedy Candidates ({summaryCounts.inertRemedyCandidateCount}):</strong>{" "}
                      overlaps the counts above (optional unapproved match for an unassigned reference, not an extra error).
                    </span>
                  )}
                </div>

                {/* Compact Summary Counts Grid */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(185px, 1fr))",
                    gap: "8px",
                    fontSize: "12px"
                  }}
                >
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #cbd5e1", borderRadius: "6px" }}>
                    <strong>Facts Checked (Denominator):</strong> {summaryCounts.totalFactsInspected}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #86efac", borderRadius: "6px" }}>
                    <strong>Saved / Qualified / Retained:</strong> {summaryCounts.savedOrQualifiedCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #fca5a5", borderRadius: "6px" }}>
                    <strong>Missing Applicable:</strong> {summaryCounts.genuinelyMissingApplicableCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>Other Status Total (Holds / N/A / Blank):</strong> {otherStatusCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>&bull; Documented Holds / Retired ERA:</strong> {summaryCounts.documentedHoldCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>&bull; Confirmed Not Applicable:</strong> {summaryCounts.absentConfirmedInapplicableCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>&bull; Unconfirmed-Applicability Blanks:</strong> {summaryCounts.absentUnknownApplicabilityCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: "6px" }}>
                    <strong>&bull; Unread / Incomplete:</strong> {summaryCounts.unreadOrIncompleteCount}
                  </div>
                  <div style={{ padding: "8px 10px", backgroundColor: "#eff6ff", border: "1px solid #93c5fd", borderRadius: "6px" }}>
                    <strong>Verified Ref Remedy Candidates (Overlaps Above):</strong> {summaryCounts.inertRemedyCandidateCount}
                  </div>
                </div>

                {/* Expandable Read Completeness & Physical Wearable Signals */}
                <details style={{ fontSize: "12px", color: "#334155" }}>
                  <summary style={{ cursor: "pointer", fontWeight: 600 }}>
                    Baseline Read Completeness, Extra Native Fields &amp; Wearable Evidence Signals (Click to expand)
                  </summary>
                  <div
                    style={{
                      marginTop: "8px",
                      padding: "10px",
                      backgroundColor: "#ffffff",
                      border: "1px solid #e2e8f0",
                      borderRadius: "6px",
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                      gap: "6px 14px"
                    }}
                  >
                    <div>
                      <strong>Product Metafields Complete:</strong> {String(completeness.metafieldsReadComplete)}
                    </div>
                    <div>
                      <strong>PRODUCT Defs + Constraints Complete:</strong> {String(completeness.defsReadComplete)}
                    </div>
                    <div>
                      <strong>Single Variant Verified:</strong> {String(completeness.singleVariantVerified)}
                    </div>
                    <div>
                      <strong>Variant Metafields Complete:</strong> {String(completeness.variantMetafieldsReadComplete)}
                    </div>
                    <div>
                      <strong>VARIANT Defs Complete:</strong> {String(completeness.variantDefsReadComplete)}
                    </div>
                    <div>
                      <strong>product.handle:</strong>{" "}
                      {completeness.handleReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.handle || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>product.vendor:</strong>{" "}
                      {completeness.vendorReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.vendor || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>product.status:</strong>{" "}
                      {completeness.statusReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.status || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>variant.sku (selected variant):</strong>{" "}
                      {completeness.skuReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.sku || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>variant.barcode (selected variant):</strong>{" "}
                      {completeness.barcodeReadComplete
                        ? <code>{currentBaseline?.nativeTargets?.barcode || "(empty)"}</code>
                        : "UNKNOWN"}
                    </div>
                    <div>
                      <strong>Confirmed Chain/Cord Present:</strong>{" "}
                      {String(flowEvaluation.wearableContext.hasConfirmedChainOrCord)}
                    </div>
                    <div>
                      <strong>Confirmed Bail/Finding Present:</strong>{" "}
                      {String(flowEvaluation.wearableContext.hasConfirmedBailOrFinding)}
                    </div>
                    <div style={{ gridColumn: "1 / -1", color: "#475569", marginTop: "4px" }}>
                      <strong>Missing-Source Boundary:</strong> <code>product.url</code> (canonical domain + tracking parameters),{" "}
                      <code>variant.image</code> (variant-specific media binding), and multi-asset{" "}
                      <code>product.media</code> gallery payloads remain <strong>UNKNOWN</strong> locally even when{" "}
                      <code>handle</code>, <code>vendor</code>, <code>status</code>, <code>sku</code>, and{" "}
                      <code>barcode</code> are read.
                    </div>
                  </div>
                </details>
              </div>

              {/* 2. Supported Reviewable Reference Remedies (Inert until explicitly staged + approved in Drawer) */}
              <div
                style={{
                  padding: "14px",
                  borderRadius: "8px",
                  backgroundColor:
                    flowEvaluation.inertRemedyCandidates.length > 0 ? "#eff6ff" : "#f8fafc",
                  border:
                    flowEvaluation.inertRemedyCandidates.length > 0
                      ? "1px solid #93c5fd"
                      : "1px solid #e2e8f0"
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <strong style={{ fontSize: "14px", color: "#0f172a" }}>
                    Supported Verified Standardized Reference Remedies ({flowEvaluation.inertRemedyCandidates.length} — Overlaps Fact Counts Above, Not Extra Errors)
                  </strong>
                  {!isCurrentRefChoicesBoundAndFresh && (
                    <span style={{ fontSize: "12px", color: "#92400e", fontWeight: 600 }}>
                      Load Reference Choices above to unlock exact Metaobject entry verification for eligible{" "}
                      <code>shopify.*</code> companions.
                    </span>
                  )}
                </div>

                {remedyActionNotice && (
                  <div
                    role="status"
                    style={{
                      marginTop: "8px",
                      padding: "10px 12px",
                      borderRadius: "6px",
                      fontSize: "13px",
                      backgroundColor:
                        remedyActionNotice.tone === "error"
                          ? "#fee2e2"
                          : remedyActionNotice.tone === "warning"
                            ? "#fef3c7"
                            : "#dcfce7",
                      color:
                        remedyActionNotice.tone === "error"
                          ? "#991b1b"
                          : remedyActionNotice.tone === "warning"
                            ? "#92400e"
                            : "#166534",
                      border: "1px solid #cbd5e1"
                    }}
                  >
                    {remedyActionNotice.text}
                  </div>
                )}

                {flowEvaluation.inertRemedyCandidates.length === 0 ? (
                  <div style={{ fontSize: "13px", color: "#475569", marginTop: "6px" }}>
                    {isCurrentRefChoicesBoundAndFresh
                      ? "No unpopulated category-eligible standardized reference companions with exact verified source matches were detected on this product."
                      : "Once Reference Choices are loaded and fresh for this product, any category-eligible shopify.* companion backed by an exact saved source value will appear here as an optional unapproved draft."}
                  </div>
                ) : (
                  <div style={{ marginTop: "10px", display: "flex", flexDirection: "column", gap: "8px" }}>
                    {flowEvaluation.inertRemedyCandidates.map((rem) => {
                      const existingDraftVal = getProposalValueString(
                        currentProposedMap?.[rem.destinationKey]
                      );
                      const isAlreadyStagedExact =
                        existingDraftVal === rem.proposedSerializedGidList;
                      const isAlreadyApproved = Boolean(
                        isAlreadyStagedExact && currentApprovalsMap?.[rem.destinationKey]
                      );

                      return (
                        <div
                          key={`${rem.productId}::${rem.destinationKey}`}
                          style={{
                            padding: "10px 12px",
                            backgroundColor: "#ffffff",
                            border: "1px solid #bfdbfe",
                            borderRadius: "6px",
                            display: "flex",
                            flexWrap: "wrap",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: "10px",
                            fontSize: "13px"
                          }}
                        >
                          <div style={{ flex: "1 1 420px", minWidth: 0 }}>
                            <div>
                              <strong><code>{rem.destinationKey}</code></strong> &larr;{" "}
                              <code>{rem.sourceCompanionKey}</code> (&quot;{rem.sourceCompanionValue}&quot;)
                            </div>
                            <div style={{ color: "#334155", fontSize: "12px", marginTop: "2px" }}>
                              {rem.rationale}
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            {isAlreadyStagedExact ? (
                              <span
                                style={{
                                  ...PILL_BASE_STYLE,
                                  backgroundColor: isAlreadyApproved ? "#dcfce7" : "#fef9c3",
                                  color: isAlreadyApproved ? "#166534" : "#854d0e",
                                  border: "1px solid #cbd5e1"
                                }}
                              >
                                {isAlreadyApproved
                                  ? "Staged & Approved in Drawer (Unsaved — Click Save Approved Changes)"
                                  : "Staged in Drawer (Unapproved — Review Below)"}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => onClickStageRemedy(rem)}
                                disabled={isAnyOperationBusy || !isCurrentRefChoicesBoundAndFresh}
                                style={{
                                  padding: "6px 12px",
                                  borderRadius: "6px",
                                  border: "1px solid #1d4ed8",
                                  backgroundColor: "#1d4ed8",
                                  color: "#ffffff",
                                  fontSize: "12px",
                                  fontWeight: 600,
                                  cursor:
                                    isAnyOperationBusy || !isCurrentRefChoicesBoundAndFresh
                                      ? "not-allowed"
                                      : "pointer"
                                }}
                              >
                                Stage Unapproved Draft for Review
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* 3. Eight Separate Consumers: Snapshot Freshness, Scope & Simulated Source Outputs */}
              <details
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "8px",
                  padding: "12px 14px",
                  backgroundColor: "#ffffff"
                }}
              >
                <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: "14px", color: "#0f172a" }}>
                  Consumer Evidence Boundaries, Mapping Snapshots &amp; Local Source Simulation (8 Separate Consumers — Click to expand)
                </summary>

                <div style={{ marginTop: "12px", display: "flex", flexDirection: "column", gap: "14px" }}>
                  <div style={{ fontSize: "12px", color: "#475569" }}>
                    <strong>Epistemic Rule:</strong> Local evaluation only proves{" "}
                    <code>SAVED_AT_SOURCE</code>, <code>PRESENT_IN_MAPPED_SOURCE</code> (against a bounded snapshot), or{" "}
                    <code>SIMULATED_SOURCE_OUTPUT</code>. It <strong>never</strong> proves Shopify-native{" "}
                    <code>PREVIEWED_OUTGOING</code>, <code>SENT</code>, <code>RECEIVED</code>, <code>APPROVED</code>, or{" "}
                    <code>DISPLAYED</code>. Per-product channel overrides and embedded app sync remain{" "}
                    <strong>UNKNOWN</strong> unless explicitly recorded.
                  </div>

                  {/* 8 Consumers Summary Table */}
                  <div style={{ overflowX: "auto" }}>
                    <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                      <thead>
                        <tr style={{ backgroundColor: "#f1f5f9", borderBottom: "2px solid #cbd5e1", textAlign: "left" }}>
                          <th style={{ padding: "6px 8px" }}>Consumer</th>
                          <th style={{ padding: "6px 8px" }}>Mapping Snapshot Status</th>
                          <th style={{ padding: "6px 8px" }}>Inspected At</th>
                          <th style={{ padding: "6px 8px" }}>Per-Product Overrides</th>
                          <th style={{ padding: "6px 8px" }}>Embedded Sync</th>
                          <th style={{ padding: "6px 8px" }}>Downstream Receipt / Display</th>
                        </tr>
                      </thead>
                      <tbody>
                        {CHANNEL_FLOW_CONSUMERS.map((cons) => {
                          const snapRec =
                            flowEvaluation.mappingSnapshotsByConsumer[cons.consumerId] ||
                            INITIAL_CHANNEL_MAPPING_SNAPSHOT_REGISTRY[cons.consumerId];
                          return (
                            <tr key={cons.consumerId} style={{ borderBottom: "1px solid #e2e8f0", verticalAlign: "top" }}>
                              <td style={{ padding: "6px 8px", fontWeight: 600 }}>
                                <div>{cons.label}</div>
                                <code style={{ fontSize: "11px", color: "#64748b" }}>{cons.consumerId}</code>
                              </td>
                              <td style={{ padding: "6px 8px" }}>
                                <div><code>{snapRec.mappingStatus}</code></div>
                                <div style={{ color: "#475569", marginTop: "2px" }}>{snapRec.inspectionContextLabel}</div>
                              </td>
                              <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                {snapRec.inspectedAt || "Not recorded"}
                              </td>
                              <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                {snapRec.perProductOverridesStatus}
                              </td>
                              <td style={{ padding: "6px 8px", fontFamily: "monospace" }}>
                                {snapRec.embeddedChannelSyncStatus}
                              </td>
                              <td style={{ padding: "6px 8px" }}>
                                <span
                                  style={{
                                    ...PILL_BASE_STYLE,
                                    backgroundColor: "#fef3c7",
                                    color: "#92400e",
                                    border: "1px solid #fcd34d"
                                  }}
                                >
                                  UNKNOWN
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Meta Historical 8-Field Rule Simulation Breakdown on Current Product */}
                  {flowEvaluation.simulatedMappingOutputsByConsumer?.meta_facebook_instagram && (
                    <div
                      style={{
                        padding: "10px 12px",
                        borderRadius: "6px",
                        backgroundColor: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        fontSize: "12px"
                      }}
                    >
                      <strong>
                        Meta Bounded Historical 8-Field Native Mapping Editor — Local{" "}
                        <code>SIMULATED_SOURCE_OUTPUT</code> on {activeProductHeadline}:
                      </strong>
                      <div
                        style={{
                          marginTop: "8px",
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
                          gap: "8px"
                        }}
                      >
                        {Object.entries(
                          flowEvaluation.simulatedMappingOutputsByConsumer.meta_facebook_instagram
                            .ruleSimulations || {}
                        ).map(([channelField, sim]) => {
                          const stageStyle = getEpistemicStagePillStyle(sim.epistemicStage);
                          return (
                            <div
                              key={channelField}
                              style={{
                                padding: "8px",
                                backgroundColor: "#ffffff",
                                border: "1px solid #cbd5e1",
                                borderRadius: "6px"
                              }}
                            >
                              <div style={{ display: "flex", justifyContent: "space-between", gap: "6px" }}>
                                <strong><code>{channelField}</code></strong>
                                <span
                                  style={{
                                    ...PILL_BASE_STYLE,
                                    backgroundColor: stageStyle.bg,
                                    color: stageStyle.fg,
                                    border: `1px solid ${stageStyle.border}`,
                                    fontSize: "11px"
                                  }}
                                >
                                  {sim.epistemicStage}
                                </span>
                              </div>
                              <div style={{ color: "#475569", marginTop: "4px", wordBreak: "break-word" }}>
                                {sim.epistemicStage === CHANNEL_FLOW_EPISTEMIC_STAGES.SIMULATED_SOURCE_OUTPUT
                                  ? sim.simulatedText === ""
                                    ? "(Empty string at source — channel default fallback unverified)"
                                    : channelField === "description"
                                      ? `HTML string (${sim.simulatedText.length} chars)`
                                      : sim.simulatedText
                                  : sim.note}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Local Template Dry-Run Simulator (SIMULATED_SOURCE_OUTPUT ONLY) */}
                  <div
                    style={{
                      padding: "12px",
                      borderRadius: "6px",
                      backgroundColor: "#f0f9ff",
                      border: "1px solid #bae6fd",
                      display: "flex",
                      flexDirection: "column",
                      gap: "8px"
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "8px" }}>
                      <strong style={{ fontSize: "13px", color: "#0c4a6e" }}>
                        Channel Mapping Template Dry-Run Simulator (<code>SIMULATED_SOURCE_OUTPUT</code> Only — Zero Writes)
                      </strong>
                      <span style={{ fontSize: "12px", color: "#0369a1" }}>
                        Tests combined <code>{"{{ path }}"}</code> expressions against this product (flags dangling labels on loose stones vs. pendants).
                      </span>
                    </div>
                    <textarea
                      rows={2}
                      value={dryRunExpressionInput}
                      onChange={(e) => onDryRunExpressionChange(e.target.value)}
                      aria-label="Channel mapping dry-run expression"
                      style={{
                        width: "100%",
                        boxSizing: "border-box",
                        padding: "8px",
                        borderRadius: "6px",
                        border: "1px solid #94a3b8",
                        fontFamily: "monospace",
                        fontSize: "12px"
                      }}
                    />
                    {dryRunSim && (
                      <div
                        style={{
                          padding: "8px 10px",
                          backgroundColor: "#ffffff",
                          border: "1px solid #cbd5e1",
                          borderRadius: "6px",
                          fontSize: "12px"
                        }}
                      >
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
                          <strong>Result Stage:</strong>{" "}
                          <code>{dryRunSim.epistemicStage}</code> | <strong>Status:</strong>{" "}
                          <code>{dryRunSim.status}</code>
                          {dryRunSim.danglingLiteralRisk && (
                            <span
                              style={{
                                ...PILL_BASE_STYLE,
                                backgroundColor: "#fee2e2",
                                color: "#991b1b",
                                border: "1px solid #fca5a5"
                              }}
                            >
                              Dangling Literal Label Warning (Blank Source Field)
                            </span>
                          )}
                        </div>
                        <div style={{ marginTop: "4px", color: "#475569" }}>{dryRunSim.note}</div>
                        {dryRunSim.simulatedText !== null && (
                          <div
                            style={{
                              marginTop: "6px",
                              padding: "6px 8px",
                              backgroundColor: "#f8fafc",
                              border: "1px solid #e2e8f0",
                              borderRadius: "4px",
                              fontFamily: "monospace",
                              whiteSpace: "pre-wrap",
                              wordBreak: "break-word",
                              maxHeight: "120px",
                              overflowY: "auto"
                            }}
                          >
                            {dryRunSim.simulatedText.length > 600
                              ? `${dryRunSim.simulatedText.slice(0, 600)}… (${dryRunSim.simulatedText.length} chars)`
                              : dryRunSim.simulatedText}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Optional Validated Data-Only Mapping Snapshot JSON Importer */}
                  <details style={{ fontSize: "12px" }}>
                    <summary style={{ cursor: "pointer", fontWeight: 600, color: "#334155" }}>
                      Record / Update Inspected Channel Mapping Snapshot JSON (Session Data Only — Validated Schema)
                    </summary>
                    <div style={{ marginTop: "8px", display: "flex", flexDirection: "column", gap: "8px" }}>
                      <textarea
                        rows={3}
                        value={snapshotJsonInput}
                        onChange={(e) => onSnapshotJsonInputChange(e.target.value)}
                        placeholder='{"consumerId":"google_youtube","mappingStatus":"operator_inspected_snapshot","inspectedAt":"2026-12-03T14:00:00Z","perProductOverridesStatus":"unknown_not_inspected","embeddedChannelSyncStatus":"unknown_not_inspected","rules":{"title":"product.title","description":"product.description"}}'
                        aria-label="Validated ChannelMappingSnapshot JSON input"
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: "8px",
                          borderRadius: "6px",
                          border: "1px solid #cbd5e1",
                          fontFamily: "monospace",
                          fontSize: "12px"
                        }}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={onApplySnapshotJson}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "6px",
                            border: "1px solid #0f172a",
                            backgroundColor: "#0f172a",
                            color: "#ffffff",
                            fontSize: "12px",
                            fontWeight: 600,
                            cursor: "pointer"
                          }}
                        >
                          Validate &amp; Apply Snapshot JSON
                        </button>
                        <button
                          type="button"
                          onClick={onResetSnapshots}
                          style={{
                            padding: "6px 12px",
                            borderRadius: "6px",
                            border: "1px solid #cbd5e1",
                            backgroundColor: "#ffffff",
                            color: "#334155",
                            fontSize: "12px",
                            fontWeight: 600,
                            cursor: "pointer"
                          }}
                        >
                          Reset to Default Bounded Registry
                        </button>
                      </div>
                      {snapshotFeedback && (
                        <div
                          style={{
                            padding: "8px 10px",
                            borderRadius: "6px",
                            backgroundColor:
                              snapshotFeedback.tone === "error"
                                ? "#fee2e2"
                                : snapshotFeedback.tone === "success"
                                  ? "#dcfce7"
                                  : "#f1f5f9",
                            color:
                              snapshotFeedback.tone === "error"
                                ? "#991b1b"
                                : snapshotFeedback.tone === "success"
                                  ? "#166534"
                                  : "#334155"
                          }}
                        >
                          {snapshotFeedback.text}
                        </div>
                      )}
                    </div>
                  </details>
                </div>
              </details>

              {/* 4. Grouped Geological, Wearable/Hardware, Core Offer & Demographic Fact Accordions (Collapsed by Default) */}
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                  <strong style={{ fontSize: "14px", color: "#0f172a" }}>
                    Fact-by-Fact Source, Live Constraint, Description Prose &amp; Consumer Trace (Click a group to expand)
                  </strong>
                  <label style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "12px", color: "#334155", cursor: "pointer" }}>
                    <input
                      type="checkbox"
                      checked={Boolean(showFullConsumerMatrix)}
                      onChange={(e) => onToggleShowFullConsumerMatrix(e.target.checked)}
                    />
                    <span>Show all 8 consumer columns inside expanded groups</span>
                  </label>
                </div>

                {flowEvaluation.factGroups.map((grp) => {
                  const groupFacts = flowEvaluation.factEvaluations.filter(
                    (f) => f.groupId === grp.groupId
                  );
                  const isOpen = Boolean(safeOpenFactGroups[grp.groupId]);
                  const groupSavedCount = groupFacts.filter(
                    (f) =>
                      f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT ||
                      f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION ||
                      f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED ||
                      f.sourceState === CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA
                  ).length;
                  const groupMissingCount = groupFacts.filter(
                    (f) => f.sourceState === CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE
                  ).length;
                  const groupOtherCount =
                    groupFacts.length - groupSavedCount - groupMissingCount;

                  return (
                    <div
                      key={grp.groupId}
                      style={{
                        border: "1px solid #cbd5e1",
                        borderRadius: "8px",
                        backgroundColor: "#ffffff"
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => onToggleFactGroup(grp.groupId)}
                        aria-expanded={isOpen}
                        style={{
                          width: "100%",
                          padding: "10px 14px",
                          backgroundColor: isOpen ? "#f1f5f9" : "#ffffff",
                          border: "none",
                          borderBottom: isOpen ? "1px solid #cbd5e1" : "none",
                          borderRadius: isOpen ? "8px 8px 0 0" : "8px",
                          display: "flex",
                          flexWrap: "wrap",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "8px",
                          cursor: "pointer",
                          textAlign: "left"
                        }}
                      >
                        <span style={{ fontWeight: 700, fontSize: "14px", color: "#0f172a" }}>
                          {isOpen ? "▼ " : "▶ "}
                          {grp.label}
                        </span>
                        <span style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center", fontSize: "12px" }}>
                          <span
                            style={{
                              ...PILL_BASE_STYLE,
                              backgroundColor: "#f1f5f9",
                              color: "#0f172a",
                              border: "1px solid #94a3b8"
                            }}
                          >
                            {`Checked: ${groupFacts.length}`}
                          </span>
                          <span
                            style={{
                              ...PILL_BASE_STYLE,
                              backgroundColor: "#dcfce7",
                              color: "#166534",
                              border: "1px solid #86efac"
                            }}
                          >
                            {`Saved / Qualified: ${groupSavedCount}`}
                          </span>
                          {groupMissingCount > 0 && (
                            <span
                              style={{
                                ...PILL_BASE_STYLE,
                                backgroundColor: "#fee2e2",
                                color: "#991b1b",
                                border: "1px solid #fca5a5"
                              }}
                            >
                              {`Missing Applicable: ${groupMissingCount}`}
                            </span>
                          )}
                          {groupOtherCount > 0 && (
                            <span
                              style={{
                                ...PILL_BASE_STYLE,
                                backgroundColor: "#f8fafc",
                                color: "#475569",
                                border: "1px solid #cbd5e1"
                              }}
                            >
                              {`Other Status: ${groupOtherCount}`}
                            </span>
                          )}
                        </span>
                      </button>

                      {isOpen && (
                        <div style={{ overflowX: "auto", padding: "10px" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "12px" }}>
                            <thead>
                              <tr style={{ backgroundColor: "#f8fafc", borderBottom: "2px solid #cbd5e1", textAlign: "left" }}>
                                <th style={{ padding: "6px 8px" }}>Destination &amp; Owner</th>
                                <th style={{ padding: "6px 8px" }}>Saved Value &amp; Qualifications</th>
                                <th style={{ padding: "6px 8px" }}>Source State</th>
                                <th style={{ padding: "6px 8px" }}>Live Definition &amp; Category Constraint</th>
                                <th style={{ padding: "6px 8px" }}>Title / Description Prose Match</th>
                                <th style={{ padding: "6px 8px" }}>Meta (Bounded 8-Field)</th>
                                <th style={{ padding: "6px 8px" }}>Google &amp; YouTube</th>
                                {showFullConsumerMatrix &&
                                  CHANNEL_FLOW_CONSUMERS.filter(
                                    (c) =>
                                      c.consumerId !== "meta_facebook_instagram" &&
                                      c.consumerId !== "google_youtube"
                                  ).map((c) => (
                                    <th key={c.consumerId} style={{ padding: "6px 8px" }}>
                                      {c.label}
                                    </th>
                                  ))}
                              </tr>
                            </thead>
                            <tbody>
                              {groupFacts.map((fact) => {
                                const srcPill = getSourceStatePillStyle(fact.sourceState);
                                const defEv = fact.definitionEvaluation;
                                const metaCell = fact.byConsumer?.meta_facebook_instagram;
                                const googleCell = fact.byConsumer?.google_youtube;

                                return (
                                  <tr
                                    key={fact.destinationKey}
                                    style={{ borderBottom: "1px solid #e2e8f0", verticalAlign: "top" }}
                                  >
                                    <td style={{ padding: "6px 8px", minWidth: "180px" }}>
                                      <div style={{ fontWeight: 600, color: "#0f172a" }}>{fact.label}</div>
                                      <div style={{ fontFamily: "monospace", color: "#475569", fontSize: "11px" }}>
                                        {fact.owner}:{fact.destinationKey}
                                      </div>
                                      {fact.temporalMeaning && (
                                        <div style={{ fontSize: "11px", color: "#6b21a8", fontWeight: 600 }}>
                                          {fact.temporalMeaning}
                                        </div>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "200px", wordBreak: "break-word" }}>
                                      <div style={{ fontFamily: "monospace", color: "#0f172a" }}>
                                        {formatFlowValuePreview(fact)}
                                      </div>
                                      {fact.qualifications.length > 0 && (
                                        <div style={{ color: "#854d0e", fontSize: "11px", marginTop: "3px" }}>
                                          {fact.qualifications.join(" ")}
                                        </div>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "170px" }}>
                                      <span
                                        style={{
                                          ...PILL_BASE_STYLE,
                                          backgroundColor: srcPill.bg,
                                          color: srcPill.fg,
                                          border: `1px solid ${srcPill.border}`,
                                          fontSize: "11px"
                                        }}
                                      >
                                        {srcPill.label}
                                      </span>
                                      <div style={{ color: "#475569", fontSize: "11px", marginTop: "3px" }}>
                                        {fact.sourceStateNote}
                                      </div>
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "190px" }}>
                                      {!defEv.defsReadComplete ? (
                                        <span style={{ color: "#92400e", fontWeight: 600 }}>
                                          UNKNOWN (Defs Unread)
                                        </span>
                                      ) : defEv.definitionScope === "native_field" ? (
                                        <span style={{ color: "#475569" }}>Native Shopify Field</span>
                                      ) : (
                                        <>
                                          <div>
                                            <strong>Status:</strong> <code>{defEv.constraintStatus}</code>
                                          </div>
                                          {defEv.isCategoryEligible !== null && (
                                            <div
                                              style={{
                                                color: defEv.isCategoryEligible ? "#166534" : "#991b1b",
                                                fontWeight: 600
                                              }}
                                            >
                                              {defEv.isCategoryEligible
                                                ? "Category-Eligible (Live Def)"
                                                : "Category-Ineligible (Live Def)"}
                                            </div>
                                          )}
                                          {fact.savedReferenceGids.length > 0 &&
                                            defEv.isCategoryEligible === false && (
                                              <div style={{ color: "#1e40af", fontWeight: 600, marginTop: "2px" }}>
                                                Saved Reference(s) Retained Separately
                                              </div>
                                            )}
                                          {defEv.reason && (
                                            <div style={{ color: "#64748b", fontSize: "11px", marginTop: "2px" }}>
                                              {defEv.reason}
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "190px", wordBreak: "break-word" }}>
                                      {!fact.textCoverage ? (
                                        <span style={{ color: "#94a3b8" }}>N/A</span>
                                      ) : (
                                        <>
                                          <div>
                                            <code>{fact.textCoverage.status}</code>
                                          </div>
                                          {fact.textCoverage.snippet && (
                                            <div
                                              style={{
                                                color: "#334155",
                                                fontSize: "11px",
                                                marginTop: "2px",
                                                fontStyle: "italic"
                                              }}
                                            >
                                              &ldquo;{fact.textCoverage.snippet}&rdquo;
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "155px" }}>
                                      {metaCell && (
                                        <>
                                          <span
                                            style={{
                                              ...PILL_BASE_STYLE,
                                              backgroundColor: getEpistemicStagePillStyle(metaCell.epistemicStage).bg,
                                              color: getEpistemicStagePillStyle(metaCell.epistemicStage).fg,
                                              border: `1px solid ${getEpistemicStagePillStyle(metaCell.epistemicStage).border}`,
                                              fontSize: "11px"
                                            }}
                                          >
                                            {metaCell.epistemicStage}
                                          </span>
                                          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                            Receipt: UNKNOWN
                                          </div>
                                        </>
                                      )}
                                    </td>

                                    <td style={{ padding: "6px 8px", minWidth: "155px" }}>
                                      {googleCell && (
                                        <>
                                          <span
                                            style={{
                                              ...PILL_BASE_STYLE,
                                              backgroundColor: getEpistemicStagePillStyle(googleCell.epistemicStage).bg,
                                              color: getEpistemicStagePillStyle(googleCell.epistemicStage).fg,
                                              border: `1px solid ${getEpistemicStagePillStyle(googleCell.epistemicStage).border}`,
                                              fontSize: "11px"
                                            }}
                                          >
                                            {googleCell.epistemicStage}
                                          </span>
                                          <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                            Mapping/GMC: {googleCell.mappingState === "unknown_not_inspected" ? "UNKNOWN" : googleCell.mappingState}
                                          </div>
                                        </>
                                      )}
                                    </td>

                                    {showFullConsumerMatrix &&
                                      CHANNEL_FLOW_CONSUMERS.filter(
                                        (c) =>
                                          c.consumerId !== "meta_facebook_instagram" &&
                                          c.consumerId !== "google_youtube"
                                      ).map((c) => {
                                        const cell = fact.byConsumer?.[c.consumerId];
                                        const st = getEpistemicStagePillStyle(cell?.epistemicStage);
                                        return (
                                          <td key={c.consumerId} style={{ padding: "6px 8px", minWidth: "145px" }}>
                                            {cell && (
                                              <>
                                                <span
                                                  style={{
                                                    ...PILL_BASE_STYLE,
                                                    backgroundColor: st.bg,
                                                    color: st.fg,
                                                    border: `1px solid ${st.border}`,
                                                    fontSize: "11px"
                                                  }}
                                                >
                                                  {cell.epistemicStage}
                                                </span>
                                                <div style={{ fontSize: "11px", color: "#64748b", marginTop: "2px" }}>
                                                  Downstream: UNKNOWN
                                                </div>
                                              </>
                                            )}
                                          </td>
                                        );
                                      })}
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}