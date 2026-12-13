// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 VOLATILE DRAFT HANDOFF STORE (SERVER MODULE)
// File: app/utils/bench-v2.draft-handoff.server.js
//
// Process-local volatile RAM handoff & receipt state machine:
// - Strictly isolated from `/api/meta-injector-telemetry` and durable
//   `sidekick-research-storage.server.js` (zero DB/Prisma/Metaobject I/O).
// - Enforces separate, honestly labeled local byte caps:
//   * LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES = 262144 (256 KiB raw packet)
//   * LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES = 589824 (576 KiB encoded HTTP JSON)
// - Non-consuming GET (`peek` / `status`), explicit authenticated POST
//   `stage_handoff` -> `claim_for_import` (30s lease + cryptographic token)
//   -> `record_receipt` (`staged_unapproved` | `rejected`).
// - Expired `claimed_in_flight` leases transition to `claim_unconfirmed_expired`
//   and NEVER revert to `pending_pull` or allow blind retries.
// - Duplicate `packetId` with changed content/context fails closed (409 conflict).
// - Missing/expired RAM records return `status: "unavailable"` (unknown), never
//   claiming nothing was staged and never claiming human approval or Save.
// ==========================================================================

import { Buffer } from "node:buffer";
import crypto from "node:crypto";

export const BENCH_V2_JSON_DRAFT_PACKET_SCHEMA = "bench_v2_json_draft_packet_v1";

// Local server byte limits (explicitly labeled as local limits; does NOT claim
// a Shopify Sidekick platform structured tool-argument cap).
export const LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES = 262144;
export const LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES = 589824;
export const LOCAL_COMPACT_RESPONSE_MAX_UTF8_BYTES = 3500;

export const HANDOFF_PENDING_TTL_MS = 5 * 60 * 1000;
export const HANDOFF_CLAIM_LEASE_TTL_MS = 30 * 1000;
export const HANDOFF_TERMINAL_RETENTION_TTL_MS = 30 * 60 * 1000;

export const MAX_ACTIVE_HANDOFF_SLOTS = 50;
export const MAX_ACTIVE_HANDOFF_SLOTS_PER_SHOP = 15;
export const MAX_TERMINAL_HANDOFF_RECORDS = 200;
export const MAX_PACKET_ENTRIES_BOUND = 120;

const PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
const VARIANT_GID_REGEX = /^gid:\/\/shopify\/ProductVariant\/\d+$/;
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;
const CLAIM_TOKEN_HEX_REGEX = /^[a-f0-9]{48}$/;
const STRICT_ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

const ALLOWED_PACKET_TOP_LEVEL_KEYS = new Set([
  "schema",
  "contractVersion",
  "packetId",
  "productId",
  "benchSessionId",
  "variantId",
  "productCategoryId",
  "allowClonePolicyHeldFields",
  "entries",
  "expectedBlocks"
]);

// Process-local volatile RAM structures
const activeSlotsByHandoffId = new Map();
const activeHandoffIdBySessionKey = new Map(); // `${shop}::${productId}::${benchSessionId}` -> handoffId
const terminalRecordsByHandoffId = new Map();
const packetLedgerByKey = new Map(); // `${shop}::${productId}::${packetId}` -> ledger record

export function utf8ByteLength(value) {
  return Buffer.byteLength(String(value ?? ""), "utf8");
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function isValidTrimmedId(value, maxLen) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed || trimmed !== value || trimmed.length > maxLen) return false;
  return !CONTROL_CHAR_REGEX.test(trimmed);
}

function validateOptionalIsoTimestamp(raw) {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (typeof raw !== "string") {
    return { ok: false };
  }
  const trimmed = raw.trim();
  if (
    !trimmed ||
    trimmed.length > 64 ||
    !STRICT_ISO_TIMESTAMP_PATTERN.test(trimmed) ||
    !Number.isFinite(Date.parse(trimmed))
  ) {
    return { ok: false };
  }
  return { ok: true, value: trimmed };
}

function sha256Hex(text) {
  return crypto.createHash("sha256").update(String(text), "utf8").digest("hex");
}

