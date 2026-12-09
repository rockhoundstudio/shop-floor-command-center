// ==========================================================================
// ROCKHOUND STUDIO — CHANNEL FLOW INPUT NORMALIZATION & EVIDENCE HELPERS
// File: app/utils/meta-injector.channel-flow-evidence.jsx
// Pure browser-safe evidence module: zero server imports, zero network/storage
// side effects, zero dynamic code evaluation, zero writes, zero auto-approvals.
// ==========================================================================

import {
  EXCLUDED_TITLES,
  FLOW_HARDWARE_ONLY_TOKEN_REGEX
} from "./meta-injector.channel-flow-contract.jsx";

export function isHardwareOnlyMediumString(rawVal) {
  if (rawVal === undefined || rawVal === null) return false;
  const trimmed = String(rawVal).trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower === "stone" || lower === "metal" || lower === "none" || lower === "n/a" || lower === "unknown") {
    return true;
  }
  return FLOW_HARDWARE_ONLY_TOKEN_REGEX.test(trimmed);
}

// Safe HTML entity decoder & tag-to-space converter (zero DOM, zero eval).
const HTML_NAMED_ENTITIES = Object.freeze({
  nbsp: " ",
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  mdash: "—",
  ndash: "–",
  minus: "-",
  deg: "°",
  frac12: "1/2",
  frac14: "1/4",
  frac34: "3/4",
  times: "×"
});

export function decodeHtmlAndStripTagsForInspection(rawHtml) {
  if (typeof rawHtml !== "string" || !rawHtml) return "";
  const withoutTags = rawHtml
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<\/?(?:p|div|br|li|ul|ol|tr|td|th|h[1-6]|section|article|blockquote|hr)\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const decoded = withoutTags.replace(
    /&(?:#(\d{1,7})|#x([0-9a-fA-F]{1,6})|([a-zA-Z0-9]+));/g,
    (fullMatch, decDigits, hexDigits, named) => {
      if (decDigits) {
        const code = Number.parseInt(decDigits, 10);
        if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
          try {
            return String.fromCodePoint(code);
          } catch {
            return fullMatch;
          }
        }
        return fullMatch;
      }
      if (hexDigits) {
        const code = Number.parseInt(hexDigits, 16);
        if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
          try {
            return String.fromCodePoint(code);
          } catch {
            return fullMatch;
          }
        }
        return fullMatch;
      }
      if (named) {
        const key = named.toLowerCase();
        if (Object.prototype.hasOwnProperty.call(HTML_NAMED_ENTITIES, key)) {
          return HTML_NAMED_ENTITIES[key];
        }
      }
      return fullMatch;
    }
  );

  return decoded.replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
}

