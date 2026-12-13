// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 DRAFT HANDOFF PULL CONTROLLER (CLIENT MODULE)
// File: app/utils/bench-v2.draft-handoff-client.jsx
//
// Explicit operator-initiated volatile draft handoff pull hook:
// - Strictly click-driven: ZERO background polling, ZERO URL query packets,
//   ZERO route navigation/remounts, and ZERO blind retries of uncertain or
//   expired claim leases.
// - Captures all 4 trusted Bench preconditions synchronously via
//   `captureImportPreconditions()` BEFORE dispatching async `claim_for_import`.
// - Rechecks mounted, activeProductId, benchSessionId, product-switching, and
//   concurrent busy state immediately on claim response.
// - Delegates 100% of packet validation and unapproved draft staging
//   (`approved: false, saved: false`) to `applyExternalJsonDraftPacket(...)`
//   in `bench-v2.json-draft-importer.jsx` (sole validator/stager).
// - Always posts `record_receipt` with the 48-hex `claimToken` to finalize
//   the volatile server slot while keeping post-render `live_bench_state`
//   telemetry distinct from client receipt, human approval, and Shopify Save.
// ==========================================================================

import { useState, useEffect, useRef, useCallback } from "react";
import { isExactProductGid } from "./bench-v2.contract.jsx";

export const BENCH_V2_DRAFT_HANDOFF_ENDPOINT_PATH = "/api/bench-v2-draft-handoff";

const HANDOFF_CLAIM_FETCH_TIMEOUT_MS = 10000;
const HANDOFF_RECEIPT_FETCH_TIMEOUT_MS = 8000;
const CLAIM_TOKEN_HEX_REGEX = /^[a-f0-9]{48}$/;
const MAX_RECEIPT_REJECTION_REASONS = 50;

function buildFrozenDraftHandoffStatus({
  tone = "info",
  outcome = "no_pending_handoff",
  title = "",
  message = "",
  handoffId = null,
  packetId = null,
  productId = null,
  benchSessionId = null,
  sourceLabel = null,
  stagedCount = 0,
  stagedDestinations = [],
  rejectionReasons = [],
  clientReceiptRecorded = false,
  receiptStatusNote = null,
  errorCode = null,
  completedAt = new Date().toISOString()
}) {
  const frozenDestinations = Object.freeze(
    Array.isArray(stagedDestinations)
      ? stagedDestinations
          .filter((d) => typeof d === "string" && d.trim() !== "")
          .map((d) => d.trim())
      : []
  );
  const frozenReasons = Object.freeze(
    Array.isArray(rejectionReasons)
      ? rejectionReasons
          .filter((r) => typeof r === "string" && r.trim() !== "")
          .map((r) => r.trim())
      : []
  );

  return Object.freeze({
    tone,
    outcome,
    title: typeof title === "string" ? title : "",
    message: typeof message === "string" ? message : "",
    handoffId:
      typeof handoffId === "string" && handoffId.trim() !== ""
        ? handoffId.trim()
        : null,
    packetId:
      typeof packetId === "string" && packetId.trim() !== ""
        ? packetId.trim()
        : null,
    productId:
      typeof productId === "string" && productId.trim() !== ""
        ? productId.trim()
        : null,
    benchSessionId:
      typeof benchSessionId === "string" && benchSessionId.trim() !== ""
        ? benchSessionId.trim()
        : null,
    sourceLabel:
      typeof sourceLabel === "string" && sourceLabel.trim() !== ""
        ? sourceLabel.trim()
        : null,
    stagedCount:
      typeof stagedCount === "number" &&
      Number.isSafeInteger(stagedCount) &&
      stagedCount >= 0
        ? stagedCount
        : 0,
    stagedDestinations: frozenDestinations,
    rejectionReasons: frozenReasons,
    clientReceiptRecorded: Boolean(clientReceiptRecorded),
    receiptStatusNote:
      typeof receiptStatusNote === "string" && receiptStatusNote.trim() !== ""
        ? receiptStatusNote.trim()
        : null,
    errorCode:
      typeof errorCode === "string" && errorCode.trim() !== ""
        ? errorCode.trim()
        : null,
    completedAt:
      typeof completedAt === "string" && completedAt.trim() !== ""
        ? completedAt.trim()
        : new Date().toISOString(),
    approved: false,
    saved: false
  });
}

