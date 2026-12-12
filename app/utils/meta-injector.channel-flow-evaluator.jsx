// ==========================================================================
// ROCKHOUND STUDIO — CHANNEL FLOW SIMULATOR & MULTI-CONSUMER EVALUATOR
// File: app/utils/meta-injector.channel-flow-evaluator.jsx
// Pure browser-safe evaluator module: zero server imports, zero network/storage
// side effects, zero dynamic code evaluation, zero writes, zero auto-approvals.
// ==========================================================================

import {
  CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
  CHANNEL_FLOW_EPISTEMIC_STAGES,
  CHANNEL_FLOW_SOURCE_STATES,
  CHANNEL_FLOW_CONSUMERS,
  CHANNEL_FLOW_FACT_GROUPS,
  CHANNEL_FLOW_FACT_CONTRACTS,
  FLOW_EXACT_METAOBJECT_GID_REGEX,
  FLOW_EXACT_METAOBJECT_DEF_GID_REGEX,
  FLOW_ROCK_COMPOSITION_EXACT_LABELS,
  buildEffectiveChannelMappingRegistry
} from "./meta-injector.channel-flow-contract.jsx";

import {
  isHardwareOnlyMediumString,
  inspectFactInDescriptionAndTitle,
  detectValueQualifications,
  classifyProductChannelFlowCohort,
  normalizeInputSnapshotShape
} from "./meta-injector.channel-flow-evidence.jsx";

function parseSavedMetaobjectGidsStrict(rawVal) {
  if (rawVal === undefined || rawVal === null) {
    return { valid: true, gids: [], parseError: null };
  }
  if (Array.isArray(rawVal)) {
    const out = [];
    for (let i = 0; i < rawVal.length; i += 1) {
      const item = typeof rawVal[i] === "string" ? rawVal[i].trim() : "";
      if (!FLOW_EXACT_METAOBJECT_GID_REGEX.test(item)) {
        return { valid: false, gids: [], parseError: `Invalid Metaobject GID element "${String(rawVal[i])}".` };
      }
      if (!out.includes(item)) out.push(item);
    }
    return { valid: true, gids: out, parseError: null };
  }
  if (typeof rawVal !== "string") {
    return { valid: false, gids: [], parseError: "Stored reference value is not a string." };
  }
  const trimmed = rawVal.trim();
  if (trimmed === "" || trimmed === "[]") {
    return { valid: true, gids: [], parseError: null };
  }
  if (FLOW_EXACT_METAOBJECT_GID_REGEX.test(trimmed)) {
    return { valid: true, gids: [trimmed], parseError: null };
  }
  if (trimmed.startsWith("[")) {
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) {
        return { valid: false, gids: [], parseError: "Stored reference JSON is not an array." };
      }
      const out = [];
      for (let i = 0; i < parsed.length; i += 1) {
        const item = typeof parsed[i] === "string" ? parsed[i].trim() : "";
        if (!FLOW_EXACT_METAOBJECT_GID_REGEX.test(item)) {
          return { valid: false, gids: [], parseError: `Non-Metaobject GID element "${String(parsed[i])}".` };
        }
        if (!out.includes(item)) out.push(item);
      }
      return { valid: true, gids: out, parseError: null };
    } catch (err) {
      return { valid: false, gids: [], parseError: `Malformed reference JSON: ${err.message}` };
    }
  }
  return { valid: false, gids: [], parseError: "Unrecognized stored reference format." };
}

/**
- Safe, bounded Channel Mapping source-expression simulator (SIMULATED_SOURCE_OUTPUT ONLY).
- - ZERO eval, ZERO new Function, ZERO arbitrary Liquid execution.
- - Supports ONLY plain source tokens (`product.title`, `product.description`, `product.vendor`,
-   `product.handle`, `product.status`, `variant.price`, `variant.sku`, `variant.barcode`,
-   `product.metafields.<namespace>.<key>`, `variant.metafields.<namespace>.<key>`) or
-   bounded `{{ ... }}` interpolations of those exact paths mixed with literal text.
- - Explicitly returns UNKNOWN for `product.url`, `variant.image`, `product.media`,
-   Liquid control tags (`{% ... %}`), Liquid filters (`|`), or any unread source field.
 */
