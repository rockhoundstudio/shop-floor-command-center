// ============================================================================
// FILE: app/utils/bench-v2.browser-review-view.jsx
// ROCKHOUND STUDIO — CONTROLLED VIEW FOR SELECTED-TAB BROWSER REVIEW
//
// Controlled browser-only presentational component for /browser-review:
// - Zero React hooks/state/effects/refs/lifecycle ownership, zero network or
//   fetch/media/session/storage calls, and zero .server or Node-only imports.
// - Renders untrusted page text and model findings strictly as escaped React
//   text, preserving pixel vs. saved-baseline vs. hypothesis vs. action-status
//   distinctions and never rendering or receiving reviewToken.
// ============================================================================

import React from "react";

export function formatByteSize(bytes) {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) {
    return "0 B";
  }
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export function describeFunctionalPassBadge(actionAndResultEvidence) {
  const status = actionAndResultEvidence?.functionalPassStatus || "not_tested";
  const isGenuinelyVerified =
    status === "verified_action_and_result" &&
    actionAndResultEvidence?.matchedBeforeAndAfterEvidence === true &&
    typeof actionAndResultEvidence?.suppliedActionEvidenceCount === "number" &&
    actionAndResultEvidence.suppliedActionEvidenceCount > 0;

  if (isGenuinelyVerified) {
    return {
      label: "VERIFIED BY AUTHENTICATED ACTION + RESULT EVIDENCE",
      bg: "#dcfce7",
      fg: "#166534",
      border: "#16a34a",
    };
  }
  if (status === "failed_visible_error") {
    return {
      label: "VISIBLE ERROR OBSERVED (FUNCTIONAL PASS NOT ESTABLISHED)",
      bg: "#fee2e2",
      fg: "#991b1b",
      border: "#dc2626",
    };
  }
  if (status === "user_reported_action_observed_visual_change_only") {
    return {
      label:
        "NOT_TESTED / NOT INDEPENDENTLY VERIFIED (User-Reported Action + Visual Change Only)",
      bg: "#fef3c7",
      fg: "#92400e",
      border: "#d97706",
    };
  }
  if (status === "inconclusive") {
    return {
      label: "NOT_TESTED / INCONCLUSIVE (No Verified Action Proof)",
      bg: "#fef3c7",
      fg: "#92400e",
      border: "#d97706",
    };
  }
  if (status === "not_established_single_static_frame") {
    return {
      label: "NOT_TESTED (Single Static Frame — Functional Execution Unproven)",
      bg: "#e2e8f0",
      fg: "#1e293b",
      border: "#64748b",
    };
  }
  return {
    label: "NOT_TESTED (Functional Behavior Not Tested)",
    bg: "#e2e8f0",
    fg: "#1e293b",
    border: "#64748b",
  };
}

export function describeSourceComparisonPill(status) {
  if (status === "aligned_visible") {
    return {
      label: "ALIGNED WITH VISIBLE PIXELS",
      bg: "#dcfce7",
      fg: "#166534",
      border: "#86efac",
    };
  }
  if (status === "mismatch_visible") {
    return {
      label: "MISMATCH IN VISIBLE PIXELS",
      bg: "#fee2e2",
      fg: "#991b1b",
      border: "#fca5a5",
    };
  }
  if (status === "not_visible_in_frame") {
    return {
      label: "NOT VISIBLE IN THIS FRAME",
      bg: "#f1f5f9",
      fg: "#334155",
      border: "#cbd5e1",
    };
  }
  return {
    label: "NO SOURCE FACT SUPPLIED",
    bg: "#fef3c7",
    fg: "#92400e",
    border: "#fcd34d",
  };
}

export function describePriorityPill(priority) {
  if (priority === "blocker") {
    return {
      label: "BLOCKER",
      bg: "#fee2e2",
      fg: "#991b1b",
      border: "#dc2626",
    };
  }
  if (priority === "high") {
    return {
      label: "HIGH",
      bg: "#ffedd5",
      fg: "#9a3412",
      border: "#ea580c",
    };
  }
  if (priority === "medium") {
    return {
      label: "MEDIUM",
      bg: "#fef9c3",
      fg: "#854d0e",
      border: "#ca8a04",
    };
  }
  return {
    label: "LOW",
    bg: "#f1f5f9",
    fg: "#334155",
    border: "#94a3b8",
  };
}

export function formatRegionPercentText(region) {
  if (!Array.isArray(region) || region.length !== 4) {
    return "Region unavailable";
  }
  const [x, y, w, h] = region;
  if (
    typeof x !== "number" ||
    typeof y !== "number" ||
    typeof w !== "number" ||
    typeof h !== "number"
  ) {
    return "Region unavailable";
  }
  return `x:${(x * 100).toFixed(1)}% y:${(y * 100).toFixed(1)}% w:${(
    w * 100
  ).toFixed(1)}% h:${(h * 100).toFixed(1)}%`;
}