function verifyClaimTokenHash(candidateToken, expectedHashHex) {
  if (
    typeof candidateToken !== "string" ||
    !CLAIM_TOKEN_HEX_REGEX.test(candidateToken) ||
    typeof expectedHashHex !== "string" ||
    expectedHashHex.length !== 64
  ) {
    return false;
  }
  const actualBuf = Buffer.from(sha256Hex(candidateToken), "hex");
  const expectedBuf = Buffer.from(expectedHashHex, "hex");
  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

function computeHandoffDigest({
  shop,
  productId,
  benchSessionId,
  packetId,
  baselineLoadedAt,
  baselineRevisionToken,
  rawJsonText
}) {
  return sha256Hex(
    JSON.stringify([
      shop,
      productId,
      benchSessionId,
      packetId,
      baselineLoadedAt || null,
      baselineRevisionToken || null,
      rawJsonText
    ])
  );
}

function buildSessionSlotKey(shop, productId, benchSessionId) {
  return `${shop}::${productId}::${benchSessionId}`;
}

function buildPacketLedgerKey(shop, productId, packetId) {
  return `${shop}::${productId}::${packetId}`;
}

function enforceTerminalBounds() {
  while (terminalRecordsByHandoffId.size > MAX_TERMINAL_HANDOFF_RECORDS) {
    const oldestKey = terminalRecordsByHandoffId.keys().next().value;
    if (!oldestKey) break;
    const oldestRec = terminalRecordsByHandoffId.get(oldestKey);
    terminalRecordsByHandoffId.delete(oldestKey);
    if (oldestRec) {
      const ledgerKey = buildPacketLedgerKey(
        oldestRec.shop,
        oldestRec.productId,
        oldestRec.packetId
      );
      const ledgerEntry = packetLedgerByKey.get(ledgerKey);
      if (ledgerEntry && ledgerEntry.handoffId === oldestKey) {
        packetLedgerByKey.delete(ledgerKey);
      }
    }
  }
}

function moveActiveSlotToTerminal(slot, lifecycleState, nowMs, extra = {}) {
  activeSlotsByHandoffId.delete(slot.handoffId);
  const sessionKey = buildSessionSlotKey(
    slot.shop,
    slot.productId,
    slot.benchSessionId
  );
  if (activeHandoffIdBySessionKey.get(sessionKey) === slot.handoffId) {
    activeHandoffIdBySessionKey.delete(sessionKey);
  }

  const terminalRec = {
    handoffId: slot.handoffId,
    shop: slot.shop,
    productId: slot.productId,
    benchSessionId: slot.benchSessionId,
    packetId: slot.packetId,
    contractVersion: slot.contractVersion,
    baselineLoadedAt: slot.baselineLoadedAt,
    baselineRevisionToken: slot.baselineRevisionToken,
    sourceLabel: slot.sourceLabel,
    rawUtf8Bytes: slot.rawUtf8Bytes,
    entryCount: slot.entryCount,
    digest: slot.digest,
    lifecycleState,
    createdAt: slot.createdAt,
    claimedAt: slot.claimedAt || null,
    claimTokenHash: slot.claimTokenHash || null,
    finalizedAt: new Date(nowMs).toISOString(),
    retainUntilMs: nowMs + HANDOFF_TERMINAL_RETENTION_TTL_MS,
    clientReceipt: extra.clientReceipt || null
  };

  terminalRecordsByHandoffId.set(slot.handoffId, terminalRec);
  packetLedgerByKey.set(
    buildPacketLedgerKey(slot.shop, slot.productId, slot.packetId),
    {
      handoffId: slot.handoffId,
      shop: slot.shop,
      productId: slot.productId,
      benchSessionId: slot.benchSessionId,
      packetId: slot.packetId,
      digest: slot.digest,
      lifecycleState,
      retainUntilMs: terminalRec.retainUntilMs
    }
  );

  enforceTerminalBounds();
  return terminalRec;
}

export function sweepExpiredDraftHandoffs(nowMs = Date.now()) {
  for (const slot of Array.from(activeSlotsByHandoffId.values())) {
    if (slot.lifecycleState === "claimed_in_flight") {
      if (typeof slot.claimExpiresAtMs === "number" && nowMs >= slot.claimExpiresAtMs) {
        moveActiveSlotToTerminal(slot, "claim_unconfirmed_expired", nowMs);
      }
    } else if (nowMs >= slot.expiresAtMs) {
      moveActiveSlotToTerminal(slot, "expired_unclaimed", nowMs);
    }
  }

  for (const [handoffId, termRec] of Array.from(terminalRecordsByHandoffId.entries())) {
    if (nowMs >= termRec.retainUntilMs) {
      terminalRecordsByHandoffId.delete(handoffId);
      const ledgerKey = buildPacketLedgerKey(
        termRec.shop,
        termRec.productId,
        termRec.packetId
      );
      const ledgerEntry = packetLedgerByKey.get(ledgerKey);
      if (ledgerEntry && ledgerEntry.handoffId === handoffId) {
        packetLedgerByKey.delete(ledgerKey);
      }
    }
  }

  for (const [ledgerKey, ledgerEntry] of Array.from(packetLedgerByKey.entries())) {
    if (
      !activeSlotsByHandoffId.has(ledgerEntry.handoffId) &&
      nowMs >= ledgerEntry.retainUntilMs
    ) {
      packetLedgerByKey.delete(ledgerKey);
    }
  }
}

function summarizeActiveSlot(slot) {
  return {
    handoffId: slot.handoffId,
    packetId: slot.packetId,
    productId: slot.productId,
    benchSessionId: slot.benchSessionId,
    contractVersion: slot.contractVersion,
    baselineLoadedAt: slot.baselineLoadedAt,
    baselineRevisionToken: slot.baselineRevisionToken,
    sourceLabel: slot.sourceLabel,
    rawUtf8Bytes: slot.rawUtf8Bytes,
    entryCount: slot.entryCount,
    lifecycleState: slot.lifecycleState,
    createdAt: slot.createdAt,
    expiresAt: new Date(slot.expiresAtMs).toISOString(),
    ...(slot.claimExpiresAtMs
      ? { claimExpiresAt: new Date(slot.claimExpiresAtMs).toISOString() }
      : {}),
    staged: false,
    approved: false,
    saved: false
  };
}

function countActiveSlotsForShop(shop) {
  let count = 0;
  for (const slot of activeSlotsByHandoffId.values()) {
    if (slot.shop === shop) {
      count += 1;
    }
  }
  return count;
}

export function stageDraftHandoff({
  shop,
  productId,
  benchSessionId,
  packetId = undefined,
  rawJsonText,
  contractVersion = undefined,
  baselineLoadedAt = null,
  baselineRevisionToken = null,
  sourceLabel = "Sidekick Correction Plan"
}) {
  const nowMs = Date.now();
  sweepExpiredDraftHandoffs(nowMs);

  const cleanShop = typeof shop === "string" ? shop.trim() : "";
  if (!cleanShop) {
    return {
      ok: false,
      httpStatus: 401,
      status: "invalid_request",
      code: "missing_authenticated_shop",
      message: "Authenticated shop identity is required."
    };
  }

  if (typeof productId !== "string" || !PRODUCT_GID_REGEX.test(productId)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_product_id",
      message: "productId must be an exact untrimmed gid://shopify/Product/<digits> string."
    };
  }

  if (!isValidTrimmedId(benchSessionId, 96)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_bench_session_id",
      message: "benchSessionId must be a non-empty trimmed string up to 96 characters."
    };
  }

  if (packetId !== undefined && !isValidTrimmedId(packetId, 160)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_id",
      message: "packetId must be a non-empty trimmed string up to 160 characters."
    };
  }

  const parsedLoadedAt = validateOptionalIsoTimestamp(baselineLoadedAt);
  if (!parsedLoadedAt.ok) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_baseline_loaded_at",
      message: "baselineLoadedAt must be a valid ISO-8601 timestamp string or null."
    };
  }

  let cleanRevisionToken = null;
  if (baselineRevisionToken !== undefined && baselineRevisionToken !== null) {
    if (!isValidTrimmedId(baselineRevisionToken, 160)) {
      return {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "invalid_baseline_revision_token",
        message:
          "baselineRevisionToken must be a non-empty trimmed string up to 160 characters when provided."
      };
    }
    cleanRevisionToken = baselineRevisionToken;
  }

  const cleanSourceLabel =
    typeof sourceLabel === "string" &&
    sourceLabel.trim() !== "" &&
    !CONTROL_CHAR_REGEX.test(sourceLabel)
      ? sourceLabel.trim().slice(0, 80)
      : "Sidekick Correction Plan";

  if (typeof rawJsonText !== "string" || rawJsonText.trim() === "") {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "empty_packet_text",
      message: "rawJsonText must be a non-empty JSON string."
    };
  }

  const rawUtf8Bytes = utf8ByteLength(rawJsonText);
  if (rawUtf8Bytes > LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES) {
    return {
      ok: false,
      httpStatus: 413,
      status: "invalid_request",
      code: "raw_packet_too_large",
      localLimitBytes: LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES,
      actualRawBytes: rawUtf8Bytes,
      message: `rawJsonText (${rawUtf8Bytes} UTF-8 bytes) exceeds the local ${LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES}-byte (256 KiB) draft packet cap.`
    };
  }

  let parsedPacket;
  try {
    parsedPacket = JSON.parse(rawJsonText);
  } catch {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "malformed_packet_json",
      message: "rawJsonText is not valid JSON."
    };
  }

  if (!isPlainObject(parsedPacket)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_root",
      message: "rawJsonText root must be a plain JSON object."
    };
  }

  for (const topKey of Object.keys(parsedPacket)) {
    if (!ALLOWED_PACKET_TOP_LEVEL_KEYS.has(topKey)) {
      return {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "unknown_packet_key",
        message: `Unknown top-level packet property "${topKey}".`
      };
    }
  }

  if (parsedPacket.schema !== BENCH_V2_JSON_DRAFT_PACKET_SCHEMA) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_schema",
      message: `Packet schema must be "${BENCH_V2_JSON_DRAFT_PACKET_SCHEMA}".`
    };
  }

  if (!isValidTrimmedId(parsedPacket.contractVersion, 80)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_contract_version",
      message: "Packet contractVersion must be a non-empty trimmed string."
    };
  }

  if (
    contractVersion !== undefined &&
    contractVersion !== null &&
    contractVersion !== parsedPacket.contractVersion
  ) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "contract_version_mismatch",
      message: "Envelope contractVersion does not match packet.contractVersion."
    };
  }

  if (!isValidTrimmedId(parsedPacket.packetId, 160)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_id",
      message: "Packet packetId must be a non-empty trimmed string up to 160 characters."
    };
  }

  if (packetId !== undefined && packetId !== parsedPacket.packetId) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "packet_id_mismatch",
      message: "Envelope packetId does not match packet.packetId."
    };
  }

  if (parsedPacket.productId !== productId) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "product_id_mismatch",
      message: "Envelope productId does not match packet.productId."
    };
  }

  if (parsedPacket.benchSessionId !== benchSessionId) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "bench_session_id_mismatch",
      message:
        "packet.benchSessionId is required for external handoff and must match envelope benchSessionId."
    };
  }

  if (
    parsedPacket.variantId !== undefined &&
    parsedPacket.variantId !== null &&
    (typeof parsedPacket.variantId !== "string" ||
      !VARIANT_GID_REGEX.test(parsedPacket.variantId))
  ) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_variant_id",
      message: "packet.variantId must match gid://shopify/ProductVariant/<digits> when provided."
    };
  }

  if (
    !Array.isArray(parsedPacket.entries) ||
    parsedPacket.entries.length === 0 ||
    parsedPacket.entries.length > MAX_PACKET_ENTRIES_BOUND
  ) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_entries",
      message: `packet.entries must be a non-empty array of at most ${MAX_PACKET_ENTRIES_BOUND} entries.`
    };
  }

  const effectivePacketId = parsedPacket.packetId;
  const incomingDigest = computeHandoffDigest({
    shop: cleanShop,
    productId,
    benchSessionId,
    packetId: effectivePacketId,
    baselineLoadedAt: parsedLoadedAt.value,
    baselineRevisionToken: cleanRevisionToken,
    rawJsonText
  });

  const ledgerKey = buildPacketLedgerKey(cleanShop, productId, effectivePacketId);
  const existingLedger = packetLedgerByKey.get(ledgerKey);
  if (existingLedger) {
    if (existingLedger.digest !== incomingDigest) {
      return {
        ok: false,
        httpStatus: 409,
        status: "conflict",
        code: "duplicate_packet_id_conflict",
        packetId: effectivePacketId,
        productId,
        message: `packetId "${effectivePacketId}" already exists for ${productId} with different packet content or context.`
      };
    }

    const existingActive = activeSlotsByHandoffId.get(existingLedger.handoffId);
    if (existingActive && existingActive.lifecycleState === "pending_pull") {
      return {
        ok: true,
        httpStatus: 200,
        status: "accepted_for_bench_pull",
        deduplicated: true,
        handoff: summarizeActiveSlot(existingActive),
        staged: false,
        approved: false,
        saved: false,
        localLimits: {
          rawPacketMaxUtf8Bytes: LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES,
          httpEnvelopeMaxUtf8Bytes: LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES
        },
        message:
          "Identical pending handoff already queued in volatile process RAM. Operator must click Pull Sidekick Drafts in the mounted Bench V2 tab."
      };
    }

    return {
      ok: false,
      httpStatus: 409,
      status: "conflict",
      code: "packet_already_claimed_or_finalized",
      packetId: effectivePacketId,
      productId,
      lifecycleState: existingActive
        ? existingActive.lifecycleState
        : existingLedger.lifecycleState,
      message: `packetId "${effectivePacketId}" is already ${
        existingActive ? existingActive.lifecycleState : existingLedger.lifecycleState
      } and cannot be re-queued without blind-retry risk. Inspect live_bench_state and issue a new packetId if needed.`
    };
  }

  const sessionKey = buildSessionSlotKey(cleanShop, productId, benchSessionId);
  const existingSessionHandoffId = activeHandoffIdBySessionKey.get(sessionKey);
  if (existingSessionHandoffId) {
    const existingSessionSlot = activeSlotsByHandoffId.get(existingSessionHandoffId);
    if (existingSessionSlot) {
      if (existingSessionSlot.lifecycleState === "claimed_in_flight") {
        return {
          ok: false,
          httpStatus: 409,
          status: "conflict",
          code: "session_claim_in_flight",
          activeHandoffId: existingSessionSlot.handoffId,
          activePacketId: existingSessionSlot.packetId,
          message:
            "A draft packet claim is currently in flight on this Bench session; wait for its receipt before staging another handoff."
        };
      }
      moveActiveSlotToTerminal(existingSessionSlot, "superseded_unclaimed", nowMs);
    } else {
      activeHandoffIdBySessionKey.delete(sessionKey);
    }
  }

  if (
    activeSlotsByHandoffId.size >= MAX_ACTIVE_HANDOFF_SLOTS ||
    countActiveSlotsForShop(cleanShop) >= MAX_ACTIVE_HANDOFF_SLOTS_PER_SHOP
  ) {
    return {
      ok: false,
      httpStatus: 503,
      status: "unavailable",
      code: "handoff_capacity_reached",
      message:
        "Volatile draft handoff RAM capacity reached; pull or wait for existing pending handoffs to expire, or use manual JSON Draft Import."
    };
  }

  const handoffId = `bvh_${nowMs}_${crypto.randomBytes(6).toString("hex")}`;
  const createdAtIso = new Date(nowMs).toISOString();
  const expiresAtMs = nowMs + HANDOFF_PENDING_TTL_MS;

  const newSlot = {
    handoffId,
    shop: cleanShop,
    productId,
    benchSessionId,
    packetId: effectivePacketId,
    contractVersion: parsedPacket.contractVersion,
    baselineLoadedAt: parsedLoadedAt.value,
    baselineRevisionToken: cleanRevisionToken,
    sourceLabel: cleanSourceLabel,
    rawUtf8Bytes,
    entryCount: parsedPacket.entries.length,
    rawJsonText,
    digest: incomingDigest,
    lifecycleState: "pending_pull",
    createdAt: createdAtIso,
    expiresAtMs,
    claimedAt: null,
    claimExpiresAtMs: null,
    claimTokenHash: null
  };

  activeSlotsByHandoffId.set(handoffId, newSlot);
  activeHandoffIdBySessionKey.set(sessionKey, handoffId);
  packetLedgerByKey.set(ledgerKey, {
    handoffId,
    shop: cleanShop,
    productId,
    benchSessionId,
    packetId: effectivePacketId,
    digest: incomingDigest,
    lifecycleState: "pending_pull",
    retainUntilMs: nowMs + HANDOFF_TERMINAL_RETENTION_TTL_MS
  });

  return {
    ok: true,
    httpStatus: 201,
    status: "accepted_for_bench_pull",
    deduplicated: false,
    handoff: summarizeActiveSlot(newSlot),
    staged: false,
    approved: false,
    saved: false,
    localLimits: {
      rawPacketMaxUtf8Bytes: LOCAL_RAW_DRAFT_PACKET_MAX_UTF8_BYTES,
      httpEnvelopeMaxUtf8Bytes: LOCAL_HTTP_ENVELOPE_MAX_UTF8_BYTES
    },
    message:
      "Accepted into volatile process RAM for 5 minutes (not staged, not approved, not saved). Click Pull Sidekick Drafts in the open Bench V2 tab, then verify in live_bench_state."
  };
}