export function simulateChannelMappingSourceOutput({
  expression,
  normalizedSnapshot
}) {
  if (typeof expression !== "string" || expression.trim() === "") {
    return Object.freeze({
      epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
      status: "empty_expression",
      simulatedText: null,
      danglingLiteralRisk: false,
      referencedSources: [],
      unsupportedOrUnreadSources: [],
      note: "No mapping source expression supplied."
    });
  }

  const rawExpr = expression;
  const trimmedExpr = rawExpr.trim();

  // Reject Liquid control flow or filters without attempting execution
  if (/\{%/.test(rawExpr) || /\{\{[^}]*\|[^}]*\}\}/.test(rawExpr)) {
    return Object.freeze({
      epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
      status: "unsupported_liquid_syntax",
      simulatedText: null,
      danglingLiteralRisk: false,
      referencedSources: [],
      unsupportedOrUnreadSources: [trimmedExpr],
      note: "Liquid control tags ({% ... %}) and filters (|) are not evaluated locally; simulation stays UNKNOWN."
    });
  }

  const resolveSinglePath = (pathToken) => {
    const cleanPath = String(pathToken || "").trim();
    if (!cleanPath) {
      return { known: false, readable: false, value: null, reason: "Blank source path." };
    }

    // Explicitly unsupported context-dependent Shopify channel sources
    if (cleanPath === "product.url") {
      return {
        known: true,
        readable: false,
        value: null,
        reason: "product.url depends on canonical storefront domain and channel link tracking parameters not established by handle alone."
      };
    }
    if (cleanPath === "variant.image") {
      return {
        known: true,
        readable: false,
        value: null,
        reason: "variant.image binding is distinct from product.media and is not verified in this baseline query."
      };
    }
    if (cleanPath === "product.media") {
      return {
        known: true,
        readable: false,
        value: null,
        reason: "product.media channel gallery serialization cannot be reduced to a single scalar string."
      };
    }

    if (cleanPath === "product.title") {
      return normalizedSnapshot.nativeTitleReadComplete
        ? { known: true, readable: true, value: normalizedSnapshot.productTitle ?? "", reason: null }
        : { known: true, readable: false, value: null, reason: "product.title was not verified in baseline." };
    }
    if (cleanPath === "product.description" || cleanPath === "product.descriptionHtml") {
      return normalizedSnapshot.nativeDescReadComplete
        ? { known: true, readable: true, value: normalizedSnapshot.descriptionHtml ?? "", reason: null }
        : { known: true, readable: false, value: null, reason: "product.description was not verified in baseline." };
    }
    if (cleanPath === "product.vendor") {
      return normalizedSnapshot.vendorReadComplete
        ? { known: true, readable: true, value: normalizedSnapshot.vendor ?? "", reason: null }
        : { known: true, readable: false, value: null, reason: "product.vendor is not loaded in the current baseline snapshot." };
    }
    if (cleanPath === "product.handle") {
      return normalizedSnapshot.handleReadComplete
        ? { known: true, readable: true, value: normalizedSnapshot.handle ?? "", reason: null }
        : { known: true, readable: false, value: null, reason: "product.handle is not loaded in the current baseline snapshot." };
    }
    if (cleanPath === "product.status") {
      return normalizedSnapshot.statusReadComplete
        ? { known: true, readable: true, value: normalizedSnapshot.status ?? "", reason: null }
        : { known: true, readable: false, value: null, reason: "product.status is not loaded in the current baseline snapshot." };
    }
    if (cleanPath === "variant.price") {
      return normalizedSnapshot.singleVariantVerified && normalizedSnapshot.priceReadComplete
        ? { known: true, readable: true, value: normalizedSnapshot.price ?? "", reason: null }
        : { known: true, readable: false, value: null, reason: "Single-variant price baseline is not verified." };
    }
    if (cleanPath === "variant.sku") {
      return normalizedSnapshot.singleVariantVerified && normalizedSnapshot.skuReadComplete
        ? { known: true, readable: true, value: normalizedSnapshot.sku ?? "", reason: null }
        : { known: true, readable: false, value: null, reason: "Single-variant variant.sku is not loaded in the current baseline snapshot." };
    }
    if (cleanPath === "variant.barcode") {
      return normalizedSnapshot.singleVariantVerified && normalizedSnapshot.barcodeReadComplete
        ? { known: true, readable: true, value: normalizedSnapshot.barcode ?? "", reason: null }
        : { known: true, readable: false, value: null, reason: "Single-variant variant.barcode is not loaded in the current baseline snapshot." };
    }

    const prodMfMatch = cleanPath.match(/^product\.metafields\.([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]+)$/);
    if (prodMfMatch) {
      const fullKey = `${prodMfMatch[1]}.${prodMfMatch[2]}`;
      const hasPositive =
        normalizedSnapshot.currentMetafields &&
        Object.prototype.hasOwnProperty.call(normalizedSnapshot.currentMetafields, fullKey) &&
        normalizedSnapshot.currentMetafields[fullKey] !== undefined;
      if (!hasPositive && !normalizedSnapshot.metafieldsReadComplete) {
        return {
          known: true,
          readable: false,
          value: null,
          reason: `Product metafield "${fullKey}" absence cannot be assumed because metafieldsReadComplete is not true.`
        };
      }
      const val = hasPositive ? String(normalizedSnapshot.currentMetafields[fullKey] ?? "") : "";
      return { known: true, readable: true, value: val, reason: null };
    }

    const varMfMatch = cleanPath.match(/^variant\.metafields\.([a-zA-Z0-9_-]+)\.([a-zA-Z0-9_-]+)$/);
    if (varMfMatch) {
      const fullKey = `${varMfMatch[1]}.${varMfMatch[2]}`;
      if (!normalizedSnapshot.singleVariantVerified || !normalizedSnapshot.currentVariantMetafields) {
        return {
          known: true,
          readable: false,
          value: null,
          reason: `Variant metafield "${fullKey}" baseline is not loaded.`
        };
      }
      const hasPositive =
        Object.prototype.hasOwnProperty.call(normalizedSnapshot.currentVariantMetafields, fullKey) &&
        normalizedSnapshot.currentVariantMetafields[fullKey] !== undefined;
      if (!hasPositive && !normalizedSnapshot.variantMetafieldsReadComplete) {
        return {
          known: true,
          readable: false,
          value: null,
          reason: `Variant metafield "${fullKey}" absence cannot be assumed because variantMetafieldsReadComplete is not true.`
        };
      }
      const val = hasPositive ? String(normalizedSnapshot.currentVariantMetafields[fullKey] ?? "") : "";
      return { known: true, readable: true, value: val, reason: null };
    }

    return {
      known: false,
      readable: false,
      value: null,
      reason: `Unsupported source path "${cleanPath}".`
    };
  };

  // Case 1: Direct single-token source expression (e.g. "product.title")
  if (!rawExpr.includes("{{") && !rawExpr.includes("}}") && /^[a-zA-Z0-9_.-]+$/.test(trimmedExpr)) {
    const single = resolveSinglePath(trimmedExpr);
    if (!single.known || !single.readable) {
      return Object.freeze({
        epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
        status: "unsupported_or_unread_source",
        simulatedText: null,
        danglingLiteralRisk: false,
        referencedSources: [trimmedExpr],
        unsupportedOrUnreadSources: [{ source: trimmedExpr, reason: single.reason }],
        note: single.reason
      });
    }
    return Object.freeze({
      epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.SIMULATED_SOURCE_OUTPUT,
      status: single.value.trim() !== "" ? "simulated_non_empty" : "simulated_empty_source_fallback_applies",
      simulatedText: single.value,
      danglingLiteralRisk: false,
      referencedSources: [trimmedExpr],
      unsupportedOrUnreadSources: [],
      note:
        single.value.trim() !== ""
          ? "Local SIMULATED_SOURCE_OUTPUT only (not Shopify-native preview, SENT, RECEIVED, APPROVED, or DISPLAYED)."
          : "Mapped source is empty on this product; channel default fallback rules (if any) are not proven locally."
    });
  }

  // Case 2: Combined template using bounded {{ path.token }} placeholders + literal labels
  const tokenRegex = /\{\{\s*([^{}]+?)\s*\}\}/g;
  let lastIdx = 0;
  let match;
  let sawAnyToken = false;
  let hasNonWhitespaceLiteral = false;
  let hasBlankReferencedToken = false;
  const referencedSources = [];
  const unsupportedOrUnreadSources = [];
  const outputPieces = [];

  while ((match = tokenRegex.exec(rawExpr)) !== null) {
    sawAnyToken = true;
    const literalBefore = rawExpr.slice(lastIdx, match.index);
    if (literalBefore.trim() !== "") {
      hasNonWhitespaceLiteral = true;
    }
    outputPieces.push(literalBefore);

    const tokenPath = match[1].trim();
    referencedSources.push(tokenPath);
    const resolved = resolveSinglePath(tokenPath);
    if (!resolved.known || !resolved.readable) {
      unsupportedOrUnreadSources.push({ source: tokenPath, reason: resolved.reason });
    } else {
      if (resolved.value.trim() === "") {
        hasBlankReferencedToken = true;
      }
      outputPieces.push(resolved.value);
    }
    lastIdx = match.index + match[0].length;
  }

  const trailingLiteral = rawExpr.slice(lastIdx);
  if (trailingLiteral.includes("{{") || trailingLiteral.includes("}}") || !sawAnyToken) {
    return Object.freeze({
      epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
      status: "unbalanced_or_unrecognized_template",
      simulatedText: null,
      danglingLiteralRisk: false,
      referencedSources,
      unsupportedOrUnreadSources: [{ source: trimmedExpr, reason: "Unrecognized or unbalanced template expression." }],
      note: "Expression is not a valid direct source path or balanced {{ source }} template; kept UNKNOWN."
    });
  }

  if (trailingLiteral.trim() !== "") {
    hasNonWhitespaceLiteral = true;
  }
  outputPieces.push(trailingLiteral);

  if (unsupportedOrUnreadSources.length > 0) {
    return Object.freeze({
      epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
      status: "unsupported_or_unread_source",
      simulatedText: null,
      danglingLiteralRisk: false,
      referencedSources,
      unsupportedOrUnreadSources,
      note: unsupportedOrUnreadSources.map((u) => `${u.source}: ${u.reason}`).join(" | ")
    });
  }

  const simulatedText = outputPieces.join("");
  const danglingLiteralRisk = Boolean(hasNonWhitespaceLiteral && hasBlankReferencedToken);

  return Object.freeze({
    epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.SIMULATED_SOURCE_OUTPUT,
    status: danglingLiteralRisk
      ? "simulated_with_dangling_literal_risk"
      : "simulated_combined_output",
    simulatedText,
    danglingLiteralRisk,
    referencedSources,
    unsupportedOrUnreadSources: [],
    note: danglingLiteralRisk
      ? "SIMULATED_SOURCE_OUTPUT warning: One or more referenced metafields are blank on this product while literal label text remains (Shopify Channel Mapping does not support {% if %} conditionals)."
      : "Local SIMULATED_SOURCE_OUTPUT only (never proof of SENT, RECEIVED, APPROVED, or DISPLAYED)."
  });
}

const POSITIVE_WIRE_WRAP_PHRASE_REGEX =
  /\bwire[-\s]?wrap(?:ped|ping)?\b/i;
const NEGATED_WIRE_PHRASE_REGEX =
  /\b(?:no|not|without|non|unwrapped)\s+wire\b|\bnot\s+wire[-\s]?wrap(?:ped)?\b/i;
const POSITIVE_MOUNTED_SETTING_READY_REGEX =
  /^(?:yes|true|1)\b|\b(?:mounted|ready\s+to\s+wear|set\s+in|fitted\s+with)\b/i;
const UNMOUNTED_READY_TO_SET_ONLY_REGEX =
  /\b(?:unmounted|loose|for\s+setting|ready\s+(?:for|to)\s+(?:be\s+)?set|cabochon\s+blank|blank\s+for)\b/i;
const POSITIVE_OPENING_OR_PASSAGE_PHRASE_REGEX =
  /\b(?:drilled(?:\s+hole|\s+through|\s+stone|\s+pendant)?|through[-\s]?hole|cord\s+passage|chain\s+passage|bail\s+opening|top\s+loop|chain\s+loop|pinch\s+bail|stand\s+grip|clasp\s+opening)\b/i;