function escapeRegExpChars(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildRangeAndUnitAwareSearchPatterns(rawFactValue, unitKind = null) {
  if (typeof rawFactValue !== "string") return [];
  const trimmed = rawFactValue.trim();
  if (!trimmed || trimmed.length < 1) return [];

  const patterns = [];

  // 1. Exact phrase with dash/whitespace normalization
  const normalizedBase = trimmed.replace(/\s+/g, " ");
  if (normalizedBase.length >= 2) {
    const flexDashPattern = escapeRegExpChars(normalizedBase)
      .replace(/\\-|—|–/g, "\\s*(?:[-–—]|to)\\s*")
      .replace(/\\ /g, "\\s+");
    const boundaryLeft = /^[A-Za-z0-9]/.test(normalizedBase) ? "(?<![A-Za-z0-9.])" : "";
    const boundaryRight = /[A-Za-z0-9]$/.test(normalizedBase) ? "(?![A-Za-z0-9.])" : "";
    try {
      patterns.push(new RegExp(`${boundaryLeft}${flexDashPattern}${boundaryRight}`, "i"));
    } catch {
      // Ignore malformed pattern
    }
  }

  // 2. Numeric range pattern (e.g. "6.5-7", "2.58 - 2.91")
  const rangeMatch = normalizedBase.match(/^(\d+(?:\.\d+)?)\s*(?:[-–—]|to)\s*(\d+(?:\.\d+)?)$/i);
  if (rangeMatch) {
    const low = escapeRegExpChars(rangeMatch[1]);
    const high = escapeRegExpChars(rangeMatch[2]);
    const halfLow =
      rangeMatch[1].endsWith(".5")
        ? `(?:${low}|${escapeRegExpChars(rangeMatch[1].slice(0, -2))}(?:\\s*1/2|½))`
        : low;
    try {
      patterns.push(
        new RegExp(`(?<![0-9.])${halfLow}\\s*(?:[-–—]|to)\\s*${high}(?![0-9.])`, "i")
      );
    } catch {
      // Ignore
    }
  }

  // 3. Single number with required context/unit guard (e.g. "7", "4.5", "18", "2.65")
  const singleNumMatch = normalizedBase.match(/^(\d+(?:\.\d+)?)$/);
  if (singleNumMatch) {
    const numEsc = escapeRegExpChars(singleNumMatch[1]);
    try {
      if (unitKind === "inches") {
        patterns.push(
          new RegExp(`(?<![0-9.])${numEsc}\\s*(?:[-–—]?\\s*)?(?:in\\b|inch(?:es)?\\b|"|″)`, "i")
        );
      } else if (unitKind === "grams") {
        patterns.push(
          new RegExp(`(?<![0-9.])${numEsc}\\s*(?:g\\b|grams?\\b)`, "i")
        );
      } else if (unitKind === "mohs") {
        patterns.push(
          new RegExp(
            `(?:mohs(?:\\s+hardness)?[^.\\n;:]{0,24}(?<![0-9.])${numEsc}(?![0-9.])|(?<![0-9.])${numEsc}(?![0-9.])\\s*(?:on\\s+(?:the\\s+)?mohs|mohs))`,
            "i"
          )
        );
      } else if (normalizedBase.includes(".")) {
        patterns.push(new RegExp(`(?<![0-9.])${numEsc}(?![0-9.])`, "i"));
      }
    } catch {
      // Ignore
    }
  }

  // 4. Parenthetical-stripped core stem (e.g. "Trigonal (Microcrystalline Quartz)" -> "Trigonal")
  const parenStem = normalizedBase.replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+/g, " ").trim();
  if (parenStem && parenStem !== normalizedBase && parenStem.length >= 4) {
    try {
      patterns.push(
        new RegExp(`(?<![A-Za-z0-9])${escapeRegExpChars(parenStem).replace(/\\ /g, "\\s+")}(?![A-Za-z0-9])`, "i")
      );
    } catch {
      // Ignore
    }
  }

  return patterns;
}

const CLAUSE_NEGATION_PREFIX_REGEX =
  /(?:^|[.,;:()\n—–-])[^.,;:()\n—–-]{0,36}\b(?:no|not|without|non|never|excludes?|excluding|lacks?|lacking|free\s+of)\s+$/i;

/**
- Inspects decoded `descriptionHtml` and `productTitle` for supported textual evidence
- of a saved fact value, respecting HTML entities, numeric ranges, units, qualifiers,
- and local clause negation.
- A non-match is NEVER reported as proof that the fact is absent from paraphrased prose or feeds.
 */