export function peekPendingDraftHandoff({ shop, productId, benchSessionId }) {
  const nowMs = Date.now();
  sweepExpiredDraftHandoffs(nowMs);

  const cleanShop = typeof shop === "string" ? shop.trim() : "";
  if (!cleanShop) {
    return {
      ok: false,
      httpStatus: 401,
      status: "invalid_request",
      code: "missing_authenticated_shop",
      message: "Authenticated shop identity is required."
    };
  }

  if (typeof productId !== "string" || !PRODUCT_GID_REGEX.test(productId)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_product_id",
      message: "productId must match gid://shopify/Product/<digits>."
    };
  }

  if (!isValidTrimmedId(benchSessionId, 96)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_bench_session_id",
      message: "benchSessionId must be a non-empty trimmed string up to 96 characters."
    };
  }

  const sessionKey = buildSessionSlotKey(cleanShop, productId, benchSessionId);
  const handoffId = activeHandoffIdBySessionKey.get(sessionKey);
  const activeSlot = handoffId ? activeSlotsByHandoffId.get(handoffId) : null;

  if (activeSlot && activeSlot.shop === cleanShop) {
    return {
      ok: true,
      httpStatus: 200,
      status: activeSlot.lifecycleState,
      handoff: summarizeActiveSlot(activeSlot),
      staged: false,
      approved: false,
      saved: false
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    status: "unavailable",
    code: "no_active_handoff_in_process_ram",
    productId,
    benchSessionId,
    staged: null,
    approved: false,
    saved: false,
    message:
      "No active pending draft handoff found in this server process RAM (none queued, expired, finalized, or handled by another worker/restart). Cache absence does not prove nothing was staged."
  };
}

