// ============================================================================
// FILE: app/utils/bench-v2.browser-review-launcher.jsx
// ROCKHOUND STUDIO — BENCH V2 BROWSER-REVIEW PAIRING LAUNCHER (CONTROLLED)
//
// Self-contained React-only launcher for minting a single-use pairing code on
// /api/browser-review (op="mint_pairing") for Canyon Red
// (gid://shopify/Product/9226849616123) and opening standalone /browser-review
// in a separate tab. Zero server/Node imports, zero retries/polling/auto-mint,
// zero draft/approval/save/scan mutations, and zero token persistence.
// ============================================================================

import React, { useState, useEffect, useRef, useCallback } from "react";

const BROWSER_REVIEW_API_ENDPOINT = "/api/browser-review";
const BROWSER_REVIEW_STANDALONE_PATH = "/browser-review";
const BROWSER_REVIEW_EXPECTED_PURPOSE = "bench_v2_browser_review";
const CANYON_RED_PRODUCT_GID = "gid://shopify/Product/9226849616123";

const MINT_REQUEST_TIMEOUT_MS = 10000;
const MAX_RESPONSE_BODY_BYTES = 128 * 1024;
const MAX_SAFE_TIMER_DELAY_MS = 2147483647;

const PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
const PAIRING_CODE_DISPLAY_REGEX =
  /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
const SAFE_DISPLAY_TEXT_REGEX = /^[^\u0000-\u001F\u007F]*$/;

const TIMEOUT_SENTINEL = Symbol("bench_v2_browser_review_mint_timeout");

function isPlainRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function cleanSafeLabelText(rawVal, maxChars = 180) {
  if (typeof rawVal !== "string") {
    return null;
  }
  const stripped = rawVal.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  if (!stripped || !SAFE_DISPLAY_TEXT_REGEX.test(stripped)) {
    return null;
  }
  return stripped.length <= maxChars
    ? stripped
    : `${stripped.slice(0, maxChars)}…`;
}

function parseFiniteExpiryMs(rawExpiresAt) {
  if (typeof rawExpiresAt !== "string" || !rawExpiresAt.trim()) {
    return null;
  }
  const parsedMs = Date.parse(rawExpiresAt.trim());
  return Number.isFinite(parsedMs) ? parsedMs : null;
}

function isFutureTimestampIso(rawExpiresAt, nowMs) {
  const parsedMs = parseFiniteExpiryMs(rawExpiresAt);
  return parsedMs !== null && parsedMs > nowMs;
}

function raceWithDeadlinePromise(workPromise, deadlineSignalPromise) {
  const guardedWork = Promise.resolve(workPromise);
  // Attach no-op catch so a late rejection after timeout never triggers unhandledrejection
  guardedWork.catch(() => {});
  return Promise.race([guardedWork, deadlineSignalPromise]);
}