export function inspectFactInDescriptionAndTitle({
  rawFactValue,
  destinationKey,
  unitKind = null,
  decodedDescriptionText = "",
  productTitle = "",
  descriptionReadComplete = false,
  titleReadComplete = false
}) {
  if (!descriptionReadComplete && !titleReadComplete) {
    return Object.freeze({
      status: "UNKNOWN_TEXT_UNREAD",
      matchedInTitle: false,
      matchedInDescription: false,
      snippet: null,
      note: "Native title/description baseline is incomplete or unread."
    });
  }

  if (typeof rawFactValue !== "string" || rawFactValue.trim() === "") {
    return Object.freeze({
      status: "NOT_APPLICABLE_NO_SOURCE_VALUE",
      matchedInTitle: false,
      matchedInDescription: false,
      snippet: null,
      note: null
    });
  }

  const cleanVal = rawFactValue.trim();
  if (/^(true|false|yes|no|1|0)$/i.test(cleanVal)) {
    return Object.freeze({
      status: "SKIPPED_BOOLEAN_POLARITY_TOKEN",
      matchedInTitle: false,
      matchedInDescription: false,
      snippet: null,
      note: `Boolean/polarity token "${cleanVal}" on ${destinationKey} is not literal-matched against prose.`
    });
  }

  const patterns = buildRangeAndUnitAwareSearchPatterns(cleanVal, unitKind);
  if (patterns.length === 0) {
    return Object.freeze({
      status: "NO_DIRECT_TEXT_MATCH_OBSERVED",
      matchedInTitle: false,
      matchedInDescription: false,
      snippet: null,
      note: "No direct literal/range match observed; paraphrased prose or structured feed fields may still carry this concept."
    });
  }

  let matchedInTitle = false;
  let matchedInDescription = false;
  let negatedOnly = false;
  let snippet = null;

  if (titleReadComplete && typeof productTitle === "string" && productTitle.trim() !== "") {
    for (let i = 0; i < patterns.length; i += 1) {
      const m = patterns[i].exec(productTitle);
      if (m) {
        const prefix = productTitle.slice(Math.max(0, m.index - 45), m.index);
        if (CLAUSE_NEGATION_PREFIX_REGEX.test(prefix)) {
          negatedOnly = true;
        } else {
          matchedInTitle = true;
          snippet = productTitle.trim();
          break;
        }
      }
    }
  }

  if (
    descriptionReadComplete &&
    typeof decodedDescriptionText === "string" &&
    decodedDescriptionText.trim() !== ""
  ) {
    for (let i = 0; i < patterns.length; i += 1) {
      const m = patterns[i].exec(decodedDescriptionText);
      if (m) {
        const prefix = decodedDescriptionText.slice(Math.max(0, m.index - 45), m.index);
        const contextStart = Math.max(0, m.index - 32);
        const contextEnd = Math.min(
          decodedDescriptionText.length,
          m.index + m[0].length + 48
        );
        const excerpt = decodedDescriptionText
          .slice(contextStart, contextEnd)
          .replace(/\s+/g, " ")
          .trim();

        if (CLAUSE_NEGATION_PREFIX_REGEX.test(prefix)) {
          if (!matchedInDescription) {
            negatedOnly = true;
            if (!snippet) snippet = excerpt;
          }
        } else {
          matchedInDescription = true;
          snippet = excerpt;
          break;
        }
      }
    }
  }

  if (matchedInDescription || matchedInTitle) {
    return Object.freeze({
      status: "TEXT_MATCH_OBSERVED",
      matchedInTitle,
      matchedInDescription,
      snippet,
      note:
        matchedInTitle && matchedInDescription
          ? "Observed in both product.title and product.descriptionHtml."
          : matchedInDescription
            ? "Observed in product.descriptionHtml."
            : "Observed in product.title."
    });
  }

  if (negatedOnly) {
    return Object.freeze({
      status: "NEGATED_MENTION_OBSERVED",
      matchedInTitle: false,
      matchedInDescription: false,
      snippet,
      note: "Matched term appears under a negated phrase in prose; not counted as positive text presence."
    });
  }

  return Object.freeze({
    status: "NO_DIRECT_TEXT_MATCH_OBSERVED",
    matchedInTitle: false,
    matchedInDescription: false,
    snippet: null,
    note: "No direct literal/range match observed in title/descriptionHtml (not proof of absence from paraphrased prose or structured channel attributes)."
  });
}

export function detectValueQualifications(destinationKey, rawValue, productTitle = "") {
  if (typeof rawValue !== "string" || !rawValue.trim()) return [];
  const trimmed = rawValue.trim();
  const notes = [];

  if (/\b(provisional|reference|unmeasured|estimated|approx(?:imate)?|not\s+measured|varies)\b/i.test(trimmed)) {
    notes.push("Contains explicit reference/provisional/variability qualification — preserve verbatim.");
  }

  if (
    destinationKey === "custom.specific_gravity" &&
    /^2\.58\s*[-–—]\s*2\.91$/.test(trimmed)
  ) {
    notes.push(
      "Saved reference envelope (2.58-2.91; e.g., provisional Jasper reference on Red Ribbon / Jaspagate, not specimen-measured hydrostatic SG) — preserve saved product value and qualification."
    );
  }

  if (
    destinationKey === "custom.mohs_hardness" &&
    /^4\.5(?:\s|$)/.test(trimmed) &&
    /\bdalmatian\b/i.test(productTitle)
  ) {
    notes.push("Owner-assigned specimen hardness (Mohs 4.5 on Dalmatian artwork) — strictly preserved.");
  }

  return notes;
}