export function getDraftHandoffStatus({
  shop,
  handoffId,
  packetId = null,
  productId = null
}) {
  const nowMs = Date.now();
  sweepExpiredDraftHandoffs(nowMs);

  const cleanShop = typeof shop === "string" ? shop.trim() : "";
  if (!cleanShop) {
    return {
      ok: false,
      httpStatus: 401,
      status: "invalid_request",
      code: "missing_authenticated_shop",
      message: "Authenticated shop identity is required."
    };
  }

  if (!isValidTrimmedId(handoffId, 120)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_handoff_id",
      message: "handoffId must be a non-empty trimmed string up to 120 characters."
    };
  }

  if (packetId !== null && packetId !== undefined && !isValidTrimmedId(packetId, 160)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_id",
      message: "Optional packetId must be a non-empty trimmed string up to 160 characters."
    };
  }

  if (
    productId !== null &&
    productId !== undefined &&
    (typeof productId !== "string" || !PRODUCT_GID_REGEX.test(productId))
  ) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_product_id",
      message: "Optional productId must match gid://shopify/Product/<digits>."
    };
  }

  const activeSlot = activeSlotsByHandoffId.get(handoffId);
  if (activeSlot && activeSlot.shop === cleanShop) {
    if (
      (packetId && activeSlot.packetId !== packetId) ||
      (productId && activeSlot.productId !== productId)
    ) {
      return {
        ok: false,
        httpStatus: 409,
        status: "conflict",
        code: "handoff_selector_mismatch",
        message: "handoffId exists but does not match supplied packetId or productId."
      };
    }

    return {
      ok: true,
      httpStatus: 200,
      status: activeSlot.lifecycleState,
      handoff: summarizeActiveSlot(activeSlot),
      deliveryAccepted: true,
      clientReceiptRecorded: false,
      independentlyObservedInTelemetry: false,
      approved: false,
      saved: false
    };
  }

  const termRec = terminalRecordsByHandoffId.get(handoffId);
  if (termRec && termRec.shop === cleanShop) {
    if (
      (packetId && termRec.packetId !== packetId) ||
      (productId && termRec.productId !== productId)
    ) {
      return {
        ok: false,
        httpStatus: 409,
        status: "conflict",
        code: "handoff_selector_mismatch",
        message: "handoffId exists in terminal ledger but mismatches packetId or productId."
      };
    }

    return {
      ok: true,
      httpStatus: 200,
      status: termRec.lifecycleState,
      handoff: {
        handoffId: termRec.handoffId,
        packetId: termRec.packetId,
        productId: termRec.productId,
        benchSessionId: termRec.benchSessionId,
        contractVersion: termRec.contractVersion,
        baselineLoadedAt: termRec.baselineLoadedAt,
        baselineRevisionToken: termRec.baselineRevisionToken,
        rawUtf8Bytes: termRec.rawUtf8Bytes,
        entryCount: termRec.entryCount,
        lifecycleState: termRec.lifecycleState,
        createdAt: termRec.createdAt,
        claimedAt: termRec.claimedAt,
        finalizedAt: termRec.finalizedAt
      },
      clientReceipt: termRec.clientReceipt,
      deliveryAccepted: true,
      clientReceiptRecorded: Boolean(termRec.clientReceipt),
      independentlyObservedInTelemetry: false,
      approved: false,
      saved: false,
      note:
        termRec.lifecycleState === "claim_unconfirmed_expired"
          ? "Claim lease expired without client receipt; staging outcome is unknown. Do NOT blindly retry; inspect live_bench_state."
          : "Client receipt is distinct from post-render live_bench_state observation, human approval, and Shopify Save."
    };
  }

  return {
    ok: true,
    httpStatus: 200,
    status: "unavailable",
    code: "process_ram_cache_miss_or_expired",
    handoffId,
    lifecycleState: "unknown",
    staged: null,
    approved: false,
    saved: false,
    message:
      "handoffId was not found in this server process RAM (expired, never queued, or handled by another worker/restart). Cache absence is unknown state, NOT proof nothing was staged."
  };
}