async function readBoundedJsonResponse(
  response,
  maxBytes,
  signal,
  deadlineSignalPromise
) {
  const clHeader = response.headers.get("content-length");
  if (typeof clHeader === "string" && clHeader.trim() !== "") {
    const declared = Number.parseInt(clHeader.trim(), 10);
    if (Number.isFinite(declared) && declared > maxBytes) {
      if (response.body && typeof response.body.cancel === "function") {
        Promise.resolve(response.body.cancel()).catch(() => {});
      }
      return { ok: false, reason: "oversize_response" };
    }
  }

  if (!response.body || typeof response.body.getReader !== "function") {
    let textOrTimeout;
    try {
      textOrTimeout = await raceWithDeadlinePromise(
        response.text(),
        deadlineSignalPromise
      );
    } catch {
      return { ok: false, reason: "unreadable_response" };
    }
    if (textOrTimeout === TIMEOUT_SENTINEL) {
      return { ok: false, reason: "timed_out" };
    }
    if (
      typeof textOrTimeout !== "string" ||
      textOrTimeout.length > maxBytes * 2
    ) {
      return { ok: false, reason: "oversize_response" };
    }
    try {
      return { ok: true, data: JSON.parse(textOrTimeout) };
    } catch {
      return { ok: false, reason: "invalid_json" };
    }
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  let totalBytes = 0;
  let text = "";

  try {
    while (true) {
      if (signal?.aborted) {
        Promise.resolve(reader.cancel()).catch(() => {});
        return { ok: false, reason: "aborted" };
      }
      const chunkOrTimeout = await raceWithDeadlinePromise(
        reader.read(),
        deadlineSignalPromise
      );
      if (chunkOrTimeout === TIMEOUT_SENTINEL) {
        Promise.resolve(reader.cancel()).catch(() => {});
        return { ok: false, reason: "timed_out" };
      }
      const { done, value } = chunkOrTimeout;
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        Promise.resolve(reader.cancel()).catch(() => {});
        return { ok: false, reason: "oversize_response" };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch {
    return {
      ok: false,
      reason: signal?.aborted ? "aborted" : "stream_error",
    };
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore lock release error
    }
  }

  try {
    return { ok: true, data: JSON.parse(text) };
  } catch {
    return { ok: false, reason: "invalid_json" };
  }
}

export default function BenchV2BrowserReviewLauncher({
  activeProductId = null,
  isAnyOperationBusy = false,
}) {
  const isMountedRef = useRef(true);
  const requestEpochRef = useRef(0);
  const activeAbortRef = useRef(null);
  const isMintingRef = useRef(false);
  const copiedResetTimerRef = useRef(null);
  const expiryTimerRef = useRef(null);
  const mintedResultSeqRef = useRef(0);

  const normalizedProductId =
    typeof activeProductId === "string" ? activeProductId.trim() : "";
  const isExactCanyonRedSelected =
    normalizedProductId === CANYON_RED_PRODUCT_GID &&
    PRODUCT_GID_REGEX.test(normalizedProductId);
  const isParentBusy = Boolean(isAnyOperationBusy);

  const activeProductIdRef = useRef(normalizedProductId);
  activeProductIdRef.current = normalizedProductId;
  const isParentBusyRef = useRef(isParentBusy);
  isParentBusyRef.current = isParentBusy;

  const [mintedPairing, setMintedPairing] = useState(null);
  const [errorBanner, setErrorBanner] = useState(null);
  const [copyFeedback, setCopyFeedback] = useState(null);
  const [isMinting, setIsMinting] = useState(false);

  const mintedPairingRef = useRef(null);
  mintedPairingRef.current = mintedPairing;

  const clearCopiedTimer = useCallback(() => {
    if (copiedResetTimerRef.current !== null) {
      clearTimeout(copiedResetTimerRef.current);
      copiedResetTimerRef.current = null;
    }
  }, []);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimerRef.current !== null) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  }, []);

  const expireOwnedMintedPairingNow = useCallback(
    (targetResultId) => {
      const current = mintedPairingRef.current;
      if (!current || current.resultId !== targetResultId) {
        return;
      }
      clearExpiryTimer();
      clearCopiedTimer();
      mintedPairingRef.current = null;
      if (
        isMountedRef.current &&
        activeProductIdRef.current === CANYON_RED_PRODUCT_GID
      ) {
        setMintedPairing(null);
        setCopyFeedback(null);
        setErrorBanner({
          code: "pairing_code_expired",
          message:
            "Single-use pairing code expired locally after its 3-minute TTL. Create a fresh pairing code when ready.",
        });
      }
    },
    [clearCopiedTimer, clearExpiryTimer]
  );

  const resetLocalTransientState = useCallback(() => {
    requestEpochRef.current += 1;
    if (activeAbortRef.current) {
      try {
        activeAbortRef.current.abort();
      } catch {
        // Ignore abort error
      }
      activeAbortRef.current = null;
    }
    isMintingRef.current = false;
    mintedPairingRef.current = null;
    clearCopiedTimer();
    clearExpiryTimer();
    if (isMountedRef.current) {
      setIsMinting(false);
      setMintedPairing(null);
      setErrorBanner(null);
      setCopyFeedback(null);
    }
  }, [clearCopiedTimer, clearExpiryTimer]);

  // Clear or invalidate any in-flight/minted state if scope leaves exact Canyon Red
  useEffect(() => {
    if (!isExactCanyonRedSelected) {
      resetLocalTransientState();
    }
  }, [isExactCanyonRedSelected, resetLocalTransientState]);

  // Local TTL expiration timer bound strictly to the current mintedPairing result identity & product scope
  useEffect(() => {
    clearExpiryTimer();

    if (!mintedPairing || !isExactCanyonRedSelected) {
      return undefined;
    }

    const ownedResultId = mintedPairing.resultId;
    const ownedEpoch = mintedPairing.ownerEpoch;
    const ownedProductId = mintedPairing.boundProductId;
    const expiresAtMs = mintedPairing.expiresAtMs;

    if (
      ownedProductId !== CANYON_RED_PRODUCT_GID ||
      typeof expiresAtMs !== "number" ||
      !Number.isFinite(expiresAtMs)
    ) {
      expireOwnedMintedPairingNow(ownedResultId);
      return undefined;
    }

    const remainingMs = expiresAtMs - Date.now();
    if (remainingMs <= 0) {
      expireOwnedMintedPairingNow(ownedResultId);
      return undefined;
    }

    const boundedDelayMs = Math.min(
      Math.max(1, Math.ceil(remainingMs)),
      MAX_SAFE_TIMER_DELAY_MS
    );

    const timerId = setTimeout(() => {
      if (expiryTimerRef.current === timerId) {
        expiryTimerRef.current = null;
      }
      if (
        !isMountedRef.current ||
        activeProductIdRef.current !== CANYON_RED_PRODUCT_GID ||
        requestEpochRef.current !== ownedEpoch
      ) {
        return;
      }
      const livePairing = mintedPairingRef.current;
      if (!livePairing || livePairing.resultId !== ownedResultId) {
        return;
      }
      if (Date.now() >= livePairing.expiresAtMs) {
        expireOwnedMintedPairingNow(ownedResultId);
      }
    }, boundedDelayMs);

    expiryTimerRef.current = timerId;

    return () => {
      clearTimeout(timerId);
      if (expiryTimerRef.current === timerId) {
        expiryTimerRef.current = null;
      }
    };
  }, [
    clearExpiryTimer,
    expireOwnedMintedPairingNow,
    isExactCanyonRedSelected,
    mintedPairing,
  ]);

  // Clean up timers, abort controllers, and held pairing state on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      requestEpochRef.current += 1;
      clearCopiedTimer();
      clearExpiryTimer();
      if (activeAbortRef.current) {
        try {
          activeAbortRef.current.abort();
        } catch {
          // Ignore unmount abort error
        }
        activeAbortRef.current = null;
      }
      isMintingRef.current = false;
      mintedPairingRef.current = null;
    };
  }, [clearCopiedTimer, clearExpiryTimer]);

  const handleMintPairingCode = useCallback(async () => {
    if (isMintingRef.current || isParentBusyRef.current) {
      return;
    }

    if (activeProductIdRef.current !== CANYON_RED_PRODUCT_GID) {
      clearExpiryTimer();
      clearCopiedTimer();
      mintedPairingRef.current = null;
      setMintedPairing(null);
      setCopyFeedback(null);
      setErrorBanner({
        code: "outside_initial_canyon_scope",
        message: `Browser review launch is currently scoped to Canyon Red (${CANYON_RED_PRODUCT_GID}). Select Canyon Red to mint a pairing code.`,
      });
      return;
    }

    if (
      typeof window === "undefined" ||
      window.isSecureContext === false ||
      typeof fetch !== "function"
    ) {
      clearExpiryTimer();
      clearCopiedTimer();
      mintedPairingRef.current = null;
      setMintedPairing(null);
      setCopyFeedback(null);
      setErrorBanner({
        code: "unavailable_browser_context",
        message:
          "Authenticated browser fetch context is unavailable; cannot mint a pairing code.",
      });
      return;
    }

    // Synchronous single-flight lock, owned epoch, AbortController, and single 10s total deadline BEFORE any await
    isMintingRef.current = true;
    requestEpochRef.current += 1;
    const myEpoch = requestEpochRef.current;
    const controller = new AbortController();
    activeAbortRef.current = controller;
    const deadlineAtMs = Date.now() + MINT_REQUEST_TIMEOUT_MS;

    clearCopiedTimer();
    clearExpiryTimer();
    mintedPairingRef.current = null;
    setIsMinting(true);
    setMintedPairing(null);
    setCopyFeedback(null);
    setErrorBanner(null);

    let timedOut = false;
    let resolveDeadlineSignal = null;
    const deadlineSignalPromise = new Promise((resolve) => {
      resolveDeadlineSignal = resolve;
    });

    const isAttemptStillCurrentAndBeforeDeadline = () =>
      Boolean(
        isMountedRef.current &&
          !timedOut &&
          !controller.signal.aborted &&
          requestEpochRef.current === myEpoch &&
          activeProductIdRef.current === CANYON_RED_PRODUCT_GID &&
          Date.now() < deadlineAtMs
      );

    const timeoutId = setTimeout(() => {
      timedOut = true;
      if (resolveDeadlineSignal) {
        resolveDeadlineSignal(TIMEOUT_SENTINEL);
      }
      // Immediately release owned busy state, abort controller, and invalidate this epoch
      // without waiting on any non-cancellable auth or bridge promise
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      try {
        controller.abort();
      } catch {
        // Ignore timeout abort error
      }
      if (requestEpochRef.current === myEpoch) {
        requestEpochRef.current += 1;
        isMintingRef.current = false;
        if (isMountedRef.current) {
          setIsMinting(false);
          if (activeProductIdRef.current === CANYON_RED_PRODUCT_GID) {
            mintedPairingRef.current = null;
            setMintedPairing(null);
            setCopyFeedback(null);
            setErrorBanner({
              code: "request_timeout",
              message:
                "Minting pairing code timed out after 10 seconds without retry (any late local response will be ignored).",
            });
          }
        }
      }
    }, MINT_REQUEST_TIMEOUT_MS);

    try {
      let explicitBearerToken = null;
      const appBridgeShop =
        typeof window.shopify === "object" && window.shopify !== null
          ? window.shopify
          : null;

      if (typeof appBridgeShop?.idToken === "function") {
        let tokenResult;
        try {
          tokenResult = await raceWithDeadlinePromise(
            appBridgeShop.idToken(),
            deadlineSignalPromise
          );
        } catch {
          if (!isAttemptStillCurrentAndBeforeDeadline()) {
            return;
          }
          setMintedPairing(null);
          setErrorBanner({
            code: "session_token_check_failed",
            message:
              "Could not acquire embedded Shopify session authentication; cannot mint a pairing code.",
          });
          return;
        }

        if (
          tokenResult === TIMEOUT_SENTINEL ||
          !isAttemptStillCurrentAndBeforeDeadline()
        ) {
          return;
        }

        const trimmedToken =
          typeof tokenResult === "string" ? tokenResult.trim() : "";
        if (
          !trimmedToken ||
          /[\r\n\u0000-\u001F\u007F]/.test(trimmedToken)
        ) {
          setMintedPairing(null);
          setErrorBanner({
            code: "missing_session_token",
            message:
              "Embedded Shopify session token is unavailable; reload the app frame and try again.",
          });
          return;
        }
        explicitBearerToken = trimmedToken;
      }

      if (!isAttemptStillCurrentAndBeforeDeadline()) {
        return;
      }

      const requestHeaders = {
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(explicitBearerToken
          ? { Authorization: `Bearer ${explicitBearerToken}` }
          : {}),
      };

      const fetchOrTimeout = await raceWithDeadlinePromise(
        fetch(BROWSER_REVIEW_API_ENDPOINT, {
          method: "POST",
          credentials: "same-origin",
          cache: "no-store",
          redirect: "error",
          headers: requestHeaders,
          body: JSON.stringify({
            op: "mint_pairing",
            productId: CANYON_RED_PRODUCT_GID,
          }),
          signal: controller.signal,
        }),
        deadlineSignalPromise
      );

      // Drop reference to fresh bearer token immediately after dispatch
      explicitBearerToken = null;

      if (
        fetchOrTimeout === TIMEOUT_SENTINEL ||
        !isAttemptStillCurrentAndBeforeDeadline()
      ) {
        return;
      }

      const response = fetchOrTimeout;
      const contentType = (
        response.headers.get("content-type") || ""
      ).toLowerCase();
      if (!contentType.includes("application/json")) {
        setMintedPairing(null);
        setErrorBanner({
          code: `http_${response.status}`,
          message: `Pairing request did not return JSON (status ${response.status}).`,
        });
        return;
      }

      const bodyRead = await readBoundedJsonResponse(
        response,
        MAX_RESPONSE_BODY_BYTES,
        controller.signal,
        deadlineSignalPromise
      );

      if (
        bodyRead.reason === "timed_out" ||
        !isAttemptStillCurrentAndBeforeDeadline()
      ) {
        return;
      }

      if (!bodyRead.ok || !isPlainRecord(bodyRead.data)) {
        setMintedPairing(null);
        setErrorBanner({
          code:
            bodyRead.reason === "aborted"
              ? "request_cancelled"
              : `http_${response.status}`,
          message:
            "Pairing response could not be parsed cleanly; no pairing code was shown.",
        });
        return;
      }

      const data = bodyRead.data;

      if (
        response.status < 200 ||
        response.status >= 300 ||
        data.ok !== true ||
        data.purpose !== BROWSER_REVIEW_EXPECTED_PURPOSE ||
        data.boundProductId !== CANYON_RED_PRODUCT_GID
      ) {
        const errCode =
          cleanSafeLabelText(data.code, 64) ||
          (response.status === 401 || response.status === 403
            ? "unauthorized_or_forbidden"
            : `http_${response.status}`);
        let friendlyMessage = "Could not mint a pairing code for Canyon Red.";
        if (response.status === 401) {
          friendlyMessage =
            "Admin session is unauthorized or expired; refresh the Shopify admin session and try again.";
        } else if (response.status === 403) {
          friendlyMessage =
            "Request origin or session permission was rejected by the server.";
        } else if (errCode === "server_baseline_incomplete") {
          friendlyMessage =
            "Server baseline read for Canyon Red was incomplete; reload baseline before minting.";
        } else if (errCode === "coordinator_memory_cap_reached") {
          friendlyMessage =
            "Browser-review session capacity is currently full in this worker; try again shortly.";
        }

        setMintedPairing(null);
        setErrorBanner({
          code: errCode,
          message: friendlyMessage,
        });
        return;
      }

      const rawCode =
        typeof data.pairingCode === "string"
          ? data.pairingCode.trim().toUpperCase()
          : "";
      const nowAfterFetchMs = Date.now();
      const parsedExpiresAtMs = parseFiniteExpiryMs(data.expiresAt);

      if (
        !PAIRING_CODE_DISPLAY_REGEX.test(rawCode) ||
        parsedExpiresAtMs === null ||
        parsedExpiresAtMs <= nowAfterFetchMs ||
        !isFutureTimestampIso(data.expiresAt, nowAfterFetchMs)
      ) {
        setMintedPairing(null);
        setErrorBanner({
          code: "invalid_pairing_response",
          message:
            "Server returned an invalid or already-expired pairing code payload.",
        });
        return;
      }

      if (!isAttemptStillCurrentAndBeforeDeadline()) {
        return;
      }

      const safeTitle =
        cleanSafeLabelText(data.boundProductTitle, 140) || "Canyon Red";
      const safeRevToken = cleanSafeLabelText(
        data.boundBaselineRevisionToken,
        80
      );
      const safeExpiresAt = data.expiresAt.trim();
      const safeTtlSeconds =
        typeof data.ttlSeconds === "number" &&
        Number.isFinite(data.ttlSeconds) &&
        data.ttlSeconds > 0
          ? Math.floor(data.ttlSeconds)
          : 180;
      const safeScopeNote = cleanSafeLabelText(data.processScopeNote, 220);

      mintedResultSeqRef.current += 1;
      const mintedRecord = {
        resultId: `mint_res_${mintedResultSeqRef.current}`,
        ownerEpoch: myEpoch,
        pairingCode: rawCode,
        boundProductId: CANYON_RED_PRODUCT_GID,
        boundProductTitle: safeTitle,
        boundBaselineRevisionToken: safeRevToken,
        expiresAt: safeExpiresAt,
        expiresAtMs: parsedExpiresAtMs,
        ttlSeconds: safeTtlSeconds,
        processScopeNote: safeScopeNote,
      };

      mintedPairingRef.current = mintedRecord;
      setErrorBanner(null);
      setMintedPairing(mintedRecord);
    } catch (err) {
      if (
        timedOut ||
        !isMountedRef.current ||
        requestEpochRef.current !== myEpoch ||
        activeProductIdRef.current !== CANYON_RED_PRODUCT_GID
      ) {
        return;
      }

      const isAbortErr =
        controller.signal.aborted ||
        (err !== null && typeof err === "object" && err.name === "AbortError");

      mintedPairingRef.current = null;
      setMintedPairing(null);
      setErrorBanner({
        code: isAbortErr ? "request_aborted" : "network_error",
        message: isAbortErr
          ? "Pairing code request was cancelled."
          : "Network error while requesting a pairing code; no retry was attempted.",
      });
    } finally {
      clearTimeout(timeoutId);
      if (activeAbortRef.current === controller) {
        activeAbortRef.current = null;
      }
      // Only unlock if this exact attempt still owns the epoch (never unlock a replacement attempt)
      if (requestEpochRef.current === myEpoch) {
        isMintingRef.current = false;
        if (isMountedRef.current) {
          setIsMinting(false);
        }
      }
    }
  }, [clearCopiedTimer, clearExpiryTimer]);

  const handleCopyCodeLocally = useCallback(async () => {
    const snapshot = mintedPairingRef.current;
    if (
      !snapshot ||
      !snapshot.pairingCode ||
      activeProductIdRef.current !== CANYON_RED_PRODUCT_GID ||
      snapshot.boundProductId !== CANYON_RED_PRODUCT_GID
    ) {
      return;
    }

    const nowBeforeCopyMs = Date.now();
    if (
      typeof snapshot.expiresAtMs !== "number" ||
      !Number.isFinite(snapshot.expiresAtMs) ||
      nowBeforeCopyMs >= snapshot.expiresAtMs
    ) {
      expireOwnedMintedPairingNow(snapshot.resultId);
      return;
    }

    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.writeText !== "function"
    ) {
      setCopyFeedback({
        tone: "warning",
        text: "Clipboard API unavailable in this browser; select and copy the displayed code manually.",
      });
      return;
    }

    try {
      await navigator.clipboard.writeText(snapshot.pairingCode);
      if (
        !isMountedRef.current ||
        activeProductIdRef.current !== CANYON_RED_PRODUCT_GID
      ) {
        return;
      }
      const latestAfterCopy = mintedPairingRef.current;
      if (
        !latestAfterCopy ||
        latestAfterCopy.resultId !== snapshot.resultId
      ) {
        return;
      }
      if (Date.now() >= latestAfterCopy.expiresAtMs) {
        expireOwnedMintedPairingNow(latestAfterCopy.resultId);
        return;
      }

      clearCopiedTimer();
      setCopyFeedback({
        tone: "success",
        text: "Pairing code copied to clipboard locally.",
      });
      const copiedResultId = latestAfterCopy.resultId;
      copiedResetTimerRef.current = setTimeout(() => {
        if (copiedResetTimerRef.current !== null) {
          copiedResetTimerRef.current = null;
        }
        if (
          isMountedRef.current &&
          mintedPairingRef.current?.resultId === copiedResultId
        ) {
          setCopyFeedback(null);
        }
      }, 3000);
    } catch {
      if (
        !isMountedRef.current ||
        activeProductIdRef.current !== CANYON_RED_PRODUCT_GID
      ) {
        return;
      }
      const latestAfterErr = mintedPairingRef.current;
      if (!latestAfterErr || latestAfterErr.resultId !== snapshot.resultId) {
        return;
      }
      if (Date.now() >= latestAfterErr.expiresAtMs) {
        expireOwnedMintedPairingNow(latestAfterErr.resultId);
        return;
      }
      setCopyFeedback({
        tone: "warning",
        text: "Could not copy automatically; copy the displayed pairing code manually.",
      });
    }
  }, [clearCopiedTimer, expireOwnedMintedPairingNow]);

  const mintDisabled =
    !isExactCanyonRedSelected || isParentBusy || isMinting;

  return (
    <section
      aria-label="Standalone Browser Visual Review Launcher"
      style={{
        backgroundColor: "#ffffff",
        border: "1px solid #cbd5e1",
        borderRadius: "10px",
        padding: "14px 18px",
        marginBottom: "20px",
        boxShadow: "0 1px 2px rgba(15, 23, 42, 0.05)",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: "12px",
        }}
      >
        <div style={{ flex: "1 1 460px", minWidth: 0 }}>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: "8px",
              marginBottom: "4px",
            }}
          >
            <span
              style={{
                display: "inline-block",
                padding: "2px 8px",
                borderRadius: "999px",
                fontSize: "12px",
                fontWeight: 700,
                backgroundColor: "#e0f2fe",
                color: "#075985",
                border: "1px solid #7dd3fc",
              }}
            >
              Standalone Tab Companion
            </span>
            <strong style={{ fontSize: "15px", color: "#0f172a" }}>
              Browser Visual Review (Canyon Red Scope)
            </strong>
          </div>
          <div style={{ fontSize: "13px", color: "#475569" }}>
            Mints a single-use pairing code for{" "}
            <code>{CANYON_RED_PRODUCT_GID}</code> and opens{" "}
            <code>{BROWSER_REVIEW_STANDALONE_PATH}</code> in a new tab. Leave
            this Bench tab open with any unsaved drafts untouched.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            gap: "10px",
          }}
        >
          <button
            type="button"
            onClick={handleMintPairingCode}
            disabled={mintDisabled}
            style={{
              minHeight: "44px",
              padding: "10px 16px",
              borderRadius: "8px",
              border: "1px solid #0f172a",
              backgroundColor: mintDisabled ? "#cbd5e1" : "#0f172a",
              color: mintDisabled ? "#475569" : "#ffffff",
              fontSize: "14px",
              fontWeight: 700,
              cursor: mintDisabled ? "not-allowed" : "pointer",
            }}
          >
            {isMinting
              ? "Creating Pairing Code…"
              : "Create Single-Use Pairing Code"}
          </button>

          <a
            href={BROWSER_REVIEW_STANDALONE_PATH}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "44px",
              padding: "10px 16px",
              borderRadius: "8px",
              border: "1px solid #0284c7",
              backgroundColor: "#ffffff",
              color: "#0369a1",
              fontSize: "14px",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            Open /browser-review in New Tab
          </a>
        </div>
      </div>

      {!isExactCanyonRedSelected && (
        <div
          role="status"
          style={{
            marginTop: "10px",
            padding: "8px 12px",
            borderRadius: "6px",
            backgroundColor: "#f8fafc",
            border: "1px solid #cbd5e1",
            color: "#334155",
            fontSize: "13px",
          }}
        >
          Pairing minting is limited to Canyon Red (
          <code>{CANYON_RED_PRODUCT_GID}</code>) during initial acceptance.
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          style={{
            marginTop: "10px",
            padding: "10px 12px",
            borderRadius: "6px",
            backgroundColor: "#fef2f2",
            border: "1px solid #dc2626",
            color: "#991b1b",
            fontSize: "13px",
          }}
        >
          <strong>Pairing Unavailable ({errorBanner.code}):</strong>{" "}
          {errorBanner.message}
        </div>
      )}

      {mintedPairing && (
        <div
          role="status"
          aria-live="polite"
          style={{
            marginTop: "12px",
            padding: "12px 14px",
            borderRadius: "8px",
            backgroundColor: "#f0fdf4",
            border: "1px solid #86efac",
            color: "#14532d",
            fontSize: "13px",
          }}
        >
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "10px",
            }}
          >
            <div>
              <div>
                <strong>Single-Use Pairing Code:</strong>{" "}
                <code
                  style={{
                    fontSize: "16px",
                    fontWeight: 800,
                    padding: "2px 8px",
                    backgroundColor: "#ffffff",
                    border: "1px solid #86efac",
                    borderRadius: "6px",
                    color: "#0f172a",
                  }}
                >
                  {mintedPairing.pairingCode}
                </code>
              </div>
              <div style={{ marginTop: "6px", color: "#1e293b" }}>
                <strong>Bound Product:</strong> {mintedPairing.boundProductTitle}{" "}
                (<code>{mintedPairing.boundProductId}</code>) |{" "}
                <strong>TTL:</strong> {mintedPairing.ttlSeconds}s (Expires:{" "}
                {mintedPairing.expiresAt})
              </div>
              {mintedPairing.boundBaselineRevisionToken && (
                <div style={{ marginTop: "2px", color: "#334155" }}>
                  <strong>Baseline Token:</strong>{" "}
                  <code>{mintedPairing.boundBaselineRevisionToken}</code>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleCopyCodeLocally}
              style={{
                minHeight: "42px",
                padding: "8px 14px",
                borderRadius: "8px",
                border: "1px solid #15803d",
                backgroundColor: "#ffffff",
                color: "#166534",
                fontSize: "13px",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Copy Code
            </button>
          </div>

          {copyFeedback && (
            <div
              style={{
                marginTop: "8px",
                fontSize: "12px",
                fontWeight: 600,
                color:
                  copyFeedback.tone === "success" ? "#166534" : "#92400e",
              }}
            >
              {copyFeedback.text}
            </div>
          )}

          <div style={{ marginTop: "8px", color: "#1e293b" }}>
            <strong>Next steps:</strong> Click &ldquo;Open /browser-review in
            New Tab&rdquo; (or open a separate tab to{" "}
            <code>{BROWSER_REVIEW_STANDALONE_PATH}</code>), paste this code
            into <strong>Step 1</strong>, pair, and then start sharing,
            analyze a frame, or stop only in that standalone tab.
          </div>

          {mintedPairing.processScopeNote && (
            <div
              style={{
                marginTop: "6px",
                fontSize: "12px",
                color: "#475569",
              }}
            >
              {mintedPairing.processScopeNote}
            </div>
          )}
        </div>
      )}
    </section>
  );
}