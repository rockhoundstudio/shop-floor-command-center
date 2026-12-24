// ============================================================================
// ROCKHOUND STUDIO — BENCH V2 PURPOSE-SCOPED BROWSER REVIEW COORDINATOR
// File: app/utils/bench-v2.browser-review.server.js
//
// Server-only frame analysis facade & coordinator: delegates volatile in-memory
// pairing, opaque session authentication, status, and revocation authority to
// ./bench-v2.browser-review-session.server.js, invokes single-attempt Gemini
// Vision directly via ./meta-injector.vision-transport.server.jsx, enforces
// strict 8-section schema & epistemic boundaries, and publishes sanitized
// browser-review reports to the Sidekick telemetry cache.
//
// Hard Preserved Boundaries:
// - Re-exports BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE = "bench_v2_browser_review"
//   and all session/pairing entry points (zero dependency on bench-v2.contract.jsx).
// - Product-bound scope only: valid Shopify Product GID required on every
//   minted session and published report (zero null-product cache weakening).
// - Server-authoritative baseline: mintBrowserReviewPairingCode loads the
//   saved Shopify product baseline directly via loadSingleProductBaselineSnapshot;
//   client-supplied baselines or SAVED_AT_SOURCE claims are never trusted.
// - Never invokes fetchWithRetry, executeTab3FullRescanIntent, AI Scan staging,
//   producerProposals, field approvals, or any Shopify/database writer.
// - Single-process volatile RAM state only (no timers, workers, DB tables,
//   disk files, or public image URLs); fails closed on expired/missing/restarted
//   sessions without claiming cross-worker fencing or remote MediaStreamTrack stop.
// ============================================================================

import {
  sniffVerifiedInlineImageBuffer,
  invokeSingleAttemptGeminiVisionJson
} from "./meta-injector.vision-transport.server.jsx";
import { buildBrowserRenderedPageReviewPrompt } from "./meta-injector.prompts.server.jsx";
import {
  storeTelemetryReport,
  readTelemetryReport
} from "./meta-injector.sidekick-report-cache.server.js";
import {
  BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE,
  BENCH_V2_BROWSER_REVIEW_PURPOSE,
  ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS,
  ALLOWED_ANALYSIS_INTENTS_SET,
  SESSION_IDLE_TTL_MS,
  MAX_PUBLISHED_REPORTS_PER_SESSION,
  SINGLE_PROCESS_SCOPE_NOTE,
  isPlainObject,
  utf8ByteLength,
  containsRecognizableCredentials,
  cleanSafeControlChars,
  validateExactProductGid,
  getCoordinatorState,
  getEffectiveSessionExpiresAtMs,
  purgeExpiredBrowserReviewState,
  sanitizeBoundedContextString,
  mintBrowserReviewPairingCode,
  exchangeBrowserReviewPairingCode,
  getBrowserReviewStatusByShop,
  authenticatePairedSessionCredentials,
  getBrowserReviewSessionStatusByToken,
  revokeBrowserReviewByShop,
  revokeBrowserReviewByToken
} from "./bench-v2.browser-review-session.server.js";

export {
  BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE,
  BENCH_V2_BROWSER_REVIEW_PURPOSE,
  ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS,
  mintBrowserReviewPairingCode,
  exchangeBrowserReviewPairingCode,
  getBrowserReviewStatusByShop,
  getBrowserReviewSessionStatusByToken,
  revokeBrowserReviewByShop,
  revokeBrowserReviewByToken
};

// Unforgeable module-private symbol: plain JSON HTTP payloads can never supply
// server-authenticated click/navigation/cart execution receipts.
const SERVER_AUTHENTICATED_ACTION_RECEIPT_SYMBOL = Symbol(
  "rockhound.serverAuthenticatedBrowserActionReceipt"
);

const MAX_FRAME_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_FRAME_REVISION = 10000;
const MAX_REPORT_FULL_TEXT_UTF8_BYTES = 256 * 1024;
const MAX_PRIOR_REPORT_CHUNKS = 64;
const MAX_PRIOR_REPORT_UTF8_BYTES = 256 * 1024;

const REPORT_ID_REGEX = /^srep_[a-f0-9]{64}$/;
const SAFE_ITEM_ID_REGEX = /^[A-Za-z0-9_.:-]{1,64}$/;
const STRICT_ISO_TIMESTAMP_REGEX =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

const ALLOWED_TOP_LEVEL_REVIEW_KEYS = new Set([
  "pixelObservations",
  "sourceContextComparison",
  "actionAndResultEvidence",
  "multiFrameComparison",
  "inferencesAndRecommendations",
  "strengths",
  "limitations",
  "missingEvidence"
]);

const ALLOWED_OBSERVATION_CATEGORIES = new Set([
  "typography_or_copy",
  "product_media_or_crop",
  "price_or_offer",
  "cta_or_control",
  "navigation_or_link_label",
  "layout_or_hierarchy",
  "badge_or_notice",
  "other_visible"
]);

const ALLOWED_SOURCE_COMPARISON_STATUSES = new Set([
  "aligned_visible",
  "mismatch_visible",
  "not_visible_in_frame",
  "no_source_fact_supplied"
]);

const ALLOWED_FUNCTIONAL_PASS_STATUSES = new Set([
  "not_established_single_static_frame",
  "not_tested",
  "user_reported_action_observed_visual_change_only",
  "inconclusive",
  "failed_visible_error",
  "verified_action_and_result"
]);

const ALLOWED_CHANGE_CLASSIFICATIONS = new Set([
  "no_prior_frame",
  "no_visible_change_detected",
  "scroll_or_viewport_shift",
  "gallery_or_media_change",
  "ui_state_or_content_change",
  "page_or_surface_change"
]);

const ALLOWED_HYPOTHESIS_CONFIDENCES = new Set(["low", "medium", "high"]);
const ALLOWED_RECOMMENDATION_PRIORITIES = new Set([
  "blocker",
  "high",
  "medium",
  "low"
]);

function sanitizeOptionalPromptFocusOrAction(rawVal, fieldName, maxChars = 600) {
  if (rawVal === undefined || rawVal === null) {
    return { ok: true, value: null };
  }
  if (typeof rawVal !== "string") {
    return {
      ok: false,
      code: `invalid_${fieldName}`,
      message: `${fieldName} must be a string or null when provided.`
    };
  }
  const cleaned = cleanSafeControlChars(rawVal);
  if (cleaned.length === 0) {
    return { ok: true, value: null };
  }
  if (cleaned.length > maxChars) {
    return {
      ok: false,
      code: `${fieldName}_too_long`,
      message: `${fieldName} exceeds the ${maxChars}-character limit.`
    };
  }
  if (containsRecognizableCredentials(cleaned)) {
    return {
      ok: false,
      code: "credential_material_rejected",
      message: `${fieldName} contains recognizable credential material.`
    };
  }
  return { ok: true, value: cleaned };
}

