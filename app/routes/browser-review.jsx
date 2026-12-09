// ============================================================================
// FILE: app/routes/browser-review.jsx
// ROCKHOUND STUDIO — TOP-LEVEL SELECTED-TAB BROWSER REVIEW COMPANION
//
// Mounted at top-level /browser-review (outside embedded /app/* shell):
// - Zero server secrets or .server imports in client bundle; strict private,
//   no-store headers; ignores URL query/hash and postMessage as authority.
// - Pairs via single-use code minted in Bench V2 (/api/browser-review
//   op="exchange_pairing"), keeping reviewToken strictly in an unrendered ref
//   (never in URLs, localStorage, sessionStorage, cookies, DOM attributes, or
//   console logs).
// - Starts tab capture ONLY from direct "Start sharing" user click with audio
//   disabled, preferring browser-tab capture and failing closed immediately if
//   the selected surface is not verified as displaySurface === "browser".
// - Keeps live preview and optional frozen frame strictly local in browser RAM
//   until explicit "Analyze this frame" click (<= 2 MiB, PNG/WebP/JPEG magic
//   bytes + dimensions <= 8192 px + pixels <= 16,777,216 verified locally and
//   on the server).
// - Reserves monotonic frameRevision per attempt, blocks duplicate in-flight
//   calls, never auto-retries, and renders untrusted page/model text strictly
//   as escaped React text separated into Visible Pixels, Server Saved Baseline
//   Context, Functional/Multi-Frame Status (preserving NOT_TESTED unless
//   matched server-authenticated action + result evidence exists), Inferred
//   Hypotheses, Advisory Recommendations, Strengths, and Limitations.
// - Prominent Stop synchronously stops local MediaStreamTracks, clears preview
//   and frame references, aborts local fetches, invalidates pending result
//   ownership, and invokes op="revoke_by_token" with lifecycle ownership so
//   stale cleanups never revoke a replacement session.
// ============================================================================

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useLoaderData } from "react-router";
import BrowserReviewView from "../utils/bench-v2.browser-review-view.jsx";

const BROWSER_REVIEW_API_ENDPOINT = "/api/browser-review";
const BROWSER_REVIEW_EXPECTED_PURPOSE = "bench_v2_browser_review";
const CANYON_RED_PRODUCT_GID = "gid://shopify/Product/9226849616123";

const MAX_FRAME_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_DIMENSION_PX = 8192;
const MAX_IMAGE_PIXELS = 16777216;
const TARGET_CAPTURE_MAX_LONG_EDGE_PX = 1920;

const JSON_OP_TIMEOUT_MS = 10000;
const ANALYZE_OP_TIMEOUT_MS = 38000;

const PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
const REPORT_ID_REGEX = /^srep_[a-f0-9]{64}$/;

const ALLOWED_LOCAL_IMAGE_MIMES = new Set([
  "image/png",
  "image/webp",
  "image/jpeg",
]);

export function headers() {
  return {
    "Cache-Control": "private, no-store, no-cache, must-revalidate",
    Pragma: "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
}

export async function loader({ request }) {
  let hadIgnoredUrlQuery = false;
  try {
    const parsedUrl = new URL(request.url);
    hadIgnoredUrlQuery = parsedUrl.search.length > 0;
  } catch {
    hadIgnoredUrlQuery = false;
  }

  return Response.json(
    {
      routePurpose: BROWSER_REVIEW_EXPECTED_PURPOSE,
      firstScopeProductId: CANYON_RED_PRODUCT_GID,
      hadIgnoredUrlQuery,
    },
    {
      headers: {
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
        Pragma: "no-cache",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
      },
    }
  );
}

function verifyLocalEncodedMagicBytes(uint8Bytes, expectedMimeType) {
  if (!(uint8Bytes instanceof Uint8Array) || uint8Bytes.byteLength < 20) {
    return false;
  }
  if (expectedMimeType === "image/png") {
    return (
      uint8Bytes[0] === 0x89 &&
      uint8Bytes[1] === 0x50 &&
      uint8Bytes[2] === 0x4e &&
      uint8Bytes[3] === 0x47 &&
      uint8Bytes[4] === 0x0d &&
      uint8Bytes[5] === 0x0a &&
      uint8Bytes[6] === 0x1a &&
      uint8Bytes[7] === 0x0a
    );
  }
  if (expectedMimeType === "image/jpeg") {
    return (
      uint8Bytes.byteLength >= 24 &&
      uint8Bytes[0] === 0xff &&
      uint8Bytes[1] === 0xd8 &&
      uint8Bytes[2] === 0xff &&
      uint8Bytes[uint8Bytes.byteLength - 2] === 0xff &&
      uint8Bytes[uint8Bytes.byteLength - 1] === 0xd9
    );
  }
  if (expectedMimeType === "image/webp") {
    return (
      uint8Bytes[0] === 0x52 &&
      uint8Bytes[1] === 0x49 &&
      uint8Bytes[2] === 0x46 &&
      uint8Bytes[3] === 0x46 &&
      uint8Bytes[8] === 0x57 &&
      uint8Bytes[9] === 0x45 &&
      uint8Bytes[10] === 0x42 &&
      uint8Bytes[11] === 0x50
    );
  }
  return false;
}

async function computeSha256HexClient(arrayBuffer) {
  if (
    typeof window === "undefined" ||
    !window.crypto ||
    !window.crypto.subtle ||
    typeof window.crypto.subtle.digest !== "function"
  ) {
    return null;
  }
  const digestBuffer = await window.crypto.subtle.digest(
    "SHA-256",
    arrayBuffer
  );
  const bytes = new Uint8Array(digestBuffer);
  let hex = "";
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

function encodeCanvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          resolve(blob || null);
        },
        mimeType,
        quality
      );
    } catch {
      resolve(null);
    }
  });
}

async function postJsonControlOperation(bodyObj, timeoutMs, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;

  const onExtAbort = () => {
    try {
      controller.abort();
    } catch {
      // Ignore abort relay error
    }
  };

  if (externalSignal) {
    if (externalSignal.aborted) {
      onExtAbort();
    } else {
      externalSignal.addEventListener("abort", onExtAbort, { once: true });
    }
  }

  const timerId = setTimeout(() => {
    timedOut = true;
    try {
      controller.abort();
    } catch {
      // Ignore timeout abort error
    }
  }, timeoutMs);

  try {
    const response = await fetch(BROWSER_REVIEW_API_ENDPOINT, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(bodyObj),
      signal: controller.signal,
    });

    const contentType = (
      response.headers.get("content-type") || ""
    ).toLowerCase();
    let parsed = null;
    if (contentType.includes("application/json")) {
      try {
        parsed = await response.json();
      } catch {
        parsed = null;
      }
    }

    return {
      networkOk: true,
      timedOut: false,
      aborted: false,
      httpStatus: response.status,
      payload: parsed,
    };
  } catch (err) {
    const isAbort =
      Boolean(externalSignal?.aborted) ||
      (err !== null && typeof err === "object" && err.name === "AbortError");
    return {
      networkOk: false,
      timedOut: Boolean(timedOut && !externalSignal?.aborted),
      aborted: Boolean(isAbort && !timedOut),
      httpStatus: null,
      payload: null,
    };
  } finally {
    clearTimeout(timerId);
    if (externalSignal) {
      try {
        externalSignal.removeEventListener("abort", onExtAbort);
      } catch {
        // Ignore listener removal error
      }
    }
  }
}