/**
- Classifies a product into an evidence-based store cohort using live assigned
- taxonomy category and verified stone/hardware identity signals.
- - Supports current and future products (no hardcoded 44/4/2 caps).
- - Never treats `found_object=false` / `"No — purchased rough"` as proof of accessory status.
- - Preserves unknown/unread category states distinctly from unassigned or other categories.
 */
export function classifyProductChannelFlowCohort({
  productTitle = "",
  productCategory = null,
  productCategoryReadComplete = false,
  savedCustomMaterial = "",
  savedStoneFamily = "",
  savedFoundObject = "",
  explicitCohortOverride = null
} = {}) {
  if (
    typeof explicitCohortOverride === "string" &&
    explicitCohortOverride.trim() !== ""
  ) {
    return Object.freeze({
      cohortId: explicitCohortOverride.trim(),
      isEvidenceComplete: true,
      categoryFullName: productCategory?.fullName || null,
      categoryId: productCategory?.id || null,
      preservesStoneAndWearableTogether:
        explicitCohortOverride.trim() === "gemstones_finished_stone_artwork",
      reason: `Explicit operator cohort classification ("${explicitCohortOverride.trim()}").`
    });
  }

  if (!productCategoryReadComplete) {
    return Object.freeze({
      cohortId: "unknown_category_unread",
      isEvidenceComplete: false,
      categoryFullName: null,
      categoryId: null,
      preservesStoneAndWearableTogether: true,
      reason: "Product taxonomy category read is incomplete or unavailable in this snapshot."
    });
  }

  const catId =
    typeof productCategory?.id === "string" && productCategory.id.trim() !== ""
      ? productCategory.id.trim()
      : null;
  const catFullName =
    typeof productCategory?.fullName === "string" && productCategory.fullName.trim() !== ""
      ? productCategory.fullName.trim()
      : null;

  if (!catId && !catFullName) {
    return Object.freeze({
      cohortId: "unassigned_category",
      isEvidenceComplete: true,
      categoryFullName: null,
      categoryId: null,
      preservesStoneAndWearableTogether: true,
      reason: "Product currently has no assigned Shopify Standard Product Taxonomy category."
    });
  }

  const lowerCatName = (catFullName || "").toLowerCase();
  const cleanTitle = String(productTitle || "").trim();
  const cleanMat = String(savedCustomMaterial || "").trim();
  const cleanFam = String(savedStoneFamily || "").trim();
  const hasConfirmedStoneIdentity = Boolean(
    (cleanMat && !isHardwareOnlyMediumString(cleanMat)) ||
      (cleanFam && !isHardwareOnlyMediumString(cleanFam))
  );

  // 1. Deliberate Gemstones stone-art category (supports current 44 and any future Gemstones artworks,
  // regardless of whether found_object is wild-collected or purchased rough).
  if (
    /\bgemstones?\b/i.test(lowerCatName) ||
    /\brocks?\s*&\s*fossils?\b/i.test(lowerCatName)
  ) {
    const purchasedRoughNote =
      typeof savedFoundObject === "string" && /\bpurchased\b|^no\b|^false$/i.test(savedFoundObject.trim())
        ? " (cut from purchased rough; finished stone-art cohort preserved — found_object=false never implies accessory status)"
        : "";
    return Object.freeze({
      cohortId: "gemstones_finished_stone_artwork",
      isEvidenceComplete: true,
      categoryFullName: catFullName,
      categoryId: catId,
      preservesStoneAndWearableTogether: true,
      reason: `Verified Gemstones / Rocks & Fossils taxonomy category (${catFullName || catId})${purchasedRoughNote}. Preserves BOTH geological specifications and accurate wearable/setting/chain details without switching to a jewelry category.`
    });
  }

  // 2. Jewelry-making material / bead / supply categories (e.g. BQH material products)
  if (
    /\b(beads?|jewelry\s+making|beading|craft\s+supplies|jewelry\s+findings?\s*&\s*parts|cabochons?\s+for\s+jewelry)\b/i.test(
      lowerCatName
    ) ||
    /\bbqh\b/i.test(cleanTitle)
  ) {
    if (
      /\bjewelry\s+findings?\b/i.test(lowerCatName) &&
      !hasConfirmedStoneIdentity
    ) {
      return Object.freeze({
        cohortId: "purchased_hardware_accessory_exception",
        isEvidenceComplete: true,
        categoryFullName: catFullName,
        categoryId: catId,
        preservesStoneAndWearableTogether: false,
        reason: `Verified standalone jewelry-finding/hardware category (${catFullName || catId}) with no stone identity; preserved as hardware/accessory exception.`
      });
    }
    return Object.freeze({
      cohortId: "jewelry_making_material_exception",
      isEvidenceComplete: true,
      categoryFullName: catFullName,
      categoryId: catId,
      preservesStoneAndWearableTogether: false,
      reason: `Verified jewelry-making material/supply exception (${catFullName || catId}); preserved outside finished Gemstones artwork rules.`
    });
  }

  // 3. Standalone purchased cord/bail/chain hardware accessories:
  // Requires explicit non-stone hardware evidence (never triggered by found_object=false alone).
  const isKnownStandaloneAccessoryTitle = EXCLUDED_TITLES.some(
    (t) => typeof t === "string" && t.trim().toLowerCase() === cleanTitle.toLowerCase()
  );
  if (
    !hasConfirmedStoneIdentity &&
    (isKnownStandaloneAccessoryTitle ||
      /\b(chains?|cords?|clasps?|bails?|findings?)\b/i.test(lowerCatName))
  ) {
    return Object.freeze({
      cohortId: "purchased_hardware_accessory_exception",
      isEvidenceComplete: true,
      categoryFullName: catFullName,
      categoryId: catId,
      preservesStoneAndWearableTogether: false,
      reason: `Verified standalone non-stone hardware/accessory product (${catFullName || cleanTitle}); preserved as accessory exception.`
    });
  }

  return Object.freeze({
    cohortId: "other_assigned_category",
    isEvidenceComplete: true,
    categoryFullName: catFullName,
    categoryId: catId,
    preservesStoneAndWearableTogether: hasConfirmedStoneIdentity,
    reason: `Assigned to category "${catFullName || catId}"; evaluated using live definition constraints without forced reclassification.`
  });
}