function sanitizeUnverifiedClientFrameClaims(rawClaims, boundProductId) {
  if (rawClaims === undefined || rawClaims === null) {
    return {
      ok: true,
      expectedSha256: null,
      sanitizedClaims: Object.freeze({
        verifiedByServer: false,
        claimedCapturedAt: null,
        claimedDisplaySurface: null,
        claimedViewportWidthPx: null,
        claimedViewportHeightPx: null,
        claimedDevicePixelRatio: null,
        claimedPageTitle: null,
        claimedUrlOriginAndPath: null,
        urlQueryAndFragmentStripped: true
      })
    };
  }

  if (!isPlainObject(rawClaims)) {
    return {
      ok: false,
      code: "invalid_client_claims",
      message: "clientClaims must be a plain object or null when provided."
    };
  }

  if (Object.prototype.hasOwnProperty.call(rawClaims, "shop")) {
    return {
      ok: false,
      code: "shop_claim_forbidden",
      message: "shop field is forbidden inside clientClaims."
    };
  }

  if (
    rawClaims.expectedProductId !== undefined &&
    rawClaims.expectedProductId !== null
  ) {
    const prodCheck = validateExactProductGid(rawClaims.expectedProductId);
    if (!prodCheck.ok || prodCheck.productId !== boundProductId) {
      return {
        ok: false,
        code: "product_scope_mismatch",
        message:
          "clientClaims.expectedProductId does not match the session's bound Shopify Product GID."
      };
    }
  }

  let expectedSha256 = null;
  if (
    rawClaims.claimedFrameSha256 !== undefined &&
    rawClaims.claimedFrameSha256 !== null
  ) {
    if (
      typeof rawClaims.claimedFrameSha256 !== "string" ||
      !/^[a-fA-F0-9]{64}$/.test(rawClaims.claimedFrameSha256.trim())
    ) {
      return {
        ok: false,
        code: "invalid_claimed_frame_sha256",
        message: "clientClaims.claimedFrameSha256 must be a 64-char hex SHA-256."
      };
    }
    expectedSha256 = rawClaims.claimedFrameSha256.trim().toLowerCase();
  }

  let claimedCapturedAt = null;
  if (
    typeof rawClaims.claimedCapturedAt === "string" &&
    STRICT_ISO_TIMESTAMP_REGEX.test(rawClaims.claimedCapturedAt.trim()) &&
    Number.isFinite(Date.parse(rawClaims.claimedCapturedAt.trim()))
  ) {
    claimedCapturedAt = rawClaims.claimedCapturedAt.trim();
  }

  let claimedUrlOriginAndPath = null;
  if (
    typeof rawClaims.claimedPageUrl === "string" &&
    rawClaims.claimedPageUrl.trim() !== ""
  ) {
    const rawUrl = rawClaims.claimedPageUrl.trim();
    if (containsRecognizableCredentials(rawUrl)) {
      return {
        ok: false,
        code: "credential_material_rejected",
        message: "clientClaims.claimedPageUrl contains credential material."
      };
    }
    try {
      const parsedUrl = new URL(rawUrl);
      if (
        (parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:") &&
        !parsedUrl.username &&
        !parsedUrl.password
      ) {
        const originAndPath = `${parsedUrl.origin}${parsedUrl.pathname}`;
        claimedUrlOriginAndPath =
          originAndPath.length <= 280
            ? originAndPath
            : `${originAndPath.slice(0, 280)}...`;
      }
    } catch {
      claimedUrlOriginAndPath = null;
    }
  }

  const toBoundedPosIntOrNull = (v, max) =>
    typeof v === "number" && Number.isInteger(v) && v > 0 && v <= max ? v : null;

  const claimedDpr =
    typeof rawClaims.claimedDevicePixelRatio === "number" &&
    Number.isFinite(rawClaims.claimedDevicePixelRatio) &&
    rawClaims.claimedDevicePixelRatio > 0 &&
    rawClaims.claimedDevicePixelRatio <= 8
      ? Number(rawClaims.claimedDevicePixelRatio.toFixed(3))
      : null;

  return {
    ok: true,
    expectedSha256,
    sanitizedClaims: Object.freeze({
      verifiedByServer: false,
      claimedCapturedAt,
      claimedDisplaySurface: sanitizeBoundedContextString(
        rawClaims.claimedDisplaySurface,
        32
      ),
      claimedViewportWidthPx: toBoundedPosIntOrNull(
        rawClaims.claimedViewportWidthPx,
        16384
      ),
      claimedViewportHeightPx: toBoundedPosIntOrNull(
        rawClaims.claimedViewportHeightPx,
        16384
      ),
      claimedDevicePixelRatio: claimedDpr,
      claimedPageTitle: sanitizeBoundedContextString(
        rawClaims.claimedPageTitle,
        200
      ),
      claimedUrlOriginAndPath,
      urlQueryAndFragmentStripped: true
    })
  };
}

function validateServerAuthenticatedActionEvidence(rawActionEvidence) {
  if (rawActionEvidence === undefined || rawActionEvidence === null) {
    return { ok: true, verifiedEvidence: Object.freeze([]) };
  }
  if (!Array.isArray(rawActionEvidence)) {
    return {
      ok: false,
      code: "invalid_action_evidence",
      message: "actionEvidence must be an array when provided."
    };
  }
  if (rawActionEvidence.length === 0) {
    return { ok: true, verifiedEvidence: Object.freeze([]) };
  }

  const verifiedItems = [];
  for (let i = 0; i < rawActionEvidence.length; i += 1) {
    const item = rawActionEvidence[i];
    if (
      !isPlainObject(item) ||
      item[SERVER_AUTHENTICATED_ACTION_RECEIPT_SYMBOL] !== true
    ) {
      return {
        ok: false,
        code: "unauthenticated_action_evidence_rejected",
        message:
          "Unauthenticated client actionEvidence claims are rejected; use operatorDeclaredAction for user-reported transitions."
      };
    }
    verifiedItems.push(item);
  }
  return { ok: true, verifiedEvidence: Object.freeze(verifiedItems) };
}

function resolveVerifiedSameSessionPriorReport({
  shop,
  session,
  comparedAgainstReportId,
  currentFrameRevision
}) {
  if (
    typeof comparedAgainstReportId !== "string" ||
    !REPORT_ID_REGEX.test(comparedAgainstReportId.trim())
  ) {
    return {
      ok: false,
      code: "invalid_compared_against_report_id",
      message: "comparedAgainstReportId must match srep_<64 hex chars>."
    };
  }
  const targetReportId = comparedAgainstReportId.trim();

  const sessionEntry = session.publishedReportIds.find(
    (entry) => entry && entry.reportId === targetReportId
  );
  if (!sessionEntry) {
    return {
      ok: false,
      code: "prior_report_not_in_session",
      message:
        "comparedAgainstReportId does not belong to this browser-review session."
    };
  }

  if (
    typeof sessionEntry.frameRevision !== "number" ||
    sessionEntry.frameRevision >= currentFrameRevision
  ) {
    return {
      ok: false,
      code: "prior_report_revision_invalid",
      message:
        "comparedAgainstReportId must reference an earlier frameRevision in this session."
    };
  }

  const chunk0 = readTelemetryReport({
    shop,
    reportId: targetReportId,
    section: "report",
    view: "chunk",
    chunkIndex: 0
  });

  if (
    !chunk0 ||
    chunk0.ok !== true ||
    chunk0.status !== "ok" ||
    chunk0.reportId !== targetReportId ||
    chunk0.productId !== session.boundProductId ||
    chunk0.mode !== BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE ||
    typeof chunk0.chunkCount !== "number" ||
    !Number.isInteger(chunk0.chunkCount) ||
    chunk0.chunkCount < 1 ||
    chunk0.chunkCount > MAX_PRIOR_REPORT_CHUNKS ||
    typeof chunk0.totalUtf8Bytes !== "number" ||
    chunk0.totalUtf8Bytes <= 0 ||
    chunk0.totalUtf8Bytes > MAX_PRIOR_REPORT_UTF8_BYTES ||
    typeof chunk0.text !== "string"
  ) {
    return {
      ok: false,
      code: "prior_report_unavailable_or_expired",
      message:
        "Prior browser-review report is no longer complete or active in volatile RAM cache."
    };
  }

  const textParts = [chunk0.text];
  for (let idx = 1; idx < chunk0.chunkCount; idx += 1) {
    const nextChunk = readTelemetryReport({
      shop,
      reportId: targetReportId,
      section: "report",
      view: "chunk",
      chunkIndex: idx
    });
    if (
      !nextChunk ||
      nextChunk.ok !== true ||
      nextChunk.status !== "ok" ||
      nextChunk.reportId !== chunk0.reportId ||
      nextChunk.productId !== session.boundProductId ||
      nextChunk.mode !== BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE ||
      nextChunk.capturedAt !== chunk0.capturedAt ||
      nextChunk.storedAt !== chunk0.storedAt ||
      nextChunk.chunkCount !== chunk0.chunkCount ||
      nextChunk.totalUtf8Bytes !== chunk0.totalUtf8Bytes ||
      nextChunk.chunkIndex !== idx ||
      typeof nextChunk.text !== "string"
    ) {
      return {
        ok: false,
        code: "prior_report_chunk_integrity_failed",
        message:
          "Prior browser-review report chunks could not be reassembled cleanly without mixing or loss."
      };
    }
    textParts.push(nextChunk.text);
  }

  const joinedJson = textParts.join("");
  if (utf8ByteLength(joinedJson) !== chunk0.totalUtf8Bytes) {
    return {
      ok: false,
      code: "prior_report_chunk_integrity_failed",
      message: "Reassembled prior report byte length did not match totalUtf8Bytes."
    };
  }

  let parsedPrior;
  try {
    parsedPrior = JSON.parse(joinedJson);
  } catch {
    return {
      ok: false,
      code: "prior_report_json_corrupt",
      message: "Prior browser-review report JSON could not be parsed."
    };
  }

  const priorCap = parsedPrior?.captureIdentity;
  if (
    !isPlainObject(parsedPrior) ||
    parsedPrior.schemaVersion !== 1 ||
    parsedPrior.reportKind !== BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE ||
    !isPlainObject(priorCap) ||
    priorCap.observationSessionId !== session.observationSessionId ||
    priorCap.productId !== session.boundProductId ||
    priorCap.frameRevision !== sessionEntry.frameRevision ||
    priorCap.frameRevision >= currentFrameRevision ||
    typeof priorCap.captureRef !== "string"
  ) {
    return {
      ok: false,
      code: "prior_report_scope_mismatch",
      message:
        "Prior browser-review report identity did not match this session and product scope."
    };
  }

  const priorObsList = Array.isArray(parsedPrior.pixelObservations?.observations)
    ? parsedPrior.pixelObservations.observations.slice(0, 24).map((obs) => ({
        observationId: obs.observationId,
        category: obs.category,
        region: obs.region,
        description: obs.description,
        visibleQuote: obs.visibleQuote
      }))
    : [];

  return {
    ok: true,
    reportId: targetReportId,
    captureRef: priorCap.captureRef,
    frameRevision: priorCap.frameRevision,
    promptSummary: Object.freeze({
      priorReportId: targetReportId,
      priorCaptureRef: priorCap.captureRef,
      priorFrameRevision: priorCap.frameRevision,
      priorServerReceivedAt: priorCap.serverReceivedAt,
      priorFrameSha256: priorCap.frameSha256,
      priorWidthPx: priorCap.widthPx,
      priorHeightPx: priorCap.heightPx,
      priorViewportSummary:
        parsedPrior.pixelObservations?.viewportSummary || "",
      priorObservations: priorObsList,
      priorNotVisibleInCurrentFrame: Array.isArray(
        parsedPrior.pixelObservations?.notVisibleInCurrentFrame
      )
        ? parsedPrior.pixelObservations.notVisibleInCurrentFrame.slice(0, 16)
        : []
    })
  };
}

function validateAllowedObjectKeys(obj, allowedKeysSet) {
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i += 1) {
    if (!allowedKeysSet.has(keys[i])) {
      return keys[i];
    }
  }
  return null;
}