const NEGATED_DRILLED_OR_OPENING_PHRASE_REGEX =
  /\b(?:undrilled|not\s+drilled|no\s+drill(?:ed)?\s+hole|no\s+hole|unmounted\s+and\s+undrilled)\b/i;

function inspectPhysicalWearableEvidence(normSnap) {
  const cm = normSnap.currentMetafields || {};
  const mfComplete = normSnap.metafieldsReadComplete;

  const readClean = (k) => {
    const raw = cm[k];
    return raw !== undefined && raw !== null ? String(raw).trim() : "";
  };

  const settingReady = readClean("custom.setting_ready");
  const bailIncluded = readClean("custom.bail_included");
  const findingType = readClean("custom.jewelry_finding_type");
  const wireMaterial = readClean("custom.wire_material");
  const chainMaterial = readClean("custom.chain_material");
  const chainLinkType = readClean("custom.chain_link_type");
  const secondaryMedium = readClean("custom.secondary_medium");
  const jewelryType = readClean("custom.jewelry_type");
  const productFormat = readClean("custom.product_format");
  const fittingOpeningMm = readClean("custom.fitting_opening_mm");

  const isPositiveToken = (v) =>
    Boolean(v) && !/^(no|false|0|none|n\/a|unknown|not\s+applicable|not\s+included)$/i.test(v);
  const isExplicitNegativeOrNone = (v) =>
    Boolean(v) && /^(no|false|0|none|n\/a|not\s+applicable|not\s+included)$/i.test(v);

  // Note: jewelry_type merely differing from "N/A" is NOT sufficient hardware evidence alone.
  const hasConfirmedChainOrCord =
    isPositiveToken(chainMaterial) || isPositiveToken(chainLinkType);
  const hasExplicitNoChain =
    /^none$/i.test(chainMaterial) ||
    (isExplicitNegativeOrNone(chainMaterial) && (!chainLinkType || isExplicitNegativeOrNone(chainLinkType)));

  const hasConfirmedBailOrFinding =
    isPositiveToken(bailIncluded) || isPositiveToken(findingType);
  const hasExplicitNoBail =
    /^(no|false|0|none|not\s+included)$/i.test(bailIncluded) && !isPositiveToken(findingType);

  const hasPositiveWireMaterialValue = isPositiveToken(wireMaterial);
  const hasExplicitNegativeWireMaterialValue = isExplicitNegativeOrNone(wireMaterial);

  const wireComponentFields = [productFormat, findingType, bailIncluded, settingReady];
  const hasPositiveWirePhraseInComponentFields = wireComponentFields.some(
    (v) => Boolean(v) && POSITIVE_WIRE_WRAP_PHRASE_REGEX.test(v) && !NEGATED_WIRE_PHRASE_REGEX.test(v)
  );
  const hasExplicitNegatedWirePhraseInComponentFields = wireComponentFields.some(
    (v) => Boolean(v) && NEGATED_WIRE_PHRASE_REGEX.test(v)
  );

  const hasRawPositiveWireSignal =
    hasPositiveWireMaterialValue || hasPositiveWirePhraseInComponentFields;
  const hasRawNegativeWireSignal =
    hasExplicitNegativeWireMaterialValue || hasExplicitNegatedWirePhraseInComponentFields;
  const hasContradictoryWireEvidence =
    hasRawPositiveWireSignal && hasRawNegativeWireSignal;

  const hasConfirmedWireWrap =
    hasPositiveWireMaterialValue ||
    (hasPositiveWirePhraseInComponentFields && !hasContradictoryWireEvidence);
  // Pinch bail, glue-on mount, or loose-stone metadata alone NEVER proves no supplemental wire;
  // require an actual explicit negative wire fact without conflicting positive wire-wrap evidence.
  const hasExplicitNoWire =
    hasRawNegativeWireSignal && !hasContradictoryWireEvidence;

  const hasConfirmedMountedHardware =
    hasConfirmedBailOrFinding ||
    hasConfirmedWireWrap ||
    hasConfirmedChainOrCord ||
    isPositiveToken(secondaryMedium);

  const hasExplicitLooseNonWearableEvidence =
    /^n\/a$/i.test(jewelryType) &&
    (hasExplicitNoBail || (!bailIncluded && mfComplete)) &&
    (hasExplicitNoChain || (!chainMaterial && mfComplete)) &&
    !hasConfirmedMountedHardware;

  // Positive physical setting/finding/accessory exterior evidence requiring custom.accessory_dimensions_mm:
  // Confirmed physical bail/finding, wire-wrap frame, hardware/setting secondary_medium, or explicit
  // mounted/wear-ready setting_ready (excluding unmounted "ready for setting" cabochon notes).
  // Note: A flexible 18-inch chain/cord alone uses custom.chain_cord_length_in, whereas physical
  // mounted setting/finding/hardware components or standalone accessory products establish exterior
  // accessory/setting dimensions; loose-stone or negative jewelry metadata NEVER proves no stand/pouch/base.
  const hasPositiveMountedSettingReadyFact =
    isPositiveToken(settingReady) &&
    POSITIVE_MOUNTED_SETTING_READY_REGEX.test(settingReady) &&
    !UNMOUNTED_READY_TO_SET_ONLY_REGEX.test(settingReady);

  const hasPositiveAccessoryOrSettingExteriorEvidence = Boolean(
    hasConfirmedBailOrFinding ||
      hasConfirmedWireWrap ||
      isPositiveToken(secondaryMedium) ||
      hasPositiveMountedSettingReadyFact
  );

  // Positive opening / passage / fitting / grip evidence for custom.fitting_opening_mm:
  // Confirmed bail/finding, confirmed wire wrap/loop, or explicit non-negated drilled hole /
  // cord passage / loop / stand-grip evidence in existing component fields.
  // Explicit NoBail alone NEVER excludes a drilled hole, cord passage, or stand grip.
  const openingContextFields = [bailIncluded, findingType, settingReady, productFormat];
  const hasExplicitPositivePassageOrGripFact = openingContextFields.some(
    (v) =>
      Boolean(v) &&
      POSITIVE_OPENING_OR_PASSAGE_PHRASE_REGEX.test(v) &&
      !NEGATED_DRILLED_OR_OPENING_PHRASE_REGEX.test(v)
  );
  const hasExplicitUndrilledFact = [settingReady, productFormat].some(
    (v) => Boolean(v) && NEGATED_DRILLED_OR_OPENING_PHRASE_REGEX.test(v)
  );
  const hasContradictoryOpeningEvidence = Boolean(
    hasExplicitUndrilledFact &&
      (hasConfirmedBailOrFinding ||
        hasConfirmedWireWrap ||
        hasExplicitPositivePassageOrGripFact ||
        isPositiveToken(fittingOpeningMm))
  );

  const hasPositiveOpeningOrFittingEvidence = Boolean(
    !hasContradictoryOpeningEvidence &&
      (hasConfirmedBailOrFinding ||
        hasConfirmedWireWrap ||
        hasExplicitPositivePassageOrGripFact)
  );
  const hasExplicitNoOpeningOrFittingEvidence = Boolean(
    !hasContradictoryOpeningEvidence &&
      hasExplicitUndrilledFact &&
      !hasConfirmedBailOrFinding &&
      !hasConfirmedWireWrap &&
      !hasConfirmedChainOrCord &&
      !isPositiveToken(secondaryMedium) &&
      (hasExplicitNoBail || (!bailIncluded && mfComplete))
  );

  return Object.freeze({
    hasConfirmedChainOrCord,
    hasExplicitNoChain,
    hasConfirmedBailOrFinding,
    hasExplicitNoBail,
    hasConfirmedWireWrap,
    hasExplicitNoWire,
    hasContradictoryWireEvidence,
    hasConfirmedMountedHardware,
    hasExplicitLooseNonWearableEvidence,
    hasPositiveAccessoryOrSettingExteriorEvidence,
    hasPositiveOpeningOrFittingEvidence,
    hasExplicitNoOpeningOrFittingEvidence,
    hasContradictoryOpeningEvidence,
    jewelryTypeValue: jewelryType,
    settingReadyValue: settingReady
  });
}