export function normalizeInputSnapshotShape(rawSnapshot) {
  const snap = rawSnapshot && typeof rawSnapshot === "object" ? rawSnapshot : {};
  const nt = snap.nativeTargets && typeof snap.nativeTargets === "object" ? snap.nativeTargets : null;
  const unverifiedNative = Array.isArray(nt?.unverifiedFields) ? nt.unverifiedFields : [];

  const productId =
    (typeof snap.productId === "string" && snap.productId.trim()) ||
    (typeof nt?.productId === "string" && nt.productId.trim()) ||
    null;

  const hasExplicitMfComplete = typeof snap.metafieldsReadComplete === "boolean";
  const metafieldsReadComplete = hasExplicitMfComplete ? snap.metafieldsReadComplete : false;

  const hasExplicitDefsComplete = typeof snap.defsReadComplete === "boolean";
  const defsReadComplete = hasExplicitDefsComplete ? snap.defsReadComplete : false;

  const productCategory =
    snap.productCategory !== undefined
      ? snap.productCategory
      : nt?.category !== undefined
        ? nt.category
        : undefined;
  const productCategoryReadComplete =
    typeof snap.productCategoryReadComplete === "boolean"
      ? snap.productCategoryReadComplete
      : productCategory !== undefined && (Boolean(nt) || Boolean(snap.intent === "loadProductData"));

  const rawTitle =
    nt?.productTitle !== undefined
      ? nt.productTitle
      : typeof snap.productTitle === "string"
        ? snap.productTitle
        : undefined;
  const nativeTitleReadComplete =
    typeof rawTitle === "string" && !unverifiedNative.includes("productTitle");

  const rawDescHtml =
    nt?.descriptionHtml !== undefined
      ? nt.descriptionHtml
      : typeof snap.descriptionHtml === "string"
        ? snap.descriptionHtml
        : undefined;
  const nativeDescReadComplete =
    typeof rawDescHtml === "string" && !unverifiedNative.includes("descriptionHtml");

  const vendorReadComplete =
    nt !== null &&
    Object.prototype.hasOwnProperty.call(nt, "vendor") &&
    !unverifiedNative.includes("vendor") &&
    (typeof nt.vendor === "string" || nt.vendor === null);

  const handleReadComplete =
    nt !== null &&
    Object.prototype.hasOwnProperty.call(nt, "handle") &&
    !unverifiedNative.includes("handle") &&
    typeof nt.handle === "string";

  const statusReadComplete =
    nt !== null &&
    Object.prototype.hasOwnProperty.call(nt, "status") &&
    !unverifiedNative.includes("status") &&
    typeof nt.status === "string";

  const variantEdges = Array.isArray(nt?.variants?.edges) ? nt.variants.edges : null;
  const variantsReadComplete =
    typeof snap.variantsReadComplete === "boolean"
      ? snap.variantsReadComplete
      : Boolean(
          nt?.isComplete === true &&
            !nt?.loadError &&
            variantEdges &&
            nt?.variants?.pageInfo?.hasNextPage === false
        );

  const variantCount =
    typeof snap.variantCount === "number"
      ? snap.variantCount
      : variantsReadComplete && variantEdges
        ? variantEdges.length
        : null;

  const singleVariantNode =
    variantsReadComplete && variantCount === 1 && variantEdges?.[0]?.node
      ? variantEdges[0].node
      : null;

  const primaryVariantId =
    (typeof snap.primaryVariantId === "string" && snap.primaryVariantId.trim()) ||
    (singleVariantNode?.id ? String(singleVariantNode.id).trim() : null);

  const singleVariantVerified = Boolean(
    (snap.variantTargetStatus === "single_variant_verified" ||
      (variantsReadComplete && variantCount === 1)) &&
      primaryVariantId &&
      /^gid:\/\/shopify\/ProductVariant\/\d+$/.test(primaryVariantId)
  );

  const rawPrice =
    nt?.price !== undefined
      ? nt.price
      : singleVariantNode?.price !== undefined
        ? singleVariantNode.price
        : undefined;
  const priceReadComplete =
    singleVariantVerified &&
    typeof rawPrice === "string" &&
    !unverifiedNative.includes("price") &&
    !unverifiedNative.includes("variants");

  const skuReadComplete = Boolean(
    singleVariantVerified &&
      ((nt && Object.prototype.hasOwnProperty.call(nt, "sku") && !unverifiedNative.includes("sku")) ||
        (singleVariantNode && Object.prototype.hasOwnProperty.call(singleVariantNode, "sku")))
  );
  const rawSku =
    nt && Object.prototype.hasOwnProperty.call(nt, "sku")
      ? nt.sku
      : singleVariantNode?.sku;

  const barcodeReadComplete = Boolean(
    singleVariantVerified &&
      ((nt && Object.prototype.hasOwnProperty.call(nt, "barcode") && !unverifiedNative.includes("barcode")) ||
        (singleVariantNode && Object.prototype.hasOwnProperty.call(singleVariantNode, "barcode")))
  );
  const rawBarcode =
    nt && Object.prototype.hasOwnProperty.call(nt, "barcode")
      ? nt.barcode
      : singleVariantNode?.barcode;

  const shippingWeightObj =
    nt?.shippingWeight ||
    singleVariantNode?.inventoryItem?.measurement?.weight ||
    null;
  const shippingWeightReadComplete = Boolean(
    singleVariantVerified && nt?.isComplete === true && !nt?.loadError
  );

  const mediaEdges = Array.isArray(nt?.media?.edges) ? nt.media.edges : null;
  const mediaReadComplete =
    typeof snap.mediaReadComplete === "boolean"
      ? snap.mediaReadComplete
      : Boolean(
          nt?.isComplete === true &&
            !nt?.loadError &&
            mediaEdges &&
            nt?.media?.pageInfo?.hasNextPage === false
        );

  return {
    productId,
    productCategory: productCategory || null,
    productCategoryReadComplete,
    productTitle: nativeTitleReadComplete ? rawTitle : "",
    nativeTitleReadComplete,
    descriptionHtml: nativeDescReadComplete ? rawDescHtml : "",
    decodedDescriptionText: nativeDescReadComplete
      ? decodeHtmlAndStripTagsForInspection(rawDescHtml)
      : "",
    nativeDescReadComplete,
    vendor: vendorReadComplete ? (nt.vendor ?? "") : null,
    vendorReadComplete,
    handle: handleReadComplete ? nt.handle : null,
    handleReadComplete,
    status: statusReadComplete ? nt.status : null,
    statusReadComplete,
    variantsReadComplete,
    variantCount,
    singleVariantVerified,
    primaryVariantId,
    price: priceReadComplete ? rawPrice : null,
    priceReadComplete,
    sku: skuReadComplete ? (rawSku ?? "") : null,
    skuReadComplete,
    barcode: barcodeReadComplete ? (rawBarcode ?? "") : null,
    barcodeReadComplete,
    shippingWeightObj,
    shippingWeightReadComplete,
    mediaEdges: mediaEdges || [],
    mediaReadComplete,
    currentMetafields:
      snap.currentMetafields && typeof snap.currentMetafields === "object" && !Array.isArray(snap.currentMetafields)
        ? snap.currentMetafields
        : null,
    currentMetafieldTypes:
      snap.currentMetafieldTypes && typeof snap.currentMetafieldTypes === "object"
        ? snap.currentMetafieldTypes
        : {},
    metafieldsReadComplete,
    currentVariantMetafields:
      snap.currentVariantMetafields &&
      typeof snap.currentVariantMetafields === "object" &&
      !Array.isArray(snap.currentVariantMetafields)
        ? snap.currentVariantMetafields
        : null,
    currentVariantMetafieldTypes:
      snap.currentVariantMetafieldTypes && typeof snap.currentVariantMetafieldTypes === "object"
        ? snap.currentVariantMetafieldTypes
        : {},
    variantMetafieldsReadComplete: snap.variantMetafieldsReadComplete === true,
    liveDefinitions:
      snap.liveDefinitions && typeof snap.liveDefinitions === "object" && !Array.isArray(snap.liveDefinitions)
        ? snap.liveDefinitions
        : null,
    defsReadComplete,
    categoryEligibilityByDestination:
      snap.categoryEligibilityByDestination && typeof snap.categoryEligibilityByDestination === "object"
        ? snap.categoryEligibilityByDestination
        : {},
    constraintErrorsByDestination:
      snap.constraintErrorsByDestination && typeof snap.constraintErrorsByDestination === "object"
        ? snap.constraintErrorsByDestination
        : {},
    liveVariantDefinitions:
      snap.liveVariantDefinitions &&
      typeof snap.liveVariantDefinitions === "object" &&
      !Array.isArray(snap.liveVariantDefinitions)
        ? snap.liveVariantDefinitions
        : null,
    variantDefsReadComplete: snap.variantDefsReadComplete === true,
    variantConstraintErrorsByDestination:
      snap.variantConstraintErrorsByDestination &&
      typeof snap.variantConstraintErrorsByDestination === "object"
        ? snap.variantConstraintErrorsByDestination
        : {},
    standardizedReferenceResolutions:
      snap.standardizedReferenceResolutions &&
      typeof snap.standardizedReferenceResolutions === "object"
        ? snap.standardizedReferenceResolutions
        : null,
    verifiedReferenceEntriesByDestination:
      snap.verifiedReferenceEntriesByDestination &&
      typeof snap.verifiedReferenceEntriesByDestination === "object"
        ? snap.verifiedReferenceEntriesByDestination
        : null
  };
}