function validateBoundedNonEmptyReviewString(rawVal, maxChars) {
  if (typeof rawVal !== "string") {
    return null;
  }
  const cleaned = cleanSafeControlChars(rawVal);
  if (
    !cleaned ||
    cleaned.length > maxChars ||
    containsRecognizableCredentials(cleaned)
  ) {
    return null;
  }
  return cleaned;
}

function validateOptionalBoundedReviewString(rawVal, maxChars) {
  if (rawVal === null) {
    return { ok: true, value: null };
  }
  if (typeof rawVal !== "string") {
    return { ok: false, value: null };
  }
  const cleaned = cleanSafeControlChars(rawVal);
  if (cleaned.length > maxChars || containsRecognizableCredentials(cleaned)) {
    return { ok: false, value: null };
  }
  return { ok: true, value: cleaned.length > 0 ? cleaned : null };
}

function validateNormalizedRegionTuple(rawRegion) {
  if (!Array.isArray(rawRegion) || rawRegion.length !== 4) {
    return null;
  }
  const [rawX, rawY, rawW, rawH] = rawRegion;
  if (
    typeof rawX !== "number" ||
    typeof rawY !== "number" ||
    typeof rawW !== "number" ||
    typeof rawH !== "number" ||
    !Number.isFinite(rawX) ||
    !Number.isFinite(rawY) ||
    !Number.isFinite(rawW) ||
    !Number.isFinite(rawH)
  ) {
    return null;
  }

  const eps = 1e-4;
  if (
    rawX < -eps ||
    rawY < -eps ||
    rawX >= 1 ||
    rawY >= 1 ||
    rawW <= 0 ||
    rawH <= 0 ||
    rawW > 1 + eps ||
    rawH > 1 + eps ||
    rawX + rawW > 1 + 1e-3 ||
    rawY + rawH > 1 + 1e-3
  ) {
    return null;
  }

  const x = Number(Math.min(1, Math.max(0, rawX)).toFixed(6));
  const y = Number(Math.min(1, Math.max(0, rawY)).toFixed(6));
  if (x >= 1 || y >= 1) {
    return null;
  }

  const w = Number(Math.min(1 - x, rawW).toFixed(6));
  const h = Number(Math.min(1 - y, rawH).toFixed(6));
  if (w <= 0 || h <= 0 || x + w > 1.000001 || y + h > 1.000001) {
    return null;
  }

  return Object.freeze([x, y, Math.min(1 - x, w), Math.min(1 - y, h)]);
}

function validateSupportingObsIdArray(
  rawIds,
  validObsIdsSet,
  minCount = 0,
  maxCount = 20
) {
  if (
    !Array.isArray(rawIds) ||
    rawIds.length < minCount ||
    rawIds.length > maxCount
  ) {
    return null;
  }
  const deduped = [];
  const seen = new Set();
  for (let i = 0; i < rawIds.length; i += 1) {
    const id = rawIds[i];
    if (typeof id !== "string" || !validObsIdsSet.has(id.trim())) {
      return null;
    }
    const trimmed = id.trim();
    if (!seen.has(trimmed)) {
      seen.add(trimmed);
      deduped.push(trimmed);
    }
  }
  if (deduped.length < minCount) {
    return null;
  }
  return Object.freeze(deduped);
}

function validateBoundedStringArray(rawArr, maxItems, maxItemChars) {
  if (!Array.isArray(rawArr) || rawArr.length > maxItems) {
    return null;
  }
  const out = [];
  for (let i = 0; i < rawArr.length; i += 1) {
    const item = validateBoundedNonEmptyReviewString(rawArr[i], maxItemChars);
    if (item === null) {
      return null;
    }
    out.push(item);
  }
  return Object.freeze(out);
}