function evaluateLiveDefinitionAndConstraints(factContract, normSnap) {
  const destKey = factContract.destinationKey;
  if (factContract.namespace === "native") {
    return Object.freeze({
      definitionScope: "native_field",
      defsReadComplete: true,
      hasLiveDefinition: true,
      liveDefType: "native",
      hasConstraints: false,
      constraintStatus: "not_applicable",
      isCategoryEligible: true,
      restrictedMetaobjectDefinitionId: null,
      constraintError: null,
      reason: "Native Shopify field."
    });
  }

  if (factContract.owner === "PRODUCTVARIANT") {
    if (!normSnap.liveVariantDefinitions || !normSnap.variantDefsReadComplete) {
      return Object.freeze({
        definitionScope: "PRODUCTVARIANT",
        defsReadComplete: false,
        hasLiveDefinition: null,
        liveDefType: null,
        hasConstraints: null,
        constraintStatus: "unknown_defs_unread",
        isCategoryEligible: null,
        restrictedMetaobjectDefinitionId: null,
        constraintError: normSnap.variantConstraintErrorsByDestination?.[destKey] || null,
        reason: "Live PRODUCTVARIANT metafieldDefinitions not loaded in this snapshot."
      });
    }
    const vDef = normSnap.liveVariantDefinitions[destKey] || null;
    const vConstraintErr =
      normSnap.variantConstraintErrorsByDestination?.[destKey] ||
      vDef?.constraints?.error ||
      null;
    const hasVConstraints = Boolean(
      vDef?.constraints &&
        (vDef.constraints.hasConstraints ||
          vDef.constraints.key ||
          (Array.isArray(vDef.constraints.values) && vDef.constraints.values.length > 0))
    );
    return Object.freeze({
      definitionScope: "PRODUCTVARIANT",
      defsReadComplete: true,
      hasLiveDefinition: Boolean(vDef),
      liveDefType: vDef?.type || null,
      hasConstraints: hasVConstraints,
      constraintStatus: vConstraintErr
        ? "constraint_error"
        : !vDef
          ? "no_live_definition"
          : hasVConstraints
            ? "variant_subtype_constrained"
            : "unconstrained_eligible",
      isCategoryEligible: vDef ? !hasVConstraints && !vConstraintErr : null,
      restrictedMetaobjectDefinitionId: vDef?.restrictedMetaobjectDefinitionId || null,
      constraintError: vConstraintErr,
      reason: vConstraintErr
        ? vConstraintErr
        : vDef
          ? `Live PRODUCTVARIANT definition (${vDef.type || "unknown type"}).`
          : "No live PRODUCTVARIANT metafield definition present."
    });
  }

  // PRODUCT metafield definition (evaluates BOTH custom.* AND shopify.* constraints!)
  const precomputedCatElig =
    normSnap.categoryEligibilityByDestination?.[destKey] ||
    normSnap.standardizedReferenceResolutions?.categoryEligibility?.[destKey] ||
    null;

  if (!normSnap.liveDefinitions || !normSnap.defsReadComplete) {
    if (precomputedCatElig && typeof precomputedCatElig === "object" && precomputedCatElig.isComplete === true) {
      return Object.freeze({
        definitionScope: "PRODUCT",
        defsReadComplete: true,
        hasLiveDefinition: precomputedCatElig.status !== "missing_definition",
        liveDefType: factContract.namespace === "shopify" ? "list.metaobject_reference" : null,
        hasConstraints: precomputedCatElig.status !== "unconstrained_eligible",
        constraintStatus: precomputedCatElig.status || "unknown",
        isCategoryEligible: precomputedCatElig.isEligible === true,
        restrictedMetaobjectDefinitionId:
          normSnap.standardizedReferenceResolutions?.resolutions?.[destKey]?.restrictedMetaobjectDefinition?.id ||
          null,
        constraintError: null,
        reason: precomputedCatElig.reason || ""
      });
    }
    return Object.freeze({
      definitionScope: "PRODUCT",
      defsReadComplete: false,
      hasLiveDefinition: null,
      liveDefType: null,
      hasConstraints: null,
      constraintStatus: "unknown_defs_unread",
      isCategoryEligible: null,
      restrictedMetaobjectDefinitionId: null,
      constraintError: null,
      reason: "Live PRODUCT metafieldDefinitions and constraints not loaded in this snapshot."
    });
  }

  const pDef = normSnap.liveDefinitions[destKey] || null;
  const pConstraintErr =
    normSnap.constraintErrorsByDestination?.[destKey] ||
    pDef?.constraints?.error ||
    null;

  if (!pDef) {
    return Object.freeze({
      definitionScope: "PRODUCT",
      defsReadComplete: true,
      hasLiveDefinition: false,
      liveDefType: null,
      hasConstraints: false,
      constraintStatus: "missing_definition",
      isCategoryEligible: factContract.namespace === "shopify" ? false : null,
      restrictedMetaobjectDefinitionId: null,
      constraintError: null,
      reason: `No live PRODUCT metafieldDefinition on store for ${destKey}.`
    });
  }

  const hasConstraints = Boolean(
    pDef.constraints &&
      (pDef.constraints.hasConstraints ||
        pDef.constraints.key ||
        (Array.isArray(pDef.constraints.values) && pDef.constraints.values.length > 0))
  );

  if (precomputedCatElig && typeof precomputedCatElig === "object") {
    return Object.freeze({
      definitionScope: "PRODUCT",
      defsReadComplete: true,
      hasLiveDefinition: true,
      liveDefType: pDef.type || null,
      hasConstraints,
      constraintStatus: precomputedCatElig.status || (precomputedCatElig.isComplete ? "evaluated" : "incomplete_constraints"),
      isCategoryEligible:
        precomputedCatElig.isComplete === true ? precomputedCatElig.isEligible === true : null,
      restrictedMetaobjectDefinitionId:
        pDef.restrictedMetaobjectDefinitionId || pDef.requiredDefinitionId || null,
      constraintError: pDef.constraints?.error || null,
      reason: precomputedCatElig.reason || ""
    });
  }

  return Object.freeze({
    definitionScope: "PRODUCT",
    defsReadComplete: true,
    hasLiveDefinition: true,
    liveDefType: pDef.type || null,
    hasConstraints,
    constraintStatus: pDef.constraints?.error
      ? "constraint_error"
      : !hasConstraints
        ? "unconstrained_eligible"
        : "constraints_not_evaluated",
    isCategoryEligible: pDef.constraints?.error ? null : !hasConstraints ? true : null,
    restrictedMetaobjectDefinitionId:
      pDef.restrictedMetaobjectDefinitionId || pDef.requiredDefinitionId || null,
    constraintError: pConstraintErr,
    reason: !hasConstraints
      ? `Unconstrained live PRODUCT definition (${pDef.type || "unknown"}).`
      : pConstraintErr || "Live definition carries subtype/category constraints."
  });
}

