// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 JSON DRAFT PACKET IMPORTER (CLIENT MODULE)
// File: app/utils/bench-v2.json-draft-importer.jsx
//
// Extracted from app/routes/app.bench-v2.jsx (File 1 of 2 for JSON importer
// module extraction). Contains shared retirement/proposal helpers, packet
// key/bound allowlists, atomic JSON draft packet validation & unapproved
// draft staging, replay protection, FileReader lifecycle guards, and the
// narrow programmatic seam for pre-async trusted preconditions and
// packet/session/context-bound staging receipts.
// ==========================================================================

import { useState, useEffect, useRef, useCallback } from "react";
import {
  REMOVED_PARKED_CANONICAL_IDENTITIES,
  REMOVED_PARKED_DESTINATIONS,
  REMOVED_PARKED_CUSTOM_INPUT_ALIASES,
  RETIRED_ERA_DESTINATIONS,
  isRetiredParkedBenchDestination,
  getProposalValueString,
  hasExplicitReferenceReplacementFlag,
  BENCH_V2_CONTRACT_VERSION,
  BENCH_V2_FIELD_CONTRACTS,
  BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS,
  BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID,
  BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
  BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS,
  CANCELLED_INERT_DESTINATIONS,
  checkExistingWriterStringFidelity,
  isExactProductGid,
  isExactProductVariantGid,
  getFieldContractByDestination,
  resolveEffectiveFieldContract,
  isDestinationWritableForContext,
  buildContractPolicyContext,
  parseTestExecutionContext,
  buildBaselineObservation,
  evaluateDestinationTypeAndCompleteness,
  inspectAndSerializeBaselineMediaAltCollection,
  inspectVerifiedReferenceEvidenceForDestination,
  validateBatch1ProposedValue,
  isExactValueApprovalValid,
  isKeepOriginalRecordValid
} from "./bench-v2.contract.jsx";
import {
  buildStandardizedBaselineContextSignature
} from "./bench-v2.reference-loader.jsx";
import {
  BENCH_V2_JSON_DRAFT_PACKET_SCHEMA,
  BENCH_V2_JSON_DRAFT_MAX_BYTES
} from "./bench-v2.header-banners-view.jsx";

export {
  RETIRED_ERA_DESTINATIONS,
  isRetiredParkedBenchDestination,
  getProposalValueString,
  hasExplicitReferenceReplacementFlag
};

const ALLOWED_TOP_LEVEL_JSON_PACKET_KEYS = Object.freeze(
  new Set([
    "schema",
    "contractVersion",
    "packetId",
    "productId",
    "benchSessionId",
    "variantId",
    "productCategoryId",
    BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD,
    "entries",
    "expectedBlocks"
  ])
);

const ALLOWED_JSON_PACKET_ENTRY_KEYS = Object.freeze(
  new Set([
    "destinationKey",
    "owner",
    "proposedValue",
    "source",
    "expectedPresence",
    "expectedRawValue"
  ])
);

const ALLOWED_JSON_PACKET_EXPECTED_BLOCK_KEYS = Object.freeze(
  new Set([
    "destinationKey",
    "expectedCategory"
  ])
);

const ALLOWED_EXPECTED_PRESENCE_VALUES = Object.freeze(
  new Set(["absent", "null", "empty_string", "present"])
);

const ALLOWED_EXPECTED_BLOCK_CATEGORIES = Object.freeze(
  new Set(["read_only_or_parked", "category_ineligible", "held_contract"])
);

const MAX_JSON_PACKET_ENTRIES = BENCH_V2_FIELD_CONTRACTS.length;
const MAX_JSON_PACKET_EXPECTED_BLOCKS = BENCH_V2_FIELD_CONTRACTS.length;

export function measureUtf8Bytes(str) {
  if (typeof str !== "string") return 0;
  try {
    if (typeof TextEncoder === "function") {
      return new TextEncoder().encode(str).length;
    }
  } catch {
    // Fallback below
  }
  return str.length;
}

function buildFrozenJsonImportReport({
  ok,
  packetId = null,
  productId = null,
  benchSessionId = null,
  variantId = null,
  baselineContextSignature = null,
  policySignature = null,
  sourceName = "Pasted JSON",
  completedAt = new Date().toISOString(),
  stagedCount = 0,
  stagedDestinations = [],
  stagedEntries = [],
  summary = "",
  rejectionReasons = [],
  stagedDetails = [],
  confirmedExpectedBlocks = []
}) {
  const cleanPacketId =
    typeof packetId === "string" && packetId.trim() !== "" ? packetId.trim() : null;
  const cleanSessionId =
    typeof benchSessionId === "string" && benchSessionId.trim() !== ""
      ? benchSessionId.trim()
      : null;
  const cleanVariantId =
    typeof variantId === "string" && variantId.trim() !== "" ? variantId.trim() : null;
  const frozenDestinations = Object.freeze(
    Array.isArray(stagedDestinations) ? [...stagedDestinations] : []
  );
  const frozenEntries = Object.freeze(
    Array.isArray(stagedEntries)
      ? stagedEntries.map((entry) => Object.freeze({ ...entry }))
      : []
  );
  const frozenRejections = Object.freeze(
    Array.isArray(rejectionReasons) ? [...rejectionReasons] : []
  );
  const frozenDetails = Object.freeze(
    Array.isArray(stagedDetails) ? [...stagedDetails] : []
  );
  const frozenExpectedBlocks = Object.freeze(
    Array.isArray(confirmedExpectedBlocks) ? [...confirmedExpectedBlocks] : []
  );

  return Object.freeze({
    ok: ok === true,
    packetId: cleanPacketId,
    productId: productId || null,
    benchSessionId: cleanSessionId,
    variantId: cleanVariantId,
    baselineContextSignature:
      typeof baselineContextSignature === "string" && baselineContextSignature !== ""
        ? baselineContextSignature
        : null,
    policySignature:
      typeof policySignature === "string" && policySignature !== ""
        ? policySignature
        : null,
    sourceName: typeof sourceName === "string" && sourceName !== "" ? sourceName : "Pasted JSON",
    completedAt,
    stagedCount:
      typeof stagedCount === "number" && Number.isFinite(stagedCount) && stagedCount >= 0
        ? stagedCount
        : 0,
    stagedDestinations: frozenDestinations,
    stagedEntries: frozenEntries,
    approved: false,
    saved: false,
    stateScheduledNotObserved: ok === true,
    summary,
    rejectionReasons: frozenRejections,
    stagedDetails: frozenDetails,
    confirmedExpectedBlocks: frozenExpectedBlocks
  });
}

/**
- Resolves the trusted Bench-side clone policy-held exception state from
- operator-controlled Bench state (`activeTestExecutionContext` and/or
- `allowClonePolicyHeldFields` / `policyContext`) — NEVER from untrusted
- JSON packet text alone.
 *
- Rules:
- - Fails closed (`benchConfigValid: false`) if `activeTestExecutionContext` is
-   malformed or if an explicitly supplied Bench `allowClonePolicyHeldFields`
-   prop is non-boolean.
- - Unlocks `effectiveBenchPolicyContext` ONLY when:
-     1. `liveProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID` (exact untrimmed GID), AND
-     2. trusted Bench state explicitly enables `allowClonePolicyHeldFields === true`
-        with no disagreement between `activeTestExecutionContext` and explicit props.
 */