function validateAndNormalizeModelReviewOutput({
  parsedJson,
  expectedCaptureRef,
  priorReportResolved,
  hasOperatorDeclaredAction,
  verifiedActionEvidenceCount
}) {
  if (!isPlainObject(parsedJson)) {
    return {
      ok: false,
      code: "review_output_not_object",
      message: "Vision review output must be a plain JSON object."
    };
  }

  const unexpectedTopKey = validateAllowedObjectKeys(
    parsedJson,
    ALLOWED_TOP_LEVEL_REVIEW_KEYS
  );
  if (
    unexpectedTopKey !== null ||
    Object.keys(parsedJson).length !== ALLOWED_TOP_LEVEL_REVIEW_KEYS.size
  ) {
    return {
      ok: false,
      code: "review_output_unexpected_or_missing_keys",
      message:
        "Vision review output did not match the exact 8-section review schema."
    };
  }

  // 1. pixelObservations
  const rawPix = parsedJson.pixelObservations;
  const pixKeys = new Set([
    "viewportSummary",
    "observations",
    "notVisibleInCurrentFrame"
  ]);
  if (
    !isPlainObject(rawPix) ||
    validateAllowedObjectKeys(rawPix, pixKeys) !== null ||
    Object.keys(rawPix).length !== pixKeys.size
  ) {
    return {
      ok: false,
      code: "invalid_pixel_observations_section",
      message: "pixelObservations failed strict schema validation."
    };
  }

  const viewportSummary = validateBoundedNonEmptyReviewString(
    rawPix.viewportSummary,
    1200
  );
  const notVisibleInCurrentFrame = validateBoundedStringArray(
    rawPix.notVisibleInCurrentFrame,
    32,
    400
  );
  if (
    viewportSummary === null ||
    notVisibleInCurrentFrame === null ||
    !Array.isArray(rawPix.observations) ||
    rawPix.observations.length > 40
  ) {
    return {
      ok: false,
      code: "invalid_pixel_observations_section",
      message: "pixelObservations fields or bounds are invalid."
    };
  }

  const obsAllowedKeys = new Set([
    "observationId",
    "captureRef",
    "category",
    "region",
    "description",
    "visibleQuote",
    "limitation"
  ]);
  const validObservationIdsSet = new Set();
  const normalizedObservations = [];

  for (let i = 0; i < rawPix.observations.length; i += 1) {
    const rawObs = rawPix.observations[i];
    if (
      !isPlainObject(rawObs) ||
      validateAllowedObjectKeys(rawObs, obsAllowedKeys) !== null ||
      Object.keys(rawObs).length !== obsAllowedKeys.size
    ) {
      return {
        ok: false,
        code: "invalid_observation_entry",
        message: `pixelObservations.observations[${i}] failed key validation.`
      };
    }

    const obsId =
      typeof rawObs.observationId === "string"
        ? rawObs.observationId.trim()
        : "";
    if (!SAFE_ITEM_ID_REGEX.test(obsId) || validObservationIdsSet.has(obsId)) {
      return {
        ok: false,
        code: "invalid_observation_id",
        message: `pixelObservations.observations[${i}] has an invalid or duplicate observationId.`
      };
    }

    if (
      typeof rawObs.captureRef !== "string" ||
      rawObs.captureRef.trim() !== expectedCaptureRef
    ) {
      return {
        ok: false,
        code: "observation_capture_ref_mismatch",
        message: `pixelObservations.observations[${i}].captureRef did not match current frame reference.`
      };
    }

    if (!ALLOWED_OBSERVATION_CATEGORIES.has(rawObs.category)) {
      return {
        ok: false,
        code: "invalid_observation_category",
        message: `pixelObservations.observations[${i}].category is not an allowed category.`
      };
    }

    const normRegion = validateNormalizedRegionTuple(rawObs.region);
    const desc = validateBoundedNonEmptyReviewString(rawObs.description, 800);
    const quoteCheck = validateOptionalBoundedReviewString(
      rawObs.visibleQuote,
      600
    );
    const limitStr = validateBoundedNonEmptyReviewString(
      rawObs.limitation,
      500
    );

    if (!normRegion || !desc || !quoteCheck.ok || !limitStr) {
      return {
        ok: false,
        code: "invalid_observation_fields",
        message: `pixelObservations.observations[${i}] contains out-of-bounds region or invalid strings.`
      };
    }

    validObservationIdsSet.add(obsId);
    normalizedObservations.push(
      Object.freeze({
        observationId: obsId,
        captureRef: expectedCaptureRef,
        category: rawObs.category,
        region: normRegion,
        description: desc,
        visibleQuote: quoteCheck.value,
        limitation: limitStr
      })
    );
  }

  // 2. sourceContextComparison
  if (
    !Array.isArray(parsedJson.sourceContextComparison) ||
    parsedJson.sourceContextComparison.length < 1 ||
    parsedJson.sourceContextComparison.length > 48
  ) {
    return {
      ok: false,
      code: "invalid_source_context_comparison",
      message: "sourceContextComparison must be a non-empty bounded array."
    };
  }

  const srcAllowedKeys = new Set([
    "factKey",
    "sourceFactSummary",
    "status",
    "supportingObservationIds",
    "evidenceNote"
  ]);
  const normalizedSourceComparisons = [];

  for (let i = 0; i < parsedJson.sourceContextComparison.length; i += 1) {
    const item = parsedJson.sourceContextComparison[i];
    if (
      !isPlainObject(item) ||
      validateAllowedObjectKeys(item, srcAllowedKeys) !== null ||
      Object.keys(item).length !== srcAllowedKeys.size
    ) {
      return {
        ok: false,
        code: "invalid_source_context_comparison",
        message: `sourceContextComparison[${i}] failed key validation.`
      };
    }

    const factKey = validateBoundedNonEmptyReviewString(item.factKey, 120);
    const summaryCheck = validateOptionalBoundedReviewString(
      item.sourceFactSummary,
      600
    );
    const status = item.status;
    const minObs =
      status === "aligned_visible" || status === "mismatch_visible" ? 1 : 0;
    const supIds = validateSupportingObsIdArray(
      item.supportingObservationIds,
      validObservationIdsSet,
      minObs,
      20
    );
    const evidenceNote = validateBoundedNonEmptyReviewString(
      item.evidenceNote,
      800
    );

    if (
      !factKey ||
      !summaryCheck.ok ||
      !ALLOWED_SOURCE_COMPARISON_STATUSES.has(status) ||
      !supIds ||
      !evidenceNote
    ) {
      return {
        ok: false,
        code: "invalid_source_context_comparison",
        message: `sourceContextComparison[${i}] failed value or observation-citation validation.`
      };
    }

    normalizedSourceComparisons.push(
      Object.freeze({
        factKey,
        sourceFactSummary: summaryCheck.value,
        status,
        supportingObservationIds:
          status === "no_source_fact_supplied" ? Object.freeze([]) : supIds,
        evidenceNote
      })
    );
  }

  // 3. multiFrameComparison (validate before actionAndResultEvidence so visual transition count is known)
  const rawMulti = parsedJson.multiFrameComparison;
  const multiAllowedKeys = new Set([
    "comparisonAvailable",
    "comparedAgainstCaptureRef",
    "changeClassification",
    "observedVisualChanges",
    "unchangedVisibleElements",
    "comparisonLimitation"
  ]);
  if (
    !isPlainObject(rawMulti) ||
    validateAllowedObjectKeys(rawMulti, multiAllowedKeys) !== null ||
    Object.keys(rawMulti).length !== multiAllowedKeys.size ||
    typeof rawMulti.comparisonAvailable !== "boolean" ||
    !ALLOWED_CHANGE_CLASSIFICATIONS.has(rawMulti.changeClassification) ||
    !Array.isArray(rawMulti.observedVisualChanges) ||
    rawMulti.observedVisualChanges.length > 32
  ) {
    return {
      ok: false,
      code: "invalid_multi_frame_comparison",
      message: "multiFrameComparison failed schema validation."
    };
  }

  const unchangedVisibleElements = validateBoundedStringArray(
    rawMulti.unchangedVisibleElements,
    32,
    400
  );
  const comparisonLimitation = validateBoundedNonEmptyReviewString(
    rawMulti.comparisonLimitation,
    600
  );
  const comparedRefCheck = validateOptionalBoundedReviewString(
    rawMulti.comparedAgainstCaptureRef,
    160
  );
  if (!unchangedVisibleElements || !comparisonLimitation || !comparedRefCheck.ok) {
    return {
      ok: false,
      code: "invalid_multi_frame_comparison",
      message: "multiFrameComparison strings exceeded bounds or failed validation."
    };
  }

  const changeItemKeys = new Set([
    "description",
    "currentRegion",
    "supportingObservationIds"
  ]);
  const normalizedVisualChanges = [];
  if (priorReportResolved) {
    if (rawMulti.changeClassification === "no_prior_frame") {
      return {
        ok: false,
        code: "invalid_multi_frame_classification",
        message:
          'multiFrameComparison.changeClassification cannot be "no_prior_frame" when a prior frame was supplied.'
      };
    }
    for (let i = 0; i < rawMulti.observedVisualChanges.length; i += 1) {
      const ch = rawMulti.observedVisualChanges[i];
      if (
        !isPlainObject(ch) ||
        validateAllowedObjectKeys(ch, changeItemKeys) !== null ||
        Object.keys(ch).length !== changeItemKeys.size
      ) {
        return {
          ok: false,
          code: "invalid_observed_visual_change",
          message: `multiFrameComparison.observedVisualChanges[${i}] failed key validation.`
        };
      }
      const chDesc = validateBoundedNonEmptyReviewString(ch.description, 600);
      const chReg = validateNormalizedRegionTuple(ch.currentRegion);
      const chSup = validateSupportingObsIdArray(
        ch.supportingObservationIds,
        validObservationIdsSet,
        1,
        20
      );
      if (!chDesc || !chReg || !chSup) {
        return {
          ok: false,
          code: "invalid_observed_visual_change",
          message: `multiFrameComparison.observedVisualChanges[${i}] failed region or citation validation.`
        };
      }
      normalizedVisualChanges.push(
        Object.freeze({
          description: chDesc,
          currentRegion: chReg,
          supportingObservationIds: chSup
        })
      );
    }
  }

  const normalizedMultiFrameComparison = !priorReportResolved
    ? Object.freeze({
        comparisonAvailable: false,
        comparedAgainstReportId: null,
        comparedAgainstCaptureRef: null,
        changeClassification: "no_prior_frame",
        observedVisualChanges: Object.freeze([]),
        unchangedVisibleElements: Object.freeze([]),
        comparisonLimitation
      })
    : Object.freeze({
        comparisonAvailable: true,
        comparedAgainstReportId: priorReportResolved.reportId,
        comparedAgainstCaptureRef: priorReportResolved.captureRef,
        changeClassification: rawMulti.changeClassification,
        observedVisualChanges: Object.freeze(normalizedVisualChanges),
        unchangedVisibleElements,
        comparisonLimitation
      });

  // 4. actionAndResultEvidence (strict server enforcement of functional status & zero false PASS)
  const rawAct = parsedJson.actionAndResultEvidence;
  const actAllowedKeys = new Set([
    "functionalPassStatus",
    "purchasePathAcceptanceEstablished",
    "operatorDeclaredActionSummary",
    "suppliedActionEvidenceCount",
    "matchedBeforeAndAfterEvidence",
    "observedResultSummary",
    "supportingObservationIds",
    "authorityBoundaryNote"
  ]);
  if (
    !isPlainObject(rawAct) ||
    validateAllowedObjectKeys(rawAct, actAllowedKeys) !== null ||
    Object.keys(rawAct).length !== actAllowedKeys.size ||
    !ALLOWED_FUNCTIONAL_PASS_STATUSES.has(rawAct.functionalPassStatus) ||
    typeof rawAct.purchasePathAcceptanceEstablished !== "boolean" ||
    typeof rawAct.matchedBeforeAndAfterEvidence !== "boolean" ||
    typeof rawAct.suppliedActionEvidenceCount !== "number"
  ) {
    return {
      ok: false,
      code: "invalid_action_and_result_evidence",
      message: "actionAndResultEvidence failed schema validation."
    };
  }

  const opActSummaryCheck = validateOptionalBoundedReviewString(
    rawAct.operatorDeclaredActionSummary,
    500
  );
  const obsResSummary = validateBoundedNonEmptyReviewString(
    rawAct.observedResultSummary,
    800
  );
  const actSupIds = validateSupportingObsIdArray(
    rawAct.supportingObservationIds,
    validObservationIdsSet,
    0,
    20
  );
  const authBoundaryNote = validateBoundedNonEmptyReviewString(
    rawAct.authorityBoundaryNote,
    500
  );
  if (!opActSummaryCheck.ok || !obsResSummary || !actSupIds || !authBoundaryNote) {
    return {
      ok: false,
      code: "invalid_action_and_result_evidence",
      message: "actionAndResultEvidence string or citation fields are invalid."
    };
  }

  let enforcedFunctionalStatus = rawAct.functionalPassStatus;
  let enforcedMatchedBeforeAfter = false;
  let enforcedPurchasePathAccepted = false;

  const hasNonScrollGalleryStateChange =
    Boolean(priorReportResolved) &&
    normalizedVisualChanges.length > 0 &&
    (normalizedMultiFrameComparison.changeClassification ===
      "ui_state_or_content_change" ||
      normalizedMultiFrameComparison.changeClassification ===
        "page_or_surface_change");

  if (!priorReportResolved) {
    // First / standalone frame without prior frame: unconditionally force not_established_single_static_frame
    enforcedFunctionalStatus = "not_established_single_static_frame";
    enforcedMatchedBeforeAfter = false;
    enforcedPurchasePathAccepted = false;
  } else if (verifiedActionEvidenceCount === 0) {
    // Prior frame present, zero server-authenticated action evidence:
    // NEVER permit verified_action_and_result or purchasePathAcceptanceEstablished
    enforcedMatchedBeforeAfter = false;
    enforcedPurchasePathAccepted = false;

    if (rawAct.functionalPassStatus === "failed_visible_error") {
      enforcedFunctionalStatus = "failed_visible_error";
    } else if (hasOperatorDeclaredAction) {
      if (
        normalizedVisualChanges.length > 0 &&
        normalizedMultiFrameComparison.changeClassification !==
          "no_visible_change_detected"
      ) {
        enforcedFunctionalStatus =
          rawAct.functionalPassStatus === "inconclusive"
            ? "inconclusive"
            : "user_reported_action_observed_visual_change_only";
      } else {
        enforcedFunctionalStatus = "inconclusive";
      }
    } else {
      enforcedFunctionalStatus =
        rawAct.functionalPassStatus === "inconclusive"
          ? "inconclusive"
          : "not_tested";
    }
  } else {
    // Future path when server-authenticated action evidence exists
    const canVerifyAction =
      rawAct.functionalPassStatus === "verified_action_and_result" &&
      rawAct.matchedBeforeAndAfterEvidence === true &&
      actSupIds.length > 0 &&
      normalizedVisualChanges.length > 0 &&
      normalizedMultiFrameComparison.changeClassification !==
        "no_visible_change_detected";

    if (canVerifyAction) {
      enforcedFunctionalStatus = "verified_action_and_result";
      enforcedMatchedBeforeAfter = true;
      enforcedPurchasePathAccepted = Boolean(
        rawAct.purchasePathAcceptanceEstablished && hasNonScrollGalleryStateChange
      );
    } else if (rawAct.functionalPassStatus === "failed_visible_error") {
      enforcedFunctionalStatus = "failed_visible_error";
    } else {
      enforcedFunctionalStatus = "inconclusive";
    }
  }

  const normalizedActionAndResultEvidence = Object.freeze({
    functionalPassStatus: enforcedFunctionalStatus,
    independentActionVerification:
      enforcedFunctionalStatus === "verified_action_and_result"
        ? "server_authenticated_action_and_visual_result"
        : "not_independently_verified",
    purchasePathAcceptanceEstablished: enforcedPurchasePathAccepted,
    operatorDeclaredActionSummary: opActSummaryCheck.value,
    suppliedActionEvidenceCount: verifiedActionEvidenceCount,
    matchedBeforeAndAfterEvidence: enforcedMatchedBeforeAfter,
    observedResultSummary: obsResSummary,
    supportingObservationIds: actSupIds,
    authorityBoundaryNote: authBoundaryNote
  });

  // 5. inferencesAndRecommendations
  const rawInf = parsedJson.inferencesAndRecommendations;
  const infAllowedKeys = new Set([
    "inferredHypotheses",
    "noChangeAppropriate",
    "noChangeRationale",
    "recommendations"
  ]);
  if (
    !isPlainObject(rawInf) ||
    validateAllowedObjectKeys(rawInf, infAllowedKeys) !== null ||
    Object.keys(rawInf).length !== infAllowedKeys.size ||
    !Array.isArray(rawInf.inferredHypotheses) ||
    rawInf.inferredHypotheses.length > 24 ||
    typeof rawInf.noChangeAppropriate !== "boolean" ||
    !Array.isArray(rawInf.recommendations) ||
    rawInf.recommendations.length > 20
  ) {
    return {
      ok: false,
      code: "invalid_inferences_and_recommendations",
      message: "inferencesAndRecommendations failed schema validation."
    };
  }

  const rationaleCheck = validateOptionalBoundedReviewString(
    rawInf.noChangeRationale,
    600
  );
  if (
    !rationaleCheck.ok ||
    (rawInf.noChangeAppropriate &&
      (!rationaleCheck.value || rawInf.recommendations.length > 0))
  ) {
    return {
      ok: false,
      code: "invalid_no_change_consistency",
      message:
        "When noChangeAppropriate is true, noChangeRationale is required and recommendations must be empty."
    };
  }

  const hypAllowedKeys = new Set([
    "hypothesisId",
    "hypothesis",
    "supportingObservationIds",
    "confidence",
    "uncertaintyNote"
  ]);
  const seenHypIds = new Set();
  const normalizedHypotheses = [];
  for (let i = 0; i < rawInf.inferredHypotheses.length; i += 1) {
    const h = rawInf.inferredHypotheses[i];
    if (
      !isPlainObject(h) ||
      validateAllowedObjectKeys(h, hypAllowedKeys) !== null ||
      Object.keys(h).length !== hypAllowedKeys.size
    ) {
      return {
        ok: false,
        code: "invalid_inferred_hypothesis",
        message: `inferredHypotheses[${i}] failed key validation.`
      };
    }
    const hId = typeof h.hypothesisId === "string" ? h.hypothesisId.trim() : "";
    const hText = validateBoundedNonEmptyReviewString(h.hypothesis, 800);
    const hSup = validateSupportingObsIdArray(
      h.supportingObservationIds,
      validObservationIdsSet,
      1,
      20
    );
    const hUnc = validateBoundedNonEmptyReviewString(h.uncertaintyNote, 600);

    if (
      !SAFE_ITEM_ID_REGEX.test(hId) ||
      seenHypIds.has(hId) ||
      !hText ||
      !hSup ||
      !ALLOWED_HYPOTHESIS_CONFIDENCES.has(h.confidence) ||
      !hUnc
    ) {
      return {
        ok: false,
        code: "invalid_inferred_hypothesis",
        message: `inferredHypotheses[${i}] failed value or citation validation.`
      };
    }
    seenHypIds.add(hId);
    normalizedHypotheses.push(
      Object.freeze({
        hypothesisId: hId,
        hypothesis: hText,
        supportingObservationIds: hSup,
        confidence: h.confidence,
        uncertaintyNote: hUnc
      })
    );
  }

  const recAllowedKeys = new Set([
    "recommendationId",
    "priority",
    "evidence",
    "proposedChange",
    "expectedVisibleOutcome",
    "nextNeededObservation"
  ]);
  const seenRecIds = new Set();
  const normalizedRecommendations = [];
  for (let i = 0; i < rawInf.recommendations.length; i += 1) {
    const r = rawInf.recommendations[i];
    if (
      !isPlainObject(r) ||
      validateAllowedObjectKeys(r, recAllowedKeys) !== null ||
      Object.keys(r).length !== recAllowedKeys.size
    ) {
      return {
        ok: false,
        code: "invalid_recommendation_entry",
        message: `recommendations[${i}] failed key validation.`
      };
    }
    const rId =
      typeof r.recommendationId === "string" ? r.recommendationId.trim() : "";
    const rEv = validateBoundedNonEmptyReviewString(r.evidence, 800);
    const rProp = validateBoundedNonEmptyReviewString(r.proposedChange, 800);
    const rOut = validateBoundedNonEmptyReviewString(
      r.expectedVisibleOutcome,
      600
    );
    const rNextCheck = validateOptionalBoundedReviewString(
      r.nextNeededObservation,
      500
    );

    if (
      !SAFE_ITEM_ID_REGEX.test(rId) ||
      seenRecIds.has(rId) ||
      !ALLOWED_RECOMMENDATION_PRIORITIES.has(r.priority) ||
      !rEv ||
      !rProp ||
      !rOut ||
      !rNextCheck.ok
    ) {
      return {
        ok: false,
        code: "invalid_recommendation_entry",
        message: `recommendations[${i}] failed value validation.`
      };
    }
    seenRecIds.add(rId);
    normalizedRecommendations.push(
      Object.freeze({
        recommendationId: rId,
        priority: r.priority,
        advisoryOnly: true,
        evidence: rEv,
        proposedChange: rProp,
        expectedVisibleOutcome: rOut,
        nextNeededObservation: rNextCheck.value
      })
    );
  }

  // 6. strengths, limitations, missingEvidence
  if (!Array.isArray(parsedJson.strengths) || parsedJson.strengths.length > 24) {
    return {
      ok: false,
      code: "invalid_strengths_section",
      message: "strengths must be a bounded array."
    };
  }
  const strengthKeys = new Set(["description", "supportingObservationIds"]);
  const normalizedStrengths = [];
  for (let i = 0; i < parsedJson.strengths.length; i += 1) {
    const s = parsedJson.strengths[i];
    if (
      !isPlainObject(s) ||
      validateAllowedObjectKeys(s, strengthKeys) !== null ||
      Object.keys(s).length !== strengthKeys.size
    ) {
      return {
        ok: false,
        code: "invalid_strengths_section",
        message: `strengths[${i}] failed key validation.`
      };
    }
    const sDesc = validateBoundedNonEmptyReviewString(s.description, 600);
    const sSup = validateSupportingObsIdArray(
      s.supportingObservationIds,
      validObservationIdsSet,
      1,
      20
    );
    if (!sDesc || !sSup) {
      return {
        ok: false,
        code: "invalid_strengths_section",
        message: `strengths[${i}] failed text or observation-citation validation.`
      };
    }
    normalizedStrengths.push(
      Object.freeze({
        description: sDesc,
        supportingObservationIds: sSup
      })
    );
  }

  const normalizedLimitations = validateBoundedStringArray(
    parsedJson.limitations,
    24,
    500
  );
  const normalizedMissingEvidence = validateBoundedStringArray(
    parsedJson.missingEvidence,
    24,
    500
  );
  if (!normalizedLimitations || !normalizedMissingEvidence) {
    return {
      ok: false,
      code: "invalid_limitations_or_missing_evidence",
      message: "limitations or missingEvidence failed string array validation."
    };
  }

  return {
    ok: true,
    validatedSections: Object.freeze({
      pixelObservations: Object.freeze({
        viewportSummary,
        observations: Object.freeze(normalizedObservations),
        notVisibleInCurrentFrame
      }),
      sourceContextComparison: Object.freeze(normalizedSourceComparisons),
      actionAndResultEvidence: normalizedActionAndResultEvidence,
      multiFrameComparison: normalizedMultiFrameComparison,
      inferencesAndRecommendations: Object.freeze({
        inferredHypotheses: Object.freeze(normalizedHypotheses),
        noChangeAppropriate: rawInf.noChangeAppropriate,
        noChangeRationale: rationaleCheck.value,
        recommendations: Object.freeze(normalizedRecommendations)
      }),
      strengths: Object.freeze(normalizedStrengths),
      limitations: normalizedLimitations,
      missingEvidence: normalizedMissingEvidence
    })
  };
}