export default function BrowserReviewView({
  defaultTargetProductId,
  videoElementRef,
  pairingCodeInput,
  setPairingCodeInput,
  lockToFirstScopeCanyonRed,
  setLockToFirstScopeCanyonRed,
  ignoredUrlParamsNotice,
  isPairingBusy,
  isCheckingStatus,
  sessionSummary,
  connectionBanner,
  sharingState,
  sharingSurfaceMeta,
  captureErrorBanner,
  heldLocalFrameMeta,
  isEncodingLocalFrame,
  analysisIntent,
  setAnalysisIntent,
  selectedPriorReportId,
  setSelectedPriorReportId,
  operatorReviewFocusInput,
  setOperatorReviewFocusInput,
  operatorDeclaredActionInput,
  setOperatorDeclaredActionInput,
  isAnalyzingFrame,
  analysisErrorBanner,
  completedSessionReviews,
  setSelectedViewReportId,
  releaseHeldLocalFrameSync,
  handlePairSessionSubmit,
  handleManualCheckSessionStatus,
  handleStartSharing,
  handleFreezeLocalFrameOnly,
  handleAnalyzeThisFrame,
  handleExplicitStopButton,
  activeDisplayedReview,
  hasAnyActiveSessionOrCapture,
  canClickAnalyzeThisFrame,
  cardStyle,
  pillBaseStyle,
  expectedPurpose,
}) {
  return (
    <main
      style={{
        fontFamily:
          "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        backgroundColor: "#f1f5f9",
        color: "#0f172a",
        minHeight: "100vh",
        padding: "24px 20px 80px 20px",
        fontSize: "17px",
        lineHeight: 1.65,
      }}
    >
      <div style={{ maxWidth: "1080px", margin: "0 auto" }}>
        {/* TOP STICKY-READY HEADER & PROMINENT STOP CONTROL */}
        <header
          style={{
            ...cardStyle,
            border: "2px solid #0f172a",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <div style={{ flex: "1 1 520px", minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: "8px",
                alignItems: "center",
                marginBottom: "6px",
              }}
            >
              <span
                style={{
                  ...pillBaseStyle,
                  backgroundColor: "#0f766e",
                  color: "#ffffff",
                }}
              >
                Command Center Companion
              </span>
              <span
                style={{
                  ...pillBaseStyle,
                  backgroundColor: sessionSummary ? "#dcfce7" : "#e2e8f0",
                  color: sessionSummary ? "#166534" : "#334155",
                  border: "1px solid #94a3b8",
                }}
              >
                {sessionSummary
                  ? `Paired (${sessionSummary.observationSessionId})`
                  : "Not Paired"}
              </span>
              <span
                style={{
                  ...pillBaseStyle,
                  backgroundColor:
                    sharingState === "sharing" ? "#dbeafe" : "#f1f5f9",
                  color: sharingState === "sharing" ? "#1e40af" : "#475569",
                  border: "1px solid #94a3b8",
                }}
              >
                {sharingState === "sharing"
                  ? "Sharing 1 Browser Tab (Local Preview)"
                  : sharingState === "requesting"
                    ? "Waiting for Tab Selection..."
                    : "Tab Capture Off"}
              </span>
            </div>
            <h1
              style={{
                margin: "0 0 6px 0",
                fontSize: "24px",
                lineHeight: 1.3,
                color: "#0f172a",
              }}
            >
              Bench V2 Selected-Tab Visual Review
            </h1>
            <p style={{ margin: 0, fontSize: "15px", color: "#334155" }}>
              Reviews a single open browser tab against your server-saved
              Shopify baseline using one explicit Gemini Vision call per click.
              Saved product data and Canyon Red&apos;s five unapproved Bench
              drafts remain 100% untouched.
            </p>
          </div>

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: "10px",
              alignItems: "center",
            }}
          >
            <button
              type="button"
              onClick={handleExplicitStopButton}
              disabled={!hasAnyActiveSessionOrCapture}
              aria-label="Stop browser tab sharing immediately and revoke session"
              style={{
                minHeight: "52px",
                padding: "12px 22px",
                borderRadius: "8px",
                border: hasAnyActiveSessionOrCapture
                  ? "2px solid #991b1b"
                  : "2px solid #94a3b8",
                backgroundColor: hasAnyActiveSessionOrCapture
                  ? "#dc2626"
                  : "#e2e8f0",
                color: hasAnyActiveSessionOrCapture ? "#ffffff" : "#64748b",
                fontSize: "17px",
                fontWeight: 800,
                cursor: hasAnyActiveSessionOrCapture
                  ? "pointer"
                  : "not-allowed",
              }}
            >
              STOP SHARING &amp; REVOKE
            </button>
          </div>
        </header>

        {/* SECURITY NOTICE IF URL QUERY/HASH WAS SUPPLIED */}
        {ignoredUrlParamsNotice && (
          <div
            role="status"
            style={{
              ...cardStyle,
              backgroundColor: "#fffbeb",
              border: "2px solid #d97706",
              color: "#78350f",
            }}
          >
            <strong>URL parameters were ignored and cleared:</strong> Pairing
            codes, tokens, and product authority are never accepted from URLs.
            Enter your single-use Bench V2 pairing code in Step 1 below.
          </div>
        )}

        {/* CONNECTION / SESSION STATUS BANNER */}
        {connectionBanner && (
          <div
            role={connectionBanner.tone === "error" ? "alert" : "status"}
            aria-live="polite"
            style={{
              ...cardStyle,
              backgroundColor:
                connectionBanner.tone === "error"
                  ? "#fef2f2"
                  : connectionBanner.tone === "warning"
                    ? "#fffbeb"
                    : connectionBanner.tone === "success"
                      ? "#f0fdf4"
                      : "#eff6ff",
              border:
                connectionBanner.tone === "error"
                  ? "2px solid #dc2626"
                  : connectionBanner.tone === "warning"
                    ? "2px solid #d97706"
                    : connectionBanner.tone === "success"
                      ? "2px solid #16a34a"
                      : "2px solid #2563eb",
              color: "#0f172a",
            }}
          >
            <div style={{ fontWeight: 800, fontSize: "17px" }}>
              {connectionBanner.title}
            </div>
            <div style={{ marginTop: "4px", fontSize: "15px" }}>
              {connectionBanner.detail}
            </div>
          </div>
        )}

        {/* STEP 1: PAIR WITH SERVER-MINTED BENCH V2 CODE */}
        <section aria-labelledby="step1-pairing-heading" style={cardStyle}>
          <h2
            id="step1-pairing-heading"
            style={{ margin: "0 0 10px 0", fontSize: "20px" }}
          >
            Step 1 — Pair With Bench V2 Session
          </h2>

          {!sessionSummary ? (
            <form onSubmit={handlePairSessionSubmit}>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "12px",
                  alignItems: "flex-end",
                }}
              >
                <div style={{ flex: "1 1 320px" }}>
                  <label
                    htmlFor="pairing-code-input"
                    style={{
                      display: "block",
                      fontWeight: 700,
                      marginBottom: "6px",
                    }}
                  >
                    12-Character Single-Use Pairing Code (from Bench V2)
                  </label>
                  <input
                    id="pairing-code-input"
                    type="text"
                    value={pairingCodeInput}
                    onChange={(e) => setPairingCodeInput(e.target.value)}
                    placeholder="XXXX-XXXX-XXXX"
                    maxLength={24}
                    autoComplete="off"
                    autoCorrect="off"
                    spellCheck={false}
                    disabled={isPairingBusy}
                    style={{
                      width: "100%",
                      minHeight: "48px",
                      boxSizing: "border-box",
                      padding: "10px 14px",
                      fontSize: "18px",
                      fontFamily: "monospace",
                      letterSpacing: "1px",
                      borderRadius: "8px",
                      border: "2px solid #475569",
                    }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={isPairingBusy}
                  style={{
                    minHeight: "48px",
                    padding: "10px 20px",
                    borderRadius: "8px",
                    border: "2px solid #0f172a",
                    backgroundColor: isPairingBusy ? "#94a3b8" : "#0f172a",
                    color: "#ffffff",
                    fontSize: "16px",
                    fontWeight: 700,
                    cursor: isPairingBusy ? "not-allowed" : "pointer",
                  }}
                >
                  {isPairingBusy ? "Pairing..." : "Pair Session"}
                </button>
              </div>

              <div style={{ marginTop: "12px" }}>
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "8px",
                    fontSize: "15px",
                    cursor: "pointer",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={lockToFirstScopeCanyonRed}
                    onChange={(e) =>
                      setLockToFirstScopeCanyonRed(e.target.checked)
                    }
                    style={{ width: "18px", height: "18px" }}
                  />
                  <span>
                    Verify first-scope product target is Canyon Red (
                    <code>{defaultTargetProductId}</code>)
                  </span>
                </label>
              </div>
            </form>
          ) : (
            <div
              style={{
                backgroundColor: "#f8fafc",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                padding: "14px 16px",
                fontSize: "15px",
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  gap: "12px",
                  alignItems: "center",
                }}
              >
                <div>
                  <div>
                    <strong>Server-Authoritative Product:</strong>{" "}
                    {sessionSummary.boundProductTitle} (
                    <code>{sessionSummary.boundProductId}</code>)
                  </div>
                  <div>
                    <strong>Saved Baseline Revision Token:</strong>{" "}
                    <code>
                      {sessionSummary.boundBaselineRevisionToken || "Verified"}
                    </code>
                  </div>
                  <div>
                    <strong>Session ID:</strong>{" "}
                    <code>{sessionSummary.observationSessionId}</code> |{" "}
                    <strong>Next Frame Revision:</strong>{" "}
                    <code>{sessionSummary.nextExpectedFrameRevision}</code> |{" "}
                    <strong>Expires:</strong>{" "}
                    {sessionSummary.expiresAt || "15m idle / 30m hard TTL"}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleManualCheckSessionStatus}
                  disabled={isCheckingStatus || isAnalyzingFrame}
                  style={{
                    minHeight: "44px",
                    padding: "8px 14px",
                    borderRadius: "8px",
                    border: "1px solid #334155",
                    backgroundColor: "#ffffff",
                    color: "#0f172a",
                    fontSize: "14px",
                    fontWeight: 700,
                    cursor:
                      isCheckingStatus || isAnalyzingFrame
                        ? "not-allowed"
                        : "pointer",
                  }}
                >
                  {isCheckingStatus
                    ? "Checking..."
                    : "Check Session Status (0 Vision Calls)"}
                </button>
              </div>
              {sessionSummary.processScopeNote && (
                <div
                  style={{
                    marginTop: "8px",
                    fontSize: "13px",
                    color: "#475569",
                  }}
                >
                  {sessionSummary.processScopeNote}
                </div>
              )}
            </div>
          )}
        </section>

        {/* STEP 2: EXPLICIT TAB SHARING & LOCAL PREVIEW */}
        <section aria-labelledby="step2-sharing-heading" style={cardStyle}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              justifyContent: "space-between",
              alignItems: "center",
              gap: "12px",
              marginBottom: "12px",
            }}
          >
            <div>
              <h2
                id="step2-sharing-heading"
                style={{ margin: 0, fontSize: "20px" }}
              >
                Step 2 — Share One Browser Tab &amp; Inspect Local Preview
              </h2>
              <div style={{ fontSize: "15px", color: "#475569" }}>
                Audio is disabled. Whole-screen and window selections are
                rejected automatically. Preview stays 100% local in your browser
                until you click <strong>Analyze this frame</strong>.
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: "10px" }}>
              <button
                type="button"
                onClick={handleStartSharing}
                disabled={
                  !sessionSummary ||
                  sharingState === "requesting" ||
                  isAnalyzingFrame
                }
                style={{
                  minHeight: "48px",
                  padding: "10px 18px",
                  borderRadius: "8px",
                  border: "2px solid #0284c7",
                  backgroundColor:
                    !sessionSummary ||
                    sharingState === "requesting" ||
                    isAnalyzingFrame
                      ? "#cbd5e1"
                      : "#0284c7",
                  color:
                    !sessionSummary ||
                    sharingState === "requesting" ||
                    isAnalyzingFrame
                      ? "#475569"
                      : "#ffffff",
                  fontSize: "16px",
                  fontWeight: 700,
                  cursor:
                    !sessionSummary ||
                    sharingState === "requesting" ||
                    isAnalyzingFrame
                      ? "not-allowed"
                      : "pointer",
                }}
              >
                {sharingState === "sharing"
                  ? "Switch Shared Tab"
                  : sharingState === "requesting"
                    ? "Choose Tab in Browser..."
                    : "Start sharing"}
              </button>

              {sharingState === "sharing" && (
                <button
                  type="button"
                  onClick={handleFreezeLocalFrameOnly}
                  disabled={isEncodingLocalFrame || isAnalyzingFrame}
                  style={{
                    minHeight: "48px",
                    padding: "10px 16px",
                    borderRadius: "8px",
                    border: "1px solid #334155",
                    backgroundColor: "#ffffff",
                    color: "#0f172a",
                    fontSize: "15px",
                    fontWeight: 700,
                    cursor:
                      isEncodingLocalFrame || isAnalyzingFrame
                        ? "not-allowed"
                        : "pointer",
                  }}
                >
                  {isEncodingLocalFrame
                    ? "Encoding Local Frame..."
                    : "Freeze Local Still (No Upload)"}
                </button>
              )}

              {heldLocalFrameMeta && (
                <button
                  type="button"
                  onClick={releaseHeldLocalFrameSync}
                  disabled={isAnalyzingFrame}
                  style={{
                    minHeight: "48px",
                    padding: "10px 14px",
                    borderRadius: "8px",
                    border: "1px solid #64748b",
                    backgroundColor: "#f8fafc",
                    color: "#0f172a",
                    fontSize: "14px",
                    fontWeight: 600,
                    cursor: isAnalyzingFrame ? "not-allowed" : "pointer",
                  }}
                >
                  Clear Frozen Still
                </button>
              )}
            </div>
          </div>

          {captureErrorBanner && (
            <div
              role="alert"
              style={{
                padding: "12px 16px",
                borderRadius: "8px",
                backgroundColor: "#fef2f2",
                border: "2px solid #dc2626",
                color: "#7f1d1d",
                marginBottom: "14px",
              }}
            >
              <div style={{ fontWeight: 800 }}>{captureErrorBanner.title}</div>
              <div style={{ marginTop: "4px", fontSize: "15px" }}>
                {captureErrorBanner.detail}
              </div>
            </div>
          )}

          {/* LOCAL PREVIEW STAGE */}
          <div
            style={{
              backgroundColor: "#0f172a",
              borderRadius: "10px",
              padding: "12px",
              minHeight: "220px",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {heldLocalFrameMeta ? (
              <div style={{ width: "100%", textAlign: "center" }}>
                <img
                  src={heldLocalFrameMeta.objectUrl}
                  alt="Frozen local viewport still preview"
                  style={{
                    maxWidth: "100%",
                    maxHeight: "460px",
                    borderRadius: "6px",
                    border: "2px solid #38bdf8",
                    objectFit: "contain",
                  }}
                />
                <div
                  style={{
                    marginTop: "8px",
                    color: "#e2e8f0",
                    fontSize: "14px",
                  }}
                >
                  <strong>Local Still Preview:</strong>{" "}
                  <code>{heldLocalFrameMeta.mimeType}</code> |{" "}
                  {heldLocalFrameMeta.widthPx}&times;
                  {heldLocalFrameMeta.heightPx} px |{" "}
                  {formatByteSize(heldLocalFrameMeta.byteLength)} | SHA-256:{" "}
                  <code>{heldLocalFrameMeta.sha256.slice(0, 16)}...</code> |{" "}
                  {heldLocalFrameMeta.analysisDispatched
                    ? "Submitted"
                    : "Local Only (Not Sent Yet)"}
                </div>
              </div>
            ) : sharingState === "sharing" ? (
              <div style={{ width: "100%", textAlign: "center" }}>
                <video
                  ref={videoElementRef}
                  muted
                  playsInline
                  autoPlay
                  style={{
                    maxWidth: "100%",
                    maxHeight: "460px",
                    borderRadius: "6px",
                    border: "2px solid #22c55e",
                    backgroundColor: "#020617",
                  }}
                />
                <div
                  style={{
                    marginTop: "8px",
                    color: "#e2e8f0",
                    fontSize: "14px",
                  }}
                >
                  <strong>Live Local Tab Preview</strong> (Verified{" "}
                  <code>displaySurface=&quot;browser&quot;</code>
                  {sharingSurfaceMeta?.trackWidthPx &&
                  sharingSurfaceMeta?.trackHeightPx
                    ? ` • ${sharingSurfaceMeta.trackWidthPx}×${sharingSurfaceMeta.trackHeightPx} px`
                    : ""}
                  {" • "}0 bytes uploaded until you click{" "}
                  <strong>Analyze this frame</strong>)
                </div>
              </div>
            ) : (
              <div
                style={{
                  color: "#cbd5e1",
                  fontSize: "16px",
                  textAlign: "center",
                  padding: "28px 16px",
                }}
              >
                No tab is currently shared. Pair in Step 1, then click{" "}
                <strong>Start sharing</strong> and select the single browser tab
                showing your page.
              </div>
            )}
          </div>
        </section>

        {/* STEP 3: EXPLICIT SINGLE-ATTEMPT VISION ANALYSIS */}
        <section aria-labelledby="step3-analyze-heading" style={cardStyle}>
          <h2
            id="step3-analyze-heading"
            style={{ margin: "0 0 10px 0", fontSize: "20px" }}
          >
            Step 3 — Explicit Single-Attempt Gemini Vision Review
          </h2>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "14px",
              marginBottom: "14px",
            }}
          >
            <div>
              <label
                htmlFor="analysis-intent-select"
                style={{
                  display: "block",
                  fontWeight: 700,
                  marginBottom: "6px",
                  fontSize: "15px",
                }}
              >
                Analysis Mode
              </label>
              <select
                id="analysis-intent-select"
                value={analysisIntent}
                disabled={isAnalyzingFrame}
                onChange={(e) => setAnalysisIntent(e.target.value)}
                style={{
                  width: "100%",
                  minHeight: "48px",
                  padding: "8px 12px",
                  fontSize: "16px",
                  borderRadius: "8px",
                  border: "1px solid #475569",
                  backgroundColor: "#ffffff",
                }}
              >
                <option value="single_frame_review">
                  Single-frame review (standalone viewport)
                </option>
                <option
                  value="multi_frame_comparison"
                  disabled={completedSessionReviews.length === 0}
                >
                  Compare against prior frame in this session (
                  {completedSessionReviews.length} available)
                </option>
              </select>
            </div>

            {analysisIntent === "multi_frame_comparison" && (
              <div>
                <label
                  htmlFor="prior-report-select"
                  style={{
                    display: "block",
                    fontWeight: 700,
                    marginBottom: "6px",
                    fontSize: "15px",
                  }}
                >
                  Prior Frame Report in This Session
                </label>
                <select
                  id="prior-report-select"
                  value={selectedPriorReportId}
                  disabled={isAnalyzingFrame}
                  onChange={(e) => setSelectedPriorReportId(e.target.value)}
                  style={{
                    width: "100%",
                    minHeight: "48px",
                    padding: "8px 12px",
                    fontSize: "15px",
                    borderRadius: "8px",
                    border: "1px solid #475569",
                    backgroundColor: "#ffffff",
                  }}
                >
                  <option value="">-- Select prior frame report --</option>
                  {completedSessionReviews.map((item) => (
                    <option key={item.reportId} value={item.reportId}>
                      Frame {item.frameRevision} ({item.reportId.slice(0, 18)}
                      ...)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
              gap: "14px",
              marginBottom: "16px",
            }}
          >
            <div>
              <label
                htmlFor="review-focus-input"
                style={{
                  display: "block",
                  fontWeight: 700,
                  marginBottom: "6px",
                  fontSize: "15px",
                }}
              >
                Optional Review Focus (Untrusted Context Note, max 600 chars)
              </label>
              <input
                id="review-focus-input"
                type="text"
                maxLength={600}
                disabled={isAnalyzingFrame}
                value={operatorReviewFocusInput}
                onChange={(e) => setOperatorReviewFocusInput(e.target.value)}
                placeholder="e.g. Check hero stone crop, title, price, and story link visibility"
                style={{
                  width: "100%",
                  minHeight: "46px",
                  boxSizing: "border-box",
                  padding: "8px 12px",
                  fontSize: "15px",
                  borderRadius: "8px",
                  border: "1px solid #94a3b8",
                }}
              />
            </div>

            {analysisIntent === "multi_frame_comparison" && (
              <div>
                <label
                  htmlFor="declared-action-input"
                  style={{
                    display: "block",
                    fontWeight: 700,
                    marginBottom: "6px",
                    fontSize: "15px",
                  }}
                >
                  Optional User-Reported Action Between Frames (max 500 chars)
                </label>
                <input
                  id="declared-action-input"
                  type="text"
                  maxLength={500}
                  disabled={isAnalyzingFrame}
                  value={operatorDeclaredActionInput}
                  onChange={(e) =>
                    setOperatorDeclaredActionInput(e.target.value)
                  }
                  placeholder="e.g. Scrolled down to description or clicked photo thumbnail 2"
                  style={{
                    width: "100%",
                    minHeight: "46px",
                    boxSizing: "border-box",
                    padding: "8px 12px",
                    fontSize: "15px",
                    borderRadius: "8px",
                    border: "1px solid #94a3b8",
                  }}
                />
              </div>
            )}
          </div>

          {analysisErrorBanner && (
            <div
              role="alert"
              style={{
                padding: "12px 16px",
                borderRadius: "8px",
                backgroundColor: "#fef2f2",
                border: "2px solid #dc2626",
                color: "#7f1d1d",
                marginBottom: "14px",
              }}
            >
              <div style={{ fontWeight: 800 }}>{analysisErrorBanner.title}</div>
              <div style={{ marginTop: "4px", fontSize: "15px" }}>
                {analysisErrorBanner.detail}
              </div>
            </div>
          )}

          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <button
              type="button"
              onClick={handleAnalyzeThisFrame}
              disabled={!canClickAnalyzeThisFrame}
              style={{
                minHeight: "54px",
                padding: "12px 26px",
                borderRadius: "10px",
                border: canClickAnalyzeThisFrame
                  ? "2px solid #15803d"
                  : "2px solid #94a3b8",
                backgroundColor: canClickAnalyzeThisFrame
                  ? "#16a34a"
                  : "#cbd5e1",
                color: canClickAnalyzeThisFrame ? "#ffffff" : "#475569",
                fontSize: "18px",
                fontWeight: 800,
                cursor: canClickAnalyzeThisFrame ? "pointer" : "not-allowed",
              }}
            >
              {isAnalyzingFrame
                ? "Analyzing This Frame (1 Single Attempt)..."
                : "Analyze this frame"}
            </button>

            <div style={{ fontSize: "14px", color: "#475569" }}>
              Single-attempt call to <code>gemini-4-hydrogen</code> (0 automatic
              retries). Publishes report to Command Center cache for Sidekick
              readback.
            </div>
          </div>
        </section>

        {/* STEP 4: ESCAPED, EPISTEMICALLY SEPARATED REVIEW FINDINGS */}
        {activeDisplayedReview && (
          <section aria-labelledby="step4-findings-heading" style={cardStyle}>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "12px",
                paddingBottom: "14px",
                borderBottom: "2px solid #e2e8f0",
                marginBottom: "16px",
              }}
            >
              <div>
                <h2
                  id="step4-findings-heading"
                  style={{ margin: 0, fontSize: "21px" }}
                >
                  Review Findings — Frame{" "}
                  {activeDisplayedReview.frameRevision}
                </h2>
                <div style={{ fontSize: "14px", color: "#334155" }}>
                  <strong>Sidekick Report ID:</strong>{" "}
                  <code>{activeDisplayedReview.reportId}</code> |{" "}
                  <strong>Mode:</strong>{" "}
                  <code>{expectedPurpose}</code>
                </div>
              </div>

              {completedSessionReviews.length > 1 && (
                <div>
                  <label
                    htmlFor="switch-viewed-report"
                    style={{
                      fontSize: "14px",
                      fontWeight: 700,
                      marginRight: "8px",
                    }}
                  >
                    View Session Report:
                  </label>
                  <select
                    id="switch-viewed-report"
                    value={activeDisplayedReview.reportId}
                    onChange={(e) => setSelectedViewReportId(e.target.value)}
                    style={{
                      minHeight: "40px",
                      padding: "6px 10px",
                      borderRadius: "6px",
                      border: "1px solid #475569",
                      fontSize: "14px",
                    }}
                  >
                    {completedSessionReviews.map((item) => (
                      <option key={item.reportId} value={item.reportId}>
                        Frame {item.frameRevision} —{" "}
                        {item.reportId.slice(0, 18)}...
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {/* EPISTEMIC BOUNDARY REMINDER */}
            <div
              style={{
                backgroundColor: "#f8fafc",
                border: "1px solid #cbd5e1",
                borderRadius: "8px",
                padding: "12px 14px",
                fontSize: "14px",
                color: "#334155",
                marginBottom: "18px",
              }}
            >
              <div>
                <strong>Provenance &amp; Trust Boundary:</strong> Page text and
                model output are rendered as untrusted plain text. Pixels do{" "}
                <strong>not</strong> prove browser URL, target identity, or
                saved source state. Saved baseline context comes strictly from
                the server&apos;s Shopify read (
                <code>
                  {activeDisplayedReview.captureIdentity
                    ?.baselineRevisionToken || "verified"}
                </code>
                ), leaving Canyon Red&apos;s unapproved Bench drafts untouched.
              </div>
              {activeDisplayedReview.captureIdentity && (
                <div style={{ marginTop: "6px" }}>
                  <strong>Server-Verified Frame:</strong>{" "}
                  <code>
                    {activeDisplayedReview.captureIdentity.captureRef}
                  </code>{" "}
                  | {activeDisplayedReview.captureIdentity.widthPx}&times;
                  {activeDisplayedReview.captureIdentity.heightPx} px (
                  {activeDisplayedReview.captureIdentity.mimeType},{" "}
                  {formatByteSize(
                    activeDisplayedReview.captureIdentity.byteLength
                  )}
                  ) | SHA-256:{" "}
                  <code>
                    {activeDisplayedReview.captureIdentity.frameSha256}
                  </code>
                </div>
              )}
            </div>

            {/* 4A. FUNCTIONAL & MULTI-FRAME STATUS (NOT_TESTED PRESERVED) */}
            {(() => {
              const actEv =
                activeDisplayedReview.review.actionAndResultEvidence;
              const multi = activeDisplayedReview.review.multiFrameComparison;
              const funcBadge = describeFunctionalPassBadge(actEv);
              return (
                <div
                  style={{
                    border: `2px solid ${funcBadge.border}`,
                    backgroundColor: "#ffffff",
                    borderRadius: "10px",
                    padding: "14px 16px",
                    marginBottom: "18px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "10px",
                      alignItems: "center",
                      marginBottom: "8px",
                    }}
                  >
                    <strong style={{ fontSize: "17px" }}>
                      Functional &amp; Multi-Frame Status:
                    </strong>
                    <span
                      style={{
                        ...pillBaseStyle,
                        backgroundColor: funcBadge.bg,
                        color: funcBadge.fg,
                        border: `1px solid ${funcBadge.border}`,
                      }}
                    >
                      {funcBadge.label}
                    </span>
                    <span
                      style={{
                        ...pillBaseStyle,
                        backgroundColor: "#f1f5f9",
                        color: "#334155",
                        border: "1px solid #cbd5e1",
                      }}
                    >
                      Purchase-Path Acceptance:{" "}
                      {actEv?.purchasePathAcceptanceEstablished
                        ? "ESTABLISHED"
                        : "NOT ESTABLISHED"}
                    </span>
                  </div>
                  <div style={{ fontSize: "15px" }}>
                    {actEv?.observedResultSummary}
                  </div>
                  <div
                    style={{
                      marginTop: "6px",
                      fontSize: "14px",
                      color: "#475569",
                    }}
                  >
                    Comparing two frames or seeing a button, variant selector,
                    or cart badge is never automatic proof that a button,
                    selection, cart, or checkout works.{" "}
                    {actEv?.authorityBoundaryNote}
                  </div>

                  {multi?.comparisonAvailable && (
                    <div
                      style={{
                        marginTop: "12px",
                        paddingTop: "10px",
                        borderTop: "1px solid #e2e8f0",
                        fontSize: "15px",
                      }}
                    >
                      <div>
                        <strong>Compared Against Prior Frame:</strong>{" "}
                        <code>{multi.comparedAgainstCaptureRef}</code> (
                        <code>{multi.comparedAgainstReportId}</code>) |{" "}
                        <strong>Change Type:</strong>{" "}
                        <code>{multi.changeClassification}</code>
                      </div>
                      {Array.isArray(multi.observedVisualChanges) &&
                        multi.observedVisualChanges.length > 0 && (
                          <ul style={{ margin: "8px 0", paddingLeft: "22px" }}>
                            {multi.observedVisualChanges.map((chg, idx) => (
                              <li key={`vchg_${idx}`}>
                                {chg.description}{" "}
                                <span
                                  style={{
                                    fontSize: "13px",
                                    color: "#475569",
                                  }}
                                >
                                  (
                                  {formatRegionPercentText(chg.currentRegion)} •
                                  Refs:{" "}
                                  {(chg.supportingObservationIds || []).join(
                                    ", "
                                  )}
                                  )
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      <div style={{ fontSize: "14px", color: "#475569" }}>
                        <strong>Comparison Limitation:</strong>{" "}
                        {multi.comparisonLimitation}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 4B. OBSERVED VIEWPORT PIXELS */}
            <div
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "10px",
                padding: "14px 16px",
                marginBottom: "18px",
              }}
            >
              <div style={{ marginBottom: "8px" }}>
                <span
                  style={{
                    ...pillBaseStyle,
                    backgroundColor: "#dbeafe",
                    color: "#1e40af",
                    marginRight: "8px",
                  }}
                >
                  VISIBLE PIXEL OBSERVATIONS
                </span>
                <strong>
                  {
                    activeDisplayedReview.review.pixelObservations
                      ?.viewportSummary
                  }
                </strong>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "10px",
                  marginTop: "10px",
                }}
              >
                {(
                  activeDisplayedReview.review.pixelObservations
                    ?.observations || []
                ).map((obs) => (
                  <div
                    key={obs.observationId}
                    style={{
                      padding: "10px 12px",
                      backgroundColor: "#f8fafc",
                      border: "1px solid #e2e8f0",
                      borderRadius: "8px",
                      fontSize: "15px",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: "8px",
                        alignItems: "center",
                      }}
                    >
                      <code>{obs.observationId}</code>
                      <span
                        style={{
                          ...pillBaseStyle,
                          backgroundColor: "#e2e8f0",
                          color: "#1e293b",
                          fontSize: "12px",
                        }}
                      >
                        {obs.category}
                      </span>
                      <span style={{ fontSize: "13px", color: "#475569" }}>
                        [{formatRegionPercentText(obs.region)}]
                      </span>
                    </div>
                    <div style={{ marginTop: "4px" }}>{obs.description}</div>
                    {obs.visibleQuote !== null && (
                      <div
                        style={{
                          marginTop: "4px",
                          fontSize: "14px",
                          color: "#0f172a",
                        }}
                      >
                        <strong>Readable Quote (Untrusted Page Text):</strong>{" "}
                        &ldquo;{obs.visibleQuote}&rdquo;
                      </div>
                    )}
                    <div
                      style={{
                        marginTop: "4px",
                        fontSize: "13px",
                        color: "#64748b",
                      }}
                    >
                      <strong>Limitation:</strong> {obs.limitation}
                    </div>
                  </div>
                ))}
              </div>

              {Array.isArray(
                activeDisplayedReview.review.pixelObservations
                  ?.notVisibleInCurrentFrame
              ) &&
                activeDisplayedReview.review.pixelObservations
                  .notVisibleInCurrentFrame.length > 0 && (
                  <div style={{ marginTop: "12px", fontSize: "14px" }}>
                    <strong>Not Visible in This Viewport Frame:</strong>
                    <ul style={{ margin: "4px 0 0 0", paddingLeft: "22px" }}>
                      {activeDisplayedReview.review.pixelObservations.notVisibleInCurrentFrame.map(
                        (nv, idx) => (
                          <li key={`nv_${idx}`}>{nv}</li>
                        )
                      )}
                    </ul>
                  </div>
                )}
            </div>

            {/* 4C. SERVER SAVED SOURCE CONTEXT COMPARISON */}
            <div
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "10px",
                padding: "14px 16px",
                marginBottom: "18px",
              }}
            >
              <div style={{ marginBottom: "10px" }}>
                <span
                  style={{
                    ...pillBaseStyle,
                    backgroundColor: "#dcfce7",
                    color: "#166534",
                    marginRight: "8px",
                  }}
                >
                  SERVER SAVED BASELINE vs. VISIBLE PIXELS
                </span>
                <strong>Contextual Baseline Check</strong>
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "8px",
                }}
              >
                {(
                  activeDisplayedReview.review.sourceContextComparison || []
                ).map((cmp, idx) => {
                  const pill = describeSourceComparisonPill(cmp.status);
                  return (
                    <div
                      key={`scmp_${idx}_${cmp.factKey}`}
                      style={{
                        padding: "10px 12px",
                        backgroundColor: "#f8fafc",
                        border: "1px solid #e2e8f0",
                        borderRadius: "8px",
                        fontSize: "15px",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: "8px",
                          alignItems: "center",
                        }}
                      >
                        <strong>
                          <code>{cmp.factKey}</code>
                        </strong>
                        <span
                          style={{
                            ...pillBaseStyle,
                            backgroundColor: pill.bg,
                            color: pill.fg,
                            border: `1px solid ${pill.border}`,
                            fontSize: "12px",
                          }}
                        >
                          {pill.label}
                        </span>
                        {Array.isArray(cmp.supportingObservationIds) &&
                          cmp.supportingObservationIds.length > 0 && (
                            <span
                              style={{ fontSize: "13px", color: "#475569" }}
                            >
                              Obs: {cmp.supportingObservationIds.join(", ")}
                            </span>
                          )}
                      </div>
                      {cmp.sourceFactSummary !== null && (
                        <div style={{ marginTop: "4px", fontSize: "14px" }}>
                          <strong>Saved Baseline Fact:</strong>{" "}
                          {cmp.sourceFactSummary}
                        </div>
                      )}
                      <div
                        style={{
                          marginTop: "4px",
                          fontSize: "14px",
                          color: "#334155",
                        }}
                      >
                        {cmp.evidenceNote}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* 4D. INFERRED HYPOTHESES & ADVISORY RECOMMENDATIONS */}
            <div
              style={{
                border: "1px solid #cbd5e1",
                borderRadius: "10px",
                padding: "14px 16px",
                marginBottom: "18px",
              }}
            >
              <div style={{ marginBottom: "10px" }}>
                <span
                  style={{
                    ...pillBaseStyle,
                    backgroundColor: "#f3e8ff",
                    color: "#6b21a8",
                    marginRight: "8px",
                  }}
                >
                  INFERRED HYPOTHESES &amp; ADVISORY RECOMMENDATIONS
                </span>
                <span style={{ fontSize: "14px", color: "#475569" }}>
                  (Separated from direct pixel facts; zero write/approval
                  authority)
                </span>
              </div>

              {activeDisplayedReview.review.inferencesAndRecommendations
                ?.noChangeAppropriate && (
                <div
                  style={{
                    padding: "10px 14px",
                    borderRadius: "8px",
                    backgroundColor: "#f0fdf4",
                    border: "1px solid #86efac",
                    color: "#166534",
                    marginBottom: "12px",
                  }}
                >
                  <strong>No Change Recommended:</strong>{" "}
                  {
                    activeDisplayedReview.review.inferencesAndRecommendations
                      .noChangeRationale
                  }
                </div>
              )}

              {Array.isArray(
                activeDisplayedReview.review.inferencesAndRecommendations
                  ?.inferredHypotheses
              ) &&
                activeDisplayedReview.review.inferencesAndRecommendations
                  .inferredHypotheses.length > 0 && (
                  <div style={{ marginBottom: "14px" }}>
                    <strong>Inferred Hypotheses:</strong>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "8px",
                        marginTop: "6px",
                      }}
                    >
                      {activeDisplayedReview.review.inferencesAndRecommendations.inferredHypotheses.map(
                        (hyp) => (
                          <div
                            key={hyp.hypothesisId}
                            style={{
                              padding: "10px 12px",
                              backgroundColor: "#faf5ff",
                              border: "1px solid #d8b4fe",
                              borderRadius: "8px",
                              fontSize: "15px",
                            }}
                          >
                            <div>
                              <code>{hyp.hypothesisId}</code>{" "}
                              <strong>
                                [Confidence: {hyp.confidence} • Obs:{" "}
                                {(hyp.supportingObservationIds || []).join(
                                  ", "
                                )}
                                ]
                              </strong>
                            </div>
                            <div style={{ marginTop: "4px" }}>
                              {hyp.hypothesis}
                            </div>
                            <div
                              style={{
                                marginTop: "4px",
                                fontSize: "13px",
                                color: "#581c87",
                              }}
                            >
                              <strong>Uncertainty:</strong>{" "}
                              {hyp.uncertaintyNote}
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </div>
                )}

              {Array.isArray(
                activeDisplayedReview.review.inferencesAndRecommendations
                  ?.recommendations
              ) &&
                activeDisplayedReview.review.inferencesAndRecommendations
                  .recommendations.length > 0 && (
                  <div>
                    <strong>Advisory Recommendations:</strong>
                    <div
                      style={{
                        display: "flex",
                        flexDirection: "column",
                        gap: "10px",
                        marginTop: "6px",
                      }}
                    >
                      {activeDisplayedReview.review.inferencesAndRecommendations.recommendations.map(
                        (rec) => {
                          const pPill = describePriorityPill(rec.priority);
                          return (
                            <div
                              key={rec.recommendationId}
                              style={{
                                padding: "10px 12px",
                                backgroundColor: "#f8fafc",
                                border: "1px solid #cbd5e1",
                                borderRadius: "8px",
                                fontSize: "15px",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  gap: "8px",
                                  alignItems: "center",
                                }}
                              >
                                <code>{rec.recommendationId}</code>
                                <span
                                  style={{
                                    ...pillBaseStyle,
                                    backgroundColor: pPill.bg,
                                    color: pPill.fg,
                                    border: `1px solid ${pPill.border}`,
                                    fontSize: "12px",
                                  }}
                                >
                                  {pPill.label}
                                </span>
                                <span
                                  style={{
                                    fontSize: "13px",
                                    color: "#475569",
                                  }}
                                >
                                  Advisory Only
                                </span>
                              </div>
                              <div style={{ marginTop: "4px" }}>
                                <strong>Proposed Change:</strong>{" "}
                                {rec.proposedChange}
                              </div>
                              <div
                                style={{
                                  marginTop: "4px",
                                  fontSize: "14px",
                                  color: "#334155",
                                }}
                              >
                                <strong>Evidence:</strong> {rec.evidence}
                              </div>
                              <div
                                style={{
                                  marginTop: "4px",
                                  fontSize: "14px",
                                  color: "#334155",
                                }}
                              >
                                <strong>Expected Visible Outcome:</strong>{" "}
                                {rec.expectedVisibleOutcome}
                              </div>
                              {rec.nextNeededObservation && (
                                <div
                                  style={{
                                    marginTop: "4px",
                                    fontSize: "13px",
                                    color: "#475569",
                                  }}
                                >
                                  <strong>Next Observation Needed:</strong>{" "}
                                  {rec.nextNeededObservation}
                                </div>
                              )}
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>
                )}
            </div>

            {/* 4E. STRENGTHS, LIMITATIONS & MISSING EVIDENCE */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                gap: "14px",
              }}
            >
              <div
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "10px",
                  padding: "12px 14px",
                  fontSize: "14px",
                }}
              >
                <strong>Observed Strengths</strong>
                {Array.isArray(activeDisplayedReview.review.strengths) &&
                activeDisplayedReview.review.strengths.length > 0 ? (
                  <ul style={{ margin: "6px 0 0 0", paddingLeft: "20px" }}>
                    {activeDisplayedReview.review.strengths.map((st, idx) => (
                      <li key={`str_${idx}`}>
                        {st.description}{" "}
                        <span style={{ color: "#475569", fontSize: "12px" }}>
                          ({(st.supportingObservationIds || []).join(", ")})
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div style={{ marginTop: "6px", color: "#64748b" }}>
                    None listed.
                  </div>
                )}
              </div>

              <div
                style={{
                  border: "1px solid #cbd5e1",
                  borderRadius: "10px",
                  padding: "12px 14px",
                  fontSize: "14px",
                }}
              >
                <strong>Limitations &amp; Missing Evidence</strong>
                <ul style={{ margin: "6px 0 0 0", paddingLeft: "20px" }}>
                  {(activeDisplayedReview.review.limitations || []).map(
                    (lim, idx) => (
                      <li key={`lim_${idx}`}>{lim}</li>
                    )
                  )}
                  {(activeDisplayedReview.review.missingEvidence || []).map(
                    (me, idx) => (
                      <li key={`me_${idx}`}>
                        <strong>Missing evidence:</strong> {me}
                      </li>
                    )
                  )}
                </ul>
              </div>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}