function mapCanonicalReferenceCandidateForRemedy(
  standardizedDestKey,
  rawSourceText,
  confirmedStoneBaseIdentity = ""
) {
  if (typeof rawSourceText !== "string") return "";
  const collapsed = rawSourceText.replace(/\s+/g, " ").trim();
  if (!collapsed) return "";
  const lower = collapsed.toLowerCase();
  if (/^(none|n\/a|unknown|varies|varies by specimen|variable)$/i.test(collapsed)) {
    return "";
  }

  if (standardizedDestKey === "shopify.crystal-system") {
    if (lower === "trigonal" || /^trigonal\s*\(\s*microcrystalline\s+quartz\s*\)$/i.test(collapsed)) {
      return "Trigonal";
    }
    return collapsed;
  }

  if (standardizedDestKey === "shopify.mineral-class") {
    if (lower === "silicates" || lower === "silicate" || /^silicates?\s*\(\s*quartz\s+group\s*\)$/i.test(collapsed)) {
      return "Silicates";
    }
    return collapsed;
  }

  if (standardizedDestKey === "shopify.rock-composition") {
    if (Object.prototype.hasOwnProperty.call(FLOW_ROCK_COMPOSITION_EXACT_LABELS, lower)) {
      return FLOW_ROCK_COMPOSITION_EXACT_LABELS[lower];
    }
    const cleanIdentity = String(confirmedStoneBaseIdentity || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    if (
      cleanIdentity &&
      Object.prototype.hasOwnProperty.call(FLOW_ROCK_COMPOSITION_EXACT_LABELS, cleanIdentity)
    ) {
      return FLOW_ROCK_COMPOSITION_EXACT_LABELS[cleanIdentity];
    }
    return "";
  }

  if (standardizedDestKey === "shopify.rock-formation") {
    if (
      lower === "sedimentary" ||
      /^sedimentary\s*\/\s*hydrothermal\s+precipitation$/i.test(collapsed)
    ) {
      return "Sedimentary";
    }
    if (lower === "igneous") return "Igneous";
    if (lower === "metamorphic") return "Metamorphic";
    return "";
  }

  return collapsed;
}

function extractVerifiedEntriesForStandardizedDest(normSnap, destKey, expectedRestrictedDefId) {
  if (!expectedRestrictedDefId || !FLOW_EXACT_METAOBJECT_DEF_GID_REGEX.test(expectedRestrictedDefId)) {
    return { ready: false, entries: [] };
  }
  const direct = normSnap.verifiedReferenceEntriesByDestination?.[destKey] || null;
  const fromEnvelope = normSnap.standardizedReferenceResolutions?.resolutions?.[destKey] || null;
  const resEntry = direct || fromEnvelope;
  if (!resEntry || resEntry.isComplete !== true || resEntry.isCategoryEligible === false) {
    return { ready: false, entries: [] };
  }
  const rawList = Array.isArray(resEntry.availableEntries)
    ? resEntry.availableEntries
    : Array.isArray(resEntry.entries)
      ? resEntry.entries
      : [];
  const validEntries = [];
  for (let i = 0; i < rawList.length; i += 1) {
    const item = rawList[i];
    if (!item || typeof item !== "object") continue;
    const gid = typeof (item.id || item.gid) === "string" ? String(item.id || item.gid).trim() : "";
    const defId =
      typeof item.definitionId === "string"
        ? item.definitionId.trim()
        : typeof item.definition?.id === "string"
          ? item.definition.id.trim()
          : "";
    if (!FLOW_EXACT_METAOBJECT_GID_REGEX.test(gid) || defId !== expectedRestrictedDefId) continue;
    const labels = new Set();
    const primaryLabel =
      typeof (item.label ?? item.displayName ?? item.name) === "string"
        ? String(item.label ?? item.displayName ?? item.name).trim()
        : "";
    if (primaryLabel) labels.add(primaryLabel);
    if (Array.isArray(item.matchingLabels)) {
      item.matchingLabels.forEach((l) => {
        if (typeof l === "string" && l.trim() !== "") labels.add(l.trim());
      });
    }
    const taxRef =
      typeof (item.taxonomyRef ?? item.taxonomy_reference) === "string"
        ? String(item.taxonomyRef ?? item.taxonomy_reference).trim()
        : "";
    validEntries.push({
      id: gid,
      label: primaryLabel || gid,
      matchingLabels: Array.from(labels),
      definitionId: defId,
      taxonomyRef: taxRef
    });
  }
  return { ready: true, entries: validEntries };
}

/**
- Pure multi-consumer product data-flow, constraint, description-coverage, and
- inert remedy evaluator for Command Center (Bench V2 and Matrix).
 *
- Guarantees:
- - Zero mutations, zero network calls, zero dynamic evaluation, zero auto-approvals.
- - Preserves saved values and qualifications verbatim (e.g., Red Ribbon SG "2.58-2.91"
-   and formation "Sedimentary"; Dalmatian Mohs "4.5"; AGE vs. retired ERA).
- - Evaluates live constraints on BOTH `custom.*` and `shopify.*`, keeping retained
-   saved references strictly distinct from live category eligibility.
- - Keeps all 8 consumers separate and marks uninspected mappings, embedded sync,
-   theme templates, and external receipt/approval/display strictly as `UNKNOWN`.
 */
export function evaluateProductChannelAndCategoryFlow({
  snapshot,
  channelMappingSnapshots = null,
  customSimulationExpressions = null,
  explicitCohortOverride = null
} = {}) {
  const normSnap = normalizeInputSnapshotShape(snapshot);
  const mappingRegistry = buildEffectiveChannelMappingRegistry(channelMappingSnapshots);

  const savedCustomMaterial = String(normSnap.currentMetafields?.["custom.material"] ?? "").trim();
  const savedStoneFamily = String(normSnap.currentMetafields?.["custom.stone_family"] ?? "").trim();
  const savedFoundObject = String(normSnap.currentMetafields?.["custom.found_object"] ?? "").trim();

  const cohort = classifyProductChannelFlowCohort({
    productTitle: normSnap.productTitle,
    productCategory: normSnap.productCategory,
    productCategoryReadComplete: normSnap.productCategoryReadComplete,
    savedCustomMaterial,
    savedStoneFamily,
    savedFoundObject,
    explicitCohortOverride
  });

  const wearableContext = inspectPhysicalWearableEvidence(normSnap);

  const hasStoneIdentity = Boolean(
    cohort.cohortId === "gemstones_finished_stone_artwork" ||
      (savedCustomMaterial && !isHardwareOnlyMediumString(savedCustomMaterial)) ||
      (savedStoneFamily && !isHardwareOnlyMediumString(savedStoneFamily))
  );

  // Precompute mapping simulations per consumer for all recorded rules
  const simulatedMappingOutputsByConsumer = {};
  for (const consumer of CHANNEL_FLOW_CONSUMERS) {
    const snapRecord = mappingRegistry[consumer.consumerId];
    const ruleOutputs = {};
    if (snapRecord && snapRecord.rules) {
      for (const [channelField, expr] of Object.entries(snapRecord.rules)) {
        ruleOutputs[channelField] = simulateChannelMappingSourceOutput({
          expression: expr,
          normalizedSnapshot: normSnap
        });
      }
    }
    simulatedMappingOutputsByConsumer[consumer.consumerId] = Object.freeze({
      snapshotRecord: snapRecord,
      ruleSimulations: Object.freeze(ruleOutputs)
    });
  }

  // Optional ad-hoc dry-run template simulations (strictly SIMULATED_SOURCE_OUTPUT)
  const customSimulations = {};
  if (
    customSimulationExpressions &&
    typeof customSimulationExpressions === "object" &&
    !Array.isArray(customSimulationExpressions)
  ) {
    for (const [simKey, exprStr] of Object.entries(customSimulationExpressions)) {
      if (typeof exprStr === "string") {
        customSimulations[simKey] = simulateChannelMappingSourceOutput({
          expression: exprStr,
          normalizedSnapshot: normSnap
        });
      }
    }
  }

  const factEvaluations = [];
  const inertRemedyCandidates = [];

  for (const factContract of CHANNEL_FLOW_FACT_CONTRACTS) {
    const destKey = factContract.destinationKey;
    const defEval = evaluateLiveDefinitionAndConstraints(factContract, normSnap);

    // 1. Read raw value and completeness without assuming unread == blank
    let readComplete = false;
    let rawValue = undefined;
    let savedReferenceGids = [];
    let referenceParseError = null;

    if (destKey === "native_title") {
      readComplete = normSnap.nativeTitleReadComplete;
      rawValue = readComplete ? normSnap.productTitle : undefined;
    } else if (destKey === "native_description") {
      readComplete = normSnap.nativeDescReadComplete;
      rawValue = readComplete ? normSnap.descriptionHtml : undefined;
    } else if (destKey === "native_price") {
      readComplete = normSnap.priceReadComplete;
      rawValue = readComplete ? normSnap.price : undefined;
    } else if (destKey === "native_shipping_weight") {
      readComplete = normSnap.shippingWeightReadComplete;
      rawValue =
        readComplete && normSnap.shippingWeightObj
          ? `${normSnap.shippingWeightObj.value} ${normSnap.shippingWeightObj.unit}`
          : undefined;
    } else if (factContract.owner === "PRODUCTVARIANT") {
      const hasVarMap = Boolean(normSnap.currentVariantMetafields);
      const hasProp =
        hasVarMap &&
        Object.prototype.hasOwnProperty.call(normSnap.currentVariantMetafields, destKey) &&
        normSnap.currentVariantMetafields[destKey] !== undefined;
      readComplete = Boolean(hasProp || (normSnap.singleVariantVerified && normSnap.variantMetafieldsReadComplete));
      rawValue = hasProp ? normSnap.currentVariantMetafields[destKey] : undefined;
    } else {
      const hasProdMap = Boolean(normSnap.currentMetafields);
      const hasProp =
        hasProdMap &&
        Object.prototype.hasOwnProperty.call(normSnap.currentMetafields, destKey) &&
        normSnap.currentMetafields[destKey] !== undefined;
      readComplete = Boolean(hasProp || normSnap.metafieldsReadComplete);
      rawValue = hasProp ? normSnap.currentMetafields[destKey] : undefined;

      if (factContract.namespace === "shopify") {
        const refListFromRes =
          normSnap.standardizedReferenceResolutions?.currentReferenceLists?.[destKey] || null;
        if (rawValue !== undefined) {
          const parsedRef = parseSavedMetaobjectGidsStrict(rawValue);
          savedReferenceGids = parsedRef.gids;
          referenceParseError = parsedRef.parseError;
        } else if (refListFromRes && refListFromRes.readComplete === true) {
          readComplete = true;
          const parsedRef = parseSavedMetaobjectGidsStrict(
            refListFromRes.referenceIds ?? refListFromRes.rawValue
          );
          savedReferenceGids = parsedRef.gids;
          referenceParseError = refListFromRes.parseError || parsedRef.parseError;
          if (savedReferenceGids.length > 0) {
            rawValue = JSON.stringify(savedReferenceGids);
          }
        }
      }
    }

    const strVal = rawValue !== undefined && rawValue !== null ? String(rawValue).trim() : "";
    const isNonEmpty = strVal !== "" && strVal !== "[]";
    const qualifications = isNonEmpty
      ? detectValueQualifications(destKey, strVal, normSnap.productTitle)
      : [];

    // 2. Determine Source State (preserving explicit None/N/A, holds, qualifications, retained refs, and unknown applicability)
    let sourceState = CHANNEL_FLOW_SOURCE_STATES.UNREAD_OR_INCOMPLETE;
    let sourceStateNote = "";

    if (!readComplete) {
      sourceState = CHANNEL_FLOW_SOURCE_STATES.UNREAD_OR_INCOMPLETE;
      sourceStateNote =
        factContract.owner === "PRODUCTVARIANT" && !normSnap.singleVariantVerified
          ? `Variant target not verified (${normSnap.variantCount === null ? "variants unread" : `${normSnap.variantCount} variants`}); value is UNKNOWN.`
          : `Baseline read is incomplete for ${destKey}; absence is never assumed.`;
    } else if (factContract.namespace === "shopify" && savedReferenceGids.length > 0) {
      sourceState = CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED;
      sourceStateNote =
        defEval.isCategoryEligible === false
          ? `Retains ${savedReferenceGids.length} saved Metaobject reference(s) on product even though live definition reports category_ineligible.`
          : `${savedReferenceGids.length} saved Metaobject reference(s) present on product.`;
    } else if (factContract.isDocumentedHold) {
      sourceState = isNonEmpty
        ? CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT
        : CHANNEL_FLOW_SOURCE_STATES.DOCUMENTED_HOLD_OR_PARKED;
      sourceStateNote = factContract.holdReason || "Documented contract/manual hold.";
    } else if (factContract.isRetiredEraInspectionOnly) {
      sourceState = isNonEmpty
        ? CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION
        : CHANNEL_FLOW_SOURCE_STATES.DOCUMENTED_HOLD_OR_PARKED;
      sourceStateNote = isNonEmpty
        ? "Stored Geological ERA preserved read-only (kept strictly separate from Geological AGE; app-retired from active writes)."
        : "App-retired Geological ERA slot (blank; Geological AGE lives separately in custom.geological_age).";
    } else if (
      isNonEmpty &&
      ((factContract.allowsExplicitNone && /^none$/i.test(strVal)) ||
        (factContract.allowsExplicitNa && /^n\/a$/i.test(strVal)))
    ) {
      sourceState = CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA;
      sourceStateNote = `Explicit stored domain value "${strVal}" (distinct from blank/missing).`;
    } else if (isNonEmpty) {
      if (qualifications.length > 0) {
        sourceState = CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION;
        sourceStateNote = qualifications.join(" ");
      } else {
        sourceState = CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT;
        sourceStateNote = "Saved non-empty value verified at source.";
      }
    } else {
      // Confirmed empty/absent in Shopify: classify applicability strictly from positive/negative evidence
      const rule = factContract.applicabilityRule;
      if (rule === "core_required") {
        sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
        sourceStateNote = "Core product/offer field is blank.";
      } else if (rule === "all_products") {
        sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
        sourceStateNote = "All-product field is confirmed blank at source.";
      } else if (rule === "all_products_manual_measurement") {
        sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
        sourceStateNote =
          "All-product manual assembled weight measurement is blank (requires operator scale measurement; shipping weight and loose stone weight are never substituted).";
      } else if (rule === "live_category_constraint") {
        if (defEval.isCategoryEligible === false) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote = defEval.reason || "Confirmed ineligible under live category constraints.";
        } else if (defEval.isCategoryEligible === true) {
          const companionSourceVal = factContract.sourceCustomKey
            ? String(normSnap.currentMetafields?.[factContract.sourceCustomKey] ?? "").trim()
            : factContract.sourceVariantKey
              ? String(normSnap.currentVariantMetafields?.[factContract.sourceVariantKey] ?? "").trim()
              : "";
          if (companionSourceVal && !/^(none|n\/a|unknown)$/i.test(companionSourceVal)) {
            sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
            sourceStateNote = `Category-eligible standardized reference is blank while companion source (${factContract.sourceCustomKey || factContract.sourceVariantKey}) has "${companionSourceVal}".`;
          } else {
            sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
            sourceStateNote = "Category-eligible standardized reference is currently unassigned (no confirmed source companion value).";
          }
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.UNREAD_OR_INCOMPLETE;
          sourceStateNote = defEval.reason || "Live category constraint eligibility is not verified.";
        }
      } else if (rule === "stone_bearing") {
        if (cohort.cohortId === "purchased_hardware_accessory_exception") {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote = "Not applicable to standalone non-stone hardware accessory.";
        } else if (hasStoneIdentity) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote = "Blank on a confirmed stone-bearing product.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote = "Stone identity not established; applicability unknown.";
        }
      } else if (rule === "conditional_confirmed_chain_present") {
        if (wearableContext.hasConfirmedChainOrCord) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote = "Chain/cord hardware is confirmed present on this product, but chain_cord_length_in is blank.";
        } else if (wearableContext.hasExplicitNoChain || wearableContext.hasExplicitLooseNonWearableEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote = "Confirmed no chain/cord on this product (explicit None or loose stone).";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote = "Blank; whether a chain/cord is included is unconfirmed.";
        }
      } else if (
        rule === "conditional_bail_or_pendant" ||
        rule === "conditional_bail_or_finding"
      ) {
        if (wearableContext.hasConfirmedBailOrFinding) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote =
            "Bail/finding hardware is evidenced on this product, but this companion hardware field is blank.";
        } else if (wearableContext.hasExplicitNoBail || wearableContext.hasExplicitLooseNonWearableEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote = "Explicitly no bail/finding on this product.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote = "Blank; wearable bail/finding applicability is unconfirmed (not assumed intentional blank).";
        }
      } else if (rule === "conditional_bail_opening_manual_measurement") {
        if (wearableContext.hasContradictoryOpeningEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote =
            "Blank; conflicting component/drilling facts leave fitting/opening measurement applicability unresolved.";
        } else if (wearableContext.hasPositiveOpeningOrFittingEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote =
            "Bail, loop, passage, fitting, or grip evidence is confirmed on this product while manual fitting_opening_mm measurement is blank.";
        } else if (wearableContext.hasExplicitNoOpeningOrFittingEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote =
            "Confirmed undrilled/unmounted with no applicable bail, loop, passage, fitting, or grip.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote =
            "Blank; whether a bail loop, drilled hole, cord passage, or stand grip measurement applies is unconfirmed (absence of a bail alone does not exclude other openings/fittings).";
        }
      } else if (rule === "conditional_accessory_manual_measurement") {
        if (
          wearableContext.hasPositiveAccessoryOrSettingExteriorEvidence ||
          cohort.cohortId === "purchased_hardware_accessory_exception"
        ) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote =
            "Included setting/finding/accessory exterior is positively evidenced on this product while manual accessory_dimensions_mm measurement is blank.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote =
            "Blank; included accessory or setting-exterior applicability is unconfirmed (loose-stone or negative-jewelry metadata does not exclude a stand, pouch, base, or companion accessory).";
        }
      } else if (rule === "conditional_wire_wrap") {
        if (wearableContext.hasContradictoryWireEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote =
            "Blank; contradictory component wire signals leave wire_material applicability unresolved.";
        } else if (wearableContext.hasPositiveWireWrapEvidence || wearableContext.hasConfirmedWireWrap) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote =
            "Wire-wrapped construction is positively evidenced on this product while wire_material is blank.";
        } else if (wearableContext.hasExplicitNoWire) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote = "Explicit negative wire fact confirms wire_material is not applicable.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote =
            "Blank; wire-wrap applicability is unconfirmed (a pinch bail, glue-on mount, or loose-stone classification alone does not exclude supplemental wire).";
        }
      } else if (rule === "conditional_chain_or_cord") {
        if (wearableContext.hasConfirmedChainOrCord) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote = "Sibling chain/cord attribute is populated while this field is blank.";
        } else if (wearableContext.hasExplicitLooseNonWearableEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote = "Loose non-wearable piece.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote = "Blank; chain/cord presence unconfirmed.";
        }
      } else if (rule === "manual_stone_measurement") {
        if (hasStoneIdentity) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote = "Manual caliper/scale stone measurement is blank (requires operator measurement; never AI-guessed).";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote = "Manual measurement blank.";
        }
      } else if (rule === "variant_channel_demographic") {
        const hasCompleteSingleVariantRead = Boolean(
          factContract.owner === "PRODUCTVARIANT" &&
            normSnap.variantsReadComplete === true &&
            normSnap.singleVariantVerified === true &&
            normSnap.currentVariantMetafields &&
            normSnap.variantMetafieldsReadComplete === true
        );
        if (!hasCompleteSingleVariantRead) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.UNREAD_OR_INCOMPLETE;
          sourceStateNote =
            "Complete single-variant identity and variant metafield baseline read are required before classifying variant channel demographic presence.";
        } else if (defEval.defsReadComplete === true && defEval.isCategoryEligible === false) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote =
            defEval.reason || "Live PRODUCTVARIANT definition constraint marks this variant demographic field ineligible.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote =
            "Single-variant channel demographic field is confirmed blank on verified primary variant.";
        }
      } else {
        sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
        sourceStateNote = "Currently blank; applicability or specimen-specific value not established from blank alone.";
      }
    }

    // 3. Description & Title textual coverage check (when applicable)
    const textCoverage = factContract.checkInDescriptionHtml
      ? inspectFactInDescriptionAndTitle({
          rawFactValue: isNonEmpty ? strVal : "",
          destinationKey: destKey,
          unitKind: factContract.unitKind || null,
          decodedDescriptionText: normSnap.decodedDescriptionText,
          productTitle: normSnap.productTitle,
          descriptionReadComplete: normSnap.nativeDescReadComplete,
          titleReadComplete: normSnap.nativeTitleReadComplete
        })
      : null;

    // 4. Per-Consumer Epistemic Status Evaluation (All 8 Consumers Separate; Never Infer SENT/RECEIVED/APPROVED/DISPLAYED)
    const byConsumer = {};
    for (const consumer of CHANNEL_FLOW_CONSUMERS) {
      const cid = consumer.consumerId;
      const snapRec = mappingRegistry[cid];

      if (!readComplete) {
        byConsumer[cid] = Object.freeze({
          epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
          mappingState: "source_unread",
          downstreamReceiptState: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
          detail: "Source value is unread/incomplete in current Shopify snapshot."
        });
        continue;
      }

      if (cid === "meta_facebook_instagram" && snapRec.mappingStatus !== "unknown_not_inspected") {
        if (destKey === "native_title" && snapRec.rules.title === "product.title") {
          byConsumer[cid] = Object.freeze({
            epistemicStage: isNonEmpty
              ? CHANNEL_FLOW_EPISTEMIC_STAGES.PRESENT_IN_MAPPED_SOURCE
              : CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
            mappingState: "mapped_direct_in_bounded_snapshot",
            downstreamReceiptState: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
            detail: isNonEmpty
              ? "Present in product.title (mapped to Meta 'title' in bounded historical 8-field snapshot; per-product overrides and external receipt/approval/display remain UNKNOWN)."
              : "product.title is blank."
          });
          continue;
        }
        if (destKey === "native_description" && snapRec.rules.description === "product.description") {
          byConsumer[cid] = Object.freeze({
            epistemicStage: isNonEmpty
              ? CHANNEL_FLOW_EPISTEMIC_STAGES.PRESENT_IN_MAPPED_SOURCE
              : CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
            mappingState: "mapped_direct_in_bounded_snapshot",
            downstreamReceiptState: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
            detail: isNonEmpty
              ? "Present in product.descriptionHtml (mapped to Meta 'description' in bounded historical 8-field snapshot; per-product overrides and Meta receipt/display remain UNKNOWN)."
              : "product.descriptionHtml is blank."
          });
          continue;
        }
        if (textCoverage?.status === "TEXT_MATCH_OBSERVED" && snapRec.rules.description === "product.description") {
          byConsumer[cid] = Object.freeze({
            epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.PRESENT_IN_MAPPED_SOURCE,
            mappingState: "observed_in_mapped_prose_source_embedded_sync_unknown",
            downstreamReceiptState: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
            detail: `Text match observed inside mapped ${textCoverage.matchedInDescription ? "product.descriptionHtml" : "product.title"} (bounded historical snapshot); structured Meta attribute mapping & external receipt remain UNKNOWN.`
          });
          continue;
        }
        byConsumer[cid] = Object.freeze({
          epistemicStage: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
          mappingState: "not_in_8_core_editor_rules_embedded_sync_unknown",
          downstreamReceiptState: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
          detail: isNonEmpty
            ? "Saved in Shopify, not one of the 8 core native mapping editor rows (and no direct literal match in descriptionHtml); embedded Meta attribute sync, per-product overrides, and external receipt are UNKNOWN."
            : "Not populated at source; Meta embedded attribute sync and overrides are UNKNOWN."
        });
        continue;
      }

      // All other consumers (Google & YouTube, Shopify Catalog, Shop App, Storefront Filters, Public Web HTML/JSON-LD, POS, Inbox)
      // where mapping/template/filter configuration has not been explicitly recorded in `channelMappingSnapshots`:
      const matchedCustomRuleEntry =
        snapRec.mappingStatus !== "unknown_not_inspected"
          ? Object.entries(snapRec.rules || {}).find(([, expr]) =>
              expr.includes(destKey) ||
              (destKey === "native_title" && expr.includes("product.title")) ||
              (destKey === "native_description" && expr.includes("product.description")) ||
              (destKey === "native_price" && expr.includes("variant.price"))
            )
          : null;

      if (matchedCustomRuleEntry) {
        const [mappedField, mappedExpr] = matchedCustomRuleEntry;
        // Reuse this invocation's exact rule simulation, including valid UNKNOWN results.
        const ruleSimulations = simulatedMappingOutputsByConsumer[cid]?.ruleSimulations;
        const precomputedSim =
          ruleSimulations && Object.prototype.hasOwnProperty.call(ruleSimulations, mappedField)
            ? ruleSimulations[mappedField]
            : null;
        const canReusePrecomputedSim = Boolean(
          precomputedSim &&
            typeof precomputedSim === "object" &&
            typeof precomputedSim.status === "string" &&
            (precomputedSim.epistemicStage === CHANNEL_FLOW_EPISTEMIC_STAGES.SIMULATED_SOURCE_OUTPUT ||
              precomputedSim.epistemicStage === CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN)
        );
        const sim = canReusePrecomputedSim
          ? precomputedSim
          : simulateChannelMappingSourceOutput({
              expression: mappedExpr,
              normalizedSnapshot: normSnap
            });
        byConsumer[cid] = Object.freeze({
          epistemicStage:
            sim.epistemicStage === CHANNEL_FLOW_EPISTEMIC_STAGES.SIMULATED_SOURCE_OUTPUT && isNonEmpty
              ? CHANNEL_FLOW_EPISTEMIC_STAGES.PRESENT_IN_MAPPED_SOURCE
              : CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
          mappingState: `inspected_rule_${mappedField}`,
          downstreamReceiptState: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
          detail: `Referenced by inspected ${snapRec.label} rule "${mappedField} -> ${mappedExpr}" (${sim.status}); SENT/RECEIVED/APPROVED/DISPLAYED remain UNKNOWN.`
        });
      } else {
        byConsumer[cid] = Object.freeze({
          epistemicStage: isNonEmpty
            ? CHANNEL_FLOW_EPISTEMIC_STAGES.SAVED_AT_SOURCE
            : CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
          mappingState: snapRec.mappingStatus,
          downstreamReceiptState: CHANNEL_FLOW_EPISTEMIC_STAGES.UNKNOWN,
          detail: `${consumer.evidenceBoundaryNote}`
        });
      }
    }

    // 5. Inert Verified Reference Remedy Candidate Check (ZERO auto-writes, ZERO fuzzy matches, ZERO unprompted defaults)
    if (
      factContract.namespace === "shopify" &&
      !factContract.isRetiredEraInspectionOnly &&
      defEval.defsReadComplete === true &&
      defEval.isCategoryEligible === true &&
      defEval.restrictedMetaobjectDefinitionId &&
      referenceParseError === null
    ) {
      const rawSourceCompanion = factContract.sourceCustomKey
        ? String(normSnap.currentMetafields?.[factContract.sourceCustomKey] ?? "").trim()
        : factContract.sourceVariantKey
          ? String(normSnap.currentVariantMetafields?.[factContract.sourceVariantKey] ?? "").trim()
          : "";

      if (rawSourceCompanion && !/^(none|n\/a|unknown)$/i.test(rawSourceCompanion)) {
        const confirmedBaseRockIdentity = savedStoneFamily || savedCustomMaterial;
        const canonicalTargetLabel = mapCanonicalReferenceCandidateForRemedy(
          destKey,
          rawSourceCompanion,
          confirmedBaseRockIdentity
        );

        if (canonicalTargetLabel) {
          const verifiedPool = extractVerifiedEntriesForStandardizedDest(
            normSnap,
            destKey,
            defEval.restrictedMetaobjectDefinitionId
          );

          if (verifiedPool.ready && verifiedPool.entries.length > 0) {
            const normTargetLower = canonicalTargetLabel.replace(/\s+/g, " ").trim().toLowerCase();
            const exactMatches = verifiedPool.entries.filter((entry) =>
              entry.matchingLabels.some(
                (lbl) => lbl.replace(/\s+/g, " ").trim().toLowerCase() === normTargetLower
              )
            );

            let selectedVerifiedEntry = null;
            if (exactMatches.length === 1) {
              selectedVerifiedEntry = exactMatches[0];
            } else if (exactMatches.length > 1) {
              const firstTax = exactMatches[0].taxonomyRef;
              const allEquivalent =
                Boolean(firstTax) &&
                exactMatches.every(
                  (e) =>
                    e.definitionId === defEval.restrictedMetaobjectDefinitionId &&
                    e.taxonomyRef === firstTax
                );
              if (allEquivalent) {
                const alreadyAssigned = exactMatches.find((e) => savedReferenceGids.includes(e.id));
                selectedVerifiedEntry =
                  alreadyAssigned ||
                  [...exactMatches].sort((a, b) => {
                    const mA = a.id.match(FLOW_EXACT_METAOBJECT_GID_REGEX);
                    const mB = b.id.match(FLOW_EXACT_METAOBJECT_GID_REGEX);
                    return BigInt(mA[1]) < BigInt(mB[1]) ? -1 : 1;
                  })[0];
              }
            }

            if (selectedVerifiedEntry && !savedReferenceGids.includes(selectedVerifiedEntry.id)) {
              const mergedGids = [...savedReferenceGids, selectedVerifiedEntry.id];
              inertRemedyCandidates.push(
                Object.freeze({
                  kind: "inert_verified_reference_candidate",
                  autoWrite: false,
                  autoApprove: false,
                  requiresBenchExactApproval: true,
                  productId: normSnap.productId,
                  destinationKey: destKey,
                  restrictedMetaobjectDefinitionId: defEval.restrictedMetaobjectDefinitionId,
                  sourceCompanionKey: factContract.sourceCustomKey || factContract.sourceVariantKey,
                  sourceCompanionValue: rawSourceCompanion,
                  matchedCanonicalLabel: selectedVerifiedEntry.label,
                  matchedMetaobjectGid: selectedVerifiedEntry.id,
                  existingSavedGidsPreserved: Object.freeze([...savedReferenceGids]),
                  proposedSerializedGidList: JSON.stringify(mergedGids),
                  rationale: `Exact verified Metaobject match "${selectedVerifiedEntry.label}" (${selectedVerifiedEntry.id}) for category-eligible ${destKey} from saved ${factContract.sourceCustomKey || factContract.sourceVariantKey} ("${rawSourceCompanion}"), preserving ${savedReferenceGids.length} existing reference(s).`
                })
              );
            }
          }
        }
      }
    }

    factEvaluations.push(
      Object.freeze({
        destinationKey: destKey,
        label: factContract.label,
        owner: factContract.owner,
        namespace: factContract.namespace,
        groupId: factContract.groupId,
        temporalMeaning: factContract.temporalMeaning || null,
        readComplete,
        rawValue: rawValue !== undefined ? rawValue : null,
        savedReferenceGids: Object.freeze([...savedReferenceGids]),
        referenceParseError,
        qualifications: Object.freeze([...qualifications]),
        sourceState,
        sourceStateNote,
        definitionEvaluation: defEval,
        textCoverage,
        byConsumer: Object.freeze(byConsumer)
      })
    );
  }

  const counts = {
    totalFactsInspected: factEvaluations.length,
    savedOrQualifiedCount: factEvaluations.filter(
      (f) =>
        f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_VALUE_PRESENT ||
        f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_WITH_QUALIFICATION ||
        f.sourceState === CHANNEL_FLOW_SOURCE_STATES.SAVED_REFERENCES_RETAINED ||
        f.sourceState === CHANNEL_FLOW_SOURCE_STATES.EXPLICIT_NONE_OR_NA
    ).length,
    unreadOrIncompleteCount: factEvaluations.filter(
      (f) => f.sourceState === CHANNEL_FLOW_SOURCE_STATES.UNREAD_OR_INCOMPLETE
    ).length,
    documentedHoldCount: factEvaluations.filter(
      (f) => f.sourceState === CHANNEL_FLOW_SOURCE_STATES.DOCUMENTED_HOLD_OR_PARKED
    ).length,
    absentUnknownApplicabilityCount: factEvaluations.filter(
      (f) => f.sourceState === CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY
    ).length,
    absentConfirmedInapplicableCount: factEvaluations.filter(
      (f) => f.sourceState === CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED
    ).length,
    genuinelyMissingApplicableCount: factEvaluations.filter(
      (f) => f.sourceState === CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE
    ).length,
    inertRemedyCandidateCount: inertRemedyCandidates.length
  };

  return Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    productId: normSnap.productId,
    productTitle: normSnap.productTitle,
    productCategory: normSnap.productCategory,
    productCategoryReadComplete: normSnap.productCategoryReadComplete,
    completenessFlags: Object.freeze({
      nativeTitleReadComplete: normSnap.nativeTitleReadComplete,
      nativeDescReadComplete: normSnap.nativeDescReadComplete,
      vendorReadComplete: normSnap.vendorReadComplete,
      handleReadComplete: normSnap.handleReadComplete,
      statusReadComplete: normSnap.statusReadComplete,
      variantsReadComplete: normSnap.variantsReadComplete,
      singleVariantVerified: normSnap.singleVariantVerified,
      priceReadComplete: normSnap.priceReadComplete,
      skuReadComplete: normSnap.skuReadComplete,
      barcodeReadComplete: normSnap.barcodeReadComplete,
      mediaReadComplete: normSnap.mediaReadComplete,
      metafieldsReadComplete: normSnap.metafieldsReadComplete,
      variantMetafieldsReadComplete: normSnap.variantMetafieldsReadComplete,
      defsReadComplete: normSnap.defsReadComplete,
      variantDefsReadComplete: normSnap.variantDefsReadComplete
    }),
    cohort,
    wearableContext,
    consumers: CHANNEL_FLOW_CONSUMERS,
    mappingSnapshotsByConsumer: mappingRegistry,
    simulatedMappingOutputsByConsumer: Object.freeze(simulatedMappingOutputsByConsumer),
    customSimulations: Object.freeze(customSimulations),
    factGroups: CHANNEL_FLOW_FACT_GROUPS,
    factEvaluations: Object.freeze(factEvaluations),
    inertRemedyCandidates: Object.freeze(inertRemedyCandidates),
    summaryCounts: Object.freeze(counts)
  });
}