async function postDraftHandoffJson(payload, timeoutMs, { useKeepalive = false } = {}) {
  const controller =
    typeof AbortController !== "undefined" ? new AbortController() : null;
  let timedOut = false;

  const timeoutId = setTimeout(() => {
    timedOut = true;
    if (controller) {
      try {
        controller.abort();
      } catch {
        // Ignore timeout abort error
      }
    }
  }, timeoutMs);

  try {
    const response = await fetch(BENCH_V2_DRAFT_HANDOFF_ENDPOINT_PATH, {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify(payload),
      ...(useKeepalive ? { keepalive: true } : {}),
      ...(controller ? { signal: controller.signal } : {})
    });

    const contentType = response.headers.get("content-type") || "";
    let parsedJson = null;
    if (contentType.toLowerCase().includes("application/json")) {
      try {
        parsedJson = await response.json();
      } catch {
        parsedJson = null;
      }
    }

    return {
      transportOk: true,
      timedOut: false,
      httpStatus: response.status,
      redirected: Boolean(response.redirected),
      parsedJson,
      networkErrorMessage: null
    };
  } catch (err) {
    return {
      transportOk: false,
      timedOut,
      httpStatus: 0,
      redirected: false,
      parsedJson: null,
      networkErrorMessage:
        typeof err?.message === "string" && err.message.trim() !== ""
          ? err.message.trim()
          : "Network request failed"
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export function useBenchV2DraftHandoffPull({
  activeProductId,
  activeProductIdRef,
  benchSessionIdRef,
  currentBaselineRef,
  isSwitchingSelectedProductRef,
  isAnyOperationBusyRef,
  isJsonImportBusy = false,
  captureImportPreconditions,
  applyExternalJsonDraftPacket,
  setClientPrevalidationBanner = null
}) {
  const [isDraftHandoffPullBusy, setIsDraftHandoffPullBusy] = useState(false);
  const [draftHandoffStatusByProduct, setDraftHandoffStatusByProduct] = useState({});

  const isMountedRef = useRef(true);
  const isDraftHandoffPullBusyRef = useRef(false);
  const isJsonImportBusyRef = useRef(Boolean(isJsonImportBusy));
  isJsonImportBusyRef.current = Boolean(isJsonImportBusy);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      isDraftHandoffPullBusyRef.current = false;
    };
  }, []);

  const recordStatusForProduct = useCallback((targetProductId, statusRecord) => {
    if (!isMountedRef.current || !targetProductId) {
      return statusRecord;
    }
    setDraftHandoffStatusByProduct((prev) => ({
      ...prev,
      [targetProductId]: statusRecord
    }));
    return statusRecord;
  }, []);

  const handleDismissDraftHandoffStatus = useCallback(() => {
    setDraftHandoffStatusByProduct((prev) => {
      if (!Object.prototype.hasOwnProperty.call(prev, activeProductId)) {
        return prev;
      }
      const next = { ...prev };
      delete next[activeProductId];
      return next;
    });
  }, [activeProductId]);

  const handlePullSidekickDrafts = useCallback(
    async (_event = undefined) => {
      if (isDraftHandoffPullBusyRef.current) {
        return null;
      }

      const liveProductIdAtClick = activeProductIdRef?.current || activeProductId;
      const liveSessionIdAtClick =
        typeof benchSessionIdRef?.current === "string"
          ? benchSessionIdRef.current.trim()
          : "";
      const fallbackStatusKey = isExactProductGid(liveProductIdAtClick)
        ? liveProductIdAtClick
        : activeProductId;

      if (
        Boolean(isAnyOperationBusyRef?.current) ||
        Boolean(isJsonImportBusyRef.current) ||
        Boolean(isSwitchingSelectedProductRef?.current)
      ) {
        return recordStatusForProduct(
          fallbackStatusKey,
          buildFrozenDraftHandoffStatus({
            tone: "warning",
            outcome: "precondition_blocked",
            title: "Cannot Pull Sidekick Drafts While Bench Is Busy",
            message:
              "Wait for Save, AI Scan, Reference Choices, JSON Import, or Product Switch to finish before pulling Sidekick drafts.",
            productId: fallbackStatusKey,
            benchSessionId: liveSessionIdAtClick || null,
            errorCode: "bench_operation_busy"
          })
        );
      }

      if (!isExactProductGid(liveProductIdAtClick) || !liveSessionIdAtClick) {
        return recordStatusForProduct(
          fallbackStatusKey,
          buildFrozenDraftHandoffStatus({
            tone: "error",
            outcome: "precondition_blocked",
            title: "Cannot Pull Sidekick Drafts: Missing Product or Session Binding",
            message:
              "An active Shopify Product GID and Bench V2 session ID are required before claiming a Sidekick draft handoff.",
            productId: fallbackStatusKey,
            benchSessionId: liveSessionIdAtClick || null,
            errorCode: "missing_product_or_session"
          })
        );
      }

      const liveMergedBaselineAtClick = currentBaselineRef?.current || null;
      if (
        !liveMergedBaselineAtClick ||
        liveMergedBaselineAtClick.productId !== liveProductIdAtClick
      ) {
        return recordStatusForProduct(
          liveProductIdAtClick,
          buildFrozenDraftHandoffStatus({
            tone: "warning",
            outcome: "precondition_blocked",
            title: "Product Baseline Not Ready",
            message:
              "Load or reload the selected product baseline before pulling Sidekick drafts (no server handoff was consumed).",
            productId: liveProductIdAtClick,
            benchSessionId: liveSessionIdAtClick,
            errorCode: "baseline_not_loaded"
          })
        );
      }

      if (
        typeof captureImportPreconditions !== "function" ||
        typeof applyExternalJsonDraftPacket !== "function"
      ) {
        return recordStatusForProduct(
          liveProductIdAtClick,
          buildFrozenDraftHandoffStatus({
            tone: "error",
            outcome: "precondition_blocked",
            title: "JSON Draft Importer Seam Unavailable",
            message:
              "Internal importer preconditions or staging callback is missing; use manual JSON Draft Import.",
            productId: liveProductIdAtClick,
            benchSessionId: liveSessionIdAtClick,
            errorCode: "importer_seam_missing"
          })
        );
      }

      if (typeof setClientPrevalidationBanner === "function") {
        setClientPrevalidationBanner(null);
      }

      // Capture all 4 trusted preconditions SYNCHRONOUSLY before any async boundary
      const startPreconditions = captureImportPreconditions();
      const expectedProductIdAtStart = startPreconditions?.expectedProductIdAtStart || null;
      const expectedSessionIdAtStart = startPreconditions?.expectedSessionIdAtStart || null;
      const expectedContextSigAtStart = startPreconditions?.expectedContextSigAtStart || null;
      const expectedPolicySigAtStart = startPreconditions?.expectedPolicySigAtStart || null;

      if (
        expectedProductIdAtStart !== liveProductIdAtClick ||
        expectedSessionIdAtStart !== liveSessionIdAtClick
      ) {
        return recordStatusForProduct(
          liveProductIdAtClick,
          buildFrozenDraftHandoffStatus({
            tone: "error",
            outcome: "precondition_blocked",
            title: "Bench Context Changed Before Claim Dispatch",
            message:
              "Active product or Bench session changed before claim dispatch; 0 handoffs claimed and 0 drafts staged.",
            productId: liveProductIdAtClick,
            benchSessionId: liveSessionIdAtClick,
            errorCode: "pre_dispatch_context_drift"
          })
        );
      }

      isDraftHandoffPullBusyRef.current = true;
      setIsDraftHandoffPullBusy(true);

      try {
        const claimTransport = await postDraftHandoffJson(
          {
            intent: "claim_for_import",
            productId: expectedProductIdAtStart,
            benchSessionId: expectedSessionIdAtStart
          },
          HANDOFF_CLAIM_FETCH_TIMEOUT_MS
        );

        if (!claimTransport.transportOk) {
          const uncertainCode = claimTransport.timedOut
            ? "claim_timeout_uncertain"
            : "claim_network_uncertain";
          return recordStatusForProduct(
            expectedProductIdAtStart,
            buildFrozenDraftHandoffStatus({
              tone: "error",
              outcome: "claim_transport_uncertain",
              title: claimTransport.timedOut
                ? "Sidekick Draft Claim Timed Out (Outcome Uncertain — No Auto-Retry)"
                : "Sidekick Draft Claim Network Error (Outcome Uncertain — No Auto-Retry)",
              message: claimTransport.timedOut
                ? `Claim request timed out after ${HANDOFF_CLAIM_FETCH_TIMEOUT_MS}ms. Because a server claim lease may have started, automatic retry is blocked. Sync for Sidekick or use manual Import JSON Drafts if needed.`
                : `Claim request failed (${claimTransport.networkErrorMessage}). Automatic retry is blocked to prevent blind-retry hazards. You can still paste or load a .json packet manually.`,
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              errorCode: uncertainCode
            })
          );
        }

        const {
          httpStatus: claimHttpStatus,
          redirected: claimRedirected,
          parsedJson: parsedClaim
        } = claimTransport;

        if (
          claimRedirected ||
          claimHttpStatus === 401 ||
          claimHttpStatus === 403 ||
          !parsedClaim ||
          typeof parsedClaim !== "object"
        ) {
          const authCode =
            parsedClaim?.code ||
            (claimRedirected || claimHttpStatus === 401 || claimHttpStatus === 403
              ? "auth_or_origin_rejected"
              : `claim_http_${claimHttpStatus}`);
          return recordStatusForProduct(
            expectedProductIdAtStart,
            buildFrozenDraftHandoffStatus({
              tone: "error",
              outcome: "claim_failed",
              title: "Sidekick Draft Claim Rejected by Server Boundary",
              message:
                parsedClaim?.message ||
                (claimRedirected
                  ? "Handoff claim request was redirected (embedded session authentication required)."
                  : `Handoff claim endpoint returned HTTP ${claimHttpStatus}.`),
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              errorCode: authCode
            })
          );
        }

        if (claimHttpStatus === 404 || parsedClaim.code === "no_active_handoff_in_process_ram") {
          return recordStatusForProduct(
            expectedProductIdAtStart,
            buildFrozenDraftHandoffStatus({
              tone: "warning",
              outcome: "no_pending_handoff",
              title: "No Pending Sidekick Draft Packet in Server RAM",
              message:
                parsedClaim.message ||
                "No pending Sidekick draft packet is currently queued in process RAM for this product and Bench session. Ask Sidekick to stage a fresh packet for the latest synced Bench snapshot, or use Import JSON Drafts manually.",
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              errorCode: parsedClaim.code || "no_active_handoff_in_process_ram"
            })
          );
        }

        if (claimHttpStatus === 409 || parsedClaim.status === "conflict") {
          return recordStatusForProduct(
            expectedProductIdAtStart,
            buildFrozenDraftHandoffStatus({
              tone: "warning",
              outcome: "claim_conflict",
              title: "Sidekick Draft Handoff Claim Conflict (No Retry Performed)",
              message:
                parsedClaim.message ||
                `Handoff claim returned HTTP 409 (${parsedClaim.code || "conflict"}). Inspect current drafts or issue a new packetId after syncing Bench state.`,
              handoffId: parsedClaim.handoffId || null,
              packetId: parsedClaim.packetId || null,
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              errorCode: parsedClaim.code || "claim_conflict"
            })
          );
        }

        if (
          claimHttpStatus !== 200 ||
          parsedClaim.ok !== true ||
          parsedClaim.status !== "claimed_for_import"
        ) {
          return recordStatusForProduct(
            expectedProductIdAtStart,
            buildFrozenDraftHandoffStatus({
              tone: "error",
              outcome: "claim_failed",
              title: "Unable to Claim Sidekick Draft Packet",
              message:
                parsedClaim.message ||
                `Unexpected response from draft handoff endpoint (HTTP ${claimHttpStatus}).`,
              handoffId: parsedClaim.handoffId || null,
              packetId: parsedClaim.packetId || null,
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              errorCode: parsedClaim.code || `claim_http_${claimHttpStatus}`
            })
          );
        }

        const claimedHandoffId =
          typeof parsedClaim.handoffId === "string" ? parsedClaim.handoffId.trim() : "";
        const claimedPacketId =
          typeof parsedClaim.packetId === "string" ? parsedClaim.packetId.trim() : "";
        const claimedToken =
          typeof parsedClaim.claimToken === "string" ? parsedClaim.claimToken.trim() : "";
        const claimedRawJsonText =
          typeof parsedClaim.rawJsonText === "string" ? parsedClaim.rawJsonText : "";
        const claimedSourceLabel =
          typeof parsedClaim.sourceLabel === "string" &&
          parsedClaim.sourceLabel.trim() !== ""
            ? parsedClaim.sourceLabel.trim()
            : "Sidekick Correction Plan";

        if (
          !claimedHandoffId ||
          !claimedPacketId ||
          !CLAIM_TOKEN_HEX_REGEX.test(claimedToken) ||
          parsedClaim.productId !== expectedProductIdAtStart ||
          parsedClaim.benchSessionId !== expectedSessionIdAtStart ||
          claimedRawJsonText.trim() === ""
        ) {
          return recordStatusForProduct(
            expectedProductIdAtStart,
            buildFrozenDraftHandoffStatus({
              tone: "error",
              outcome: "claim_failed",
              title: "Malformed Claim Payload From Server",
              message:
                "Claimed handoff response was missing required correlation bindings or packet JSON; 0 drafts were staged.",
              handoffId: claimedHandoffId || null,
              packetId: claimedPacketId || null,
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              errorCode: "malformed_claim_response"
            })
          );
        }

        // Post-await lifecycle, product, session, and busy recheck BEFORE staging
        if (!isMountedRef.current) {
          void postDraftHandoffJson(
            {
              intent: "record_receipt",
              handoffId: claimedHandoffId,
              packetId: claimedPacketId,
              claimToken: claimedToken,
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              outcome: "rejected",
              stagedCount: 0,
              stagedDestinations: [],
              rejectionReasons: [
                "Bench V2 unmounted while claim response was in flight; 0 drafts were staged."
              ],
              completedAt: new Date().toISOString()
            },
            HANDOFF_RECEIPT_FETCH_TIMEOUT_MS,
            { useKeepalive: true }
          );
          return null;
        }

        const liveProductAfterClaim = activeProductIdRef?.current || null;
        const liveSessionAfterClaim =
          typeof benchSessionIdRef?.current === "string"
            ? benchSessionIdRef.current.trim()
            : "";
        const isSwitchingAfterClaim = Boolean(isSwitchingSelectedProductRef?.current);
        const isBusyAfterClaim = Boolean(
          isAnyOperationBusyRef?.current || isJsonImportBusyRef.current
        );

        if (
          liveProductAfterClaim !== expectedProductIdAtStart ||
          liveSessionAfterClaim !== expectedSessionIdAtStart ||
          isSwitchingAfterClaim ||
          isBusyAfterClaim
        ) {
          const driftReason = isBusyAfterClaim
            ? "Another Bench operation became active while claiming the Sidekick draft handoff; 0 drafts were staged."
            : "Active product or Bench session changed while claiming the Sidekick draft handoff; 0 drafts were staged.";
          const driftCompletedAt = new Date().toISOString();

          const driftReceiptTransport = await postDraftHandoffJson(
            {
              intent: "record_receipt",
              handoffId: claimedHandoffId,
              packetId: claimedPacketId,
              claimToken: claimedToken,
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              outcome: "rejected",
              stagedCount: 0,
              stagedDestinations: [],
              rejectionReasons: [driftReason],
              completedAt: driftCompletedAt
            },
            HANDOFF_RECEIPT_FETCH_TIMEOUT_MS
          );

          const driftReceiptRecorded = Boolean(
            driftReceiptTransport.transportOk &&
              driftReceiptTransport.httpStatus === 200 &&
              driftReceiptTransport.parsedJson?.ok === true
          );

          return recordStatusForProduct(
            expectedProductIdAtStart,
            buildFrozenDraftHandoffStatus({
              tone: "error",
              outcome: "rejected",
              title: "Aborted Sidekick Draft Pull: Bench State Changed Mid-Claim",
              message: driftReason,
              handoffId: claimedHandoffId,
              packetId: claimedPacketId,
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              sourceLabel: claimedSourceLabel,
              stagedCount: 0,
              stagedDestinations: [],
              rejectionReasons: [driftReason],
              clientReceiptRecorded: driftReceiptRecorded,
              receiptStatusNote: driftReceiptRecorded
                ? "Rejection receipt recorded on volatile handoff slot."
                : "Volatile handoff rejection receipt could not be confirmed; local drafts remain unchanged (0 staged).",
              errorCode: "post_claim_state_drift",
              completedAt: driftCompletedAt
            })
          );
        }

        // Delegate 100% of packet validation & unapproved staging to sole importer owner
        const importSourceName = `${claimedSourceLabel} [${claimedHandoffId}]`;
        const importReport = applyExternalJsonDraftPacket({
          rawJsonText: claimedRawJsonText,
          sourceName: importSourceName,
          expectedProductIdAtStart,
          expectedSessionIdAtStart,
          expectedContextSigAtStart,
          expectedPolicySigAtStart
        });

        const rawStagedDestinations = Array.isArray(importReport?.stagedDestinations)
          ? importReport.stagedDestinations
              .filter((d) => typeof d === "string" && d.trim() !== "")
              .map((d) => d.trim())
          : [];

        const didStageUnapprovedDrafts = Boolean(
          importReport &&
            importReport.ok === true &&
            typeof importReport.stagedCount === "number" &&
            importReport.stagedCount > 0 &&
            rawStagedDestinations.length === importReport.stagedCount
        );

        const receiptOutcome = didStageUnapprovedDrafts
          ? "staged_unapproved"
          : "rejected";
        const receiptStagedCount = didStageUnapprovedDrafts
          ? rawStagedDestinations.length
          : 0;
        const receiptDestinations = didStageUnapprovedDrafts
          ? rawStagedDestinations
          : [];

        const rawRejections = Array.isArray(importReport?.rejectionReasons)
          ? importReport.rejectionReasons
              .filter((r) => typeof r === "string" && r.trim() !== "")
              .slice(0, MAX_RECEIPT_REJECTION_REASONS)
          : [];
        const receiptRejections = didStageUnapprovedDrafts
          ? []
          : rawRejections.length > 0
            ? rawRejections
            : [
                typeof importReport?.summary === "string" &&
                importReport.summary.trim() !== ""
                  ? importReport.summary.trim()
                  : "JSON draft packet failed atomic Bench V2 validation; 0 drafts staged."
              ];

        const receiptCompletedAt =
          typeof importReport?.completedAt === "string" &&
          importReport.completedAt.trim() !== ""
            ? importReport.completedAt.trim()
            : new Date().toISOString();

        const receiptTransport = await postDraftHandoffJson(
          {
            intent: "record_receipt",
            handoffId: claimedHandoffId,
            packetId: claimedPacketId,
            claimToken: claimedToken,
            productId: expectedProductIdAtStart,
            benchSessionId: expectedSessionIdAtStart,
            outcome: receiptOutcome,
            stagedCount: receiptStagedCount,
            stagedDestinations: receiptDestinations,
            rejectionReasons: receiptRejections,
            completedAt: receiptCompletedAt
          },
          HANDOFF_RECEIPT_FETCH_TIMEOUT_MS
        );

        const clientReceiptRecorded = Boolean(
          receiptTransport.transportOk &&
            receiptTransport.httpStatus === 200 &&
            receiptTransport.parsedJson?.ok === true &&
            receiptTransport.parsedJson?.status === "receipt_recorded"
        );

        const receiptFailureDetail = !clientReceiptRecorded
          ? receiptTransport.parsedJson?.message ||
            (receiptTransport.timedOut
              ? "receipt POST timed out"
              : !receiptTransport.transportOk
                ? receiptTransport.networkErrorMessage
                : `receipt POST returned HTTP ${receiptTransport.httpStatus}`)
          : null;

        if (didStageUnapprovedDrafts) {
          return recordStatusForProduct(
            expectedProductIdAtStart,
            buildFrozenDraftHandoffStatus({
              tone: clientReceiptRecorded ? "success" : "warning",
              outcome: "staged_unapproved",
              title: clientReceiptRecorded
                ? `Pulled Sidekick Draft Packet (${receiptStagedCount} Unapproved Draft${
                    receiptStagedCount === 1 ? "" : "s"
                  } Staged)`
                : `Staged ${receiptStagedCount} Unapproved Sidekick Draft${
                    receiptStagedCount === 1 ? "" : "s"
                  } (Server Receipt Unconfirmed)`,
              message: clientReceiptRecorded
                ? `Staged ${receiptStagedCount} unapproved draft${
                    receiptStagedCount === 1 ? "" : "s"
                  } from packet "${claimedPacketId}". Nothing was auto-approved or saved to Shopify. Review each field below, check Approve on fields you want to keep, and allow Sync for Sidekick to publish post-render live_bench_state.`
                : `Staged ${receiptStagedCount} unapproved draft${
                    receiptStagedCount === 1 ? "" : "s"
                  } locally from packet "${claimedPacketId}" (not approved, not saved), but volatile handoff receipt could not be confirmed (${receiptFailureDetail}). Click Sync for Sidekick so post-render live_bench_state reflects the staged drafts.`,
              handoffId: claimedHandoffId,
              packetId: claimedPacketId,
              productId: expectedProductIdAtStart,
              benchSessionId: expectedSessionIdAtStart,
              sourceLabel: claimedSourceLabel,
              stagedCount: receiptStagedCount,
              stagedDestinations: receiptDestinations,
              rejectionReasons: [],
              clientReceiptRecorded,
              receiptStatusNote: clientReceiptRecorded
                ? `Client staging receipt recorded (${claimedHandoffId}); post-render live_bench_state observation remains distinct.`
                : `Volatile server receipt unconfirmed (${receiptFailureDetail}); local Bench draft state is authoritative.`,
              errorCode: clientReceiptRecorded
                ? null
                : receiptTransport.parsedJson?.code || "receipt_unconfirmed",
              completedAt: receiptCompletedAt
            })
          );
        }

        return recordStatusForProduct(
          expectedProductIdAtStart,
          buildFrozenDraftHandoffStatus({
            tone: "error",
            outcome: "rejected",
            title: "Sidekick Draft Packet Rejected (0 Drafts Staged)",
            message:
              importReport?.summary ||
              `Packet "${claimedPacketId}" failed atomic Bench V2 validation; 0 drafts were staged. See the JSON Draft Import Report banner for field-level rejection details.`,
            handoffId: claimedHandoffId,
            packetId: claimedPacketId,
            productId: expectedProductIdAtStart,
            benchSessionId: expectedSessionIdAtStart,
            sourceLabel: claimedSourceLabel,
            stagedCount: 0,
            stagedDestinations: [],
            rejectionReasons: receiptRejections,
            clientReceiptRecorded,
            receiptStatusNote: clientReceiptRecorded
              ? `Rejection receipt recorded (${claimedHandoffId}).`
              : `Volatile rejection receipt unconfirmed (${receiptFailureDetail}); 0 drafts were staged locally.`,
            errorCode: clientReceiptRecorded
              ? "packet_rejected_by_bench_validator"
              : receiptTransport.parsedJson?.code || "packet_rejected_receipt_unconfirmed",
            completedAt: receiptCompletedAt
          })
        );
      } finally {
        isDraftHandoffPullBusyRef.current = false;
        if (isMountedRef.current) {
          setIsDraftHandoffPullBusy(false);
        }
      }
    },
    [
      activeProductId,
      activeProductIdRef,
      benchSessionIdRef,
      currentBaselineRef,
      isSwitchingSelectedProductRef,
      isAnyOperationBusyRef,
      captureImportPreconditions,
      applyExternalJsonDraftPacket,
      setClientPrevalidationBanner,
      recordStatusForProduct
    ]
  );

  const currentDraftHandoffStatus = draftHandoffStatusByProduct[activeProductId] || null;

  return {
    isDraftHandoffPullBusy,
    currentDraftHandoffStatus,
    handlePullSidekickDrafts,
    handleDismissDraftHandoffStatus
  };
}