export function claimDraftHandoffForImport({
  shop,
  productId,
  benchSessionId,
  handoffId = null,
  packetId = null
}) {
  const nowMs = Date.now();
  sweepExpiredDraftHandoffs(nowMs);

  const cleanShop = typeof shop === "string" ? shop.trim() : "";
  if (!cleanShop) {
    return {
      ok: false,
      httpStatus: 401,
      status: "invalid_request",
      code: "missing_authenticated_shop",
      message: "Authenticated shop identity is required."
    };
  }

  if (typeof productId !== "string" || !PRODUCT_GID_REGEX.test(productId)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_product_id",
      message: "productId must match gid://shopify/Product/<digits>."
    };
  }

  if (!isValidTrimmedId(benchSessionId, 96)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_bench_session_id",
      message: "benchSessionId must be a non-empty trimmed string up to 96 characters."
    };
  }

  if (handoffId !== null && handoffId !== undefined && !isValidTrimmedId(handoffId, 120)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_handoff_id",
      message: "Optional handoffId must be a non-empty trimmed string up to 120 characters."
    };
  }

  if (packetId !== null && packetId !== undefined && !isValidTrimmedId(packetId, 160)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_id",
      message: "Optional packetId must be a non-empty trimmed string up to 160 characters."
    };
  }

  if (handoffId) {
    const termById = terminalRecordsByHandoffId.get(handoffId);
    if (termById && termById.shop === cleanShop) {
      return {
        ok: false,
        httpStatus: 409,
        status: "conflict",
        code:
          termById.lifecycleState === "claim_unconfirmed_expired"
            ? "claim_lease_expired_unconfirmed"
            : "handoff_already_finalized",
        handoffId: termById.handoffId,
        packetId: termById.packetId,
        lifecycleState: termById.lifecycleState,
        message:
          termById.lifecycleState === "claim_unconfirmed_expired"
            ? "This handoff claim lease already expired without a receipt; outcome is uncertain and automatic retry is blocked."
            : `This handoff was already finalized (${termById.lifecycleState}).`
      };
    }
  }

  const sessionKey = buildSessionSlotKey(cleanShop, productId, benchSessionId);
  const resolvedHandoffId = handoffId || activeHandoffIdBySessionKey.get(sessionKey) || null;
  const activeSlot = resolvedHandoffId
    ? activeSlotsByHandoffId.get(resolvedHandoffId)
    : null;

  if (!activeSlot || activeSlot.shop !== cleanShop) {
    return {
      ok: false,
      httpStatus: 404,
      status: "unavailable",
      code: "no_active_handoff_in_process_ram",
      productId,
      benchSessionId,
      message:
        "No pending Sidekick draft packet is currently queued in process RAM for this product and Bench session. You can still paste or load a .json packet manually."
    };
  }

  if (
    activeSlot.productId !== productId ||
    activeSlot.benchSessionId !== benchSessionId
  ) {
    return {
      ok: false,
      httpStatus: 409,
      status: "conflict",
      code: "handoff_context_mismatch",
      message:
        "Requested handoffId belongs to a different productId or benchSessionId."
    };
  }

  if (packetId && activeSlot.packetId !== packetId) {
    return {
      ok: false,
      httpStatus: 409,
      status: "conflict",
      code: "handoff_packet_mismatch",
      message: "Active handoff packetId does not match requested packetId."
    };
  }

  if (activeSlot.lifecycleState === "claimed_in_flight") {
    return {
      ok: false,
      httpStatus: 409,
      status: "conflict",
      code: "already_claimed_in_flight",
      handoffId: activeSlot.handoffId,
      packetId: activeSlot.packetId,
      claimExpiresAt: activeSlot.claimExpiresAtMs
        ? new Date(activeSlot.claimExpiresAtMs).toISOString()
        : null,
      message:
        "Pending draft packet is already claimed and in flight for import; duplicate pull blocked."
    };
  }

  const claimToken = crypto.randomBytes(24).toString("hex");
  const claimTokenHash = sha256Hex(claimToken);
  const claimedAtIso = new Date(nowMs).toISOString();
  const claimExpiresAtMs = nowMs + HANDOFF_CLAIM_LEASE_TTL_MS;

  activeSlot.lifecycleState = "claimed_in_flight";
  activeSlot.claimedAt = claimedAtIso;
  activeSlot.claimExpiresAtMs = claimExpiresAtMs;
  activeSlot.claimTokenHash = claimTokenHash;

  const ledgerKey = buildPacketLedgerKey(
    cleanShop,
    activeSlot.productId,
    activeSlot.packetId
  );
  const existingLedger = packetLedgerByKey.get(ledgerKey);
  if (existingLedger && existingLedger.handoffId === activeSlot.handoffId) {
    existingLedger.lifecycleState = "claimed_in_flight";
  }

  return {
    ok: true,
    httpStatus: 200,
    status: "claimed_for_import",
    handoffId: activeSlot.handoffId,
    packetId: activeSlot.packetId,
    claimToken,
    productId: activeSlot.productId,
    benchSessionId: activeSlot.benchSessionId,
    contractVersion: activeSlot.contractVersion,
    baselineLoadedAt: activeSlot.baselineLoadedAt,
    baselineRevisionToken: activeSlot.baselineRevisionToken,
    sourceLabel: activeSlot.sourceLabel,
    rawUtf8Bytes: activeSlot.rawUtf8Bytes,
    entryCount: activeSlot.entryCount,
    claimExpiresAt: new Date(claimExpiresAtMs).toISOString(),
    rawJsonText: activeSlot.rawJsonText,
    staged: false,
    approved: false,
    saved: false
  };
}