function projectSafeTransportReceipt(rawReceipt) {
  if (!isPlainObject(rawReceipt)) {
    return Object.freeze({
      model: "gemini-4-hydrogen",
      providerModelVersion: null,
      attemptCount: 0,
      maxAttempts: 1,
      retriesPerformed: 0,
      dispatchAttempted: false,
      status: "unknown",
      httpStatus: null,
      finishReason: null,
      elapsedMs: null,
      responseBytes: null,
      dispatchedAt: null,
      completedAt: null,
      abortedAfterDispatch: false,
      providerReceiptStatus: "unknown",
      billingStatus: "unknown",
      cancellationNote: null
    });
  }

  return Object.freeze({
    model:
      typeof rawReceipt.model === "string"
        ? rawReceipt.model
        : "gemini-4-hydrogen",
    providerModelVersion:
      typeof rawReceipt.providerModelVersion === "string"
        ? rawReceipt.providerModelVersion
        : null,
    attemptCount:
      typeof rawReceipt.attemptCount === "number" ? rawReceipt.attemptCount : 0,
    maxAttempts: 1,
    retriesPerformed: 0,
    dispatchAttempted: Boolean(rawReceipt.dispatchAttempted),
    status: typeof rawReceipt.status === "string" ? rawReceipt.status : "unknown",
    httpStatus:
      typeof rawReceipt.httpStatus === "number" ? rawReceipt.httpStatus : null,
    finishReason:
      typeof rawReceipt.finishReason === "string"
        ? rawReceipt.finishReason
        : null,
    elapsedMs:
      typeof rawReceipt.elapsedMs === "number" ? rawReceipt.elapsedMs : null,
    responseBytes:
      typeof rawReceipt.responseBytes === "number"
        ? rawReceipt.responseBytes
        : null,
    dispatchedAt:
      typeof rawReceipt.dispatchedAt === "string"
        ? rawReceipt.dispatchedAt
        : null,
    completedAt:
      typeof rawReceipt.completedAt === "string"
        ? rawReceipt.completedAt
        : null,
    abortedAfterDispatch: Boolean(rawReceipt.abortedAfterDispatch),
    providerReceiptStatus:
      typeof rawReceipt.providerReceiptStatus === "string"
        ? rawReceipt.providerReceiptStatus
        : "unknown",
    billingStatus:
      typeof rawReceipt.billingStatus === "string"
        ? rawReceipt.billingStatus
        : "unknown",
    cancellationNote:
      typeof rawReceipt.cancellationNote === "string"
        ? rawReceipt.cancellationNote
        : null
  });
}