export default function BrowserReviewRoute() {
  const loaderData = useLoaderData() || {};
  const defaultTargetProductId =
    typeof loaderData.firstScopeProductId === "string" &&
    PRODUCT_GID_REGEX.test(loaderData.firstScopeProductId)
      ? loaderData.firstScopeProductId
      : CANYON_RED_PRODUCT_GID;

  // Private lifecycle & credential refs (reviewToken NEVER enters React state, DOM, URL, or storage)
  const isMountedRef = useRef(true);
  const sessionSeqRef = useRef(0);
  const ownershipEpochRef = useRef(0);
  const sessionCredentialsRef = useRef(null);
  const nextFrameRevisionRef = useRef(1);

  const mediaStreamRef = useRef(null);
  const videoElementRef = useRef(null);
  const heldFrameBlobRef = useRef(null);
  const heldFrameObjectUrlRef = useRef(null);

  const pairAbortControllerRef = useRef(null);
  const statusAbortControllerRef = useRef(null);
  const analyzeAbortControllerRef = useRef(null);
  const isAnalyzingRef = useRef(false);

  // Pairing inputs & notices
  const [pairingCodeInput, setPairingCodeInput] = useState("");
  const [lockToFirstScopeCanyonRed, setLockToFirstScopeCanyonRed] =
    useState(true);
  const [ignoredUrlParamsNotice, setIgnoredUrlParamsNotice] = useState(
    Boolean(loaderData.hadIgnoredUrlQuery)
  );

  // Public displayable session & connection state (token-free)
  const [isPairingBusy, setIsPairingBusy] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [sessionSummary, setSessionSummary] = useState(null);
  const [connectionBanner, setConnectionBanner] = useState(null);

  // Screen-share & local frame preview state
  const [sharingState, setSharingState] = useState("idle"); // "idle" | "requesting" | "sharing" | "stopped"
  const [sharingSurfaceMeta, setSharingSurfaceMeta] = useState(null);
  const [captureErrorBanner, setCaptureErrorBanner] = useState(null);
  const [heldLocalFrameMeta, setHeldLocalFrameMeta] = useState(null);
  const [isEncodingLocalFrame, setIsEncodingLocalFrame] = useState(false);

  // Single-attempt Vision review inputs & results
  const [analysisIntent, setAnalysisIntent] = useState("single_frame_review");
  const [selectedPriorReportId, setSelectedPriorReportId] = useState("");
  const [operatorReviewFocusInput, setOperatorReviewFocusInput] = useState("");
  const [operatorDeclaredActionInput, setOperatorDeclaredActionInput] =
    useState("");
  const [isAnalyzingFrame, setIsAnalyzingFrame] = useState(false);
  const [analysisErrorBanner, setAnalysisErrorBanner] = useState(null);
  const [completedSessionReviews, setCompletedSessionReviews] = useState([]);
  const [selectedViewReportId, setSelectedViewReportId] = useState(null);

  const releaseHeldLocalFrameSync = useCallback(() => {
    heldFrameBlobRef.current = null;
    if (heldFrameObjectUrlRef.current) {
      try {
        URL.revokeObjectURL(heldFrameObjectUrlRef.current);
      } catch {
        // Ignore URL revoke error
      }
      heldFrameObjectUrlRef.current = null;
    }
    if (isMountedRef.current) {
      setHeldLocalFrameMeta(null);
    }
  }, []);

  const stopLocalMediaStreamSync = useCallback(() => {
    const stream = mediaStreamRef.current;
    mediaStreamRef.current = null;

    if (stream && typeof stream.getTracks === "function") {
      const tracks = stream.getTracks();
      for (let i = 0; i < tracks.length; i += 1) {
        const track = tracks[i];
        if (track) {
          track.onended = null;
          try {
            track.stop();
          } catch {
            // Ignore track stop error
          }
        }
      }
    }

    const videoEl = videoElementRef.current;
    if (videoEl) {
      try {
        videoEl.pause();
      } catch {
        // Ignore pause error
      }
      videoEl.srcObject = null;
      videoEl.removeAttribute("src");
    }

    if (isMountedRef.current) {
      setSharingSurfaceMeta(null);
    }
  }, []);

  const abortAllLocalInFlightRequestsSync = useCallback(() => {
    const controllers = [
      pairAbortControllerRef,
      statusAbortControllerRef,
      analyzeAbortControllerRef,
    ];
    for (let i = 0; i < controllers.length; i += 1) {
      const refObj = controllers[i];
      if (refObj.current) {
        try {
          refObj.current.abort();
        } catch {
          // Ignore abort error
        }
        refObj.current = null;
      }
    }
    isAnalyzingRef.current = false;
    if (isMountedRef.current) {
      setIsPairingBusy(false);
      setIsCheckingStatus(false);
      setIsAnalyzingFrame(false);
    }
  }, []);

  const sendServerRevokeForCapturedCredentials = useCallback(
    async (capturedCreds, { useKeepalive = false, stopLabel = "Stop" } = {}) => {
      if (
        !capturedCreds ||
        typeof capturedCreds.observationSessionId !== "string" ||
        typeof capturedCreds.reviewToken !== "string"
      ) {
        return;
      }

      if (useKeepalive) {
        try {
          void fetch(BROWSER_REVIEW_API_ENDPOINT, {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            keepalive: true,
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
            },
            body: JSON.stringify({
              op: "revoke_by_token",
              observationSessionId: capturedCreds.observationSessionId,
              reviewToken: capturedCreds.reviewToken,
            }),
          });
        } catch {
          // Best-effort unmount revoke; local tracks and refs are already cleared
        }
        return;
      }

      const revokeRes = await postJsonControlOperation(
        {
          op: "revoke_by_token",
          observationSessionId: capturedCreds.observationSessionId,
          reviewToken: capturedCreds.reviewToken,
        },
        JSON_OP_TIMEOUT_MS,
        null
      );

      // Do not overwrite UI banners if the user already paired a brand-new replacement session
      if (
        !isMountedRef.current ||
        (sessionCredentialsRef.current &&
          sessionCredentialsRef.current.localInstanceId !==
            capturedCreds.localInstanceId)
      ) {
        return;
      }

      if (
        revokeRes.networkOk &&
        revokeRes.httpStatus === 200 &&
        revokeRes.payload?.ok === true
      ) {
        const serverNote =
          typeof revokeRes.payload.cancellationNote === "string" &&
          revokeRes.payload.cancellationNote.trim() !== ""
            ? revokeRes.payload.cancellationNote.trim()
            : "Server session credentials were revoked in this worker process.";

        setConnectionBanner({
          tone: "info",
          title: `${stopLabel}: Local tab sharing stopped and server session revoked`,
          detail: `${serverNote} Note: Stopping or revoking does not unsend bytes already transmitted, cancel provider billing already started, or stop another separate browser client.`,
        });
      } else {
        setConnectionBanner({
          tone: "warning",
          title: `${stopLabel}: Local tab sharing is STOPPED, but server revocation could not be confirmed`,
          detail:
            "All local media tracks were stopped, local frame/preview buffers were cleared, and local session credentials were discarded. However, the server revoke request failed or timed out—use End Session on Bench V2 if needed, or allow the session TTL to expire.",
        });
      }
    },
    []
  );

  const executeScopedTeardownAndRevoke = useCallback(
    ({
      targetLocalInstanceId = null,
      reasonLabel = "Stop",
      alreadyInactiveOnServer = false,
      serverInactiveMessage = null,
      useKeepalive = false,
    } = {}) => {
      const currentCreds = sessionCredentialsRef.current;

      // Lifecycle ownership guard: an old session's callback must NEVER tear down a newer session
      if (
        targetLocalInstanceId !== null &&
        currentCreds &&
        currentCreds.localInstanceId !== targetLocalInstanceId
      ) {
        return;
      }

      const hadInFlightAnalyze = Boolean(isAnalyzingRef.current);
      const capturedCredsToRevoke = currentCreds ? { ...currentCreds } : null;

      // 1. Synchronously invalidate pending ownership, clear credentials, stop tracks, wipe frame/preview, and abort fetches
      ownershipEpochRef.current += 1;
      sessionCredentialsRef.current = null;
      nextFrameRevisionRef.current = 1;

      stopLocalMediaStreamSync();
      releaseHeldLocalFrameSync();
      abortAllLocalInFlightRequestsSync();

      if (isMountedRef.current && !useKeepalive) {
        setSessionSummary(null);
        setSharingState("stopped");
        setCaptureErrorBanner(null);
        setAnalysisErrorBanner(null);
        setCompletedSessionReviews([]);
        setSelectedViewReportId(null);
        setSelectedPriorReportId("");
        setAnalysisIntent("single_frame_review");

        if (alreadyInactiveOnServer) {
          setConnectionBanner({
            tone: "warning",
            title: "Session inactive on server — local sharing stopped immediately",
            detail:
              serverInactiveMessage ||
              "The server reported that this browser-review session expired, was revoked, or was cleared by a worker restart. Local tab sharing and credentials were cleared immediately; mint a fresh pairing code in Bench V2 to continue.",
          });
        } else if (capturedCredsToRevoke) {
          setConnectionBanner({
            tone: "info",
            title: `${reasonLabel}: Local tab sharing stopped immediately`,
            detail: hadInFlightAnalyze
              ? "Local media tracks stopped, local frame cleared, and waiting client request aborted (any late result will be ignored; already-sent bytes or provider billing already begun cannot be undone). Confirming server session revocation..."
              : "Local media tracks stopped and local frame cleared. Confirming server session revocation...",
          });
        } else {
          setConnectionBanner({
            tone: "info",
            title: `${reasonLabel}: Local tab sharing stopped`,
            detail:
              "All local media tracks and preview buffers are stopped and cleared.",
          });
        }
      }

      // 2. Invoke server revoke without uploading any frame or invoking Vision
      if (capturedCredsToRevoke && !alreadyInactiveOnServer) {
        void sendServerRevokeForCapturedCredentials(capturedCredsToRevoke, {
          useKeepalive,
          stopLabel: reasonLabel,
        });
      }
    },
    [
      abortAllLocalInFlightRequestsSync,
      releaseHeldLocalFrameSync,
      sendServerRevokeForCapturedCredentials,
      stopLocalMediaStreamSync,
    ]
  );

  // Strip any unexpected URL query or hash on mount (never trust URL params) and clean up on real unmount
  useEffect(() => {
    isMountedRef.current = true;

    if (typeof window !== "undefined") {
      const hasSearchOrHash =
        Boolean(window.location.search && window.location.search.length > 0) ||
        Boolean(window.location.hash && window.location.hash.length > 0);
      if (hasSearchOrHash) {
        setIgnoredUrlParamsNotice(true);
        try {
          window.history.replaceState(null, "", window.location.pathname);
        } catch {
          // Ignore history replace error
        }
      }
    }

    return () => {
      isMountedRef.current = false;
      const unmountTargetId =
        sessionCredentialsRef.current?.localInstanceId ?? null;
      queueMicrotask(() => {
        if (!isMountedRef.current) {
          executeScopedTeardownAndRevoke({
            targetLocalInstanceId: unmountTargetId,
            reasonLabel: "Page closed",
            alreadyInactiveOnServer: false,
            useKeepalive: true,
          });
        }
      });
    };
  }, [executeScopedTeardownAndRevoke]);

  // Attach active MediaStream to <video> element whenever sharing becomes active and no still frame overrides view
  useEffect(() => {
    const videoEl = videoElementRef.current;
    const stream = mediaStreamRef.current;
    if (!videoEl) return;

    if (sharingState === "sharing" && stream) {
      if (videoEl.srcObject !== stream) {
        videoEl.srcObject = stream;
      }
      const playPromise = videoEl.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          // Muted inline playback; ignore benign autoplay promise interruption
        });
      }
    } else if (videoEl.srcObject !== null) {
      videoEl.srcObject = null;
    }
  }, [sharingState, heldLocalFrameMeta]);

  const handlePairSessionSubmit = async (e) => {
    if (e && typeof e.preventDefault === "function") {
      e.preventDefault();
    }
    if (isPairingBusy || isAnalyzingRef.current) {
      return;
    }

    const trimmedCode = pairingCodeInput.trim();
    if (!trimmedCode) {
      setConnectionBanner({
        tone: "error",
        title: "Pairing code required",
        detail:
          "Enter the 12-character single-use pairing code minted in Bench V2 (format XXXX-XXXX-XXXX).",
      });
      return;
    }

    // Cleanly close and revoke any prior session before pairing a replacement
    if (sessionCredentialsRef.current || mediaStreamRef.current) {
      executeScopedTeardownAndRevoke({
        targetLocalInstanceId:
          sessionCredentialsRef.current?.localInstanceId ?? null,
        reasonLabel: "Replacing prior session",
        alreadyInactiveOnServer: false,
        useKeepalive: false,
      });
    }

    ownershipEpochRef.current += 1;
    const pairEpoch = ownershipEpochRef.current;
    const pairAbort = new AbortController();
    pairAbortControllerRef.current = pairAbort;

    setIsPairingBusy(true);
    setConnectionBanner(null);
    setCaptureErrorBanner(null);
    setAnalysisErrorBanner(null);

    const clientClaims = {
      expectedPurpose: BROWSER_REVIEW_EXPECTED_PURPOSE,
      ...(lockToFirstScopeCanyonRed
        ? { expectedProductId: defaultTargetProductId }
        : {}),
    };

    const res = await postJsonControlOperation(
      {
        op: "exchange_pairing",
        pairingCode: trimmedCode,
        clientClaims,
      },
      JSON_OP_TIMEOUT_MS,
      pairAbort.signal
    );

    if (pairAbortControllerRef.current === pairAbort) {
      pairAbortControllerRef.current = null;
    }

    if (!isMountedRef.current || ownershipEpochRef.current !== pairEpoch) {
      return;
    }
    setIsPairingBusy(false);

    if (!res.networkOk) {
      setConnectionBanner({
        tone: "error",
        title: res.timedOut
          ? "Pairing request timed out"
          : "Network error during pairing",
        detail: res.timedOut
          ? "Pairing timed out without automatic retry. Check your connection or mint a fresh pairing code in Bench V2."
          : "Could not reach /api/browser-review. No automatic retry was performed.",
      });
      return;
    }

    const payload = res.payload;
    if (
      res.httpStatus !== 200 ||
      !payload ||
      payload.ok !== true ||
      payload.status !== "paired" ||
      payload.purpose !== BROWSER_REVIEW_EXPECTED_PURPOSE ||
      typeof payload.observationSessionId !== "string" ||
      typeof payload.reviewToken !== "string" ||
      !PRODUCT_GID_REGEX.test(String(payload.boundProductId || ""))
    ) {
      setConnectionBanner({
        tone: "error",
        title: `Pairing rejected (${payload?.code || `HTTP ${res.httpStatus}`})`,
        detail:
          payload?.message ||
          "Pairing code could not be exchanged. Mint a fresh single-use pairing code in Bench V2.",
      });
      return;
    }

    sessionSeqRef.current += 1;
    const localInstanceId = `local_brev_${sessionSeqRef.current}`;

    sessionCredentialsRef.current = {
      localInstanceId,
      observationSessionId: payload.observationSessionId,
      reviewToken: payload.reviewToken,
      boundProductId: payload.boundProductId,
    };
    nextFrameRevisionRef.current =
      typeof payload.nextExpectedFrameRevision === "number" &&
      payload.nextExpectedFrameRevision >= 1
        ? payload.nextExpectedFrameRevision
        : 1;

    // Wipe single-use code from the input box immediately after exchange
    setPairingCodeInput("");
    setSharingState("idle");
    setCompletedSessionReviews([]);
    setSelectedViewReportId(null);
    setSelectedPriorReportId("");
    setAnalysisIntent("single_frame_review");

    setSessionSummary({
      localInstanceId,
      observationSessionId: payload.observationSessionId,
      purpose: payload.purpose,
      mode: payload.mode,
      boundProductId: payload.boundProductId,
      boundProductTitle: payload.boundProductTitle || payload.boundProductId,
      boundBaselineRevisionToken: payload.boundBaselineRevisionToken || null,
      boundBaselineLoadedAt: payload.boundBaselineLoadedAt || null,
      nextExpectedFrameRevision: nextFrameRevisionRef.current,
      expiresAt: payload.expiresAt || null,
      hardExpiresAt: payload.hardExpiresAt || null,
      processScopeNote: payload.processScopeNote || null,
    });

    setConnectionBanner({
      tone: "success",
      title: "Paired with server-verified Bench V2 baseline",
      detail: `Bound to ${
        payload.boundProductTitle || payload.boundProductId
      } (${payload.boundProductId}). Click "Start sharing" below to choose the single browser tab you want to review.`,
    });
  };

  const handleManualCheckSessionStatus = async () => {
    const activeCreds = sessionCredentialsRef.current;
    if (!activeCreds || isCheckingStatus || isAnalyzingRef.current) {
      return;
    }

    const checkEpoch = ownershipEpochRef.current;
    const checkLocalId = activeCreds.localInstanceId;
    const statusAbort = new AbortController();
    statusAbortControllerRef.current = statusAbort;
    setIsCheckingStatus(true);

    const res = await postJsonControlOperation(
      {
        op: "session_status",
        observationSessionId: activeCreds.observationSessionId,
        reviewToken: activeCreds.reviewToken,
      },
      JSON_OP_TIMEOUT_MS,
      statusAbort.signal
    );

    if (statusAbortControllerRef.current === statusAbort) {
      statusAbortControllerRef.current = null;
    }

    if (
      !isMountedRef.current ||
      ownershipEpochRef.current !== checkEpoch ||
      sessionCredentialsRef.current?.localInstanceId !== checkLocalId
    ) {
      return;
    }
    setIsCheckingStatus(false);

    if (!res.networkOk) {
      setConnectionBanner({
        tone: "warning",
        title: "Could not verify server session status",
        detail:
          "Status check failed or timed out (zero Vision calls made). If the worker restarted or connection dropped, click Stop or re-pair from Bench V2.",
      });
      return;
    }

    const payload = res.payload;
    if (
      res.httpStatus === 401 ||
      res.httpStatus === 404 ||
      payload?.sessionActive === false ||
      payload?.code === "session_not_found" ||
      payload?.code === "invalid_session_credentials"
    ) {
      executeScopedTeardownAndRevoke({
        targetLocalInstanceId: checkLocalId,
        reasonLabel: "Server session inactive",
        alreadyInactiveOnServer: true,
        serverInactiveMessage: payload?.message || null,
        useKeepalive: false,
      });
      return;
    }

    if (res.httpStatus === 200 && payload?.ok === true && payload.session) {
      const srv = payload.session;
      if (
        typeof srv.nextExpectedFrameRevision === "number" &&
        srv.nextExpectedFrameRevision > nextFrameRevisionRef.current
      ) {
        nextFrameRevisionRef.current = srv.nextExpectedFrameRevision;
      }
      setSessionSummary((prev) =>
        prev && prev.localInstanceId === checkLocalId
          ? {
              ...prev,
              nextExpectedFrameRevision: nextFrameRevisionRef.current,
              expiresAt: srv.expiresAt || prev.expiresAt,
              hardExpiresAt: srv.hardExpiresAt || prev.hardExpiresAt,
            }
          : prev
      );
      setConnectionBanner({
        tone: "success",
        title: "Server session is active",
        detail: `Session ${srv.observationSessionId} is active (${srv.remainingIdleSeconds}s idle remaining; ${srv.completedFrameCount} frame(s) reviewed; zero Vision calls made by status check).`,
      });
    }
  };

  const handleStartSharing = async () => {
    const activeCreds = sessionCredentialsRef.current;
    if (!activeCreds) {
      setCaptureErrorBanner({
        title: "Pair a Bench V2 session before sharing a tab",
        detail:
          "Enter a valid Bench V2 pairing code in Step 1 before starting browser-tab capture.",
      });
      return;
    }

    if (isAnalyzingRef.current || sharingState === "requesting") {
      return;
    }

    setCaptureErrorBanner(null);
    setAnalysisErrorBanner(null);

    if (
      typeof window === "undefined" ||
      window.isSecureContext === false ||
      typeof navigator === "undefined" ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== "function"
    ) {
      setCaptureErrorBanner({
        title: "Browser tab capture API is unavailable",
        detail:
          "navigator.mediaDevices.getDisplayMedia requires a secure HTTPS (or localhost) top-level desktop browser context. Open /browser-review in a desktop Chromium browser (Chrome or Edge).",
      });
      return;
    }

    // Stop any existing local stream before requesting a new tab selection
    stopLocalMediaStreamSync();
    releaseHeldLocalFrameSync();

    const startLocalInstanceId = activeCreds.localInstanceId;
    const startEpoch = ownershipEpochRef.current;
    setSharingState("requesting");

    let captureController = null;
    if (
      typeof window !== "undefined" &&
      typeof window.CaptureController === "function"
    ) {
      try {
        captureController = new window.CaptureController();
        if (typeof captureController.setFocusBehavior === "function") {
          captureController.setFocusBehavior("no-focus-change");
        }
      } catch {
        captureController = null;
      }
    }

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: "browser",
        },
        audio: false,
        preferCurrentTab: false,
        selfBrowserSurface: "exclude",
        surfaceSwitching: "exclude",
        monitorTypeSurfaces: "exclude",
        ...(captureController ? { controller: captureController } : {}),
      });
    } catch (err) {
      if (
        !isMountedRef.current ||
        ownershipEpochRef.current !== startEpoch ||
        sessionCredentialsRef.current?.localInstanceId !== startLocalInstanceId
      ) {
        return;
      }
      setSharingState("idle");
      const errName =
        err && typeof err === "object" && typeof err.name === "string"
          ? err.name
          : "CaptureError";
      const reasonText =
        errName === "NotAllowedError"
          ? "Tab sharing was cancelled or denied in the browser prompt. No capture started and no retry was attempted."
          : errName === "NotFoundError"
            ? "No shareable browser tab display source was found."
            : errName === "SecurityError" || errName === "InvalidStateError"
              ? "Browser blocked getDisplayMedia (requires direct button click in a top-level secure page)."
              : `Browser capture could not start (${errName}). No automatic retry was attempted.`;

      setCaptureErrorBanner({
        title: "Tab sharing did not start",
        detail: reasonText,
      });
      return;
    }

    const stopAllTracksOnCandidateStream = (candStream) => {
      if (!candStream || typeof candStream.getTracks !== "function") return;
      const allTracks = candStream.getTracks();
      for (let i = 0; i < allTracks.length; i += 1) {
        try {
          allTracks[i].stop();
        } catch {
          // Ignore stop error
        }
      }
    };

    // If session was stopped, replaced, or unmounted while the browser picker was open, stop immediately
    if (
      !isMountedRef.current ||
      ownershipEpochRef.current !== startEpoch ||
      sessionCredentialsRef.current?.localInstanceId !== startLocalInstanceId
    ) {
      stopAllTracksOnCandidateStream(stream);
      return;
    }

    const videoTracks =
      stream && typeof stream.getVideoTracks === "function"
        ? stream.getVideoTracks()
        : [];
    const audioTracks =
      stream && typeof stream.getAudioTracks === "function"
        ? stream.getAudioTracks()
        : [];

    if (videoTracks.length !== 1 || audioTracks.length > 0) {
      stopAllTracksOnCandidateStream(stream);
      setSharingState("stopped");
      setCaptureErrorBanner({
        title: "Unsupported media track configuration stopped",
        detail:
          "Expected exactly one video track and zero audio tracks. Capture was stopped immediately before preview.",
      });
      return;
    }

    const primaryVideoTrack = videoTracks[0];
    const trackSettings =
      typeof primaryVideoTrack.getSettings === "function"
        ? primaryVideoTrack.getSettings()
        : null;
    const observedSurface =
      trackSettings && typeof trackSettings.displaySurface === "string"
        ? trackSettings.displaySurface.trim()
        : "";

    // Fail-closed surface verification: ONLY single browser-tab sharing ("browser") is permitted
    if (observedSurface !== "browser") {
      stopAllTracksOnCandidateStream(stream);
      setSharingState("stopped");
      const overbroadDetail =
        observedSurface === "monitor" || observedSurface === "window"
          ? `You selected "${observedSurface}" (${
              observedSurface === "monitor"
                ? "entire screen"
                : "application window"
            }), which is overbroad for privacy. All tracks were stopped immediately with zero bytes captured. Click "Start sharing" and choose a single Browser Tab.`
          : "This browser did not report displaySurface='browser' on the selected capture track, so capture was stopped fail-closed. Use Chrome or Edge on desktop and select a single Browser Tab.";

      setCaptureErrorBanner({
        title: "Stopped fail-closed: Single Browser Tab selection is required",
        detail: overbroadDetail,
      });
      return;
    }

    primaryVideoTrack.onended = () => {
      executeScopedTeardownAndRevoke({
        targetLocalInstanceId: startLocalInstanceId,
        reasonLabel: "Browser tab sharing ended",
        alreadyInactiveOnServer: false,
        useKeepalive: false,
      });
    };

    mediaStreamRef.current = stream;
    setSharingSurfaceMeta({
      displaySurface: "browser",
      trackWidthPx:
        typeof trackSettings.width === "number" && trackSettings.width > 0
          ? Math.round(trackSettings.width)
          : null,
      trackHeightPx:
        typeof trackSettings.height === "number" && trackSettings.height > 0
          ? Math.round(trackSettings.height)
          : null,
      startedAt: new Date().toISOString(),
    });
    setSharingState("sharing");
  };

  const captureVerifiedLocalFrameFromLiveVideo = useCallback(async () => {
    const stream = mediaStreamRef.current;
    const videoEl = videoElementRef.current;
    if (!stream || !videoEl) {
      return {
        ok: false,
        title: "No active shared browser tab preview",
        detail:
          'Click "Start sharing" and select the open browser tab before capturing or analyzing a frame.',
      };
    }

    const videoTracks = stream.getVideoTracks();
    const activeTrack = videoTracks.length === 1 ? videoTracks[0] : null;
    if (!activeTrack || activeTrack.readyState !== "live") {
      return {
        ok: false,
        title: "Shared browser tab track is no longer live",
        detail:
          'The browser tab stream has ended. Click "Stop" or start a fresh paired session.',
      };
    }

    const currentSettings =
      typeof activeTrack.getSettings === "function"
        ? activeTrack.getSettings()
        : null;
    if (currentSettings?.displaySurface !== "browser") {
      return {
        ok: false,
        title: "Display surface verification failed",
        detail:
          'Active video track did not confirm displaySurface="browser"; capture was refused.',
      };
    }

    const sourceWidth = Math.floor(videoEl.videoWidth || 0);
    const sourceHeight = Math.floor(videoEl.videoHeight || 0);
    if (sourceWidth < 1 || sourceHeight < 1) {
      return {
        ok: false,
        title: "Live video frame is not ready yet",
        detail:
          "The local tab preview has 0x0 video dimensions (still initializing or minimized). Wait a moment until the preview image appears, then try again.",
      };
    }

    const maxSide = Math.max(sourceWidth, sourceHeight);
    const scaleFactor =
      maxSide > TARGET_CAPTURE_MAX_LONG_EDGE_PX
        ? TARGET_CAPTURE_MAX_LONG_EDGE_PX / maxSide
        : 1;

    const targetWidth = Math.max(1, Math.round(sourceWidth * scaleFactor));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scaleFactor));
    const pixelCount = targetWidth * targetHeight;

    if (
      targetWidth > MAX_IMAGE_DIMENSION_PX ||
      targetHeight > MAX_IMAGE_DIMENSION_PX ||
      pixelCount > MAX_IMAGE_PIXELS
    ) {
      return {
        ok: false,
        title: "Frame dimensions exceed supported Vision bounds",
        detail: `Computed frame size (${targetWidth}x${targetHeight}) exceeds maximum supported dimensions.`,
      };
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    let selectedBlob = null;
    let selectedMimeType = null;

    try {
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) {
        return {
          ok: false,
          title: "Local canvas context unavailable",
          detail: "Browser could not allocate a 2D canvas to encode the frame.",
        };
      }
      ctx.drawImage(videoEl, 0, 0, targetWidth, targetHeight);

      const candidateEncodings = [
        { mime: "image/png", quality: undefined },
        { mime: "image/webp", quality: 0.9 },
        { mime: "image/jpeg", quality: 0.88 },
        { mime: "image/webp", quality: 0.76 },
        { mime: "image/jpeg", quality: 0.74 },
      ];

      for (let i = 0; i < candidateEncodings.length; i += 1) {
        const spec = candidateEncodings[i];
        const candidateBlob = await encodeCanvasToBlob(
          canvas,
          spec.mime,
          spec.quality
        );
        if (!candidateBlob) continue;
        const normalizedBlobMime = (candidateBlob.type || "")
          .split(";")[0]
          .trim()
          .toLowerCase();
        if (
          normalizedBlobMime === spec.mime &&
          ALLOWED_LOCAL_IMAGE_MIMES.has(normalizedBlobMime) &&
          candidateBlob.size > 0 &&
          candidateBlob.size <= MAX_FRAME_IMAGE_BYTES
        ) {
          selectedBlob = candidateBlob;
          selectedMimeType = normalizedBlobMime;
          break;
        }
      }
    } finally {
      canvas.width = 0;
      canvas.height = 0;
    }

    if (!selectedBlob || !selectedMimeType) {
      return {
        ok: false,
        title: "Captured frame exceeded the 2 MiB size ceiling",
        detail:
          "Local frame encoding could not fit within the 2 MiB server limit in PNG, WebP, or JPEG format. Resize the shared browser window slightly smaller and try again.",
      };
    }

    let rawArrayBuffer;
    try {
      rawArrayBuffer = await selectedBlob.arrayBuffer();
    } catch {
      return {
        ok: false,
        title: "Could not read local encoded frame bytes",
        detail: "Failed reading local Blob bytes prior to verification.",
      };
    }

    const byteView = new Uint8Array(rawArrayBuffer);
    if (
      byteView.byteLength <= 0 ||
      byteView.byteLength > MAX_FRAME_IMAGE_BYTES ||
      !verifyLocalEncodedMagicBytes(byteView, selectedMimeType)
    ) {
      return {
        ok: false,
        title: "Local image format verification failed",
        detail:
          "Encoded image bytes did not pass PNG/WebP/JPEG header magic-byte and size verification.",
      };
    }

    const sha256Hex = await computeSha256HexClient(rawArrayBuffer);
    if (!sha256Hex || !/^[a-f0-9]{64}$/.test(sha256Hex)) {
      return {
        ok: false,
        title: "Web Crypto SHA-256 unavailable",
        detail:
          "Browser Web Crypto SHA-256 digest is required to bind local frame integrity.",
      };
    }

    const capturedAt = new Date().toISOString();
    const rawDpr =
      typeof window !== "undefined" &&
      typeof window.devicePixelRatio === "number" &&
      Number.isFinite(window.devicePixelRatio) &&
      window.devicePixelRatio > 0 &&
      window.devicePixelRatio <= 8
        ? Number(window.devicePixelRatio.toFixed(3))
        : null;

    return {
      ok: true,
      blob: selectedBlob,
      meta: {
        frameLocalId: `local_frame_${Date.now()}_${sha256Hex.slice(0, 8)}`,
        mimeType: selectedMimeType,
        byteLength: byteView.byteLength,
        widthPx: targetWidth,
        heightPx: targetHeight,
        sourceViewportWidthPx: sourceWidth,
        sourceViewportHeightPx: sourceHeight,
        devicePixelRatio: rawDpr,
        displaySurface: "browser",
        sha256: sha256Hex,
        capturedAt,
        analysisDispatched: false,
      },
    };
  }, []);

  const handleFreezeLocalFrameOnly = async () => {
    if (isEncodingLocalFrame || isAnalyzingRef.current) {
      return;
    }
    setCaptureErrorBanner(null);
    setAnalysisErrorBanner(null);
    setIsEncodingLocalFrame(true);

    const captured = await captureVerifiedLocalFrameFromLiveVideo();
    if (!isMountedRef.current) return;
    setIsEncodingLocalFrame(false);

    if (!captured.ok) {
      setCaptureErrorBanner({
        title: captured.title,
        detail: captured.detail,
      });
      return;
    }

    releaseHeldLocalFrameSync();
    const objectUrl = URL.createObjectURL(captured.blob);
    heldFrameBlobRef.current = captured.blob;
    heldFrameObjectUrlRef.current = objectUrl;
    setHeldLocalFrameMeta({
      ...captured.meta,
      objectUrl,
    });
  };

  const handleAnalyzeThisFrame = async () => {
    const activeCreds = sessionCredentialsRef.current;
    if (!activeCreds) {
      setAnalysisErrorBanner({
        title: "No active paired session",
        detail:
          "Pair with Bench V2 first before requesting Gemini Vision analysis.",
      });
      return;
    }

    if (isAnalyzingRef.current || isEncodingLocalFrame || isPairingBusy) {
      return;
    }

    setAnalysisErrorBanner(null);
    setCaptureErrorBanner(null);

    if (analysisIntent === "multi_frame_comparison") {
      const cleanPriorId = selectedPriorReportId.trim();
      const matchedInSession = completedSessionReviews.some(
        (item) => item.reportId === cleanPriorId
      );
      if (!REPORT_ID_REGEX.test(cleanPriorId) || !matchedInSession) {
        setAnalysisErrorBanner({
          title: "Select a prior report from this session for comparison",
          detail:
            'When Analysis Mode is set to "Compare against prior frame in this session", select a completed frame report above (or switch back to "Single-frame review").',
        });
        return;
      }
    }

    const focusTrimmed = operatorReviewFocusInput.trim();
    if (focusTrimmed.length > 600) {
      setAnalysisErrorBanner({
        title: "Review focus note is too long",
        detail: "Keep Optional Review Focus to 600 characters or fewer.",
      });
      return;
    }

    const actionTrimmed = operatorDeclaredActionInput.trim();
    if (actionTrimmed.length > 500) {
      setAnalysisErrorBanner({
        title: "Reported action note is too long",
        detail:
          "Keep Optional User-Reported Action to 500 characters or fewer.",
      });
      return;
    }

    // Use currently held unanalyzed local frame if present; otherwise capture fresh from live preview
    let targetBlob = null;
    let targetMeta = null;

    if (
      heldFrameBlobRef.current &&
      heldLocalFrameMeta &&
      heldLocalFrameMeta.analysisDispatched === false
    ) {
      targetBlob = heldFrameBlobRef.current;
      targetMeta = heldLocalFrameMeta;
    } else {
      if (heldLocalFrameMeta?.analysisDispatched && sharingState !== "sharing") {
        setAnalysisErrorBanner({
          title: "Capture a fresh frame before analyzing again",
          detail:
            "This frozen frame was already submitted once. Duplicate submission of the same frozen frame is disabled.",
        });
        return;
      }

      setIsEncodingLocalFrame(true);
      const freshCapture = await captureVerifiedLocalFrameFromLiveVideo();
      if (!isMountedRef.current) return;
      setIsEncodingLocalFrame(false);

      if (!freshCapture.ok) {
        setCaptureErrorBanner({
          title: freshCapture.title,
          detail: freshCapture.detail,
        });
        return;
      }

      releaseHeldLocalFrameSync();
      const objectUrl = URL.createObjectURL(freshCapture.blob);
      heldFrameBlobRef.current = freshCapture.blob;
      heldFrameObjectUrlRef.current = objectUrl;
      targetBlob = freshCapture.blob;
      targetMeta = {
        ...freshCapture.meta,
        objectUrl,
      };
      setHeldLocalFrameMeta(targetMeta);
    }

    // Re-verify active session ownership immediately before reserving revision & dispatching
    const latestCreds = sessionCredentialsRef.current;
    if (
      !latestCreds ||
      latestCreds.localInstanceId !== activeCreds.localInstanceId
    ) {
      return;
    }

    // Reserve monotonic frameRevision BEFORE network dispatch (never reused even if timeout/error occurs)
    const reservedFrameRevision = nextFrameRevisionRef.current;
    nextFrameRevisionRef.current = reservedFrameRevision + 1;

    isAnalyzingRef.current = true;
    setIsAnalyzingFrame(true);
    setHeldLocalFrameMeta((prev) =>
      prev && prev.frameLocalId === targetMeta.frameLocalId
        ? { ...prev, analysisDispatched: true }
        : prev
    );
    setSessionSummary((prev) =>
      prev && prev.localInstanceId === latestCreds.localInstanceId
        ? { ...prev, nextExpectedFrameRevision: nextFrameRevisionRef.current }
        : prev
    );

    const dispatchEpoch = ownershipEpochRef.current;
    const dispatchLocalInstanceId = latestCreds.localInstanceId;
    const analyzeAbort = new AbortController();
    analyzeAbortControllerRef.current = analyzeAbort;

    let didClientTimeout = false;
    const timeoutId = setTimeout(() => {
      didClientTimeout = true;
      try {
        analyzeAbort.abort();
      } catch {
        // Ignore timeout abort error
      }
    }, ANALYZE_OP_TIMEOUT_MS);

    const extForName =
      targetMeta.mimeType === "image/png"
        ? "png"
        : targetMeta.mimeType === "image/webp"
          ? "webp"
          : "jpg";

    const formData = new FormData();
    formData.append("op", "analyze_frame");
    formData.append("observationSessionId", latestCreds.observationSessionId);
    formData.append("reviewToken", latestCreds.reviewToken);
    formData.append("frameRevision", String(reservedFrameRevision));
    formData.append("analysisIntent", analysisIntent);
    formData.append(
      "frame",
      targetBlob,
      `viewport-frame-${reservedFrameRevision}.${extForName}`
    );
    formData.append("declaredMimeType", targetMeta.mimeType);

    if (analysisIntent === "multi_frame_comparison") {
      formData.append("comparedAgainstReportId", selectedPriorReportId.trim());
    }
    if (focusTrimmed) {
      formData.append("operatorReviewFocus", focusTrimmed);
    }
    if (actionTrimmed) {
      formData.append("operatorDeclaredAction", actionTrimmed);
    }

    const clientClaimsObj = {
      expectedProductId: latestCreds.boundProductId,
      claimedFrameSha256: targetMeta.sha256,
      claimedCapturedAt: targetMeta.capturedAt,
      claimedDisplaySurface: "browser",
      claimedViewportWidthPx: targetMeta.sourceViewportWidthPx,
      claimedViewportHeightPx: targetMeta.sourceViewportHeightPx,
      ...(targetMeta.devicePixelRatio !== null
        ? { claimedDevicePixelRatio: targetMeta.devicePixelRatio }
        : {}),
    };
    formData.append("clientClaims", JSON.stringify(clientClaimsObj));

    try {
      const response = await fetch(BROWSER_REVIEW_API_ENDPOINT, {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        headers: {
          Accept: "application/json",
        },
        body: formData,
        signal: analyzeAbort.signal,
      });

      const contentType = (
        response.headers.get("content-type") || ""
      ).toLowerCase();
      let payload = null;
      if (contentType.includes("application/json")) {
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }
      }

      // Discard late result if Stop, track-ended, unmount, or session replacement occurred in flight
      if (
        !isMountedRef.current ||
        ownershipEpochRef.current !== dispatchEpoch ||
        sessionCredentialsRef.current?.localInstanceId !==
          dispatchLocalInstanceId
      ) {
        return;
      }

      if (
        payload &&
        typeof payload.nextExpectedFrameRevision === "number" &&
        payload.nextExpectedFrameRevision > nextFrameRevisionRef.current
      ) {
        nextFrameRevisionRef.current = payload.nextExpectedFrameRevision;
        setSessionSummary((prev) =>
          prev && prev.localInstanceId === dispatchLocalInstanceId
            ? {
                ...prev,
                nextExpectedFrameRevision: nextFrameRevisionRef.current,
              }
            : prev
        );
      }

      if (
        response.status === 401 ||
        response.status === 404 ||
        payload?.code === "session_not_found" ||
        payload?.code === "invalid_session_credentials"
      ) {
        executeScopedTeardownAndRevoke({
          targetLocalInstanceId: dispatchLocalInstanceId,
          reasonLabel: "Session expired or revoked",
          alreadyInactiveOnServer: true,
          serverInactiveMessage: payload?.message || null,
          useKeepalive: false,
        });
        return;
      }

      if (
        response.status === 200 &&
        payload?.ok === true &&
        payload.status === "stored" &&
        typeof payload.reportId === "string" &&
        payload.review
      ) {
        const storedEntry = {
          reportId: payload.reportId,
          frameRevision: payload.frameRevision,
          captureIdentity: payload.captureIdentity || null,
          transportReceipt: payload.transportReceipt || null,
          review: payload.review,
          expiresAt: payload.expiresAt || null,
        };

        setCompletedSessionReviews((prev) => [...prev, storedEntry]);
        setSelectedViewReportId(payload.reportId);
        setSelectedPriorReportId(payload.reportId);
        return;
      }

      const dispatchInfo =
        payload?.dispatchAttempted === true
          ? "Provider dispatch WAS attempted (1 attempt, 0 retries; billing/provider state unknown on failure)."
          : "Rejected before provider dispatch (0 provider calls made).";

      setAnalysisErrorBanner({
        title: `Frame review failed (${
          payload?.code || `HTTP ${response.status}`
        })`,
        detail: `${
          payload?.message || "Server rejected or could not complete analysis."
        } [Consumed frameRevision: ${reservedFrameRevision}; ${dispatchInfo} No automatic retry was performed.]`,
      });
    } catch (err) {
      if (
        !isMountedRef.current ||
        ownershipEpochRef.current !== dispatchEpoch ||
        sessionCredentialsRef.current?.localInstanceId !==
          dispatchLocalInstanceId
      ) {
        return;
      }

      const isAbort =
        didClientTimeout ||
        (err !== null && typeof err === "object" && err.name === "AbortError");
      setAnalysisErrorBanner({
        title: didClientTimeout
          ? "Frame analysis timed out (no automatic retry)"
          : isAbort
            ? "Frame analysis cancelled"
            : "Network error during frame analysis (no automatic retry)",
        detail: didClientTimeout
          ? `Client waited ${Math.floor(
              ANALYZE_OP_TIMEOUT_MS / 1000
            )}s without a response for frameRevision ${reservedFrameRevision}. Bytes already sent or provider execution already started cannot be undone, and no automatic retry was performed.`
          : "Network transport failed before a response arrived. Frame revision was consumed locally and no automatic resubmit was performed.",
      });
    } finally {
      clearTimeout(timeoutId);
      if (analyzeAbortControllerRef.current === analyzeAbort) {
        analyzeAbortControllerRef.current = null;
      }
      isAnalyzingRef.current = false;
      if (isMountedRef.current) {
        setIsAnalyzingFrame(false);
      }
    }
  };

  const handleExplicitStopButton = () => {
    executeScopedTeardownAndRevoke({
      targetLocalInstanceId:
        sessionCredentialsRef.current?.localInstanceId ?? null,
      reasonLabel: "Stopped by operator",
      alreadyInactiveOnServer: false,
      useKeepalive: false,
    });
  };

  const activeDisplayedReview =
    completedSessionReviews.find(
      (item) => item.reportId === selectedViewReportId
    ) ||
    (completedSessionReviews.length > 0
      ? completedSessionReviews[completedSessionReviews.length - 1]
      : null);

  const hasAnyActiveSessionOrCapture = Boolean(
    sessionSummary !== null ||
      sharingState === "sharing" ||
      sharingState === "requesting" ||
      heldLocalFrameMeta !== null ||
      isAnalyzingFrame
  );

  const canClickAnalyzeThisFrame = Boolean(
    sessionSummary !== null &&
      !isAnalyzingFrame &&
      !isEncodingLocalFrame &&
      !isPairingBusy &&
      (sharingState === "sharing" ||
        (heldLocalFrameMeta && heldLocalFrameMeta.analysisDispatched === false))
  );

  const cardStyle = {
    backgroundColor: "#ffffff",
    border: "1px solid #cbd5e1",
    borderRadius: "12px",
    padding: "20px 22px",
    marginBottom: "20px",
    boxShadow: "0 1px 3px rgba(15, 23, 42, 0.06)",
  };

  const pillBaseStyle = {
    display: "inline-block",
    padding: "4px 10px",
    borderRadius: "999px",
    fontSize: "13px",
    fontWeight: 700,
    lineHeight: 1.4,
  };

  return (
    <BrowserReviewView
      defaultTargetProductId={defaultTargetProductId}
      videoElementRef={videoElementRef}
      pairingCodeInput={pairingCodeInput}
      setPairingCodeInput={setPairingCodeInput}
      lockToFirstScopeCanyonRed={lockToFirstScopeCanyonRed}
      setLockToFirstScopeCanyonRed={setLockToFirstScopeCanyonRed}
      ignoredUrlParamsNotice={ignoredUrlParamsNotice}
      isPairingBusy={isPairingBusy}
      isCheckingStatus={isCheckingStatus}
      sessionSummary={sessionSummary}
      connectionBanner={connectionBanner}
      sharingState={sharingState}
      sharingSurfaceMeta={sharingSurfaceMeta}
      captureErrorBanner={captureErrorBanner}
      heldLocalFrameMeta={heldLocalFrameMeta}
      isEncodingLocalFrame={isEncodingLocalFrame}
      analysisIntent={analysisIntent}
      setAnalysisIntent={setAnalysisIntent}
      selectedPriorReportId={selectedPriorReportId}
      setSelectedPriorReportId={setSelectedPriorReportId}
      operatorReviewFocusInput={operatorReviewFocusInput}
      setOperatorReviewFocusInput={setOperatorReviewFocusInput}
      operatorDeclaredActionInput={operatorDeclaredActionInput}
      setOperatorDeclaredActionInput={setOperatorDeclaredActionInput}
      isAnalyzingFrame={isAnalyzingFrame}
      analysisErrorBanner={analysisErrorBanner}
      completedSessionReviews={completedSessionReviews}
      setSelectedViewReportId={setSelectedViewReportId}
      releaseHeldLocalFrameSync={releaseHeldLocalFrameSync}
      handlePairSessionSubmit={handlePairSessionSubmit}
      handleManualCheckSessionStatus={handleManualCheckSessionStatus}
      handleStartSharing={handleStartSharing}
      handleFreezeLocalFrameOnly={handleFreezeLocalFrameOnly}
      handleAnalyzeThisFrame={handleAnalyzeThisFrame}
      handleExplicitStopButton={handleExplicitStopButton}
      activeDisplayedReview={activeDisplayedReview}
      hasAnyActiveSessionOrCapture={hasAnyActiveSessionOrCapture}
      canClickAnalyzeThisFrame={canClickAnalyzeThisFrame}
      cardStyle={cardStyle}
      pillBaseStyle={pillBaseStyle}
      expectedPurpose={BROWSER_REVIEW_EXPECTED_PURPOSE}
    />
  );
}