export function recordDraftHandoffReceipt({
  shop,
  handoffId,
  packetId,
  claimToken,
  productId,
  benchSessionId,
  outcome,
  stagedCount = 0,
  stagedDestinations = [],
  rejectionReasons = [],
  completedAt = null
}) {
  const nowMs = Date.now();
  sweepExpiredDraftHandoffs(nowMs);

  const cleanShop = typeof shop === "string" ? shop.trim() : "";
  if (!cleanShop) {
    return {
      ok: false,
      httpStatus: 401,
      status: "invalid_request",
      code: "missing_authenticated_shop",
      message: "Authenticated shop identity is required."
    };
  }

  if (!isValidTrimmedId(handoffId, 120)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_handoff_id",
      message: "handoffId is required."
    };
  }

  if (!isValidTrimmedId(packetId, 160)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_packet_id",
      message: "packetId is required."
    };
  }

  if (typeof claimToken !== "string" || !CLAIM_TOKEN_HEX_REGEX.test(claimToken)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_claim_token",
      message: "Valid 48-hex claimToken is required to record a handoff receipt."
    };
  }

  if (typeof productId !== "string" || !PRODUCT_GID_REGEX.test(productId)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_product_id",
      message: "productId must match gid://shopify/Product/<digits>."
    };
  }

  if (!isValidTrimmedId(benchSessionId, 96)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_bench_session_id",
      message: "benchSessionId is required."
    };
  }

  if (outcome !== "staged_unapproved" && outcome !== "rejected") {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_receipt_outcome",
      message: 'outcome must be either "staged_unapproved" or "rejected".'
    };
  }

  if (
    typeof stagedCount !== "number" ||
    !Number.isSafeInteger(stagedCount) ||
    stagedCount < 0 ||
    stagedCount > MAX_PACKET_ENTRIES_BOUND ||
    (outcome === "rejected" && stagedCount !== 0) ||
    (outcome === "staged_unapproved" && stagedCount === 0)
  ) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_staged_count",
      message:
        "stagedCount must match outcome (0 for rejected, 1..120 for staged_unapproved)."
    };
  }

  if (!Array.isArray(stagedDestinations) || stagedDestinations.length !== stagedCount) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_staged_destinations",
      message: "stagedDestinations must be an array whose length equals stagedCount."
    };
  }

  const sanitizedDestinations = [];
  for (let i = 0; i < stagedDestinations.length; i += 1) {
    const d = stagedDestinations[i];
    if (!isValidTrimmedId(d, 120)) {
      return {
        ok: false,
        httpStatus: 400,
        status: "invalid_request",
        code: "invalid_staged_destination_key",
        message: "Each stagedDestinations entry must be a valid trimmed destination key."
      };
    }
    sanitizedDestinations.push(d);
  }

  if (!Array.isArray(rejectionReasons)) {
    return {
      ok: false,
      httpStatus: 400,
      status: "invalid_request",
      code: "invalid_rejection_reasons",
      message: "rejectionReasons must be an array."
    };
  }

  const sanitizedReasons = rejectionReasons
    .filter((r) => typeof r === "string" && r.trim() !== "")
    .slice(0, 15)
    .map((r) => r.trim().slice(0, 220));

  const parsedCompletedAt = validateOptionalIsoTimestamp(completedAt);
  const recordedAtIso = new Date(nowMs).toISOString();
  const effectiveCompletedAt = parsedCompletedAt.ok && parsedCompletedAt.value
    ? parsedCompletedAt.value
    : recordedAtIso;

  const activeSlot = activeSlotsByHandoffId.get(handoffId);
  if (activeSlot && activeSlot.shop === cleanShop) {
    if (
      activeSlot.lifecycleState !== "claimed_in_flight" ||
      activeSlot.packetId !== packetId ||
      activeSlot.productId !== productId ||
      activeSlot.benchSessionId !== benchSessionId ||
      !verifyClaimTokenHash(claimToken, activeSlot.claimTokenHash)
    ) {
      return {
        ok: false,
        httpStatus: 403,
        status: "conflict",
        code: "claim_correlation_mismatch",
        message:
          "Receipt correlation failed (invalid claimToken or mismatched packet/product/session)."
      };
    }

    const clientReceipt = {
      outcome,
      stagedCount,
      stagedDestinations: sanitizedDestinations,
      rejectionReasons: sanitizedReasons,
      completedAt: effectiveCompletedAt,
      recordedAt: recordedAtIso,
      lateAfterLeaseExpiry: false
    };

    moveActiveSlotToTerminal(activeSlot, outcome, nowMs, { clientReceipt });

    return {
      ok: true,
      httpStatus: 200,
      status: "receipt_recorded",
      handoffId,
      packetId,
      productId,
      benchSessionId,
      outcome,
      stagedCount,
      clientReceiptRecorded: true,
      independentlyObservedInTelemetry: false,
      approved: false,
      saved: false
    };
  }

  const termRec = terminalRecordsByHandoffId.get(handoffId);
  if (termRec && termRec.shop === cleanShop) {
    if (
      termRec.packetId !== packetId ||
      termRec.productId !== productId ||
      termRec.benchSessionId !== benchSessionId ||
      !verifyClaimTokenHash(claimToken, termRec.claimTokenHash)
    ) {
      return {
        ok: false,
        httpStatus: 403,
        status: "conflict",
        code: "claim_correlation_mismatch",
        message:
          "Receipt correlation against terminal handoff failed (invalid claimToken or mismatched bindings)."
      };
    }

    if (termRec.lifecycleState === outcome && termRec.clientReceipt) {
      return {
        ok: true,
        httpStatus: 200,
        status: "receipt_recorded",
        deduplicated: true,
        handoffId,
        packetId,
        productId,
        benchSessionId,
        outcome,
        stagedCount: termRec.clientReceipt.stagedCount,
        clientReceiptRecorded: true,
        independentlyObservedInTelemetry: false,
        approved: false,
        saved: false
      };
    }

    if (termRec.lifecycleState === "claim_unconfirmed_expired") {
      termRec.lifecycleState = outcome;
      termRec.finalizedAt = recordedAtIso;
      termRec.clientReceipt = {
        outcome,
        stagedCount,
        stagedDestinations: sanitizedDestinations,
        rejectionReasons: sanitizedReasons,
        completedAt: effectiveCompletedAt,
        recordedAt: recordedAtIso,
        lateAfterLeaseExpiry: true
      };
      const ledgerKey = buildPacketLedgerKey(cleanShop, productId, packetId);
      const ledgerEntry = packetLedgerByKey.get(ledgerKey);
      if (ledgerEntry && ledgerEntry.handoffId === handoffId) {
        ledgerEntry.lifecycleState = outcome;
      }

      return {
        ok: true,
        httpStatus: 200,
        status: "receipt_recorded",
        lateAfterLeaseExpiry: true,
        handoffId,
        packetId,
        productId,
        benchSessionId,
        outcome,
        stagedCount,
        clientReceiptRecorded: true,
        independentlyObservedInTelemetry: false,
        approved: false,
        saved: false
      };
    }

    return {
      ok: false,
      httpStatus: 409,
      status: "conflict",
      code: "conflicting_terminal_receipt",
      lifecycleState: termRec.lifecycleState,
      message: `Handoff ${handoffId} was already finalized as "${termRec.lifecycleState}".`
    };
  }

  return {
    ok: false,
    httpStatus: 404,
    status: "unavailable",
    code: "process_ram_cache_miss_or_expired",
    handoffId,
    packetId,
    message:
      "Handoff slot was not found in this server process RAM when recording receipt (process restart or separate worker). Local Bench import state remains authoritative; sync live_bench_state for observation."
  };
}