function resolveTrustedBenchPolicyStateForImport({
  liveProductId,
  rawActiveTestExecutionContext = undefined,
  rawBenchPolicyContext = undefined,
  rawBenchAllowClonePolicyHeldFields = undefined
}) {
  let hasExplicitTestContext = false;
  let parsedTestCtx = null;

  if (
    rawActiveTestExecutionContext !== undefined &&
    rawActiveTestExecutionContext !== null &&
    rawActiveTestExecutionContext !== false
  ) {
    parsedTestCtx = parseTestExecutionContext(rawActiveTestExecutionContext, null);
    if (!parsedTestCtx.contextValid) {
      return Object.freeze({
        benchConfigValid: false,
        errorMessage:
          parsedTestCtx.errorMessage ||
          "Active Bench Clone Test configuration is invalid; fix Clone Test settings before importing JSON drafts.",
        isBenchTestModeActive: Boolean(parsedTestCtx.isTestContextActive),
        benchAllowsClonePolicyHeldFields: false,
        allowedDestinationsSet: null,
        allowCloneTitleUpdate: true,
        effectiveBenchPolicyContext: null
      });
    }
    hasExplicitTestContext = Boolean(parsedTestCtx.isTestContextActive && parsedTestCtx.context);
  }

  if (
    rawBenchAllowClonePolicyHeldFields !== undefined &&
    typeof rawBenchAllowClonePolicyHeldFields !== "boolean"
  ) {
    return Object.freeze({
      benchConfigValid: false,
      errorMessage:
        "Active Bench allowClonePolicyHeldFields setting must be an explicit boolean.",
      isBenchTestModeActive: hasExplicitTestContext,
      benchAllowsClonePolicyHeldFields: false,
      allowedDestinationsSet: null,
      allowCloneTitleUpdate: hasExplicitTestContext
        ? Boolean(parsedTestCtx.context.allowCloneTitleUpdate)
        : true,
      effectiveBenchPolicyContext: null
    });
  }

  let propPolicyFlag = undefined;
  if (rawBenchAllowClonePolicyHeldFields !== undefined) {
    propPolicyFlag = rawBenchAllowClonePolicyHeldFields;
  } else if (
    rawBenchPolicyContext !== undefined &&
    rawBenchPolicyContext !== null
  ) {
    if (typeof rawBenchPolicyContext !== "object" || Array.isArray(rawBenchPolicyContext)) {
      return Object.freeze({
        benchConfigValid: false,
        errorMessage: "Active Bench policyContext must be a plain object when provided.",
        isBenchTestModeActive: hasExplicitTestContext,
        benchAllowsClonePolicyHeldFields: false,
        allowedDestinationsSet: null,
        allowCloneTitleUpdate: hasExplicitTestContext
          ? Boolean(parsedTestCtx.context.allowCloneTitleUpdate)
          : true,
        effectiveBenchPolicyContext: null
      });
    }
    if (
      Object.prototype.hasOwnProperty.call(
        rawBenchPolicyContext,
        BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD
      ) &&
      rawBenchPolicyContext[BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD] !== undefined
    ) {
      if (typeof rawBenchPolicyContext[BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD] !== "boolean") {
        return Object.freeze({
          benchConfigValid: false,
          errorMessage:
            "Active Bench policyContext.allowClonePolicyHeldFields must be an explicit boolean.",
          isBenchTestModeActive: hasExplicitTestContext,
          benchAllowsClonePolicyHeldFields: false,
          allowedDestinationsSet: null,
          allowCloneTitleUpdate: hasExplicitTestContext
            ? Boolean(parsedTestCtx.context.allowCloneTitleUpdate)
            : true,
          effectiveBenchPolicyContext: null
        });
      }
      propPolicyFlag = rawBenchPolicyContext[BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD];
    }
  }

  let benchAllowsClonePolicyHeldFields = false;
  if (hasExplicitTestContext) {
    const ctxFlag = parsedTestCtx.context.allowClonePolicyHeldFields === true;
    if (propPolicyFlag !== undefined && propPolicyFlag !== ctxFlag) {
      return Object.freeze({
        benchConfigValid: false,
        errorMessage:
          "Conflicting Bench allowClonePolicyHeldFields settings between Clone Test context and policyContext; refusing to import until settings agree.",
        isBenchTestModeActive: true,
        benchAllowsClonePolicyHeldFields: false,
        allowedDestinationsSet: null,
        allowCloneTitleUpdate: Boolean(parsedTestCtx.context.allowCloneTitleUpdate),
        effectiveBenchPolicyContext: null
      });
    }
    benchAllowsClonePolicyHeldFields = ctxFlag;
  } else if (propPolicyFlag === true) {
    benchAllowsClonePolicyHeldFields = true;
  }

  const effectiveBenchPolicyContext = benchAllowsClonePolicyHeldFields
    ? buildContractPolicyContext(liveProductId, rawBenchPolicyContext, true)
    : null;

  const allowedDestinationsSet =
    hasExplicitTestContext && Array.isArray(parsedTestCtx.context.allowedDestinations)
      ? new Set(parsedTestCtx.context.allowedDestinations)
      : null;

  const allowCloneTitleUpdate = hasExplicitTestContext
    ? Boolean(parsedTestCtx.context.allowCloneTitleUpdate)
    : true;

  return Object.freeze({
    benchConfigValid: true,
    errorMessage: null,
    isBenchTestModeActive: hasExplicitTestContext,
    benchAllowsClonePolicyHeldFields: Boolean(effectiveBenchPolicyContext),
    allowedDestinationsSet,
    allowCloneTitleUpdate,
    effectiveBenchPolicyContext
  });
}

function buildImportPolicySignatureSnapshot({
  liveProductId,
  rawActiveTestExecutionContext = undefined,
  rawBenchPolicyContext = undefined,
  rawBenchAllowClonePolicyHeldFields = undefined
}) {
  const resolved = resolveTrustedBenchPolicyStateForImport({
    liveProductId,
    rawActiveTestExecutionContext,
    rawBenchPolicyContext,
    rawBenchAllowClonePolicyHeldFields
  });
  const allowedList = resolved.allowedDestinationsSet
    ? Array.from(resolved.allowedDestinationsSet).sort().join(",")
    : "all";
  return [
    String(liveProductId || ""),
    `valid=${String(resolved.benchConfigValid)}`,
    `test=${String(resolved.isBenchTestModeActive)}`,
    `policyHeld=${String(resolved.benchAllowsClonePolicyHeldFields)}`,
    `titleOptIn=${String(resolved.allowCloneTitleUpdate)}`,
    `scoped=${allowedList}`
  ].join("::");
}

function hasRequiredCloneTestTitleMarkersForImport(candidateTitle) {
  if (typeof candidateTitle !== "string") return false;
  const trimmed = candidateTitle.trim();
  if (!trimmed) return false;
  return (
    /\btest\b/i.test(trimmed) &&
    /not\s+for\s+sale/i.test(trimmed) &&
    /\[stage\s+test\]/i.test(trimmed)
  );
}