/**
- Authenticates a paired browser-review session, reserves a strictly monotonic
- `frameRevision` under a single-flight session lock, verifies the frame buffer
- (`<= 2 MiB`, PNG/JPEG/WebP, dimensions, SHA-256), optionally resolves a
- complete prior report in the same session, runs ONE single-attempt Gemini
- Vision call, validates the 8-section review schema, re-verifies `revokeEpoch`
- before publication, and stores the sanitized report via `storeTelemetryReport`.
 *
- Contract:
-   `analyzeBrowserReviewFrame({ observationSessionId, reviewToken, frameRevision, analysisIntent, imageBuffer, declaredMimeType, comparedAgainstReportId = null, operatorReviewFocus = null, operatorDeclaredAction = null, actionEvidence = [], clientClaims = null, signal = null })`
 */
export async function analyzeBrowserReviewFrame(rawOptions = {}) {
  if (!isPlainObject(rawOptions)) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_options",
      dispatchAttempted: false,
      message: "analyzeBrowserReviewFrame requires a plain options object."
    });
  }

  if (
    Object.prototype.hasOwnProperty.call(rawOptions, "shop") ||
    Object.prototype.hasOwnProperty.call(rawOptions, "sourceContext")
  ) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "shop_or_context_claim_forbidden",
      dispatchAttempted: false,
      message:
        "Caller shop and sourceContext claims are forbidden; session scope is derived from stored session state."
    });
  }

  const callerSignal = rawOptions.signal ?? null;
  if (
    callerSignal !== null &&
    (typeof callerSignal !== "object" ||
      typeof callerSignal.aborted !== "boolean" ||
      typeof callerSignal.addEventListener !== "function" ||
      typeof callerSignal.removeEventListener !== "function")
  ) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_abort_signal",
      dispatchAttempted: false,
      message: "signal must be a valid AbortSignal when provided."
    });
  }

  if (callerSignal?.aborted) {
    return Object.freeze({
      ok: false,
      status: "aborted",
      code: "aborted_before_dispatch",
      dispatchAttempted: false,
      message: "Frame review request was already aborted before dispatch."
    });
  }

  const startMs = Date.now();
  const serverReceivedAtIso = new Date(startMs).toISOString();
  const state = getCoordinatorState();
  purgeExpiredBrowserReviewState(state, startMs);

  const auth = authenticatePairedSessionCredentials(
    state,
    rawOptions.observationSessionId,
    rawOptions.reviewToken,
    startMs
  );
  if (!auth.ok || !auth.session) {
    return Object.freeze({
      ok: false,
      status: auth.status,
      code: auth.code,
      dispatchAttempted: false,
      message: auth.message,
      processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
    });
  }

  const session = auth.session;
  const shop = session.shop;
  const productId = session.boundProductId;

  // Enforce single-flight per session BEFORE touching revision state
  if (session.inFlightAnalysis !== null) {
    return Object.freeze({
      ok: false,
      status: "conflict",
      code: "analysis_already_in_flight",
      dispatchAttempted: false,
      inFlightFrameRevision: session.inFlightAnalysis.frameRevision,
      highestReservedFrameRevision: session.highestReservedFrameRevision,
      message:
        "Another frame review is currently in flight for this session; wait for completion or revoke the session."
    });
  }

  const frameRevision = rawOptions.frameRevision;
  if (
    typeof frameRevision !== "number" ||
    !Number.isSafeInteger(frameRevision) ||
    frameRevision < 1 ||
    frameRevision > MAX_FRAME_REVISION
  ) {
    return Object.freeze({
      ok: false,
      status: "invalid_request",
      code: "invalid_frame_revision",
      dispatchAttempted: false,
      message: `frameRevision must be a positive safe integer (1..${MAX_FRAME_REVISION}).`
    });
  }

  if (frameRevision <= session.highestReservedFrameRevision) {
    return Object.freeze({
      ok: false,
      status: "conflict",
      code: "duplicate_or_stale_frame_revision",
      dispatchAttempted: false,
      frameRevision,
      highestReservedFrameRevision: session.highestReservedFrameRevision,
      nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
      message: `Rejected duplicate, replayed, or previously consumed frameRevision ${frameRevision} (highest reserved revision is ${session.highestReservedFrameRevision}).`
    });
  }

  // Reserve/consume frameRevision and acquire single-flight lock synchronously BEFORE any await
  session.highestReservedFrameRevision = frameRevision;
  session.updatedAtMs = startMs;
  session.idleExpiresAtMs = Math.min(
    startMs + SESSION_IDLE_TTL_MS,
    session.hardExpiresAtMs
  );

  const initialRevokeEpoch = session.revokeEpoch;
  const sessionAbortController = new AbortController();
  session.inFlightAnalysis = {
    frameRevision,
    startedAtMs: startMs,
    abortController: sessionAbortController
  };

  let frameBufferRef = rawOptions.imageBuffer;
  const declaredMimeType = rawOptions.declaredMimeType;

  const onCallerSignalAbort = () => {
    try {
      sessionAbortController.abort();
    } catch {
      // Ignore abort relay error
    }
  };

  if (callerSignal) {
    callerSignal.addEventListener("abort", onCallerSignalAbort, { once: true });
    if (callerSignal.aborted) {
      onCallerSignalAbort();
    }
  }

  try {
    const analysisIntent =
      typeof rawOptions.analysisIntent === "string"
        ? rawOptions.analysisIntent.trim()
        : "";
    if (!ALLOWED_ANALYSIS_INTENTS_SET.has(analysisIntent)) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "invalid_analysis_intent",
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message: `analysisIntent must be one of: ${ALLOWED_BROWSER_REVIEW_ANALYSIS_INTENTS.join(", ")}.`
      });
    }

    const hasPriorReportParam =
      rawOptions.comparedAgainstReportId !== undefined &&
      rawOptions.comparedAgainstReportId !== null &&
      rawOptions.comparedAgainstReportId !== "";

    if (analysisIntent === "single_frame_review" && hasPriorReportParam) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "inconsistent_analysis_intent_and_prior_report",
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message:
          'comparedAgainstReportId must be null when analysisIntent is "single_frame_review".'
      });
    }

    if (analysisIntent === "multi_frame_comparison" && !hasPriorReportParam) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: "missing_compared_against_report_id",
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message:
          'comparedAgainstReportId is required when analysisIntent is "multi_frame_comparison".'
      });
    }

    const focusCheck = sanitizeOptionalPromptFocusOrAction(
      rawOptions.operatorReviewFocus,
      "operatorReviewFocus",
      600
    );
    if (!focusCheck.ok) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: focusCheck.code,
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message: focusCheck.message
      });
    }

    const declaredActCheck = sanitizeOptionalPromptFocusOrAction(
      rawOptions.operatorDeclaredAction,
      "operatorDeclaredAction",
      500
    );
    if (!declaredActCheck.ok) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: declaredActCheck.code,
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message: declaredActCheck.message
      });
    }

    const actionEvCheck = validateServerAuthenticatedActionEvidence(
      rawOptions.actionEvidence
    );
    if (!actionEvCheck.ok) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: actionEvCheck.code,
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message: actionEvCheck.message
      });
    }

    const claimsCheck = sanitizeUnverifiedClientFrameClaims(
      rawOptions.clientClaims,
      productId
    );
    if (!claimsCheck.ok) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code: claimsCheck.code,
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message: claimsCheck.message
      });
    }

    // Server-side image verification (<= 2 MiB, magic bytes + MIME, dimensions, pixels, SHA-256)
    let verifiedImageMeta;
    try {
      verifiedImageMeta = sniffVerifiedInlineImageBuffer(
        frameBufferRef,
        declaredMimeType
      );
    } catch (imgErr) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code:
          imgErr && typeof imgErr.code === "string"
            ? imgErr.code
            : "invalid_frame_image",
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message:
          imgErr && typeof imgErr.message === "string"
            ? imgErr.message
            : "Captured frame image failed server verification."
      });
    }

    if (
      verifiedImageMeta.byteLength > MAX_FRAME_IMAGE_BYTES ||
      (claimsCheck.expectedSha256 &&
        claimsCheck.expectedSha256 !== verifiedImageMeta.sha256)
    ) {
      return Object.freeze({
        ok: false,
        status: "invalid_request",
        code:
          verifiedImageMeta.byteLength > MAX_FRAME_IMAGE_BYTES
            ? "image_buffer_too_large"
            : "client_frame_hash_mismatch",
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        message:
          verifiedImageMeta.byteLength > MAX_FRAME_IMAGE_BYTES
            ? "Frame exceeded the 2 MiB maximum size."
            : "Uploaded frame SHA-256 did not match clientClaims.claimedFrameSha256."
      });
    }

    let priorReportResolved = null;
    if (hasPriorReportParam) {
      const priorCheck = resolveVerifiedSameSessionPriorReport({
        shop,
        session,
        comparedAgainstReportId: rawOptions.comparedAgainstReportId,
        currentFrameRevision: frameRevision
      });
      if (!priorCheck.ok) {
        return Object.freeze({
          ok: false,
          status: "invalid_request",
          code: priorCheck.code,
          dispatchAttempted: false,
          consumedFrameRevision: frameRevision,
          nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
          message: priorCheck.message
        });
      }
      priorReportResolved = priorCheck;
    }

    if (
      session.revoked ||
      session.revokeEpoch !== initialRevokeEpoch ||
      sessionAbortController.signal.aborted
    ) {
      return Object.freeze({
        ok: false,
        status: "aborted",
        code: "aborted_or_revoked_before_dispatch",
        dispatchAttempted: false,
        consumedFrameRevision: frameRevision,
        message:
          "Session was revoked or request was aborted before Vision dispatch; zero provider bytes were sent."
      });
    }

    const expectedCaptureRef = `${session.observationSessionId}#frame_${frameRevision}`;

    const promptCaptureIdentity = {
      captureRef: expectedCaptureRef,
      observationSessionId: session.observationSessionId,
      frameRevision,
      analysisIntent,
      productId,
      baselineRevisionToken: session.boundBaselineRevisionToken,
      serverReceivedAt: serverReceivedAtIso,
      frameSha256: verifiedImageMeta.sha256,
      mimeType: verifiedImageMeta.mimeType,
      byteLength: verifiedImageMeta.byteLength,
      widthPx: verifiedImageMeta.width,
      heightPx: verifiedImageMeta.height,
      unverifiedClientClaims: claimsCheck.sanitizedClaims
    };

    const effectiveReviewFocus = [
      session.operatorContextNote,
      focusCheck.value
    ]
      .filter(Boolean)
      .join(" | ") || null;

    const promptText = buildBrowserRenderedPageReviewPrompt({
      captureIdentity: promptCaptureIdentity,
      sourceContext: session.sourceContext,
      priorFrameSummary: priorReportResolved
        ? priorReportResolved.promptSummary
        : null,
      operatorReviewFocus: effectiveReviewFocus,
      operatorDeclaredAction: declaredActCheck.value,
      actionEvidence: actionEvCheck.verifiedEvidence
    });

    // Execute strictly ONE single-attempt Vision call (zero retries)
    let visionOutcome;
    try {
      visionOutcome = await invokeSingleAttemptGeminiVisionJson({
        imageBuffer: frameBufferRef,
        declaredMimeType: verifiedImageMeta.mimeType,
        promptText,
        signal: sessionAbortController.signal
      });
    } catch (visionErr) {
      frameBufferRef = null;
      const safeReceipt = projectSafeTransportReceipt(
        visionErr?.transportReceipt
      );
      const errCode =
        visionErr && typeof visionErr.code === "string"
          ? visionErr.code
          : "vision_provider_failure";
      const errMsg =
        visionErr && typeof visionErr.message === "string"
          ? visionErr.message
          : "Single-attempt Gemini Vision request failed.";

      return Object.freeze({
        ok: false,
        status: safeReceipt.abortedAfterDispatch
          ? "aborted_after_dispatch"
          : safeReceipt.dispatchAttempted
            ? "provider_failed"
            : "rejected_pre_dispatch",
        code: errCode,
        dispatchAttempted: safeReceipt.dispatchAttempted,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        transportReceipt: safeReceipt,
        message: errMsg
      });
    } finally {
      // Release raw frame bytes immediately after provider call settles
      frameBufferRef = null;
    }

    const safeTransportReceipt = projectSafeTransportReceipt(
      visionOutcome.transportReceipt
    );

    // Re-verify session identity, TTL, and revokeEpoch BEFORE schema validation / publication
    const postVisionNowMs = Date.now();
    const liveSessionAfterVision = state.sessionsById.get(
      session.observationSessionId
    );
    if (
      liveSessionAfterVision !== session ||
      session.revoked ||
      session.revokeEpoch !== initialRevokeEpoch ||
      sessionAbortController.signal.aborted ||
      callerSignal?.aborted ||
      getEffectiveSessionExpiresAtMs(session) <= postVisionNowMs
    ) {
      return Object.freeze({
        ok: false,
        status: "revoked_or_aborted",
        code: "discarded_after_revoke_or_abort",
        dispatchAttempted: safeTransportReceipt.dispatchAttempted,
        consumedFrameRevision: frameRevision,
        transportReceipt: safeTransportReceipt,
        message:
          "Session was revoked, expired, or aborted before publication; late Vision response was discarded without caching. Bytes already sent or provider work already begun are not unsent or cancelled."
      });
    }

    const schemaCheck = validateAndNormalizeModelReviewOutput({
      parsedJson: visionOutcome.parsedJson,
      expectedCaptureRef,
      priorReportResolved,
      hasOperatorDeclaredAction: Boolean(declaredActCheck.value),
      verifiedActionEvidenceCount: actionEvCheck.verifiedEvidence.length
    });

    if (!schemaCheck.ok) {
      return Object.freeze({
        ok: false,
        status: "invalid_model_output",
        code: schemaCheck.code,
        dispatchAttempted: safeTransportReceipt.dispatchAttempted,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        transportReceipt: safeTransportReceipt,
        message: schemaCheck.message
      });
    }

    const publishNowMs = Date.now();
    if (
      state.sessionsById.get(session.observationSessionId) !== session ||
      session.revoked ||
      session.revokeEpoch !== initialRevokeEpoch ||
      sessionAbortController.signal.aborted ||
      callerSignal?.aborted ||
      getEffectiveSessionExpiresAtMs(session) <= publishNowMs
    ) {
      return Object.freeze({
        ok: false,
        status: "revoked_or_aborted",
        code: "discarded_after_revoke_or_abort",
        dispatchAttempted: safeTransportReceipt.dispatchAttempted,
        consumedFrameRevision: frameRevision,
        transportReceipt: safeTransportReceipt,
        message:
          "Session was revoked, expired, or aborted immediately prior to cache commit; late Vision response was discarded."
      });
    }

    const serverPublishedAtIso = new Date(publishNowMs).toISOString();

    const hostCaptureIdentity = Object.freeze({
      observationSessionId: session.observationSessionId,
      captureRef: expectedCaptureRef,
      frameRevision,
      analysisIntent,
      comparedAgainstReportId: priorReportResolved
        ? priorReportResolved.reportId
        : null,
      comparedAgainstCaptureRef: priorReportResolved
        ? priorReportResolved.captureRef
        : null,
      comparedAgainstFrameRevision: priorReportResolved
        ? priorReportResolved.frameRevision
        : null,
      productId,
      productTitle: session.boundProductTitle,
      baselineRevisionToken: session.boundBaselineRevisionToken,
      baselineLoadedAt: session.boundBaselineLoadedAt,
      productUpdatedAt: session.boundProductUpdatedAt,
      serverReceivedAt: serverReceivedAtIso,
      reportPublishedAt: serverPublishedAtIso,
      frameSha256: verifiedImageMeta.sha256,
      mimeType: verifiedImageMeta.mimeType,
      byteLength: verifiedImageMeta.byteLength,
      widthPx: verifiedImageMeta.width,
      heightPx: verifiedImageMeta.height,
      pixelCount: verifiedImageMeta.pixelCount
    });

    const reportBody = {
      schemaVersion: 1,
      reportKind: BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE,
      purpose: BENCH_V2_BROWSER_REVIEW_PURPOSE,
      provenance: "SERVER_VERIFIED_FRAME_AND_SINGLE_ATTEMPT_GEMINI_VISION",
      dataTrustClassification:
        "UNTRUSTED_BROWSER_VIEWPORT_PIXELS_AND_ADVISORY_MODEL_REVIEW",
      rawBinaryOrBase64Persisted: false,
      promptOrRawProviderBodyPersisted: false,
      authorizesProductWritesOrApprovals: false,
      authorizesBrowserControlOrPurchases: false,
      epistemicBoundaryNote:
        "captureIdentity and sourceContextSummary are stamped by the server from verified image bytes and server-loaded Shopify saved baseline (excluding unsaved Bench drafts). unverifiedClientClaims and operatorInputs are untrusted caller declarations. pixelObservations reflect visible viewport pixels only; functionalPassStatus requires matched action/result evidence and never treats static controls or gallery/scroll changes as purchase-path acceptance.",
      captureIdentity: hostCaptureIdentity,
      unverifiedClientClaims: claimsCheck.sanitizedClaims,
      operatorInputs: {
        sessionContextNote: session.operatorContextNote,
        operatorReviewFocus: focusCheck.value,
        operatorDeclaredAction: declaredActCheck.value
      },
      sourceContextSummary: {
        authority: "SERVER_VERIFIED_SHOPIFY_SAVED_BASELINE",
        includesUnsavedBenchDrafts: false,
        productId,
        baselineRevisionToken: session.boundBaselineRevisionToken,
        baselineLoadedAt: session.boundBaselineLoadedAt,
        productStatus: session.sourceContext.productStatus,
        productCategory: session.sourceContext.productCategory,
        mediaCount: session.sourceContext.mediaSummary.mediaCount
      },
      transportReceipt: safeTransportReceipt,
      ...schemaCheck.validatedSections
    };

    const fullText = JSON.stringify(reportBody);
    const fullTextBytes = utf8ByteLength(fullText);
    if (
      fullTextBytes > MAX_REPORT_FULL_TEXT_UTF8_BYTES ||
      containsRecognizableCredentials(fullText)
    ) {
      return Object.freeze({
        ok: false,
        status: "error",
        code: "report_payload_safety_rejected",
        dispatchAttempted: safeTransportReceipt.dispatchAttempted,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        transportReceipt: safeTransportReceipt,
        message:
          "Sanitized browser-review report exceeded size or credential safety bounds and was not cached."
      });
    }

    const revShort = session.boundBaselineRevisionToken.slice(0, 17);
    const runIdentity =
      `brev_obs:${session.observationSessionId}|f:${frameRevision}|sha:${verifiedImageMeta.sha256.slice(0, 12)}`.slice(
        0,
        200
      );
    const sectionLabel =
      `BROWSER REVIEW F${frameRevision} | ${analysisIntent} | ${revShort}`.slice(
        0,
        180
      );

    const storeRes = storeTelemetryReport({
      shop,
      packet: {
        productId,
        productTitle: session.boundProductTitle
          ? session.boundProductTitle.slice(0, 240)
          : null,
        mode: BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE,
        sectionKey: "browser_rendered_page_review",
        sectionLabel,
        runIdentity,
        runTimestamp: serverPublishedAtIso,
        capturedAt: serverPublishedAtIso,
        fullText
      },
      uiAudit: null,
      liveState: null
    });

    if (!storeRes || storeRes.ok !== true || !storeRes.report?.reportId) {
      return Object.freeze({
        ok: false,
        status: "error",
        code: storeRes?.code || "telemetry_cache_store_failed",
        dispatchAttempted: safeTransportReceipt.dispatchAttempted,
        consumedFrameRevision: frameRevision,
        nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
        transportReceipt: safeTransportReceipt,
        message:
          storeRes?.message ||
          "Failed to store browser-review report in telemetry cache."
      });
    }

    const reportId = storeRes.report.reportId;
    session.completedFrameCount += 1;
    session.lastReportId = reportId;
    session.updatedAtMs = publishNowMs;
    session.idleExpiresAtMs = Math.min(
      publishNowMs + SESSION_IDLE_TTL_MS,
      session.hardExpiresAtMs
    );
    session.publishedReportIds.push(
      Object.freeze({
        reportId,
        frameRevision,
        captureRef: expectedCaptureRef,
        frameSha256: verifiedImageMeta.sha256,
        capturedAt: serverPublishedAtIso
      })
    );
    while (
      session.publishedReportIds.length > MAX_PUBLISHED_REPORTS_PER_SESSION
    ) {
      session.publishedReportIds.shift();
    }

    return Object.freeze({
      ok: true,
      status: "stored",
      reportId,
      mode: BENCH_V2_BROWSER_REVIEW_TELEMETRY_MODE,
      productId,
      observationSessionId: session.observationSessionId,
      frameRevision,
      nextExpectedFrameRevision: session.highestReservedFrameRevision + 1,
      reportChunkCount: storeRes.report.reportChunkCount ?? 1,
      reportUtf8Bytes: storeRes.report.reportUtf8Bytes ?? fullTextBytes,
      expiresAt: storeRes.report.expiresAt || null,
      dispatchAttempted: true,
      captureIdentity: hostCaptureIdentity,
      transportReceipt: safeTransportReceipt,
      review: schemaCheck.validatedSections,
      processScopeNote: SINGLE_PROCESS_SCOPE_NOTE
    });
  } finally {
    frameBufferRef = null;
    if (callerSignal) {
      try {
        callerSignal.removeEventListener("abort", onCallerSignalAbort);
      } catch {
        // Ignore abort listener cleanup error
      }
    }
    if (
      session.inFlightAnalysis &&
      session.inFlightAnalysis.abortController === sessionAbortController
    ) {
      session.inFlightAnalysis = null;
    }
  }
}