export function useBenchV2JsonDraftImporter({
  activeProductId,
  activeProductIdRef: externalActiveProductIdRef = null,
  benchSessionIdRef,
  baselineByProductRef,
  rawCurrentBaselineRef,
  currentBaselineRef,
  isCurrentRefChoicesBoundAndFreshRef,
  isSwitchingSelectedProductRef,
  isAnyOperationBusyRef,
  proposedByProductRef,
  setProposedByProduct,
  approvalsByProductRef,
  keepOriginalByProductRef,
  setClientPrevalidationBanner,
  // Optional trusted Bench Clone-Test / policy-exception inputs (safe backward-compatible defaults)
  activeTestExecutionContext = undefined,
  activeTestExecutionContextRef: externalActiveTestExecutionContextRef = null,
  policyContext = undefined,
  policyContextRef: externalPolicyContextRef = null,
  allowClonePolicyHeldFields = undefined,
  allowClonePolicyHeldFieldsRef: externalAllowClonePolicyHeldFieldsRef = null
}) {
  const [isJsonImportPanelOpen, setIsJsonImportPanelOpen] = useState(false);
  const [jsonImportPasteText, setJsonImportPasteText] = useState("");
  const [isJsonImportBusy, setIsJsonImportBusy] = useState(false);
  const [lastJsonImportReportByProduct, setLastJsonImportReportByProduct] = useState({});
  const importedPacketIdsByProductRef = useRef(new Map());
  const activeJsonFileReadIdRef = useRef(null);
  const isJsonImportBusyRef = useRef(false);
  const isMountedRef = useRef(true);

  const internalActiveProductIdRef = useRef(activeProductId);
  internalActiveProductIdRef.current = activeProductId;
  const activeProductIdRef = externalActiveProductIdRef || internalActiveProductIdRef;

  const internalActiveTestExecutionContextRef = useRef(activeTestExecutionContext);
  internalActiveTestExecutionContextRef.current = activeTestExecutionContext;
  const resolvedActiveTestExecutionContextRef =
    externalActiveTestExecutionContextRef || internalActiveTestExecutionContextRef;

  const internalPolicyContextRef = useRef(policyContext);
  internalPolicyContextRef.current = policyContext;
  const resolvedPolicyContextRef = externalPolicyContextRef || internalPolicyContextRef;

  const internalAllowClonePolicyHeldFieldsRef = useRef(allowClonePolicyHeldFields);
  internalAllowClonePolicyHeldFieldsRef.current = allowClonePolicyHeldFields;
  const resolvedAllowClonePolicyHeldFieldsRef =
    externalAllowClonePolicyHeldFieldsRef || internalAllowClonePolicyHeldFieldsRef;

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      activeJsonFileReadIdRef.current = null;
      isJsonImportBusyRef.current = false;
    };
  }, []);

  const currentJsonImportReport = lastJsonImportReportByProduct[activeProductId] || null;

  // Captures trusted Bench product, session, baseline context, and policy signatures
  // synchronously BEFORE any asynchronous handoff/file operation begins.
  const captureImportPreconditions = useCallback(() => {
    const liveProductId = activeProductIdRef.current;
    const liveSessionId = benchSessionIdRef.current;
    const liveRawBaseline =
      baselineByProductRef.current[liveProductId] || rawCurrentBaselineRef.current || null;
    const liveContextSig = buildStandardizedBaselineContextSignature(liveRawBaseline);
    const livePolicySig = buildImportPolicySignatureSnapshot({
      liveProductId,
      rawActiveTestExecutionContext: resolvedActiveTestExecutionContextRef.current,
      rawBenchPolicyContext: resolvedPolicyContextRef.current,
      rawBenchAllowClonePolicyHeldFields: resolvedAllowClonePolicyHeldFieldsRef.current
    });

    return Object.freeze({
      expectedProductIdAtStart: liveProductId,
      expectedSessionIdAtStart: liveSessionId,
      expectedContextSigAtStart: liveContextSig,
      expectedPolicySigAtStart: livePolicySig
    });
  }, [
    activeProductIdRef,
    benchSessionIdRef,
    baselineByProductRef,
    rawCurrentBaselineRef,
    resolvedActiveTestExecutionContextRef,
    resolvedPolicyContextRef,
    resolvedAllowClonePolicyHeldFieldsRef
  ]);

  // ==========================================================================
  // ATOMIC JSON DRAFT PACKET VALIDATOR & UNAPPROVED DRAFT STAGER
  // ==========================================================================
  const validateAndApplyBenchV2JsonDraftPacket = useCallback(
    ({
      rawJsonText,
      sourceName = "Pasted JSON",
      expectedProductIdAtStart = null,
      expectedSessionIdAtStart = null,
      expectedContextSigAtStart = null,
      expectedPolicySigAtStart = null
    }) => {
      if (typeof setClientPrevalidationBanner === "function") {
        setClientPrevalidationBanner(null);
      }

      const liveProductId = activeProductIdRef.current;
      const liveSessionId = benchSessionIdRef.current;
      const liveRawBaseline =
        baselineByProductRef.current[liveProductId] || rawCurrentBaselineRef.current || null;
      const liveMergedBaseline = currentBaselineRef.current;
      const liveIsRefChoicesFresh = Boolean(isCurrentRefChoicesBoundAndFreshRef.current);
      const liveContextSig = buildStandardizedBaselineContextSignature(liveRawBaseline);
      const livePrimaryVariantId =
        liveMergedBaseline &&
        liveMergedBaseline.productId === liveProductId &&
        isExactProductVariantGid(liveMergedBaseline.primaryVariantId)
          ? liveMergedBaseline.primaryVariantId
          : null;

      const liveTrustedPolicyState = resolveTrustedBenchPolicyStateForImport({
        liveProductId,
        rawActiveTestExecutionContext: resolvedActiveTestExecutionContextRef.current,
        rawBenchPolicyContext: resolvedPolicyContextRef.current,
        rawBenchAllowClonePolicyHeldFields: resolvedAllowClonePolicyHeldFieldsRef.current
      });
      const livePolicySig = buildImportPolicySignatureSnapshot({
        liveProductId,
        rawActiveTestExecutionContext: resolvedActiveTestExecutionContextRef.current,
        rawBenchPolicyContext: resolvedPolicyContextRef.current,
        rawBenchAllowClonePolicyHeldFields: resolvedAllowClonePolicyHeldFieldsRef.current
      });

      const recordRejectedImport = (summary, rejectionReasons = [], packetId = null) => {
        const targetReportProductId =
          isExactProductGid(liveProductId) ? liveProductId : activeProductId;
        const rejectedReport = buildFrozenJsonImportReport({
          ok: false,
          packetId,
          productId: targetReportProductId,
          benchSessionId: liveSessionId,
          variantId: livePrimaryVariantId,
          baselineContextSignature: liveContextSig,
          policySignature: livePolicySig,
          sourceName,
          completedAt: new Date().toISOString(),
          stagedCount: 0,
          stagedDestinations: [],
          stagedEntries: [],
          summary,
          rejectionReasons:
            Array.isArray(rejectionReasons) && rejectionReasons.length > 0
              ? rejectionReasons
              : [summary],
          stagedDetails: [],
          confirmedExpectedBlocks: []
        });
        setLastJsonImportReportByProduct((prev) => ({
          ...prev,
          [targetReportProductId]: rejectedReport
        }));
        return rejectedReport;
      };

      if (
        isAnyOperationBusyRef.current ||
        isSwitchingSelectedProductRef.current
      ) {
        return recordRejectedImport(
          "Rejected JSON draft import: another operation or product switch is currently in progress.",
          [
            "Wait for Save, AI Scan, Reference Choices, or Product Reload to finish before importing a JSON draft packet."
          ]
        );
      }

      if (
        (expectedProductIdAtStart && expectedProductIdAtStart !== liveProductId) ||
        (expectedSessionIdAtStart && expectedSessionIdAtStart !== liveSessionId) ||
        (expectedContextSigAtStart && expectedContextSigAtStart !== liveContextSig) ||
        (expectedPolicySigAtStart && expectedPolicySigAtStart !== livePolicySig)
      ) {
        return recordRejectedImport(
          "Aborted JSON draft import because the active product, bench session, factual baseline, or Clone Test policy state changed while reading the packet.",
          [
            "Live state recheck after packet read detected a product, session, baseline, or Clone Test policy change; 0 drafts were staged."
          ]
        );
      }

      if (!liveTrustedPolicyState.benchConfigValid) {
        return recordRejectedImport(
          "Rejected JSON draft import: active Bench Clone Test policy configuration is invalid.",
          [liveTrustedPolicyState.errorMessage]
        );
      }

      if (typeof rawJsonText !== "string" || rawJsonText.trim() === "") {
        return recordRejectedImport(
          "Rejected JSON draft import: packet text is empty.",
          ["Provide a non-empty bench_v2_json_draft_packet_v1 JSON object."]
        );
      }

      const byteLength = measureUtf8Bytes(rawJsonText);
      if (byteLength > BENCH_V2_JSON_DRAFT_MAX_BYTES) {
        return recordRejectedImport(
          `Rejected JSON draft import: payload size (${byteLength} bytes) exceeds the ${BENCH_V2_JSON_DRAFT_MAX_BYTES}-byte (256 KB) maximum before parsing.`,
          [
            `JSON payload is ${byteLength} bytes; maximum allowed size is ${BENCH_V2_JSON_DRAFT_MAX_BYTES} bytes.`
          ]
        );
      }

      let parsedPacket;
      try {
        parsedPacket = JSON.parse(rawJsonText);
      } catch (parseErr) {
        return recordRejectedImport(
          `Rejected JSON draft import: malformed JSON syntax (${parseErr.message}).`,
          [`JSON.parse failed: ${parseErr.message}`]
        );
      }

      if (!parsedPacket || typeof parsedPacket !== "object" || Array.isArray(parsedPacket)) {
        return recordRejectedImport(
          "Rejected JSON draft import: top-level payload must be a JSON object.",
          ["Top-level JSON value must be a plain object."]
        );
      }

      const rawPacketId =
        typeof parsedPacket.packetId === "string" ? parsedPacket.packetId.trim() : "";

      const rejectionReasons = [];

      for (const topKey of Object.keys(parsedPacket)) {
        if (!ALLOWED_TOP_LEVEL_JSON_PACKET_KEYS.has(topKey)) {
          rejectionReasons.push(
            `Unknown top-level key "${topKey}" in JSON draft packet.`
          );
        }
      }

      if (parsedPacket.schema !== BENCH_V2_JSON_DRAFT_PACKET_SCHEMA) {
        rejectionReasons.push(
          `Invalid packet schema "${String(parsedPacket.schema ?? "")}"; expected "${BENCH_V2_JSON_DRAFT_PACKET_SCHEMA}".`
        );
      }

      if (parsedPacket.contractVersion !== BENCH_V2_CONTRACT_VERSION) {
        rejectionReasons.push(
          `Invalid contractVersion "${String(parsedPacket.contractVersion ?? "")}"; expected "${BENCH_V2_CONTRACT_VERSION}".`
        );
      }

      if (!rawPacketId || parsedPacket.packetId !== rawPacketId) {
        rejectionReasons.push(
          "Missing, blank, or untrimmed packetId; every JSON draft packet requires a non-empty trimmed packetId string."
        );
      }

      if (
        typeof parsedPacket.productId !== "string" ||
        !isExactProductGid(parsedPacket.productId)
      ) {
        rejectionReasons.push(
          `Invalid packet productId "${String(parsedPacket.productId ?? "")}"; exact Shopify Product GID is required.`
        );
      } else if (parsedPacket.productId !== liveProductId) {
        rejectionReasons.push(
          `Wrong product: packet targets ${parsedPacket.productId}, but the active product on the bench is ${liveProductId}.`
        );
      }

      if (
        liveTrustedPolicyState.isBenchTestModeActive &&
        liveProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
      ) {
        rejectionReasons.push(
          `Clone Test Mode is active on Bench, which restricts testing strictly to ${BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID} (current active product is ${liveProductId}).`
        );
      }

      // Enforce mutual agreement between packet `allowClonePolicyHeldFields` (if supplied)
      // and trusted Bench operator state. A JSON packet can NEVER self-authorize
      // policy-held exceptions when the Bench operator toggle is OFF or on another product.
      const hasPacketPolicyFlag = Object.prototype.hasOwnProperty.call(
        parsedPacket,
        BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD
      );
      const rawPacketPolicyFlag = hasPacketPolicyFlag
        ? parsedPacket[BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD]
        : undefined;

      let effectiveImportPolicyContext = liveTrustedPolicyState.effectiveBenchPolicyContext;

      if (hasPacketPolicyFlag && rawPacketPolicyFlag !== undefined) {
        if (typeof rawPacketPolicyFlag !== "boolean") {
          rejectionReasons.push(
            `Invalid packet ${BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD}: must be an explicit boolean (true or false) when provided.`
          );
          effectiveImportPolicyContext = null;
        } else if (rawPacketPolicyFlag === true) {
          if (liveProductId !== BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID) {
            rejectionReasons.push(
              `Packet sets ${BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD}: true, which is forbidden outside Stage Test clone ${BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID} (active product is ${liveProductId}).`
            );
            effectiveImportPolicyContext = null;
          } else if (!liveTrustedPolicyState.benchAllowsClonePolicyHeldFields) {
            rejectionReasons.push(
              `Packet sets ${BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD}: true, but the active Bench context does not have Clone Policy-Held Fields enabled (JSON packets cannot self-authorize policy-held exceptions). Enable Clone Test Mode + Allow 10 Policy-Held Clone Fields on the Bench first.`
            );
            effectiveImportPolicyContext = null;
          }
        } else if (
          rawPacketPolicyFlag === false &&
          liveTrustedPolicyState.benchAllowsClonePolicyHeldFields
        ) {
          rejectionReasons.push(
            `Packet sets ${BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD}: false, which disagrees with the active Bench context (${BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD}: true). Match the packet envelope to the active Bench mode.`
          );
          effectiveImportPolicyContext = null;
        }
      }

      if (
        parsedPacket.benchSessionId !== undefined &&
        parsedPacket.benchSessionId !== null
      ) {
        if (
          typeof parsedPacket.benchSessionId !== "string" ||
          parsedPacket.benchSessionId.trim() === "" ||
          parsedPacket.benchSessionId !== liveSessionId
        ) {
          rejectionReasons.push(
            `Mismatched benchSessionId: packet specifies "${String(parsedPacket.benchSessionId)}", but current session is "${liveSessionId}".`
          );
        }
      }

      if (!liveMergedBaseline || liveMergedBaseline.productId !== liveProductId) {
        rejectionReasons.push(
          `Product baseline is not loaded for ${liveProductId}; reload product data before importing JSON drafts.`
        );
      } else {
        if (
          liveMergedBaseline.metafieldsReadComplete !== true ||
          liveMergedBaseline.defsReadComplete !== true
        ) {
          rejectionReasons.push(
            "Product metafields or live PRODUCT definitions read is incomplete; click Reload Product before importing JSON drafts."
          );
        }

        // Enforce Draft status isolation on the Stage Test clone whenever Clone Test Mode
        // or the clone policy-held exception is active.
        if (
          (liveTrustedPolicyState.isBenchTestModeActive || effectiveImportPolicyContext) &&
          liveProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
        ) {
          const liveCloneStatus =
            liveMergedBaseline.statusReadComplete === true
              ? liveMergedBaseline.productStatus
              : liveMergedBaseline.nativeTargets?.status || null;
          if (typeof liveCloneStatus !== "string" || liveCloneStatus.trim() === "") {
            rejectionReasons.push(
              `Stage Test clone (${BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID}) status read is incomplete; Draft status isolation must be verified before importing test drafts.`
            );
          } else if (liveCloneStatus.trim().toUpperCase() !== "DRAFT") {
            rejectionReasons.push(
              `Stage Test clone (${BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID}) has status "${liveCloneStatus}" instead of required "DRAFT" isolation; refusing to stage test drafts.`
            );
          }
        }
      }

      const appliedSetForProduct =
        importedPacketIdsByProductRef.current.get(liveProductId) || new Set();
      if (rawPacketId && appliedSetForProduct.has(rawPacketId)) {
        rejectionReasons.push(
          `Duplicate packet replay rejected: packetId "${rawPacketId}" has already been imported for product ${liveProductId}.`
        );
      }

      if (!Array.isArray(parsedPacket.entries) || parsedPacket.entries.length === 0) {
        rejectionReasons.push(
          "Packet entries must be a non-empty array of writable field proposals."
        );
      } else if (parsedPacket.entries.length > MAX_JSON_PACKET_ENTRIES) {
        rejectionReasons.push(
          `Packet entries length (${parsedPacket.entries.length}) exceeds maximum bound (${MAX_JSON_PACKET_ENTRIES}).`
        );
      }

      const rawExpectedBlocks =
        parsedPacket.expectedBlocks === undefined ? [] : parsedPacket.expectedBlocks;
      if (!Array.isArray(rawExpectedBlocks)) {
        rejectionReasons.push(
          "Packet expectedBlocks must be an array when provided."
        );
      } else if (rawExpectedBlocks.length > MAX_JSON_PACKET_EXPECTED_BLOCKS) {
        rejectionReasons.push(
          `Packet expectedBlocks length (${rawExpectedBlocks.length}) exceeds maximum bound (${MAX_JSON_PACKET_EXPECTED_BLOCKS}).`
        );
      }

      if (rejectionReasons.length > 0) {
        return recordRejectedImport(
          `JSON draft packet rejected (${rejectionReasons.length} envelope/precondition issue${
            rejectionReasons.length === 1 ? "" : "s"
          }) — 0 drafts staged.`,
          rejectionReasons,
          rawPacketId
        );
      }

      const seenEntryDestinations = new Set();
      const seenExpectedBlockDestinations = new Set();
      let hasSingleVariantBoundEntry = false;
      let hasVariantMetafieldEntry = false;
      let hasShopifyReferenceEntry = false;
      let hasMediaAltCollectionEntry = false;

      const liveProposedMap = proposedByProductRef.current[liveProductId] || {};
      const liveApprovalsMap = approvalsByProductRef.current[liveProductId] || {};
      const liveKeepOriginalMap = keepOriginalByProductRef.current[liveProductId] || {};

      const validatedEntriesToStage = [];
      const confirmedExpectedBlocks = [];

      for (let i = 0; i < parsedPacket.entries.length; i++) {
        const entry = parsedPacket.entries[i];
        const entryPrefix = `entries[${i}]`;

        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          rejectionReasons.push(`${entryPrefix}: Entry must be a plain object.`);
          continue;
        }

        for (const eKey of Object.keys(entry)) {
          if (!ALLOWED_JSON_PACKET_ENTRY_KEYS.has(eKey)) {
            rejectionReasons.push(
              `${entryPrefix}: Unknown property "${eKey}".`
            );
          }
        }

        const destKey =
          typeof entry.destinationKey === "string" ? entry.destinationKey.trim() : "";
        if (!destKey || entry.destinationKey !== destKey) {
          rejectionReasons.push(
            `${entryPrefix}: Missing or untrimmed destinationKey.`
          );
          continue;
        }

        if (destKey.startsWith("native_image_alts_")) {
          rejectionReasons.push(
            `[${destKey}] Direct per-image key is forbidden in JSON draft packets; use canonical collection destination "native_image_alt" (owner "MEDIAIMAGE") when authorized.`
          );
          continue;
        }

        if (CANCELLED_INERT_DESTINATIONS.has(destKey)) {
          rejectionReasons.push(
            `[${destKey}] Cancelled destination cannot be imported or staged.`
          );
          continue;
        }

        if (RETIRED_ERA_DESTINATIONS.has(destKey)) {
          rejectionReasons.push(
            `[${destKey}] Retired Geological Era destination is removed from Bench V2 and cannot be imported.`
          );
          continue;
        }

        if (isRetiredParkedBenchDestination(destKey, entry.owner)) {
          rejectionReasons.push(
            `[${destKey}] Retired parked destination is removed from Bench V2 and cannot be imported or staged.`
          );
          continue;
        }

        if (seenEntryDestinations.has(destKey)) {
          rejectionReasons.push(
            `[${destKey}] Duplicate destinationKey in packet entries.`
          );
          continue;
        }
        seenEntryDestinations.add(destKey);

        const baseContract = getFieldContractByDestination(destKey);
        if (!baseContract) {
          rejectionReasons.push(
            `[${destKey}] Unknown or non-active destinationKey in Bench V2 registry.`
          );
          continue;
        }

        const contract = effectiveImportPolicyContext
          ? resolveEffectiveFieldContract(destKey, effectiveImportPolicyContext)
          : baseContract;

        const isWritableInActiveContext = effectiveImportPolicyContext
          ? isDestinationWritableForContext(destKey, effectiveImportPolicyContext)
          : Boolean(
              contract &&
                contract.isWritableInBatch1 === true &&
                BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS.has(contract.destinationKey)
            );

        if (!contract || !isWritableInActiveContext) {
          const policyHint = BENCH_V2_CLONE_TEST_UNLOCKABLE_POLICY_DESTINATIONS.has(destKey)
            ? ` (policy-held on ordinary products; requires ${BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID} with active Bench ${BENCH_V2_CLONE_POLICY_EXCEPTION_FLAG_FIELD} === true)`
            : "";
          rejectionReasons.push(
            `[${destKey}] Destination is not writable in the current Bench context (${baseContract.writeCapability})${policyHint}; move read-only or parked fields to expectedBlocks.`
          );
          continue;
        }

        if (
          liveTrustedPolicyState.allowedDestinationsSet &&
          !liveTrustedPolicyState.allowedDestinationsSet.has(destKey)
        ) {
          rejectionReasons.push(
            `[${destKey}] Destination is outside the active Clone Test Allowed Destinations filter on Bench.`
          );
          continue;
        }

        if (typeof entry.owner !== "string" || entry.owner !== contract.owner) {
          rejectionReasons.push(
            `[${destKey}] Owner mismatch: entry specifies "${String(entry.owner ?? "")}", but contract owner is "${contract.owner}".`
          );
          continue;
        }

        if (
          contract.owner === "PRODUCTVARIANT" ||
          (contract.owner === "INVENTORYITEM" &&
            contract.destinationKey === "native_shipping_weight")
        ) {
          hasSingleVariantBoundEntry = true;
          if (contract.owner === "PRODUCTVARIANT" && contract.namespace !== "native") {
            hasVariantMetafieldEntry = true;
          }
        }

        if (contract.namespace === "shopify") {
          hasShopifyReferenceEntry = true;
        }

        if (
          contract.owner === "MEDIAIMAGE" &&
          contract.destinationKey === "native_image_alt"
        ) {
          hasMediaAltCollectionEntry = true;
        }

        if (typeof entry.proposedValue !== "string") {
          rejectionReasons.push(
            `[${destKey}] proposedValue must be a string (no implicit coercion).`
          );
          continue;
        }

        // Enforce Clone Test title opt-in & test markers when active on the Stage Test clone
        if (
          destKey === "native_title" &&
          (liveTrustedPolicyState.isBenchTestModeActive || effectiveImportPolicyContext) &&
          liveProductId === BENCH_V2_CLONE_POLICY_EXCEPTION_PRODUCT_GID
        ) {
          if (!liveTrustedPolicyState.allowCloneTitleUpdate) {
            rejectionReasons.push(
              '[native_title] Protected on Stage Test clone unless "Allow native_title test edit" is explicitly enabled on Bench.'
            );
            continue;
          }
          if (!hasRequiredCloneTestTitleMarkersForImport(entry.proposedValue)) {
            rejectionReasons.push(
              '[native_title] Proposed test title on Stage Test clone must preserve "TEST", "Not for Sale", and "[Stage Test]" markers.'
            );
            continue;
          }
        }

        if (
          typeof entry.expectedPresence !== "string" ||
          !ALLOWED_EXPECTED_PRESENCE_VALUES.has(entry.expectedPresence)
        ) {
          rejectionReasons.push(
            `[${destKey}] Invalid or missing expectedPresence "${String(entry.expectedPresence ?? "")}"; must be one of: absent, null, empty_string, present.`
          );
          continue;
        }

        if (entry.expectedPresence === "present") {
          if (typeof entry.expectedRawValue !== "string") {
            rejectionReasons.push(
              `[${destKey}] expectedRawValue (string) is required when expectedPresence === "present".`
            );
            continue;
          }
        } else if (
          entry.expectedRawValue !== undefined &&
          entry.expectedRawValue !== null
        ) {
          rejectionReasons.push(
            `[${destKey}] expectedRawValue must be omitted or null when expectedPresence is "${entry.expectedPresence}".`
          );
          continue;
        }

        if (entry.source !== undefined && entry.source !== null) {
          if (typeof entry.source !== "string" || entry.source.trim() === "") {
            rejectionReasons.push(
              `[${destKey}] Optional source must be a non-empty string when provided.`
            );
            continue;
          }
        }

        const obs = buildBaselineObservation(
          liveMergedBaseline,
          destKey,
          effectiveImportPolicyContext
        );
        if (!obs.evidenceAvailable) {
          rejectionReasons.push(
            `[${destKey}] Live baseline observation is not available (${obs.presence}${
              obs.destinationDefError ? `: ${obs.destinationDefError}` : ""
            }).`
          );
          continue;
        }

        if (obs.presence !== entry.expectedPresence) {
          rejectionReasons.push(
            `[${destKey}] Stale baseline precondition: packet expected presence "${entry.expectedPresence}", but live baseline presence is "${obs.presence}".`
          );
          continue;
        }

        if (
          entry.expectedPresence === "present" &&
          obs.rawValue !== entry.expectedRawValue
        ) {
          rejectionReasons.push(
            `[${destKey}] Stale baseline precondition: packet expectedRawValue "${entry.expectedRawValue}" does not match live stored rawValue "${String(obs.rawValue ?? "")}".`
          );
          continue;
        }

        // Protect existing human drafts, exact approvals, and Keep Original decisions
        const existingDraftEntry = liveProposedMap[destKey];
        const existingDraftVal = getProposalValueString(existingDraftEntry);
        const hasExistingDraft = Boolean(
          existingDraftEntry !== undefined && existingDraftVal.trim() !== ""
        );
        const existingAllowReplacement = hasExplicitReferenceReplacementFlag(
          existingDraftEntry,
          destKey,
          existingDraftVal
        );
        const existingApprovalRec = liveApprovalsMap[destKey] || null;
        const hasValidExistingApproval =
          hasExistingDraft &&
          isExactValueApprovalValid({
            approvalRecord: existingApprovalRec,
            productId: liveProductId,
            destinationKey: destKey,
            currentProposedValue: existingDraftVal,
            baselineSnapshot: liveMergedBaseline,
            allowExplicitReferenceListReplacement: existingAllowReplacement,
            rawProposalEntry: existingDraftEntry,
            proposedMapForProduct: liveProposedMap,
            keepOriginalMapForProduct: liveKeepOriginalMap,
            policyContext: effectiveImportPolicyContext
          });
        const existingKeepOrigRec = liveKeepOriginalMap[destKey] || null;
        const hasValidExistingKeepOriginal =
          hasExistingDraft &&
          isKeepOriginalRecordValid({
            keepOriginalRecord: existingKeepOrigRec,
            productId: liveProductId,
            destinationKey: destKey,
            currentProposedValue: existingDraftVal,
            baselineSnapshot: liveMergedBaseline,
            policyContext: effectiveImportPolicyContext
          });

        if (hasValidExistingKeepOriginal) {
          rejectionReasons.push(
            `[${destKey}] Protected operator decision: destination is currently marked Keep Original.`
          );
          continue;
        }

        if (hasValidExistingApproval) {
          rejectionReasons.push(
            `[${destKey}] Protected operator decision: destination already has a valid Exact-Value Approval.`
          );
          continue;
        }

        if (hasExistingDraft && existingDraftVal !== entry.proposedValue) {
          rejectionReasons.push(
            `[${destKey}] Protected draft conflict: destination already has a staged draft ("${existingDraftVal}") that differs from packet proposedValue ("${entry.proposedValue}"). Clear or resolve the existing draft first.`
          );
          continue;
        }

        const fidelity = checkExistingWriterStringFidelity(entry.proposedValue);
        if (!fidelity.faithful) {
          rejectionReasons.push(`[${destKey}] ${fidelity.reason}`);
          continue;
        }

        const validation = validateBatch1ProposedValue({
          productId: liveProductId,
          destinationKey: destKey,
          proposedValue: entry.proposedValue,
          baselineSnapshot: liveMergedBaseline,
          policyContext: effectiveImportPolicyContext
        });

        if (!validation.valid) {
          rejectionReasons.push(`[${destKey}] ${validation.reason}`);
          continue;
        }

        if (validation.isUnchangedFromStored) {
          rejectionReasons.push(
            `[${destKey}] Unchanged value rejected: proposedValue ("${validation.normalizedValue}") is identical to the stored baseline value and cannot be staged as a write test.`
          );
          continue;
        }

        const entryVariantId =
          contract.owner === "PRODUCTVARIANT" ||
          (contract.owner === "INVENTORYITEM" &&
            contract.destinationKey === "native_shipping_weight")
            ? obs.variantId || livePrimaryVariantId
            : null;

        validatedEntriesToStage.push({
          destinationKey: destKey,
          owner: contract.owner,
          variantId: entryVariantId,
          normalizedValue: validation.normalizedValue,
          verifiedActualType: validation.verifiedActualType,
          baselinePresence: obs.presence,
          baselineRawValue: obs.rawValue,
          isClonePolicyExceptionEntry: Boolean(
            effectiveImportPolicyContext && contract.isClonePolicyExceptionActive === true
          )
        });
      }

      if (hasSingleVariantBoundEntry) {
        if (
          liveMergedBaseline.variantsReadComplete !== true ||
          liveMergedBaseline.variantTargetStatus !== "single_variant_verified" ||
          !isExactProductVariantGid(liveMergedBaseline.primaryVariantId)
        ) {
          rejectionReasons.push(
            `Packet includes single-variant/inventory entries, but single-variant target is not verified on ${liveProductId} (status: ${liveMergedBaseline.variantTargetStatus || "unknown"}).`
          );
        } else if (
          typeof parsedPacket.variantId !== "string" ||
          parsedPacket.variantId !== liveMergedBaseline.primaryVariantId
        ) {
          rejectionReasons.push(
            `Packet variantId "${String(parsedPacket.variantId ?? "")}" does not match the product's verified single-variant GID "${liveMergedBaseline.primaryVariantId}".`
          );
        }

        if (
          hasVariantMetafieldEntry &&
          (liveMergedBaseline.variantMetafieldsReadComplete !== true ||
            liveMergedBaseline.variantDefsReadComplete !== true)
        ) {
          rejectionReasons.push(
            "Packet includes PRODUCTVARIANT metafield entries, but variant metafields or live PRODUCTVARIANT definitions read is incomplete."
          );
        }
      } else if (
        parsedPacket.variantId !== undefined &&
        parsedPacket.variantId !== null
      ) {
        if (
          typeof parsedPacket.variantId !== "string" ||
          !isExactProductVariantGid(parsedPacket.variantId) ||
          (liveMergedBaseline.primaryVariantId &&
            parsedPacket.variantId !== liveMergedBaseline.primaryVariantId)
        ) {
          rejectionReasons.push(
            `Packet variantId "${String(parsedPacket.variantId)}" does not match the product's verified single-variant GID "${String(liveMergedBaseline.primaryVariantId ?? "none")}".`
          );
        }
      }

      if (hasMediaAltCollectionEntry) {
        const mediaAltBaselineCheck =
          inspectAndSerializeBaselineMediaAltCollection(liveMergedBaseline);
        if (mediaAltBaselineCheck.complete !== true) {
          rejectionReasons.push(
            `Packet includes "native_image_alt", but product media baseline is not confirmed complete: ${
              mediaAltBaselineCheck.error ||
              "product media pagination/read is not confirmed complete on the active baseline."
            }`
          );
        }
      }

      const liveCategoryId = liveMergedBaseline.productCategory?.id || null;
      if (hasShopifyReferenceEntry) {
        if (liveMergedBaseline.productCategoryReadComplete !== true) {
          rejectionReasons.push(
            "Packet includes shopify.* standardized reference entries, but product category read is incomplete."
          );
        }
        if (!liveIsRefChoicesFresh) {
          rejectionReasons.push(
            "Packet includes shopify.* standardized reference entries, but verified reference choices are not loaded and fresh for the current baseline."
          );
        }
        const packetCatId =
          parsedPacket.productCategoryId === undefined
            ? undefined
            : parsedPacket.productCategoryId;
        if (packetCatId === undefined || packetCatId !== liveCategoryId) {
          rejectionReasons.push(
            `Packet productCategoryId (${String(packetCatId ?? "omitted")}) does not match the product's live taxonomy category ID (${String(liveCategoryId ?? "null")}).`
          );
        }
      } else if (parsedPacket.productCategoryId !== undefined) {
        if ((parsedPacket.productCategoryId || null) !== liveCategoryId) {
          rejectionReasons.push(
            `Packet productCategoryId (${String(parsedPacket.productCategoryId)}) does not match the product's live taxonomy category ID (${String(liveCategoryId ?? "null")}).`
          );
        }
      }

      for (let j = 0; j < rawExpectedBlocks.length; j++) {
        const blk = rawExpectedBlocks[j];
        const blkPrefix = `expectedBlocks[${j}]`;

        if (!blk || typeof blk !== "object" || Array.isArray(blk)) {
          rejectionReasons.push(`${blkPrefix}: Item must be a plain object.`);
          continue;
        }

        for (const bKey of Object.keys(blk)) {
          if (!ALLOWED_JSON_PACKET_EXPECTED_BLOCK_KEYS.has(bKey)) {
            rejectionReasons.push(
              `${blkPrefix}: Unknown property "${bKey}".`
            );
          }
        }

        const blkDestKey =
          typeof blk.destinationKey === "string" ? blk.destinationKey.trim() : "";
        if (!blkDestKey || blk.destinationKey !== blkDestKey) {
          rejectionReasons.push(
            `${blkPrefix}: Missing or untrimmed destinationKey.`
          );
          continue;
        }

        if (CANCELLED_INERT_DESTINATIONS.has(blkDestKey)) {
          rejectionReasons.push(
            `[${blkDestKey}] Cancelled destination cannot be listed in expectedBlocks.`
          );
          continue;
        }

        if (RETIRED_ERA_DESTINATIONS.has(blkDestKey)) {
          rejectionReasons.push(
            `[${blkDestKey}] Retired Geological Era destination is removed from Bench V2 and cannot be listed in expectedBlocks.`
          );
          continue;
        }

        if (isRetiredParkedBenchDestination(blkDestKey)) {
          rejectionReasons.push(
            `[${blkDestKey}] Retired parked destination is removed from Bench V2 and cannot be listed in expectedBlocks.`
          );
          continue;
        }

        if (seenEntryDestinations.has(blkDestKey)) {
          rejectionReasons.push(
            `[${blkDestKey}] Destination cannot appear in both entries and expectedBlocks.`
          );
          continue;
        }

        if (seenExpectedBlockDestinations.has(blkDestKey)) {
          rejectionReasons.push(
            `[${blkDestKey}] Duplicate destinationKey in expectedBlocks.`
          );
          continue;
        }
        seenExpectedBlockDestinations.add(blkDestKey);

        if (
          typeof blk.expectedCategory !== "string" ||
          !ALLOWED_EXPECTED_BLOCK_CATEGORIES.has(blk.expectedCategory)
        ) {
          rejectionReasons.push(
            `[${blkDestKey}] Invalid expectedCategory "${String(blk.expectedCategory ?? "")}"; must be read_only_or_parked, category_ineligible, or held_contract.`
          );
          continue;
        }

        const blkContract = effectiveImportPolicyContext
          ? resolveEffectiveFieldContract(blkDestKey, effectiveImportPolicyContext)
          : getFieldContractByDestination(blkDestKey);
        if (!blkContract) {
          rejectionReasons.push(
            `[${blkDestKey}] Unknown destinationKey in expectedBlocks.`
          );
          continue;
        }

        const blkObs = buildBaselineObservation(
          liveMergedBaseline,
          blkDestKey,
          effectiveImportPolicyContext
        );

        const isBlkWritableInContext = effectiveImportPolicyContext
          ? isDestinationWritableForContext(blkDestKey, effectiveImportPolicyContext)
          : Boolean(
              blkContract.isWritableInBatch1 === true &&
                BENCH_V2_BATCH_1_WRITABLE_DESTINATIONS.has(blkContract.destinationKey)
            );

        if (!isBlkWritableInContext) {
          const isHeldCapability =
            blkContract.batchStage === "READ_ONLY_HOLD" ||
            blkContract.writeCapability === "UNVERIFIED_CONTRACT_HOLD";
          if (blk.expectedCategory === "category_ineligible") {
            rejectionReasons.push(
              `[${blkDestKey}] Expected block category mismatch: field is non-writable (${blkContract.writeCapability}), not category_ineligible.`
            );
            continue;
          }
          if (blk.expectedCategory === "held_contract" && !isHeldCapability) {
            rejectionReasons.push(
              `[${blkDestKey}] Expected block category mismatch: field has capability ${blkContract.writeCapability}, not held_contract.`
            );
            continue;
          }
          confirmedExpectedBlocks.push(
            `[${blkDestKey}] Confirmed ${blk.expectedCategory} (${blkContract.writeCapability} / ${blkContract.batchStage}) — protected read-only, not staged.`
          );
          continue;
        }

        const blkTypeCheck = evaluateDestinationTypeAndCompleteness({
          contract: blkContract,
          baselineObs: blkObs
        });

        if (!blkTypeCheck.ready) {
          const isCategoryIneligibleBlock =
            blkContract.namespace === "shopify" &&
            blkObs.categoryEligibility?.isComplete === true &&
            blkObs.categoryEligibility?.isEligible === false;

          if (blk.expectedCategory === "category_ineligible" && !isCategoryIneligibleBlock) {
            rejectionReasons.push(
              `[${blkDestKey}] Expected block category mismatch: field is blocked with code "${blkTypeCheck.code}" (${blkTypeCheck.reason}), not a completed category_ineligible check.`
            );
            continue;
          }

          if (blk.expectedCategory === "read_only_or_parked") {
            rejectionReasons.push(
              `[${blkDestKey}] Expected block category mismatch: field is an active writable contract currently held/blocked (${blkTypeCheck.code}), not read_only_or_parked.`
            );
            continue;
          }

          confirmedExpectedBlocks.push(
            `[${blkDestKey}] Confirmed ${blk.expectedCategory}: ${
              blkTypeCheck.reason || `Blocked (${blkTypeCheck.code})`
            } — not staged.`
          );
          continue;
        }

        if (blkContract.namespace === "shopify") {
          const refEv = inspectVerifiedReferenceEvidenceForDestination(
            liveMergedBaseline,
            blkDestKey,
            blkObs.restrictedMetaobjectDefinitionId
          );
          if (refEv.evidenceLoaded && refEv.isComplete && refEv.entriesByGid.size === 0) {
            if (blk.expectedCategory !== "held_contract") {
              rejectionReasons.push(
                `[${blkDestKey}] Field has 0 Metaobject entries in Shopify; use expectedCategory "held_contract" in expectedBlocks.`
              );
              continue;
            }
            confirmedExpectedBlocks.push(
              `[${blkDestKey}] Confirmed held_contract: 0 Metaobject entries exist in Shopify for ${blkObs.restrictedMetaobjectDefinitionId} — not staged.`
            );
            continue;
          }
        }

        // Do NOT allow an actively unlocked & ready field (including any of the 10
        // clone policy-held fields when `effectiveImportPolicyContext` is active)
        // to masquerade as blocked in `expectedBlocks`.
        rejectionReasons.push(
          `[${blkDestKey}] Unexpected writable & ready destination in expectedBlocks: field is eligible and ready in the current Bench context on ${liveProductId} and cannot be classified as blocked.`
        );
      }

      if (rejectionReasons.length > 0) {
        return recordRejectedImport(
          `JSON draft packet rejected (${rejectionReasons.length} validation issue${
            rejectionReasons.length === 1 ? "" : "s"
          }) — 0 drafts staged.`,
          rejectionReasons,
          rawPacketId
        );
      }

      // Final live state & policy recheck right before committing state
      const commitPolicySig = buildImportPolicySignatureSnapshot({
        liveProductId: activeProductIdRef.current,
        rawActiveTestExecutionContext: resolvedActiveTestExecutionContextRef.current,
        rawBenchPolicyContext: resolvedPolicyContextRef.current,
        rawBenchAllowClonePolicyHeldFields: resolvedAllowClonePolicyHeldFieldsRef.current
      });

      if (
        activeProductIdRef.current !== liveProductId ||
        benchSessionIdRef.current !== liveSessionId ||
        buildStandardizedBaselineContextSignature(
          baselineByProductRef.current[liveProductId] || rawCurrentBaselineRef.current
        ) !== liveContextSig ||
        commitPolicySig !== livePolicySig
      ) {
        return recordRejectedImport(
          "Aborted JSON draft import because live product, session, baseline, or Clone Test policy state changed during validation.",
          ["State changed before commit; 0 drafts were staged."],
          rawPacketId
        );
      }

      const importedAt = new Date().toISOString();
      const nextProposalsForProduct = {
        ...(proposedByProductRef.current[liveProductId] || {})
      };
      const stagedDestinations = [];
      const stagedEntries = [];
      const stagedDetails = [];
      let stagedMediaAltWarning = false;

      for (const item of validatedEntriesToStage) {
        nextProposalsForProduct[item.destinationKey] = {
          value: item.normalizedValue,
          source: "Manual",
          origin: "Manual",
          updatedAt: importedAt
        };
        stagedDestinations.push(item.destinationKey);
        stagedEntries.push({
          destinationKey: item.destinationKey,
          owner: item.owner,
          variantId: item.variantId || null,
          expectedProposedValue: item.normalizedValue,
          verifiedActualType: item.verifiedActualType,
          updatedAt: importedAt
        });
        const fromSummary =
          item.baselinePresence === "present"
            ? `"${String(item.baselineRawValue ?? "")}"`
            : `[${item.baselinePresence}]`;
        const mediaIsolationNote =
          item.destinationKey === "native_image_alt"
            ? " [Draft staged for review/no-write preflight only — actual photo alt write remains fail-closed until server-verified safe media isolation]"
            : item.isClonePolicyExceptionEntry
              ? " [Clone policy-held exception]"
              : "";
        if (item.destinationKey === "native_image_alt") {
          stagedMediaAltWarning = true;
        }
        stagedDetails.push(
          `[${item.destinationKey}] (${item.owner}, ${item.verifiedActualType}) Staged unapproved draft ${fromSummary} -> "${item.normalizedValue}"${mediaIsolationNote}`
        );
      }

      // Record packetId in replay set ONLY on committed staging
      const updatedReplaySet = new Set(
        importedPacketIdsByProductRef.current.get(liveProductId) || []
      );
      updatedReplaySet.add(rawPacketId);
      importedPacketIdsByProductRef.current.set(liveProductId, updatedReplaySet);

      proposedByProductRef.current = {
        ...proposedByProductRef.current,
        [liveProductId]: nextProposalsForProduct
      };
      setProposedByProduct((prev) => ({
        ...prev,
        [liveProductId]: nextProposalsForProduct
      }));

      const expectedBlocksNote =
        confirmedExpectedBlocks.length > 0
          ? `, ${confirmedExpectedBlocks.length} expected read-only/category block${
              confirmedExpectedBlocks.length === 1 ? "" : "s"
            } confirmed and not staged`
          : "";
      const mediaHoldSummaryNote = stagedMediaAltWarning
        ? " Note: native_image_alt draft staging is NOT permission to write; actual media alt writes remain fail-closed until server-side media isolation is verified."
        : "";

      const stagedReport = buildFrozenJsonImportReport({
        ok: true,
        packetId: rawPacketId,
        productId: liveProductId,
        benchSessionId: liveSessionId,
        variantId: livePrimaryVariantId,
        baselineContextSignature: liveContextSig,
        policySignature: livePolicySig,
        sourceName,
        completedAt: importedAt,
        stagedCount: validatedEntriesToStage.length,
        stagedDestinations,
        stagedEntries,
        summary: `Staged ${validatedEntriesToStage.length} changed unapproved draft${
          validatedEntriesToStage.length === 1 ? "" : "s"
        } from packet "${rawPacketId}" (${sourceName})${expectedBlocksNote}. Review and check Approve on the fields you want to save.${mediaHoldSummaryNote}`,
        rejectionReasons: [],
        stagedDetails,
        confirmedExpectedBlocks
      });

      setLastJsonImportReportByProduct((prev) => ({
        ...prev,
        [liveProductId]: stagedReport
      }));

      return stagedReport;
    },
    [
      activeProductId,
      activeProductIdRef,
      benchSessionIdRef,
      baselineByProductRef,
      rawCurrentBaselineRef,
      currentBaselineRef,
      isCurrentRefChoicesBoundAndFreshRef,
      isSwitchingSelectedProductRef,
      isAnyOperationBusyRef,
      proposedByProductRef,
      setProposedByProduct,
      approvalsByProductRef,
      keepOriginalByProductRef,
      setClientPrevalidationBanner,
      resolvedActiveTestExecutionContextRef,
      resolvedPolicyContextRef,
      resolvedAllowClonePolicyHeldFieldsRef
    ]
  );

  // Narrow programmatic seam for authorized external draft handoff pull:
  // Delegates 100% to validateAndApplyBenchV2JsonDraftPacket and returns the
  // frozen typed receipt without creating a second validator or draft writer.
  const applyExternalJsonDraftPacket = useCallback(
    ({
      rawJsonText,
      sourceName = "Authorized Draft Handoff",
      expectedProductIdAtStart = null,
      expectedSessionIdAtStart = null,
      expectedContextSigAtStart = null,
      expectedPolicySigAtStart = null
    } = {}) => {
      if (isAnyOperationBusyRef.current || isJsonImportBusyRef.current) {
        const liveProductId = activeProductIdRef.current;
        const liveSessionId = benchSessionIdRef.current;
        const liveRawBaseline =
          baselineByProductRef.current[liveProductId] || rawCurrentBaselineRef.current || null;
        const liveContextSig = buildStandardizedBaselineContextSignature(liveRawBaseline);
        const livePolicySig = buildImportPolicySignatureSnapshot({
          liveProductId,
          rawActiveTestExecutionContext: resolvedActiveTestExecutionContextRef.current,
          rawBenchPolicyContext: resolvedPolicyContextRef.current,
          rawBenchAllowClonePolicyHeldFields: resolvedAllowClonePolicyHeldFieldsRef.current
        });
        const targetReportProductId =
          isExactProductGid(liveProductId) ? liveProductId : activeProductId;
        const busyReport = buildFrozenJsonImportReport({
          ok: false,
          packetId: null,
          productId: targetReportProductId,
          benchSessionId: liveSessionId,
          variantId: null,
          baselineContextSignature: liveContextSig,
          policySignature: livePolicySig,
          sourceName,
          completedAt: new Date().toISOString(),
          stagedCount: 0,
          stagedDestinations: [],
          stagedEntries: [],
          summary:
            "Rejected external JSON draft import: another operation or JSON import is currently in progress.",
          rejectionReasons: [
            "Wait for the current operation to finish before applying an external JSON draft packet."
          ],
          stagedDetails: [],
          confirmedExpectedBlocks: []
        });
        setLastJsonImportReportByProduct((prev) => ({
          ...prev,
          [targetReportProductId]: busyReport
        }));
        return busyReport;
      }

      return validateAndApplyBenchV2JsonDraftPacket({
        rawJsonText,
        sourceName,
        expectedProductIdAtStart,
        expectedSessionIdAtStart,
        expectedContextSigAtStart,
        expectedPolicySigAtStart
      });
    },
    [
      activeProductId,
      activeProductIdRef,
      benchSessionIdRef,
      baselineByProductRef,
      rawCurrentBaselineRef,
      isAnyOperationBusyRef,
      validateAndApplyBenchV2JsonDraftPacket,
      resolvedActiveTestExecutionContextRef,
      resolvedPolicyContextRef,
      resolvedAllowClonePolicyHeldFieldsRef
    ]
  );

  const handleJsonDraftFileSelect = useCallback(
    (e) => {
      const fileInput = e?.target;
      const selectedFile = fileInput?.files?.[0] || null;
      if (!selectedFile) return;

      const fileName = selectedFile.name || "uploaded.json";
      const fileSize = typeof selectedFile.size === "number" ? selectedFile.size : 0;

      if (fileInput && typeof fileInput.value === "string") {
        fileInput.value = "";
      }

      if (isAnyOperationBusyRef.current || isJsonImportBusyRef.current) {
        if (typeof setClientPrevalidationBanner === "function") {
          setClientPrevalidationBanner({
            tone: "warning",
            title: "Cannot import JSON file while another operation is busy",
            reasons: ["Wait for the current operation to finish before importing a JSON packet."]
          });
        }
        return;
      }

      const startPreconditions = captureImportPreconditions();
      const startProductId = startPreconditions.expectedProductIdAtStart;
      const startSessionId = startPreconditions.expectedSessionIdAtStart;
      const startContextSig = startPreconditions.expectedContextSigAtStart;
      const startPolicySig = startPreconditions.expectedPolicySigAtStart;

      if (fileSize > BENCH_V2_JSON_DRAFT_MAX_BYTES) {
        const oversizeReport = buildFrozenJsonImportReport({
          ok: false,
          packetId: null,
          productId: startProductId,
          benchSessionId: startSessionId,
          variantId: null,
          baselineContextSignature: startContextSig,
          policySignature: startPolicySig,
          sourceName: `File: ${fileName}`,
          completedAt: new Date().toISOString(),
          stagedCount: 0,
          stagedDestinations: [],
          stagedEntries: [],
          summary: `Rejected JSON file "${fileName}": file size (${fileSize} bytes) exceeds the ${BENCH_V2_JSON_DRAFT_MAX_BYTES}-byte (256 KB) limit before reading.`,
          rejectionReasons: [
            `File "${fileName}" is ${fileSize} bytes; maximum allowed size is ${BENCH_V2_JSON_DRAFT_MAX_BYTES} bytes.`
          ],
          stagedDetails: [],
          confirmedExpectedBlocks: []
        });
        setLastJsonImportReportByProduct((prev) => ({
          ...prev,
          [startProductId]: oversizeReport
        }));
        return;
      }

      const readId = `json_file_read_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      activeJsonFileReadIdRef.current = readId;
      isJsonImportBusyRef.current = true;
      setIsJsonImportBusy(true);

      const reader = new FileReader();
      reader.onload = (loadEvt) => {
        if (!isMountedRef.current || activeJsonFileReadIdRef.current !== readId) {
          return;
        }
        activeJsonFileReadIdRef.current = null;
        isJsonImportBusyRef.current = false;
        setIsJsonImportBusy(false);

        const textContent =
          typeof loadEvt?.target?.result === "string" ? loadEvt.target.result : "";
        setJsonImportPasteText(textContent);

        validateAndApplyBenchV2JsonDraftPacket({
          rawJsonText: textContent,
          sourceName: `File: ${fileName}`,
          expectedProductIdAtStart: startProductId,
          expectedSessionIdAtStart: startSessionId,
          expectedContextSigAtStart: startContextSig,
          expectedPolicySigAtStart: startPolicySig
        });
      };

      reader.onerror = () => {
        if (!isMountedRef.current || activeJsonFileReadIdRef.current !== readId) {
          return;
        }
        activeJsonFileReadIdRef.current = null;
        isJsonImportBusyRef.current = false;
        setIsJsonImportBusy(false);

        const readErrorReport = buildFrozenJsonImportReport({
          ok: false,
          packetId: null,
          productId: startProductId,
          benchSessionId: startSessionId,
          variantId: null,
          baselineContextSignature: startContextSig,
          policySignature: startPolicySig,
          sourceName: `File: ${fileName}`,
          completedAt: new Date().toISOString(),
          stagedCount: 0,
          stagedDestinations: [],
          stagedEntries: [],
          summary: `Failed to read JSON file "${fileName}".`,
          rejectionReasons: [
            reader.error?.message || `FileReader failed while reading "${fileName}".`
          ],
          stagedDetails: [],
          confirmedExpectedBlocks: []
        });
        setLastJsonImportReportByProduct((prev) => ({
          ...prev,
          [startProductId]: readErrorReport
        }));
      };

      reader.readAsText(selectedFile);
    },
    [
      isAnyOperationBusyRef,
      setClientPrevalidationBanner,
      captureImportPreconditions,
      validateAndApplyBenchV2JsonDraftPacket
    ]
  );

  const handleApplyPastedJsonDraftPacket = useCallback(() => {
    if (isAnyOperationBusyRef.current || isJsonImportBusyRef.current) {
      return;
    }
    const startPreconditions = captureImportPreconditions();

    validateAndApplyBenchV2JsonDraftPacket({
      rawJsonText: jsonImportPasteText,
      sourceName: "Pasted JSON",
      expectedProductIdAtStart: startPreconditions.expectedProductIdAtStart,
      expectedSessionIdAtStart: startPreconditions.expectedSessionIdAtStart,
      expectedContextSigAtStart: startPreconditions.expectedContextSigAtStart,
      expectedPolicySigAtStart: startPreconditions.expectedPolicySigAtStart
    });
  }, [
    isAnyOperationBusyRef,
    jsonImportPasteText,
    captureImportPreconditions,
    validateAndApplyBenchV2JsonDraftPacket
  ]);

  const handleClearJsonImportPasteText = useCallback(() => {
    setJsonImportPasteText("");
  }, []);

  const handleDismissJsonImportReport = useCallback(() => {
    setLastJsonImportReportByProduct((prev) => {
      const next = { ...prev };
      delete next[activeProductId];
      return next;
    });
  }, [activeProductId]);

  return {
    isJsonImportPanelOpen,
    setIsJsonImportPanelOpen,
    jsonImportPasteText,
    setJsonImportPasteText,
    isJsonImportBusy,
    currentJsonImportReport,
    handleJsonDraftFileSelect,
    handleApplyPastedJsonDraftPacket,
    handleClearJsonImportPasteText,
    handleDismissJsonImportReport,
    captureImportPreconditions,
    applyExternalJsonDraftPacket
  };
}
