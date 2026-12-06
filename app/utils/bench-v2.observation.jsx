// ==========================================================================
// ROCKHOUND STUDIO — BENCH V2 BASELINE OBSERVATION & REFERENCE EVIDENCE
// File: app/utils/bench-v2.observation.jsx
// Pure browser-safe observation module: zero React hooks/effects, zero storage,
// zero GraphQL/network calls, zero server-only imports.
// ==========================================================================

import {
  isExactMetaobjectGid,
  extractEntryGid,
  extractEntryLabel,
  extractEntryDefinitionId,
  extractEntryDefinitionType,
  extractEntryTaxonomyRef,
  areReferenceGidSetsSemanticallyEquivalent,
  formatDisplayFieldValue
} from "./meta-injector.standardized.jsx";
import {
  BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS,
  BENCH_V2_OPTIONS_BY_KEY,
  getFieldContractByDestination,
  isClonePolicyHeldExceptionContextActive,
  resolveEffectiveFieldContract
} from "./bench-v2.registry.jsx";

const EXACT_PRODUCT_GID_REGEX = /^gid:\/\/shopify\/Product\/\d+$/;
const EXACT_PRODUCT_VARIANT_GID_REGEX = /^gid:\/\/shopify\/ProductVariant\/\d+$/;
const EXACT_METAOBJECT_DEF_GID_REGEX = /^gid:\/\/shopify\/MetaobjectDefinition\/\d+$/;
const EXACT_MEDIA_IMAGE_GID_REGEX = /^gid:\/\/shopify\/MediaImage\/\d+$/;
const CANONICAL_DECIMAL_WEIGHT_REGEX = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const MULTILINE_SCOPED_DESTINATION_ERROR_REGEX = /^\[([^\]]+)\]\s*([\s\S]+)$/;

export function isExactProductGid(value) {
  return typeof value === "string" && EXACT_PRODUCT_GID_REGEX.test(value);
}

export function isExactProductVariantGid(value) {
  return typeof value === "string" && EXACT_PRODUCT_VARIANT_GID_REGEX.test(value);
}

export function isExactMetaobjectDefinitionGid(value) {
  return typeof value === "string" && EXACT_METAOBJECT_DEF_GID_REGEX.test(value);
}

export function isExactMediaImageGid(value) {
  return typeof value === "string" && EXACT_MEDIA_IMAGE_GID_REGEX.test(value);
}

/**
- Resolves an observation context strictly bound to the snapshot's verified `productId`.
- - Returns `null` fail-closed if `snapshotProductId` is missing or not an exact Product GID.
- - When `rawContext` omits `productId` (`undefined` or absent), inherits exact `snapshotProductId`.
- - When `rawContext` explicitly supplies `productId` (including `null`, non-string, untrimmed,
-   or any other product GID) that does not strictly equal `snapshotProductId`, returns `null`
-   so stale or cross-product caller contexts can NEVER unlock clone policy authority.
 */
function buildEffectiveObservationContext(snapshotProductId, rawContext = null) {
  if (!isExactProductGid(snapshotProductId)) {
    return null;
  }
  if (
    rawContext === null ||
    rawContext === undefined ||
    typeof rawContext !== "object" ||
    Array.isArray(rawContext)
  ) {
    return null;
  }
  const hasExplicitProductId =
    Object.prototype.hasOwnProperty.call(rawContext, "productId") &&
    rawContext.productId !== undefined;

  if (hasExplicitProductId) {
    if (
      typeof rawContext.productId !== "string" ||
      rawContext.productId !== snapshotProductId
    ) {
      return null;
    }
  }

  return {
    ...rawContext,
    productId: snapshotProductId
  };
}

/**
- Deterministic canonical OUNCES decimal serializer for `native_shipping_weight`
- (`INVENTORYITEM` `measurement.weight`).
- - Never converts or guesses across non-OUNCES units (`GRAMS`, `KILOGRAMS`, `POUNDS`, etc.).
- - Rejects NaN, non-finite, negative, exponent-formatted, or malformed weight objects.
 */
export function serializeVerifiedInventoryShippingWeightOunces(weightObj) {
  if (!weightObj || typeof weightObj !== "object" || Array.isArray(weightObj)) {
    return {
      valid: false,
      code: "missing_or_malformed_weight_object",
      unit: null,
      canonicalOuncesString: null,
      error: "Inventory shipping weight baseline object is missing or malformed."
    };
  }

  const rawUnit = typeof weightObj.unit === "string" ? weightObj.unit.trim() : "";
  if (rawUnit !== "OUNCES") {
    return {
      valid: false,
      code: "unsupported_shipping_weight_unit",
      unit: rawUnit || null,
      canonicalOuncesString: null,
      error: rawUnit
        ? `Inventory shipping weight unit is "${rawUnit}"; only exact "OUNCES" is supported (unit conversion is forbidden).`
        : "Inventory shipping weight unit is missing; exact 'OUNCES' is required."
    };
  }

  const rawNum = weightObj.value;
  if (typeof rawNum !== "number" || !Number.isFinite(rawNum) || rawNum < 0) {
    return {
      valid: false,
      code: "invalid_shipping_weight_value",
      unit: rawUnit,
      canonicalOuncesString: null,
      error: `Inventory shipping weight value (${String(rawNum)}) must be a finite non-negative number.`
    };
  }

  const normalizedNum = Object.is(rawNum, -0) ? 0 : rawNum;
  const serialized = String(normalizedNum);
  if (!CANONICAL_DECIMAL_WEIGHT_REGEX.test(serialized)) {
    return {
      valid: false,
      code: "non_canonical_shipping_weight_decimal",
      unit: rawUnit,
      canonicalOuncesString: null,
      error: `Inventory shipping weight value (${serialized}) is not representable as a canonical non-exponent decimal string.`
    };
  }

  return {
    valid: true,
    code: "valid_ounces_decimal",
    unit: "OUNCES",
    numericValue: normalizedNum,
    canonicalOuncesString: serialized,
    error: null
  };
}

/**
- Deterministic canonical JSON serializer for `native_image_alt` (`MEDIAIMAGE` collection)
- derived strictly from complete `nativeTargets.media.edges` baseline evidence.
 *
- Distinguishes:
- 1. Incomplete / unverified / paginated-unfinished / non-MediaImage / duplicate media reads
-    -> `complete: false` (caller MUST treat as unavailable, never as an empty `[]` collection).
- 2. Verified 0-photo collection (`edges.length === 0` with complete media read)
-    -> `complete: true, isEmptyCollection: true, mediaCount: 0, serializedJson: "[]"`.
- 3. Verified >=1 `MediaImage` nodes (including empty `""` vs populated `alt` strings per photo)
-    -> `complete: true, isEmptyCollection: false, serializedJson: JSON.stringify([{ imageId, altText }, ...])`.
 */
export function inspectAndSerializeBaselineMediaAltCollection(baselineSnapshot) {
  if (!baselineSnapshot || typeof baselineSnapshot !== "object") {
    return {
      complete: false,
      code: "baseline_not_loaded",
      isEmptyCollection: false,
      mediaCount: null,
      allAltsBlank: null,
      entries: Object.freeze([]),
      mediaImageGids: Object.freeze([]),
      serializedJson: null,
      error: "Baseline snapshot is not loaded."
    };
  }

  const nt = baselineSnapshot.nativeTargets;
  if (!nt || typeof nt !== "object" || Array.isArray(nt)) {
    return {
      complete: false,
      code: "native_targets_unavailable",
      isEmptyCollection: false,
      mediaCount: null,
      allAltsBlank: null,
      entries: Object.freeze([]),
      mediaImageGids: Object.freeze([]),
      serializedJson: null,
      error: "Native product targets are not loaded."
    };
  }

  const unverifiedNative = Array.isArray(nt.unverifiedFields) ? nt.unverifiedFields : [];
  if (baselineSnapshot.mediaReadComplete === false) {
    return {
      complete: false,
      code: "media_read_incomplete",
      isEmptyCollection: false,
      mediaCount: null,
      allAltsBlank: null,
      entries: Object.freeze([]),
      mediaImageGids: Object.freeze([]),
      serializedJson: null,
      error: "Product media pagination or read did not complete (`mediaReadComplete === false`)."
    };
  }

  if (unverifiedNative.includes("media") || Boolean(nt.loadError)) {
    return {
      complete: false,
      code: "media_unverified_or_load_error",
      isEmptyCollection: false,
      mediaCount: null,
      allAltsBlank: null,
      entries: Object.freeze([]),
      mediaImageGids: Object.freeze([]),
      serializedJson: null,
      error: nt.loadError
        ? String(nt.loadError)
        : "Product media baseline is marked unverified; reload product data before inspecting or editing photo alt text."
    };
  }

  const mediaConn = nt.media;
  if (!mediaConn || typeof mediaConn !== "object" || !Array.isArray(mediaConn.edges)) {
    return {
      complete: false,
      code: "media_edges_missing",
      isEmptyCollection: false,
      mediaCount: null,
      allAltsBlank: null,
      entries: Object.freeze([]),
      mediaImageGids: Object.freeze([]),
      serializedJson: null,
      error: "Product media edges array is missing from nativeTargets; refusing to fabricate an empty media collection."
    };
  }

  if (
    mediaConn.pageInfo &&
    typeof mediaConn.pageInfo === "object" &&
    mediaConn.pageInfo.hasNextPage === true
  ) {
    return {
      complete: false,
      code: "media_pagination_incomplete",
      isEmptyCollection: false,
      mediaCount: null,
      allAltsBlank: null,
      entries: Object.freeze([]),
      mediaImageGids: Object.freeze([]),
      serializedJson: null,
      error: "Product media connection has additional unpaginated pages (`hasNextPage: true`)."
    };
  }

  // Require explicit completion confirmation (`mediaReadComplete === true` or `nt.isComplete === true`,
  // or explicit `pageInfo.hasNextPage === false`) so partial ad-hoc snapshots never masquerade as complete.
  const hasExplicitMediaCompletion =
    baselineSnapshot.mediaReadComplete === true ||
    nt.isComplete === true ||
    mediaConn.pageInfo?.hasNextPage === false;

  if (!hasExplicitMediaCompletion) {
    return {
      complete: false,
      code: "media_completeness_unconfirmed",
      isEmptyCollection: false,
      mediaCount: null,
      allAltsBlank: null,
      entries: Object.freeze([]),
      mediaImageGids: Object.freeze([]),
      serializedJson: null,
      error: "Product media read completeness is not confirmed on baseline snapshot."
    };
  }

  const rawEdges = mediaConn.edges;
  if (rawEdges.length === 0) {
    return {
      complete: true,
      code: "verified_zero_media_images",
      isEmptyCollection: true,
      mediaCount: 0,
      allAltsBlank: true,
      entries: Object.freeze([]),
      mediaImageGids: Object.freeze([]),
      serializedJson: "[]",
      error: null
    };
  }

  const entries = [];
  const mediaImageGids = [];
  const seenMediaGids = new Set();
  let allAltsBlank = true;

  for (let i = 0; i < rawEdges.length; i += 1) {
    const node = rawEdges[i]?.node;
    if (!node || typeof node !== "object") {
      return {
        complete: false,
        code: "malformed_media_edge_node",
        isEmptyCollection: false,
        mediaCount: null,
        allAltsBlank: null,
        entries: Object.freeze([]),
        mediaImageGids: Object.freeze([]),
        serializedJson: null,
        error: `Product media edge at index ${i} is missing a valid node (non-MediaImage or partial media node).`
      };
    }

    const rawId = typeof node.id === "string" ? node.id.trim() : "";
    if (!isExactMediaImageGid(rawId)) {
      return {
        complete: false,
        code: "non_media_image_or_missing_gid",
        isEmptyCollection: false,
        mediaCount: null,
        allAltsBlank: null,
        entries: Object.freeze([]),
        mediaImageGids: Object.freeze([]),
        serializedJson: null,
        error: `Product media node at index ${i} ("${rawId || "missing id"}") is not a verified gid://shopify/MediaImage/<digits> node.`
      };
    }

    if (seenMediaGids.has(rawId)) {
      return {
        complete: false,
        code: "duplicate_media_image_gid",
        isEmptyCollection: false,
        mediaCount: null,
        allAltsBlank: null,
        entries: Object.freeze([]),
        mediaImageGids: Object.freeze([]),
        serializedJson: null,
        error: `Duplicate MediaImage GID "${rawId}" encountered in product media baseline.`
      };
    }

    if (!Object.prototype.hasOwnProperty.call(node, "alt") || (typeof node.alt !== "string" && node.alt !== null)) {
      return {
        complete: false,
        code: "unverified_media_alt_property",
        isEmptyCollection: false,
        mediaCount: null,
        allAltsBlank: null,
        entries: Object.freeze([]),
        mediaImageGids: Object.freeze([]),
        serializedJson: null,
        error: `MediaImage "${rawId}" is missing a verified alt property on baseline snapshot.`
      };
    }

    const exactAltText = node.alt === null ? "" : node.alt;
    if (exactAltText !== "") {
      allAltsBlank = false;
    }

    seenMediaGids.add(rawId);
    mediaImageGids.push(rawId);
    entries.push(
      Object.freeze({
        imageId: rawId,
        altText: exactAltText
      })
    );
  }

  return {
    complete: true,
    code: "verified_media_alt_collection",
    isEmptyCollection: false,
    mediaCount: entries.length,
    allAltsBlank,
    entries: Object.freeze(entries),
    mediaImageGids: Object.freeze(mediaImageGids),
    serializedJson: JSON.stringify(entries),
    error: null
  };
}

/**
- Inspects and normalizes a stored `list.metaobject_reference` raw value.
- Never treats malformed or non-GID values as empty.
 */
export function inspectStoredReferenceListRawValue(rawVal) {
  if (rawVal === undefined || rawVal === null) {
    return { valid: true, gids: [], error: null };
  }
  if (typeof rawVal !== "string") {
    return {
      valid: false,
      gids: [],
      error: "Stored reference value is not a string."
    };
  }
  const trimmed = rawVal.trim();
  if (trimmed === "") {
    return { valid: true, gids: [], error: null };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) {
      return {
        valid: false,
        gids: [],
        error: "Stored reference value is not a JSON array."
      };
    }
    const gids = [];
    for (const item of parsed) {
      if (typeof item !== "string" || !isExactMetaobjectGid(item.trim())) {
        return {
          valid: false,
          gids: [],
          error: `Stored reference array contains non-Metaobject GID item "${String(item)}".`
        };
      }
      const cleanGid = item.trim();
      if (!gids.includes(cleanGid)) {
        gids.push(cleanGid);
      }
    }
    return { valid: true, gids, error: null };
  } catch {
    if (isExactMetaobjectGid(trimmed)) {
      return { valid: true, gids: [trimmed], error: null };
    }
    return {
      valid: false,
      gids: [],
      error: "Stored reference value is not a valid JSON array of Metaobject GIDs."
    };
  }
}

/**
- Extracts verified reference entry evidence for a `shopify.*` destination from
- `baselineSnapshot` (`verifiedReferenceEntriesByDestination[destinationKey]` or
- `standardizedReferenceResolutions.resolutions[destinationKey]`).
 *
- Returns a uniform evidence descriptor:
- - `evidenceLoaded`: true when a read-only resolution payload for the active product is present
- - `isComplete`: true when enumeration and category/definition checks completed without error
- - `restrictedMetaobjectDefinitionId`: verified MetaobjectDefinition GID
- - `entriesByGid`: Map of verified Metaobject GID -> `{ id, label, definitionId, definitionType, taxonomyRef }` where `definitionId === restrictedMetaobjectDefinitionId`
 */
export function inspectVerifiedReferenceEvidenceForDestination(
  baselineSnapshot,
  destinationKey,
  expectedRestrictedDefId = null
) {
  if (!baselineSnapshot || typeof baselineSnapshot !== "object") {
    return {
      evidenceLoaded: false,
      isComplete: false,
      restrictedMetaobjectDefinitionId: null,
      entriesByGid: new Map(),
      error: "Baseline snapshot is not loaded."
    };
  }

  const productGid = baselineSnapshot.productId;
  const directMap =
    baselineSnapshot.verifiedReferenceEntriesByDestination &&
    typeof baselineSnapshot.verifiedReferenceEntriesByDestination === "object" &&
    !Array.isArray(baselineSnapshot.verifiedReferenceEntriesByDestination)
      ? baselineSnapshot.verifiedReferenceEntriesByDestination[destinationKey]
      : null;

  const topResEnvelope =
    baselineSnapshot.standardizedReferenceResolutions &&
    typeof baselineSnapshot.standardizedReferenceResolutions === "object" &&
    !Array.isArray(baselineSnapshot.standardizedReferenceResolutions)
      ? baselineSnapshot.standardizedReferenceResolutions
      : null;

  if (!directMap && !topResEnvelope) {
    return {
      evidenceLoaded: false,
      isComplete: false,
      restrictedMetaobjectDefinitionId: expectedRestrictedDefId || null,
      entriesByGid: new Map(),
      error: `Verified Metaobject reference choices have not been loaded for "${destinationKey}". Click "Retry Reference Choices" in this drawer to verify allowed entries.`
    };
  }

  if (topResEnvelope) {
    const topRawErrors = Array.isArray(topResEnvelope.errors)
      ? topResEnvelope.errors.filter((e) => typeof e === "string" && e.trim() !== "")
      : [];
    if (
      typeof topResEnvelope.error === "string" &&
      topResEnvelope.error.trim() !== "" &&
      !topRawErrors.includes(topResEnvelope.error.trim())
    ) {
      topRawErrors.unshift(topResEnvelope.error.trim());
    }

    const hasResolutionsMap = Boolean(
      topResEnvelope.resolutions &&
        typeof topResEnvelope.resolutions === "object" &&
        !Array.isArray(topResEnvelope.resolutions)
    );
    const hasCurrentRefListsMap = Boolean(
      topResEnvelope.currentReferenceLists &&
        typeof topResEnvelope.currentReferenceLists === "object" &&
        !Array.isArray(topResEnvelope.currentReferenceLists)
    );
    const hasCategoryEligibilityMap = Boolean(
      topResEnvelope.categoryEligibility &&
        typeof topResEnvelope.categoryEligibility === "object" &&
        !Array.isArray(topResEnvelope.categoryEligibility)
    );

    const unscopedOrMatchingTopErrors = topRawErrors.filter((errText) => {
      const bracketMatch = MULTILINE_SCOPED_DESTINATION_ERROR_REGEX.exec(
        errText.trim()
      );
      if (!bracketMatch) return true;
      const scopedDest = bracketMatch[1].trim();
      if (!BENCH_V2_CONNECTED_STANDARDIZED_DESTINATIONS.has(scopedDest)) {
        return true;
      }
      return scopedDest === destinationKey;
    });

    const baselineCatId = baselineSnapshot.productCategory?.id || null;
    const responseCatId = topResEnvelope.productCategory?.id || null;
    const categoryMatchesBaseline =
      topResEnvelope.productCategory === undefined || baselineCatId === responseCatId;

    if (
      topResEnvelope.intent !== "resolveStandardizedCandidates" ||
      topResEnvelope.pieceId !== productGid ||
      topResEnvelope.readOnly !== true ||
      topResEnvelope.defsReadComplete !== true ||
      !hasResolutionsMap ||
      !hasCurrentRefListsMap ||
      !hasCategoryEligibilityMap ||
      !categoryMatchesBaseline ||
      unscopedOrMatchingTopErrors.length > 0
    ) {
      const topErr =
        unscopedOrMatchingTopErrors[0] ||
        (!categoryMatchesBaseline
          ? "Product category changed since reference resolution was loaded."
          : topResEnvelope.defsReadComplete !== true
            ? "Live PRODUCT metafield definitions read did not complete."
            : "Top-level standardized reference resolution failed prerequisite or identity checks.");
      return {
        evidenceLoaded: true,
        isComplete: false,
        restrictedMetaobjectDefinitionId: expectedRestrictedDefId || null,
        entriesByGid: new Map(),
        error: topErr
      };
    }

    const destRefListEntry =
      topResEnvelope.currentReferenceLists[destinationKey] ||
      (directMap &&
      typeof directMap === "object" &&
      directMap.currentAssignment &&
      typeof directMap.currentAssignment === "object"
        ? directMap.currentAssignment
        : null);
    const isDestRefListCompleteAndValid = Boolean(
      destRefListEntry &&
        typeof destRefListEntry === "object" &&
        destRefListEntry.readComplete === true &&
        destRefListEntry.parseValid === true
    );

    if (!isDestRefListCompleteAndValid) {
      const destRefErr = !destRefListEntry || typeof destRefListEntry !== "object"
        ? `Missing currentReferenceLists entry for "${destinationKey}".`
        : destRefListEntry.parseError ||
          `Stored reference list read or parse was incomplete for "${destinationKey}".`;
      return {
        evidenceLoaded: true,
        isComplete: false,
        restrictedMetaobjectDefinitionId: expectedRestrictedDefId || null,
        entriesByGid: new Map(),
        error: destRefErr
      };
    }
  }

  const resolutionEntry =
    directMap ||
    (topResEnvelope &&
    topResEnvelope.resolutions &&
    typeof topResEnvelope.resolutions === "object"
      ? topResEnvelope.resolutions[destinationKey]
      : null);

  if (!resolutionEntry || typeof resolutionEntry !== "object") {
    return {
      evidenceLoaded: Boolean(topResEnvelope),
      isComplete: false,
      restrictedMetaobjectDefinitionId: expectedRestrictedDefId || null,
      entriesByGid: new Map(),
      error: topResEnvelope
        ? `Missing resolution entry for "${destinationKey}" in standardized reference response.`
        : `Verified Metaobject reference choices have not been loaded for "${destinationKey}". Click "Retry Reference Choices" in this drawer to verify allowed entries.`
    };
  }

  const refAssignmentObj =
    topResEnvelope?.currentReferenceLists?.[destinationKey] ||
    resolutionEntry.currentAssignment ||
    null;

  if (
    !refAssignmentObj ||
    typeof refAssignmentObj !== "object" ||
    refAssignmentObj.readComplete !== true ||
    refAssignmentObj.parseValid !== true
  ) {
    return {
      evidenceLoaded: true,
      isComplete: false,
      restrictedMetaobjectDefinitionId: expectedRestrictedDefId || null,
      entriesByGid: new Map(),
      error:
        refAssignmentObj?.parseError ||
        `Stored reference list read or parse was incomplete for "${destinationKey}".`
    };
  }

  const resolvedDefId =
    resolutionEntry.restrictedMetaobjectDefinitionId ||
    resolutionEntry.restrictedMetaobjectDefinition?.id ||
    resolutionEntry.metafieldDefinition?.restrictedMetaobjectDefinitionId ||
    null;

  if (!isExactMetaobjectDefinitionGid(resolvedDefId)) {
    return {
      evidenceLoaded: true,
      isComplete: false,
      restrictedMetaobjectDefinitionId: null,
      entriesByGid: new Map(),
      error:
        (Array.isArray(resolutionEntry.errors) && resolutionEntry.errors[0]) ||
        `Missing or invalid restricted MetaobjectDefinition GID on "${destinationKey}".`
    };
  }

  if (
    expectedRestrictedDefId &&
    isExactMetaobjectDefinitionGid(expectedRestrictedDefId) &&
    resolvedDefId !== expectedRestrictedDefId
  ) {
    return {
      evidenceLoaded: true,
      isComplete: false,
      restrictedMetaobjectDefinitionId: resolvedDefId,
      entriesByGid: new Map(),
      error: `Restricted MetaobjectDefinition mismatch on "${destinationKey}": baseline expects "${expectedRestrictedDefId}" but resolution reported "${resolvedDefId}".`
    };
  }

  const catEligObj =
    resolutionEntry.categoryEligibility ||
    topResEnvelope?.categoryEligibility?.[destinationKey] ||
    baselineSnapshot.categoryEligibilityByDestination?.[destinationKey] ||
    null;

  if (
    !catEligObj ||
    typeof catEligObj !== "object" ||
    catEligObj.isComplete !== true ||
    catEligObj.isEligible !== true ||
    resolutionEntry.isCategoryEligible === false ||
    resolutionEntry.status === "category_ineligible"
  ) {
    return {
      evidenceLoaded: true,
      isComplete: false,
      restrictedMetaobjectDefinitionId: resolvedDefId,
      entriesByGid: new Map(),
      error:
        catEligObj?.reason ||
        (Array.isArray(resolutionEntry.errors) && resolutionEntry.errors[0]) ||
        `Category eligibility is not verified for "${destinationKey}".`
    };
  }

  const fieldErrors = Array.isArray(resolutionEntry.errors)
    ? resolutionEntry.errors.filter((e) => typeof e === "string" && e.trim() !== "")
    : [];
  const hasContinuation = Boolean(
    resolutionEntry.continuation &&
      typeof resolutionEntry.continuation === "object" &&
      resolutionEntry.continuation.hasNextPage === true
  );

  if (
    resolutionEntry.isComplete !== true ||
    resolutionEntry.status === "incomplete" ||
    resolutionEntry.status === "blocked" ||
    resolutionEntry.status === "category_ineligible" ||
    hasContinuation ||
    fieldErrors.length > 0
  ) {
    return {
      evidenceLoaded: true,
      isComplete: false,
      restrictedMetaobjectDefinitionId: resolvedDefId,
      entriesByGid: new Map(),
      error:
        fieldErrors[0] ||
        `Reference entry enumeration for "${destinationKey}" is not complete (status: ${resolutionEntry.status || "incomplete"}).`
    };
  }

  const fallbackResolutionDefType =
    resolutionEntry.restrictedMetaobjectDefinition &&
    typeof resolutionEntry.restrictedMetaobjectDefinition === "object" &&
    resolutionEntry.restrictedMetaobjectDefinition.id === resolvedDefId &&
    typeof resolutionEntry.restrictedMetaobjectDefinition.type === "string" &&
    resolutionEntry.restrictedMetaobjectDefinition.type.trim() !== ""
      ? resolutionEntry.restrictedMetaobjectDefinition.type.trim()
      : "";

  const entriesByGid = new Map();
  const rawEntries = Array.isArray(resolutionEntry.availableEntries)
    ? resolutionEntry.availableEntries
    : Array.isArray(resolutionEntry.entries)
      ? resolutionEntry.entries
      : [];

  for (const item of rawEntries) {
    if (!item || typeof item !== "object") continue;
    const gid = extractEntryGid(item);
    const defId = extractEntryDefinitionId(item);
    if (!isExactMetaobjectGid(gid)) continue;
    if (!isExactMetaobjectDefinitionGid(defId) || defId !== resolvedDefId) continue;
    const existing = entriesByGid.get(gid) || {};
    const label = extractEntryLabel(item) || existing.label || gid;
    const definitionType =
      extractEntryDefinitionType(item) ||
      existing.definitionType ||
      fallbackResolutionDefType ||
      "";
    const taxonomyRef =
      extractEntryTaxonomyRef(item) ||
      existing.taxonomyRef ||
      "";
    entriesByGid.set(gid, {
      id: gid,
      label,
      definitionId: defId,
      definitionType,
      taxonomyRef
    });
  }

  if (
    resolutionEntry.entriesByGid instanceof Map
  ) {
    resolutionEntry.entriesByGid.forEach((val, key) => {
      const gid = typeof key === "string" ? key.trim() : extractEntryGid(val);
      const defId = extractEntryDefinitionId(val);
      if (isExactMetaobjectGid(gid) && defId === resolvedDefId) {
        const existing = entriesByGid.get(gid) || {};
        const label = extractEntryLabel(val) || existing.label || gid;
        const definitionType =
          extractEntryDefinitionType(val) ||
          existing.definitionType ||
          fallbackResolutionDefType ||
          "";
        const taxonomyRef =
          extractEntryTaxonomyRef(val) ||
          existing.taxonomyRef ||
          "";
        entriesByGid.set(gid, {
          id: gid,
          label,
          definitionId: defId,
          definitionType,
          taxonomyRef
        });
      }
    });
  }

  return {
    evidenceLoaded: true,
    isComplete: true,
    restrictedMetaobjectDefinitionId: resolvedDefId,
    entriesByGid,
    error: null
  };
}

export function formatBenchV2ValueDisplay(
  destinationKey,
  rawVal,
  observedType = null,
  verifiedEntriesMap = null
) {
  if (rawVal === undefined || rawVal === null || rawVal === "") {
    return "";
  }
  const strVal = String(rawVal);

  if (
    (typeof destinationKey === "string" && destinationKey.startsWith("shopify.")) ||
    observedType === "list.metaobject_reference"
  ) {
    return formatDisplayFieldValue(strVal, true, null, verifiedEntriesMap);
  }

  const lower = strVal.trim().toLowerCase();

  if (
    destinationKey === "custom.is_ooak" ||
    destinationKey === "custom.is_one_of_a_kind"
  ) {
    if (lower === "true" || lower === "yes" || lower === "yes — one of a kind") {
      return "Yes — one of a kind";
    }
    if (lower === "false" || lower === "no" || lower === "no — not one of a kind") {
      return "No — not one of a kind";
    }
    return strVal;
  }

  if (destinationKey === "custom.found_object") {
    if (lower === "true" || lower === "yes" || lower === "yes — found in the wild") {
      return "Yes — found in the wild";
    }
    if (lower === "no — purchased rough") {
      return "No — purchased rough";
    }
    if (lower === "false" || lower === "no") {
      return "No — not wild-collected (purchased)";
    }
    return strVal;
  }

  if (destinationKey === "custom.treated") {
    if (lower === "untreated — natural" || lower === "untreated - natural") {
      return "No — untreated (Untreated — Natural)";
    }
    if (lower === "false" || lower === "no") {
      return "No — untreated";
    }
    if (lower === "true" || lower === "yes") {
      return "Yes — treated";
    }
    if (
      lower === "stabilized" ||
      lower === "dyed" ||
      lower === "resined" ||
      lower === "enhanced"
    ) {
      return `Yes — treated (${strVal})`;
    }
    return strVal;
  }

  if (destinationKey === "custom.treatment_status") {
    if (lower === "false" || lower === "no") {
      return "No — untreated";
    }
    if (lower === "true" || lower === "yes") {
      return "Yes — treated";
    }
    return strVal;
  }

  if (destinationKey === "custom.setting_ready") {
    if (lower === "true" || lower === "yes") {
      return "Yes — setting ready";
    }
    if (lower === "false" || lower === "no") {
      return "No — not setting ready";
    }
    return strVal;
  }

  if (destinationKey === "custom.bail_included") {
    if (lower === "true" || lower === "yes") {
      return "Yes — bail included";
    }
    if (lower === "false" || lower === "no") {
      return "No — no bail included";
    }
    return strVal;
  }

  if (observedType === "boolean") {
    if (strVal === "true") return "Yes";
    if (strVal === "false") return "No";
  }

  return strVal;
}

export function formatOoakDisplayConvention(rawVal, observedType = null) {
  return formatBenchV2ValueDisplay("custom.is_ooak", rawVal, observedType);
}

function inspectActiveDraftReferenceGidsForOptions(
  activeDraftRawValue,
  verifiedEntriesByGid,
  expectedDefId
) {
  if (activeDraftRawValue === null) {
    return { valid: false, gids: [] };
  }

  let parsedArray = null;
  if (Array.isArray(activeDraftRawValue)) {
    parsedArray = activeDraftRawValue;
  } else if (typeof activeDraftRawValue === "string") {
    const trimmed = activeDraftRawValue.trim();
    if (!trimmed.startsWith("[")) {
      return { valid: false, gids: [] };
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (!Array.isArray(parsed)) {
        return { valid: false, gids: [] };
      }
      parsedArray = parsed;
    } catch {
      return { valid: false, gids: [] };
    }
  } else {
    return { valid: false, gids: [] };
  }

  if (parsedArray.length === 0) {
    return { valid: false, gids: [] };
  }

  const dedupedGids = [];
  for (const item of parsedArray) {
    if (typeof item !== "string" || item.trim() !== item || !isExactMetaobjectGid(item)) {
      return { valid: false, gids: [] };
    }
    const verifiedEntry = verifiedEntriesByGid.get(item);
    if (
      !verifiedEntry ||
      (expectedDefId && verifiedEntry.definitionId !== expectedDefId)
    ) {
      return { valid: false, gids: [] };
    }
    if (!dedupedGids.includes(item)) {
      dedupedGids.push(item);
    }
  }

  if (dedupedGids.length === 0) {
    return { valid: false, gids: [] };
  }

  return { valid: true, gids: dedupedGids };
}

export function getContractOptionsForObservation(
  contract,
  baselineObs = null,
  baselineSnapshot = null,
  activeDraftRawValue = undefined
) {
  if (!contract) return [];

  if (contract.namespace === "shopify" && contract.isWritableInBatch1) {
    const refEvidence = inspectVerifiedReferenceEvidenceForDestination(
      baselineSnapshot,
      contract.destinationKey,
      baselineObs?.restrictedMetaobjectDefinitionId || null
    );
    if (!refEvidence.isComplete || refEvidence.entriesByGid.size === 0) {
      return [];
    }
    const storedCheck = inspectStoredReferenceListRawValue(baselineObs?.rawValue);
    if (!storedCheck.valid) {
      return [];
    }

    let seedGids = storedCheck.gids;
    let isUsingActiveDraft = false;
    if (activeDraftRawValue !== undefined) {
      const activeDraftCheck = inspectActiveDraftReferenceGidsForOptions(
        activeDraftRawValue,
        refEvidence.entriesByGid,
        refEvidence.restrictedMetaobjectDefinitionId ||
          baselineObs?.restrictedMetaobjectDefinitionId ||
          null
      );
      if (!activeDraftCheck.valid) {
        return [];
      }
      seedGids = activeDraftCheck.gids;
      isUsingActiveDraft = true;
    }

    const expectedDefIdForOptions =
      refEvidence.restrictedMetaobjectDefinitionId ||
      baselineObs?.restrictedMetaobjectDefinitionId ||
      null;

    const options = [];
    refEvidence.entriesByGid.forEach((entry) => {
      const mergedGids = [...seedGids];
      if (!mergedGids.includes(entry.id)) {
        mergedGids.push(entry.id);
      }

      const isSemanticallyEquivalentToSeed =
        seedGids.length > 0 &&
        !seedGids.includes(entry.id) &&
        Boolean(expectedDefIdForOptions) &&
        areReferenceGidSetsSemanticallyEquivalent(
          seedGids,
          mergedGids,
          refEvidence.entriesByGid,
          expectedDefIdForOptions
        );

      const effectiveOptionGids = isSemanticallyEquivalentToSeed
        ? seedGids
        : mergedGids;
      const serializedValue = JSON.stringify(effectiveOptionGids);
      const countLabel = isUsingActiveDraft ? "selected" : "existing";
      const displayLabel =
        seedGids.length > 0 &&
        !seedGids.includes(entry.id) &&
        !isSemanticallyEquivalentToSeed
          ? `${entry.label} (${entry.id}) — append to [${seedGids.length} ${countLabel}]`
          : `${entry.label} (${entry.id})`;
      options.push(
        Object.freeze({
          label: displayLabel,
          value: serializedValue
        })
      );
    });
    return Object.freeze(options);
  }

  if (!contract.optionsKey) return [];
  if (contract.destinationKey === "custom.is_ooak") {
    const resolvedType = baselineObs?.liveDefType || baselineObs?.storedType || null;
    if (resolvedType === "boolean") {
      return BENCH_V2_OPTIONS_BY_KEY.is_ooak_boolean || [];
    }
    if (resolvedType === "single_line_text_field") {
      return BENCH_V2_OPTIONS_BY_KEY.is_ooak_text || [];
    }
  }
  return BENCH_V2_OPTIONS_BY_KEY[contract.optionsKey] || [];
}

function inspectSnapshotCompleteness(baselineSnapshot, destinationKey) {
  if (!baselineSnapshot || typeof baselineSnapshot !== "object") {
    return {
      metafieldsCompleteState: "unknown",
      defsCompleteState: "unknown",
      productCategoryCompleteState: "unknown",
      productCategoryId: null,
      restrictedMetaobjectDefinitionId: null,
      categoryEligibility: null,
      destinationDefError: null
    };
  }

  const mfFlag = baselineSnapshot.metafieldsReadComplete;
  const metafieldsCompleteState =
    mfFlag === true ? "complete" : mfFlag === false ? "incomplete" : "unknown";

  const defsFlag = baselineSnapshot.defsReadComplete;
  const defsCompleteState =
    defsFlag === true ? "complete" : defsFlag === false ? "incomplete" : "unknown";

  const catCompleteFlag = baselineSnapshot.productCategoryReadComplete;
  const productCategoryCompleteState =
    catCompleteFlag === true
      ? "complete"
      : catCompleteFlag === false
        ? "incomplete"
        : baselineSnapshot.productCategory !== undefined
          ? "complete"
          : "unknown";

  const productCategoryId =
    typeof baselineSnapshot.productCategory?.id === "string" &&
    baselineSnapshot.productCategory.id.trim() !== ""
      ? baselineSnapshot.productCategory.id.trim()
      : null;

  const liveDefEntry =
    baselineSnapshot.liveDefinitions &&
    typeof baselineSnapshot.liveDefinitions === "object" &&
    !Array.isArray(baselineSnapshot.liveDefinitions)
      ? baselineSnapshot.liveDefinitions[destinationKey]
      : null;

  const restrictedMetaobjectDefinitionId =
    typeof liveDefEntry?.restrictedMetaobjectDefinitionId === "string" &&
    liveDefEntry.restrictedMetaobjectDefinitionId.trim() !== ""
      ? liveDefEntry.restrictedMetaobjectDefinitionId.trim()
      : typeof liveDefEntry?.requiredDefinitionId === "string" &&
          liveDefEntry.requiredDefinitionId.trim() !== ""
        ? liveDefEntry.requiredDefinitionId.trim()
        : null;

  const categoryEligibility =
    baselineSnapshot.categoryEligibilityByDestination &&
    typeof baselineSnapshot.categoryEligibilityByDestination === "object"
      ? baselineSnapshot.categoryEligibilityByDestination[destinationKey] || null
      : null;

  const destinationConstraintErr =
    (baselineSnapshot.constraintErrorsByDestination &&
    typeof baselineSnapshot.constraintErrorsByDestination === "object"
      ? baselineSnapshot.constraintErrorsByDestination[destinationKey]
      : null) ||
    liveDefEntry?.constraints?.error ||
    liveDefEntry?.error ||
    null;

  const topDefReadErrors = Array.isArray(baselineSnapshot.defReadErrors)
    ? baselineSnapshot.defReadErrors.filter((e) => typeof e === "string" && e.trim() !== "")
    : [];

  const destinationDefError = destinationConstraintErr
    ? String(destinationConstraintErr)
    : topDefReadErrors.length > 0 && defsCompleteState !== "complete"
      ? topDefReadErrors.join("; ")
      : null;

  return {
    metafieldsCompleteState,
    defsCompleteState,
    productCategoryCompleteState,
    productCategoryId,
    restrictedMetaobjectDefinitionId,
    categoryEligibility,
    destinationDefError
  };
}

function inspectVariantSnapshotCompleteness(baselineSnapshot, destinationKey) {
  if (!baselineSnapshot || typeof baselineSnapshot !== "object") {
    return {
      variantsCompleteState: "unknown",
      variantTargetStatus: "unknown",
      variantId: null,
      variantCount: null,
      metafieldsCompleteState: "unknown",
      defsCompleteState: "unknown",
      destinationDefError: null
    };
  }

  const variantsFlag = baselineSnapshot.variantsReadComplete;
  const variantsCompleteState =
    variantsFlag === true ? "complete" : variantsFlag === false ? "incomplete" : "unknown";

  const variantEdges = Array.isArray(baselineSnapshot.nativeTargets?.variants?.edges)
    ? baselineSnapshot.nativeTargets.variants.edges
    : null;
  const rawVariantCount =
    typeof baselineSnapshot.variantCount === "number" && Number.isFinite(baselineSnapshot.variantCount)
      ? baselineSnapshot.variantCount
      : variantEdges
        ? variantEdges.length
        : null;

  const candidateVariantId =
    typeof baselineSnapshot.primaryVariantId === "string" && baselineSnapshot.primaryVariantId.trim() !== ""
      ? baselineSnapshot.primaryVariantId.trim()
      : variantsCompleteState === "complete" && rawVariantCount === 1 && variantEdges?.[0]?.node?.id
        ? String(variantEdges[0].node.id).trim()
        : null;

  const hasValidSingleVariantId = isExactProductVariantGid(candidateVariantId);

  let variantTargetStatus = "unknown";
  if (variantsCompleteState !== "complete") {
    variantTargetStatus = "variants_read_incomplete";
  } else if (rawVariantCount === 0) {
    variantTargetStatus = "zero_variants";
  } else if (rawVariantCount !== null && rawVariantCount > 1) {
    variantTargetStatus = "multiple_variants_ambiguous";
  } else if (rawVariantCount === 1 && hasValidSingleVariantId) {
    variantTargetStatus = "single_variant_verified";
  } else {
    variantTargetStatus = "invalid_or_missing_variant_gid";
  }

  const varMfFlag = baselineSnapshot.variantMetafieldsReadComplete;
  const metafieldsCompleteState =
    varMfFlag === true ? "complete" : varMfFlag === false ? "incomplete" : "unknown";

  const varDefsFlag = baselineSnapshot.variantDefsReadComplete;
  const defsCompleteState =
    varDefsFlag === true ? "complete" : varDefsFlag === false ? "incomplete" : "unknown";

  const liveVarDefEntry =
    baselineSnapshot.liveVariantDefinitions &&
    typeof baselineSnapshot.liveVariantDefinitions === "object" &&
    !Array.isArray(baselineSnapshot.liveVariantDefinitions)
      ? baselineSnapshot.liveVariantDefinitions[destinationKey]
      : null;

  const destinationConstraintErr =
    (baselineSnapshot.variantConstraintErrorsByDestination &&
    typeof baselineSnapshot.variantConstraintErrorsByDestination === "object"
      ? baselineSnapshot.variantConstraintErrorsByDestination[destinationKey]
      : null) ||
    liveVarDefEntry?.constraints?.error ||
    liveVarDefEntry?.error ||
    null;

  const topVarDefReadErrors = Array.isArray(baselineSnapshot.variantDefReadErrors)
    ? baselineSnapshot.variantDefReadErrors.filter((e) => typeof e === "string" && e.trim() !== "")
    : [];

  const varMfReadError =
    typeof baselineSnapshot.variantMetafieldsReadError === "string" &&
    baselineSnapshot.variantMetafieldsReadError.trim() !== ""
      ? baselineSnapshot.variantMetafieldsReadError.trim()
      : null;

  const destinationDefError = destinationConstraintErr
    ? String(destinationConstraintErr)
    : topVarDefReadErrors.length > 0 && defsCompleteState !== "complete"
      ? topVarDefReadErrors.join("; ")
      : varMfReadError && metafieldsCompleteState !== "complete"
        ? varMfReadError
        : null;

  return {
    variantsCompleteState,
    variantTargetStatus,
    variantId: variantTargetStatus === "single_variant_verified" ? candidateVariantId : null,
    variantCount: rawVariantCount,
    metafieldsCompleteState,
    defsCompleteState,
    destinationDefError
  };
}

function makeUnavailableObservation({
  destinationKey,
  owner = null,
  variantId = null,
  variantTargetStatus = null,
  presence,
  storedType = null,
  liveDefType = null,
  restrictedMetaobjectDefinitionId = null,
  productCategoryCompleteState = "unknown",
  productCategoryId = null,
  categoryEligibility = null,
  metafieldsCompleteState = "unknown",
  defsCompleteState = "unknown",
  destinationDefError = null,
  signature,
  extraFields = null
}) {
  return Object.freeze({
    destinationKey,
    owner,
    variantId,
    variantTargetStatus,
    evidenceAvailable: false,
    positiveEvidenceObserved: false,
    presence,
    rawValue: undefined,
    storedType,
    liveDefType,
    restrictedMetaobjectDefinitionId,
    productCategoryCompleteState,
    productCategoryId,
    categoryEligibility,
    metafieldsCompleteState,
    defsCompleteState,
    destinationDefError,
    signature,
    ...(extraFields && typeof extraFields === "object" ? extraFields : {})
  });
}

export function buildBaselineObservation(
  baselineSnapshot,
  destinationKey,
  observationContext = null
) {
  const baseContract = getFieldContractByDestination(destinationKey);
  if (!baseContract) {
    return makeUnavailableObservation({
      destinationKey: String(destinationKey || ""),
      presence: "unknown_contract",
      signature: "unavailable:unknown_contract"
    });
  }

  if (!baselineSnapshot || typeof baselineSnapshot !== "object") {
    return makeUnavailableObservation({
      destinationKey: baseContract.destinationKey,
      owner: baseContract.owner,
      presence: "baseline_not_loaded",
      signature: `unavailable:not_loaded:${baseContract.owner}::${baseContract.destinationKey}`
    });
  }

  const productGid = baselineSnapshot.productId;
  if (!isExactProductGid(productGid)) {
    return makeUnavailableObservation({
      destinationKey: baseContract.destinationKey,
      owner: baseContract.owner,
      presence: "invalid_product_gid",
      signature: `unavailable:invalid_gid:${baseContract.owner}::${baseContract.destinationKey}`
    });
  }

  const effectiveObsContext = buildEffectiveObservationContext(
    productGid,
    observationContext
  );
  const isClonePolicyExceptionActive =
    isClonePolicyHeldExceptionContextActive(effectiveObsContext);
  const contract = isClonePolicyExceptionActive
    ? resolveEffectiveFieldContract(baseContract.destinationKey, effectiveObsContext) ||
      baseContract
    : baseContract;

  const completeness = inspectSnapshotCompleteness(baselineSnapshot, contract.destinationKey);

  // Variant-owned metafield baselines
  if (contract.owner === "PRODUCTVARIANT" && contract.namespace !== "native") {
    const varCompleteness = inspectVariantSnapshotCompleteness(
      baselineSnapshot,
      contract.destinationKey
    );
    const liveVarDefType =
      baselineSnapshot.liveVariantDefinitions?.[contract.destinationKey]?.type || null;

    const makeVarUnavailable = (presence, sigTag, varId = null, storedT = null) =>
      makeUnavailableObservation({
        destinationKey: contract.destinationKey,
        owner: contract.owner,
        variantId: varId,
        variantTargetStatus: varCompleteness.variantTargetStatus,
        presence,
        storedType: storedT,
        liveDefType: liveVarDefType,
        metafieldsCompleteState: varCompleteness.metafieldsCompleteState,
        defsCompleteState: varCompleteness.defsCompleteState,
        destinationDefError: varCompleteness.destinationDefError,
        signature: varId
          ? `unavailable:${sigTag}:${productGid}::PRODUCTVARIANT::${varId}::${contract.destinationKey}`
          : `unavailable:${sigTag}:${productGid}::PRODUCTVARIANT::${contract.destinationKey}`
      });

    if (varCompleteness.variantTargetStatus === "variants_read_incomplete") {
      return makeVarUnavailable("unknown_incomplete_read", "variants_incomplete_read");
    }
    if (varCompleteness.variantTargetStatus === "zero_variants") {
      return makeVarUnavailable("zero_variants_hold", "zero_variants");
    }
    if (varCompleteness.variantTargetStatus === "multiple_variants_ambiguous") {
      return makeVarUnavailable("multiple_variants_hold", "multiple_variants");
    }
    if (
      varCompleteness.variantTargetStatus !== "single_variant_verified" ||
      !isExactProductVariantGid(varCompleteness.variantId)
    ) {
      return makeVarUnavailable("invalid_variant_gid", "invalid_variant_gid");
    }

    const verifiedVariantId = varCompleteness.variantId;
    const varMap = baselineSnapshot.currentVariantMetafields;

    if (!varMap || typeof varMap !== "object" || Array.isArray(varMap)) {
      return makeVarUnavailable("variant_baseline_unavailable", "variant", verifiedVariantId);
    }

    const hasProp = Object.prototype.hasOwnProperty.call(varMap, contract.destinationKey);
    const rawVal = hasProp ? varMap[contract.destinationKey] : undefined;
    const positiveEvidenceObserved = hasProp && rawVal !== undefined;
    const storedType =
      baselineSnapshot.currentVariantMetafieldTypes?.[contract.destinationKey] || null;

    if (!positiveEvidenceObserved && varCompleteness.metafieldsCompleteState !== "complete") {
      return makeVarUnavailable("unknown_incomplete_read", "variant_incomplete_read", verifiedVariantId, storedType);
    }

    const presence = !positiveEvidenceObserved
      ? "absent"
      : rawVal === null
        ? "null"
        : rawVal === ""
          ? "empty_string"
          : "present";

    return Object.freeze({
      destinationKey: contract.destinationKey,
      owner: contract.owner,
      variantId: verifiedVariantId,
      variantTargetStatus: varCompleteness.variantTargetStatus,
      evidenceAvailable: true,
      positiveEvidenceObserved,
      presence,
      rawValue: rawVal,
      storedType,
      liveDefType: liveVarDefType,
      restrictedMetaobjectDefinitionId: null,
      productCategoryCompleteState: completeness.productCategoryCompleteState,
      productCategoryId: completeness.productCategoryId,
      categoryEligibility: null,
      metafieldsCompleteState: varCompleteness.metafieldsCompleteState,
      defsCompleteState: varCompleteness.defsCompleteState,
      destinationDefError: varCompleteness.destinationDefError,
      signature: `${productGid}::PRODUCTVARIANT::${verifiedVariantId}::${contract.destinationKey}::${presence}::${storedType || "no_stored_type"}::${liveVarDefType || "no_def_type"}::${varCompleteness.metafieldsCompleteState}::${varCompleteness.defsCompleteState}::${rawVal ?? ""}`
    });
  }

  if (contract.namespace === "native") {
    const nt = baselineSnapshot.nativeTargets;

    // Single-variant native price (PRODUCTVARIANT native_price)
    if (contract.owner === "PRODUCTVARIANT" && contract.destinationKey === "native_price") {
      const varCompleteness = inspectVariantSnapshotCompleteness(
        baselineSnapshot,
        contract.destinationKey
      );

      const makeNativePriceUnavailable = (presence, sigTag, varId = null) =>
        makeUnavailableObservation({
          destinationKey: contract.destinationKey,
          owner: contract.owner,
          variantId: varId,
          variantTargetStatus: varCompleteness.variantTargetStatus,
          presence,
          storedType: "native",
          liveDefType: "native",
          metafieldsCompleteState: completeness.metafieldsCompleteState,
          defsCompleteState: completeness.defsCompleteState,
          destinationDefError: nt?.loadError ? String(nt.loadError) : completeness.destinationDefError,
          signature: varId
            ? `unavailable:${sigTag}:${productGid}::PRODUCTVARIANT::${varId}::${contract.destinationKey}`
            : `unavailable:${sigTag}:${productGid}::PRODUCTVARIANT::${contract.destinationKey}`
        });

      if (!nt || typeof nt !== "object") {
        return makeNativePriceUnavailable("native_baseline_unavailable", "native");
      }
      if (varCompleteness.variantTargetStatus === "variants_read_incomplete") {
        return makeNativePriceUnavailable("unknown_incomplete_read", "variants_incomplete_read");
      }
      if (varCompleteness.variantTargetStatus === "zero_variants") {
        return makeNativePriceUnavailable("zero_variants_hold", "zero_variants");
      }
      if (varCompleteness.variantTargetStatus === "multiple_variants_ambiguous") {
        return makeNativePriceUnavailable("multiple_variants_hold", "multiple_variants");
      }
      if (
        varCompleteness.variantTargetStatus !== "single_variant_verified" ||
        !isExactProductVariantGid(varCompleteness.variantId)
      ) {
        return makeNativePriceUnavailable("invalid_variant_gid", "invalid_variant_gid");
      }

      const verifiedVariantId = varCompleteness.variantId;
      const unverifiedNative = Array.isArray(nt.unverifiedFields) ? nt.unverifiedFields : [];
      const variantEdges = Array.isArray(nt.variants?.edges) ? nt.variants.edges : [];
      const singleVariantEdgeNode =
        variantEdges.length === 1 && variantEdges[0]?.node?.id === verifiedVariantId
          ? variantEdges[0].node
          : null;

      const rawNativePrice =
        nt.price !== undefined
          ? nt.price
          : singleVariantEdgeNode?.price !== undefined
            ? singleVariantEdgeNode.price
            : undefined;

      // Verify price and single-variant completeness directly rather than relying
      // on global `nt.isComplete`, so unrelated unverified `shippingWeight` or
      // `media` flags cannot block ordinary single-variant `native_price` saves.
      const isNativePriceUnverified =
        Boolean(nt.loadError) ||
        unverifiedNative.includes("price") ||
        unverifiedNative.includes("variants") ||
        nt.variants?.pageInfo?.hasNextPage === true;

      if (isNativePriceUnverified || rawNativePrice === undefined) {
        return makeNativePriceUnavailable(
          isNativePriceUnverified ? "unknown_incomplete_read" : "absent",
          "native_unverified",
          verifiedVariantId
        );
      }

      const presence = rawNativePrice === null
        ? "null"
        : rawNativePrice === ""
          ? "empty_string"
          : "present";

      return Object.freeze({
        destinationKey: contract.destinationKey,
        owner: contract.owner,
        variantId: verifiedVariantId,
        variantTargetStatus: varCompleteness.variantTargetStatus,
        evidenceAvailable: true,
        positiveEvidenceObserved: true,
        presence,
        rawValue: rawNativePrice,
        storedType: "native",
        liveDefType: "native",
        restrictedMetaobjectDefinitionId: null,
        productCategoryCompleteState: completeness.productCategoryCompleteState,
        productCategoryId: completeness.productCategoryId,
        categoryEligibility: null,
        metafieldsCompleteState: completeness.metafieldsCompleteState,
        defsCompleteState: completeness.defsCompleteState,
        destinationDefError: completeness.destinationDefError,
        signature: `${productGid}::PRODUCTVARIANT::${verifiedVariantId}::${contract.destinationKey}::${presence}::${typeof rawNativePrice === "object" ? JSON.stringify(rawNativePrice) : (rawNativePrice ?? "")}`
      });
    }

    // Clone-only deterministic string observation for INVENTORYITEM native_shipping_weight
    // (preserves exact legacy object observation on all ordinary products and default callers).
    if (
      contract.owner === "INVENTORYITEM" &&
      contract.destinationKey === "native_shipping_weight" &&
      contract.isClonePolicyExceptionActive === true &&
      isClonePolicyExceptionActive
    ) {
      const varCompleteness = inspectVariantSnapshotCompleteness(
        baselineSnapshot,
        contract.destinationKey
      );

      const makeShippingUnavailable = (presence, sigTag, varId = null, extraErr = null) =>
        makeUnavailableObservation({
          destinationKey: contract.destinationKey,
          owner: contract.owner,
          variantId: varId,
          variantTargetStatus: varCompleteness.variantTargetStatus,
          presence,
          storedType: "native",
          liveDefType: "native",
          metafieldsCompleteState: completeness.metafieldsCompleteState,
          defsCompleteState: completeness.defsCompleteState,
          destinationDefError:
            extraErr ||
            (nt?.loadError ? String(nt.loadError) : completeness.destinationDefError),
          signature: varId
            ? `unavailable:${sigTag}:${productGid}::INVENTORYITEM::${varId}::${contract.destinationKey}`
            : `unavailable:${sigTag}:${productGid}::INVENTORYITEM::${contract.destinationKey}`
        });

      if (!nt || typeof nt !== "object") {
        return makeShippingUnavailable("native_baseline_unavailable", "native");
      }
      if (varCompleteness.variantTargetStatus === "variants_read_incomplete") {
        return makeShippingUnavailable("unknown_incomplete_read", "variants_incomplete_read");
      }
      if (varCompleteness.variantTargetStatus === "zero_variants") {
        return makeShippingUnavailable("zero_variants_hold", "zero_variants");
      }
      if (varCompleteness.variantTargetStatus === "multiple_variants_ambiguous") {
        return makeShippingUnavailable("multiple_variants_hold", "multiple_variants");
      }
      if (
        varCompleteness.variantTargetStatus !== "single_variant_verified" ||
        !isExactProductVariantGid(varCompleteness.variantId)
      ) {
        return makeShippingUnavailable("invalid_variant_gid", "invalid_variant_gid");
      }

      const verifiedVariantId = varCompleteness.variantId;
      const unverifiedNative = Array.isArray(nt.unverifiedFields) ? nt.unverifiedFields : [];
      const variantEdges = Array.isArray(nt.variants?.edges) ? nt.variants.edges : [];
      const singleVariantEdgeNode =
        variantEdges.length === 1 && variantEdges[0]?.node?.id === verifiedVariantId
          ? variantEdges[0].node
          : null;

      const isShippingReadIncomplete =
        nt.isComplete !== true ||
        Boolean(nt.loadError) ||
        unverifiedNative.includes("variants") ||
        unverifiedNative.includes("shippingWeight");

      if (isShippingReadIncomplete) {
        return makeShippingUnavailable(
          "unknown_incomplete_read",
          "shipping_incomplete_read",
          verifiedVariantId
        );
      }

      const rawWeightCandidate =
        nt.shippingWeight !== undefined
          ? nt.shippingWeight
          : singleVariantEdgeNode?.inventoryItem?.measurement?.weight;

      if (rawWeightCandidate === undefined || rawWeightCandidate === null) {
        if (!singleVariantEdgeNode?.inventoryItem && nt.shippingWeight === undefined) {
          return makeShippingUnavailable(
            "unknown_incomplete_read",
            "inventory_item_unverified",
            verifiedVariantId,
            `Single-variant inventoryItem measurement baseline was not loaded on "${contract.destinationKey}"; reload product data before editing.`
          );
        }
        const emptyPresence = rawWeightCandidate === null ? "null" : "absent";
        return Object.freeze({
          destinationKey: contract.destinationKey,
          owner: contract.owner,
          variantId: verifiedVariantId,
          variantTargetStatus: varCompleteness.variantTargetStatus,
          evidenceAvailable: true,
          positiveEvidenceObserved: false,
          presence: emptyPresence,
          rawValue: rawWeightCandidate,
          shippingWeightUnit: null,
          rawShippingWeightObject: null,
          storedType: "native",
          liveDefType: "native",
          restrictedMetaobjectDefinitionId: null,
          productCategoryCompleteState: completeness.productCategoryCompleteState,
          productCategoryId: completeness.productCategoryId,
          categoryEligibility: null,
          metafieldsCompleteState: completeness.metafieldsCompleteState,
          defsCompleteState: completeness.defsCompleteState,
          destinationDefError: completeness.destinationDefError,
          signature: `${productGid}::INVENTORYITEM::${verifiedVariantId}::${contract.destinationKey}::${emptyPresence}::OUNCES::`
        });
      }

      const serializedWeight =
        serializeVerifiedInventoryShippingWeightOunces(rawWeightCandidate);
      if (!serializedWeight.valid) {
        return makeShippingUnavailable(
          serializedWeight.code === "unsupported_shipping_weight_unit"
            ? "unsupported_shipping_weight_unit"
            : "invalid_shipping_weight_baseline",
          serializedWeight.code,
          verifiedVariantId,
          serializedWeight.error
        );
      }

      return Object.freeze({
        destinationKey: contract.destinationKey,
        owner: contract.owner,
        variantId: verifiedVariantId,
        variantTargetStatus: varCompleteness.variantTargetStatus,
        evidenceAvailable: true,
        positiveEvidenceObserved: true,
        presence: "present",
        rawValue: serializedWeight.canonicalOuncesString,
        shippingWeightUnit: "OUNCES",
        rawShippingWeightObject: Object.freeze({
          value: serializedWeight.numericValue,
          unit: "OUNCES"
        }),
        storedType: "native",
        liveDefType: "native",
        restrictedMetaobjectDefinitionId: null,
        productCategoryCompleteState: completeness.productCategoryCompleteState,
        productCategoryId: completeness.productCategoryId,
        categoryEligibility: null,
        metafieldsCompleteState: completeness.metafieldsCompleteState,
        defsCompleteState: completeness.defsCompleteState,
        destinationDefError: completeness.destinationDefError,
        signature: `${productGid}::INVENTORYITEM::${verifiedVariantId}::${contract.destinationKey}::present::OUNCES::${serializedWeight.canonicalOuncesString}`
      });
    }

    // Clone-only deterministic canonical JSON array observation for MEDIAIMAGE native_image_alt
    // (preserves exact legacy unavailable descriptor behavior on all ordinary products and default callers,
    // and never fabricates empty collections when media reads are missing or partial).
    if (
      contract.owner === "MEDIAIMAGE" &&
      contract.destinationKey === "native_image_alt" &&
      contract.isClonePolicyExceptionActive === true &&
      isClonePolicyExceptionActive
    ) {
      const mediaCollection =
        inspectAndSerializeBaselineMediaAltCollection(baselineSnapshot);

      if (!mediaCollection.complete) {
        const incompletePresence =
          mediaCollection.code === "native_targets_unavailable" ||
          mediaCollection.code === "baseline_not_loaded"
            ? "native_baseline_unavailable"
            : "unknown_incomplete_read";
        return makeUnavailableObservation({
          destinationKey: contract.destinationKey,
          owner: contract.owner,
          presence: incompletePresence,
          storedType: "native",
          liveDefType: "native",
          metafieldsCompleteState: completeness.metafieldsCompleteState,
          defsCompleteState: completeness.defsCompleteState,
          destinationDefError: mediaCollection.error || completeness.destinationDefError,
          signature: `unavailable:media_incomplete:${productGid}::MEDIAIMAGE::${contract.destinationKey}::${mediaCollection.code}`,
          extraFields: {
            mediaReadCompleteState: "incomplete",
            mediaCount: null,
            isEmptyMediaCollection: false,
            mediaImageGids: Object.freeze([]),
            mediaAltEntries: Object.freeze([])
          }
        });
      }

      // Distinguish verified 0-photo empty collection (`presence: "absent"`, `rawValue: undefined`)
      // from >=1 verified MediaImage nodes (`presence: "present"`, `rawValue: '[{"imageId":...,"altText":...}]'`,
      // where individual blank alts remain exact `""` inside `altText`).
      if (mediaCollection.isEmptyCollection) {
        return Object.freeze({
          destinationKey: contract.destinationKey,
          owner: contract.owner,
          variantId: null,
          variantTargetStatus: null,
          evidenceAvailable: true,
          positiveEvidenceObserved: false,
          presence: "absent",
          rawValue: undefined,
          mediaReadCompleteState: "complete",
          mediaCount: 0,
          isEmptyMediaCollection: true,
          allMediaAltsBlank: true,
          mediaImageGids: mediaCollection.mediaImageGids,
          mediaAltEntries: mediaCollection.entries,
          storedType: "native",
          liveDefType: "native",
          restrictedMetaobjectDefinitionId: null,
          productCategoryCompleteState: completeness.productCategoryCompleteState,
          productCategoryId: completeness.productCategoryId,
          categoryEligibility: null,
          metafieldsCompleteState: completeness.metafieldsCompleteState,
          defsCompleteState: completeness.defsCompleteState,
          destinationDefError: completeness.destinationDefError,
          signature: `${productGid}::MEDIAIMAGE::${contract.destinationKey}::absent::count=0::[]`
        });
      }

      return Object.freeze({
        destinationKey: contract.destinationKey,
        owner: contract.owner,
        variantId: null,
        variantTargetStatus: null,
        evidenceAvailable: true,
        positiveEvidenceObserved: true,
        presence: "present",
        rawValue: mediaCollection.serializedJson,
        mediaReadCompleteState: "complete",
        mediaCount: mediaCollection.mediaCount,
        isEmptyMediaCollection: false,
        allMediaAltsBlank: mediaCollection.allAltsBlank,
        mediaImageGids: mediaCollection.mediaImageGids,
        mediaAltEntries: mediaCollection.entries,
        storedType: "native",
        liveDefType: "native",
        restrictedMetaobjectDefinitionId: null,
        productCategoryCompleteState: completeness.productCategoryCompleteState,
        productCategoryId: completeness.productCategoryId,
        categoryEligibility: null,
        metafieldsCompleteState: completeness.metafieldsCompleteState,
        defsCompleteState: completeness.defsCompleteState,
        destinationDefError: completeness.destinationDefError,
        signature: `${productGid}::MEDIAIMAGE::${contract.destinationKey}::present::count=${mediaCollection.mediaCount}::${mediaCollection.serializedJson}`
      });
    }

    if (!nt || typeof nt !== "object") {
      return makeUnavailableObservation({
        destinationKey: contract.destinationKey,
        owner: contract.owner,
        presence: "native_baseline_unavailable",
        storedType: "native",
        liveDefType: "native",
        metafieldsCompleteState: completeness.metafieldsCompleteState,
        defsCompleteState: completeness.defsCompleteState,
        destinationDefError: completeness.destinationDefError,
        signature: `unavailable:native:${contract.destinationKey}`
      });
    }

    const unverifiedNative = Array.isArray(nt.unverifiedFields) ? nt.unverifiedFields : [];
    let isNativeFieldUnverified = false;
    let rawNative = undefined;

    if (contract.destinationKey === "native_title") {
      isNativeFieldUnverified = unverifiedNative.includes("productTitle");
      rawNative = nt.productTitle;
    } else if (contract.destinationKey === "native_description") {
      isNativeFieldUnverified = unverifiedNative.includes("descriptionHtml");
      rawNative = nt.descriptionHtml;
    } else if (contract.destinationKey === "native_seo_title") {
      isNativeFieldUnverified = unverifiedNative.includes("seo");
      rawNative = nt.seo?.title;
    } else if (contract.destinationKey === "native_seo_description") {
      isNativeFieldUnverified = unverifiedNative.includes("seo");
      rawNative = nt.seo?.description;
    } else if (contract.destinationKey === "native_shipping_weight") {
      isNativeFieldUnverified =
        nt.isComplete !== true ||
        Boolean(nt.loadError) ||
        unverifiedNative.includes("variants") ||
        unverifiedNative.includes("shippingWeight");
      rawNative = nt.shippingWeight;
    }

    if (isNativeFieldUnverified || rawNative === undefined) {
      return makeUnavailableObservation({
        destinationKey: contract.destinationKey,
        owner: contract.owner,
        presence: isNativeFieldUnverified ? "unknown_incomplete_read" : "absent",
        storedType: "native",
        liveDefType: "native",
        metafieldsCompleteState: completeness.metafieldsCompleteState,
        defsCompleteState: completeness.defsCompleteState,
        destinationDefError: completeness.destinationDefError,
        signature: `unavailable:native_unverified:${contract.destinationKey}`
      });
    }

    const presence = rawNative === null
      ? "null"
      : rawNative === ""
        ? "empty_string"
        : "present";

    return Object.freeze({
      destinationKey: contract.destinationKey,
      owner: contract.owner,
      variantId: null,
      variantTargetStatus: null,
      evidenceAvailable: true,
      positiveEvidenceObserved: true,
      presence,
      rawValue: rawNative,
      storedType: "native",
      liveDefType: "native",
      restrictedMetaobjectDefinitionId: null,
      productCategoryCompleteState: completeness.productCategoryCompleteState,
      productCategoryId: completeness.productCategoryId,
      categoryEligibility: null,
      metafieldsCompleteState: completeness.metafieldsCompleteState,
      defsCompleteState: completeness.defsCompleteState,
      destinationDefError: completeness.destinationDefError,
      signature: `${productGid}::${contract.destinationKey}::${presence}::${typeof rawNative === "object" ? JSON.stringify(rawNative) : (rawNative ?? "")}`
    });
  }

  const cm = baselineSnapshot.currentMetafields;
  if (!cm || typeof cm !== "object" || Array.isArray(cm)) {
    return makeUnavailableObservation({
      destinationKey: contract.destinationKey,
      owner: contract.owner,
      presence: "metafields_not_loaded",
      restrictedMetaobjectDefinitionId: completeness.restrictedMetaobjectDefinitionId,
      productCategoryCompleteState: completeness.productCategoryCompleteState,
      productCategoryId: completeness.productCategoryId,
      categoryEligibility: completeness.categoryEligibility,
      metafieldsCompleteState: completeness.metafieldsCompleteState,
      defsCompleteState: completeness.defsCompleteState,
      destinationDefError: completeness.destinationDefError,
      signature: `unavailable:metafields:${contract.destinationKey}`
    });
  }

  const hasProp = Object.prototype.hasOwnProperty.call(cm, contract.destinationKey);
  const rawVal = hasProp ? cm[contract.destinationKey] : undefined;
  const positiveEvidenceObserved = hasProp && rawVal !== undefined;
  const storedType = baselineSnapshot.currentMetafieldTypes?.[contract.destinationKey] || null;
  const liveDefType = baselineSnapshot.liveDefinitions?.[contract.destinationKey]?.type || null;

  if (!positiveEvidenceObserved && completeness.metafieldsCompleteState !== "complete") {
    return makeUnavailableObservation({
      destinationKey: contract.destinationKey,
      owner: contract.owner,
      presence: "unknown_incomplete_read",
      storedType,
      liveDefType,
      restrictedMetaobjectDefinitionId: completeness.restrictedMetaobjectDefinitionId,
      productCategoryCompleteState: completeness.productCategoryCompleteState,
      productCategoryId: completeness.productCategoryId,
      categoryEligibility: completeness.categoryEligibility,
      metafieldsCompleteState: completeness.metafieldsCompleteState,
      defsCompleteState: completeness.defsCompleteState,
      destinationDefError: completeness.destinationDefError,
      signature: `unavailable:incomplete_metafield_read:${productGid}::${contract.destinationKey}`
    });
  }

  const presence = !positiveEvidenceObserved
    ? "absent"
    : rawVal === null
      ? "null"
      : rawVal === ""
        ? "empty_string"
        : "present";

  const isShopifyReference = contract.namespace === "shopify";
  const categorySignatureSegment = isShopifyReference
    ? `::cat=${completeness.productCategoryId || "unassigned"}::elig=${completeness.categoryEligibility?.status || "unknown"}::moDef=${completeness.restrictedMetaobjectDefinitionId || "no_mo_def"}`
    : "";

  return Object.freeze({
    destinationKey: contract.destinationKey,
    owner: contract.owner,
    variantId: null,
    variantTargetStatus: null,
    evidenceAvailable: true,
    positiveEvidenceObserved,
    presence,
    rawValue: rawVal,
    storedType,
    liveDefType,
    restrictedMetaobjectDefinitionId: completeness.restrictedMetaobjectDefinitionId,
    productCategoryCompleteState: completeness.productCategoryCompleteState,
    productCategoryId: completeness.productCategoryId,
    categoryEligibility: completeness.categoryEligibility,
    metafieldsCompleteState: completeness.metafieldsCompleteState,
    defsCompleteState: completeness.defsCompleteState,
    destinationDefError: completeness.destinationDefError,
    signature: `${productGid}::${contract.destinationKey}::${presence}::${storedType || "no_stored_type"}::${liveDefType || "no_def_type"}::${completeness.metafieldsCompleteState}::${completeness.defsCompleteState}${categorySignatureSegment}::${rawVal ?? ""}`
  });
}

export function evaluateDestinationTypeAndCompleteness({
  contract,
  baselineObs
}) {
  if (!contract || !baselineObs) {
    return {
      ready: false,
      code: "missing_contract_or_observation",
      verifiedActualType: null,
      observedShopifyType: null,
      typeEvidenceSource: null,
      reason: "Missing field contract or baseline observation."
    };
  }

  const isVariantMetafieldOwner =
    contract.owner === "PRODUCTVARIANT" && contract.namespace !== "native";
  const isNativeVariantPrice =
    contract.owner === "PRODUCTVARIANT" &&
    contract.namespace === "native" &&
    contract.destinationKey === "native_price";
  const isNativeShippingWeight =
    contract.owner === "INVENTORYITEM" &&
    contract.namespace === "native" &&
    contract.destinationKey === "native_shipping_weight";
  const isNativeImageAltCollection =
    contract.owner === "MEDIAIMAGE" &&
    contract.namespace === "native" &&
    contract.destinationKey === "native_image_alt";
  const isShopifyReference = contract.owner === "PRODUCT" && contract.namespace === "shopify";

  if (!baselineObs.evidenceAvailable) {
    if (isVariantMetafieldOwner || isNativeVariantPrice || isNativeShippingWeight) {
      if (baselineObs.presence === "multiple_variants_hold") {
        return {
          ready: false,
          code: "multiple_variants_hold",
          verifiedActualType: null,
          observedShopifyType: null,
          typeEvidenceSource: null,
          reason: `Product has multiple variants; "${contract.destinationKey}" is held read-only to prevent ambiguous variant/inventory targeting.`
        };
      }
      if (baselineObs.presence === "zero_variants_hold") {
        return {
          ready: false,
          code: "zero_variants_hold",
          verifiedActualType: null,
          observedShopifyType: null,
          typeEvidenceSource: null,
          reason: `Product has zero variants; "${contract.destinationKey}" cannot target a variant or inventory item.`
        };
      }
      if (baselineObs.presence === "invalid_variant_gid") {
        return {
          ready: false,
          code: "invalid_variant_gid",
          verifiedActualType: null,
          observedShopifyType: null,
          typeEvidenceSource: null,
          reason: `Exact Shopify ProductVariant GID is required before authorizing writes on "${contract.destinationKey}".`
        };
      }
      if (isNativeShippingWeight && baselineObs.presence === "unsupported_shipping_weight_unit") {
        return {
          ready: false,
          code: "unsupported_shipping_weight_unit",
          verifiedActualType: null,
          observedShopifyType: null,
          typeEvidenceSource: null,
          reason:
            baselineObs.destinationDefError ||
            `Inventory shipping weight unit on "${contract.destinationKey}" is not "OUNCES"; unit conversion is forbidden.`
        };
      }
      if (isNativeShippingWeight && baselineObs.presence === "invalid_shipping_weight_baseline") {
        return {
          ready: false,
          code: "invalid_shipping_weight_baseline",
          verifiedActualType: null,
          observedShopifyType: null,
          typeEvidenceSource: null,
          reason:
            baselineObs.destinationDefError ||
            `Inventory shipping weight baseline on "${contract.destinationKey}" could not be verified as a canonical OUNCES decimal.`
        };
      }
      if (baselineObs.presence === "unknown_incomplete_read") {
        return {
          ready: false,
          code: isNativeShippingWeight
            ? "incomplete_native_shipping_weight_read"
            : isNativeVariantPrice
              ? "incomplete_native_price_read"
              : "incomplete_variant_metafield_read",
          verifiedActualType: null,
          observedShopifyType: null,
          typeEvidenceSource: null,
          reason: isNativeShippingWeight
            ? baselineObs.destinationDefError ||
              `Single-variant inventory shipping weight baseline is incomplete for "${contract.destinationKey}"; reload product data before editing.`
            : isNativeVariantPrice
              ? `Single-variant price baseline or variant enumeration is incomplete for "${contract.destinationKey}"; reload product data before editing.`
              : `Variant metafield or variant enumeration completeness is "${baselineObs.metafieldsCompleteState}" for "${contract.destinationKey}"; cannot infer absence or authorize writes until variantMetafieldsReadComplete === true.`
        };
      }
      return {
        ready: false,
        code: "missing_variant_baseline_evidence",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Loaded single-variant baseline evidence is required for "${contract.destinationKey}" (current state: ${baselineObs.presence}).`
      };
    }

    if (isNativeImageAltCollection) {
      return {
        ready: false,
        code:
          baselineObs.presence === "unknown_incomplete_read"
            ? "incomplete_media_alt_collection_read"
            : "missing_media_baseline_evidence",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason:
          baselineObs.destinationDefError ||
          `Complete per-photo MediaImage baseline evidence is required for "${contract.destinationKey}" (current state: ${baselineObs.presence}).`
      };
    }

    const isUnknownRead = baselineObs.presence === "unknown_incomplete_read";
    return {
      ready: false,
      code: isUnknownRead ? "incomplete_metafield_read" : "missing_baseline_evidence",
      verifiedActualType: null,
      observedShopifyType: null,
      typeEvidenceSource: null,
      reason: isUnknownRead
        ? `Metafield read completeness is "${baselineObs.metafieldsCompleteState}" for "${contract.destinationKey}"; cannot infer absence or authorize writes until metafieldsReadComplete === true.`
        : `Loaded baseline evidence is required for "${contract.destinationKey}" (current state: ${baselineObs.presence}).`
    };
  }

  if (isVariantMetafieldOwner || isNativeVariantPrice || isNativeShippingWeight) {
    if (
      baselineObs.variantTargetStatus !== "single_variant_verified" ||
      !isExactProductVariantGid(baselineObs.variantId)
    ) {
      return {
        ready: false,
        code: "unverified_single_variant_target",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Single-variant target GID is not verified for "${contract.destinationKey}" (status: ${baselineObs.variantTargetStatus || "unknown"}).`
      };
    }
  }

  if (isNativeVariantPrice) {
    if (
      baselineObs.presence !== "present" ||
      typeof baselineObs.rawValue !== "string" ||
      baselineObs.rawValue.trim() === ""
    ) {
      return {
        ready: false,
        code: "missing_variant_baseline_evidence",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Complete single-variant price baseline string is required before authorizing writes on "${contract.destinationKey}".`
      };
    }
  }

  if (isNativeShippingWeight) {
    if (contract.isClonePolicyExceptionActive !== true) {
      return {
        ready: false,
        code: "task_restricted_shipping_weight_hold",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Destination "${contract.destinationKey}" is task-restricted read-only unless the Stage Test clone policy exception is explicitly active.`
      };
    }
    if (
      baselineObs.presence === "present" &&
      (typeof baselineObs.rawValue !== "string" ||
        !CANONICAL_DECIMAL_WEIGHT_REGEX.test(baselineObs.rawValue) ||
        baselineObs.shippingWeightUnit !== "OUNCES")
    ) {
      return {
        ready: false,
        code: "invalid_shipping_weight_baseline",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Single-variant shipping weight baseline on "${contract.destinationKey}" is not a verified canonical OUNCES decimal string.`
      };
    }
  }

  if (isNativeImageAltCollection) {
    if (contract.isClonePolicyExceptionActive !== true) {
      return {
        ready: false,
        code: "future_batch_media_alt_descriptor_hold",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Destination "${contract.destinationKey}" is a read-only media alt descriptor unless the Stage Test clone policy exception is explicitly active.`
      };
    }
    if (baselineObs.mediaReadCompleteState !== "complete") {
      return {
        ready: false,
        code: "incomplete_media_alt_collection_read",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Complete MediaImage collection baseline is required before authorizing writes on "${contract.destinationKey}".`
      };
    }
    if (baselineObs.isEmptyMediaCollection === true || baselineObs.mediaCount === 0) {
      return {
        ready: false,
        code: "empty_media_image_collection",
        verifiedActualType: null,
        observedShopifyType: "native",
        typeEvidenceSource: null,
        reason: `Product has 0 verified MediaImage nodes; "${contract.destinationKey}" cannot stage or write per-photo alt text.`
      };
    }
    if (
      baselineObs.presence !== "present" ||
      typeof baselineObs.rawValue !== "string" ||
      !Array.isArray(baselineObs.mediaImageGids) ||
      baselineObs.mediaImageGids.length === 0
    ) {
      return {
        ready: false,
        code: "missing_media_baseline_evidence",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Verified per-photo MediaImage GID list is missing for "${contract.destinationKey}".`
      };
    }
  }

  if (baselineObs.metafieldsCompleteState !== "complete") {
    return {
      ready: false,
      code: isVariantMetafieldOwner ? "variant_metafields_read_not_complete" : "metafields_read_not_complete",
      verifiedActualType: null,
      observedShopifyType: null,
      typeEvidenceSource: null,
      reason: isVariantMetafieldOwner
        ? `Variant metafield enumeration is "${baselineObs.metafieldsCompleteState}" (requires variantMetafieldsReadComplete === true) before authorizing writes on "${contract.destinationKey}".`
        : `Product metafield enumeration is "${baselineObs.metafieldsCompleteState}" (requires metafieldsReadComplete === true) before authorizing writes on "${contract.destinationKey}".`
    };
  }

  if (baselineObs.destinationDefError) {
    return {
      ready: false,
      code: "destination_definition_error",
      verifiedActualType: null,
      observedShopifyType: null,
      typeEvidenceSource: null,
      reason: `Definition/constraint error on "${contract.destinationKey}": ${baselineObs.destinationDefError}`
    };
  }

  if (baselineObs.defsCompleteState !== "complete") {
    return {
      ready: false,
      code: isVariantMetafieldOwner ? "variant_definitions_read_not_complete" : "definitions_read_not_complete",
      verifiedActualType: null,
      observedShopifyType: null,
      typeEvidenceSource: null,
      reason: isVariantMetafieldOwner
        ? `Live PRODUCTVARIANT metafield definition read is "${baselineObs.defsCompleteState}" (requires variantDefsReadComplete === true) before authorizing writes on "${contract.destinationKey}".`
        : `Live PRODUCT metafield definition read is "${baselineObs.defsCompleteState}" (requires defsReadComplete === true) before authorizing writes on "${contract.destinationKey}".`
    };
  }

  const liveDefType = baselineObs.liveDefType;
  const storedType = baselineObs.storedType;

  if (isShopifyReference) {
    if (baselineObs.productCategoryCompleteState !== "complete") {
      return {
        ready: false,
        code: "product_category_read_not_complete",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Product category read is "${baselineObs.productCategoryCompleteState}" for "${contract.destinationKey}"; cannot verify category constraint eligibility.`
      };
    }

    if (!liveDefType) {
      return {
        ready: false,
        code: "missing_type_evidence",
        verifiedActualType: null,
        observedShopifyType: null,
        typeEvidenceSource: null,
        reason: `Missing live PRODUCT metafield definition for "${contract.destinationKey}". Standardized reference attributes require a live PRODUCT definition (never inferred from static contracts or stored values alone).`
      };
    }

    if (liveDefType !== "list.metaobject_reference") {
      return {
        ready: false,
        code: "contract_type_mismatch",
        verifiedActualType: null,
        observedShopifyType: liveDefType,
        typeEvidenceSource: null,
        reason: `Type mismatch on "${contract.destinationKey}": expected live definition "list.metaobject_reference", but Shopify reports "${liveDefType}".`
      };
    }

    if (storedType && storedType !== "list.metaobject_reference") {
      return {
        ready: false,
        code: "live_vs_stored_type_conflict",
        verifiedActualType: null,
        observedShopifyType: storedType,
        typeEvidenceSource: null,
        reason: `Type conflict on "${contract.destinationKey}": live definition is "list.metaobject_reference" but stored metafield is "${storedType}".`
      };
    }

    const catElig = baselineObs.categoryEligibility;
    if (!catElig || catElig.isComplete !== true) {
      return {
        ready: false,
        code: "category_eligibility_incomplete",
        verifiedActualType: null,
        observedShopifyType: liveDefType,
        typeEvidenceSource: null,
        reason:
          catElig?.reason ||
          `Category constraint eligibility check did not complete for "${contract.destinationKey}".`
      };
    }

    if (catElig.isEligible !== true) {
      return {
        ready: false,
        code: "destination_definition_error",
        verifiedActualType: null,
        observedShopifyType: liveDefType,
        typeEvidenceSource: null,
        reason:
          catElig.reason ||
          `Product category is not eligible for standardized attribute "${contract.destinationKey}".`
      };
    }

    if (!isExactMetaobjectDefinitionGid(baselineObs.restrictedMetaobjectDefinitionId)) {
      return {
        ready: false,
        code: "missing_restricted_metaobject_definition",
        verifiedActualType: null,
        observedShopifyType: liveDefType,
        typeEvidenceSource: null,
        reason: `Live PRODUCT definition for "${contract.destinationKey}" is missing a valid metaobject_definition_id restriction.`
      };
    }

    if (baselineObs.presence === "present") {
      const storedCheck = inspectStoredReferenceListRawValue(baselineObs.rawValue);
      if (!storedCheck.valid) {
        return {
          ready: false,
          code: "invalid_stored_reference_list",
          verifiedActualType: null,
          observedShopifyType: liveDefType,
          typeEvidenceSource: null,
          reason: `Existing stored reference list on "${contract.destinationKey}" could not be parsed safely: ${storedCheck.error}`
        };
      }
    }

    return {
      ready: true,
      code: "type_and_completeness_verified",
      verifiedActualType: "list.metaobject_reference",
      observedShopifyType: "list.metaobject_reference",
      typeEvidenceSource: storedType
        ? "live_definition_and_stored"
        : "live_definition",
      restrictedMetaobjectDefinitionId: baselineObs.restrictedMetaobjectDefinitionId,
      reason: null
    };
  }

  const reviewedExactContractType =
    !isVariantMetafieldOwner &&
    !isNativeVariantPrice &&
    !isNativeShippingWeight &&
    !isNativeImageAltCollection &&
    contract.owner === "PRODUCT" &&
    contract.namespace === "custom" &&
    contract.isWritableInBatch1 === true &&
    contract.destinationKey !== "custom.is_ooak"
      ? contract.reviewedExactContractType || null
      : null;

  if (!liveDefType && !storedType) {
    if (reviewedExactContractType) {
      const allowedTypesForContract =
        Array.isArray(contract.allowedTypes) && contract.allowedTypes.length > 0
          ? contract.allowedTypes
          : [contract.expectedType];
      if (!allowedTypesForContract.includes(reviewedExactContractType)) {
        return {
          ready: false,
          code: "contract_type_mismatch",
          verifiedActualType: null,
          observedShopifyType: null,
          typeEvidenceSource: null,
          reason: `Type mismatch on "${contract.destinationKey}": contract allows [${allowedTypesForContract.join(", ")}], but reviewed contract specifies "${reviewedExactContractType}".`
        };
      }
      return {
        ready: true,
        code: "type_and_completeness_verified",
        verifiedActualType: reviewedExactContractType,
        observedShopifyType: null,
        typeEvidenceSource: "reviewed_exact_contract",
        reason: null
      };
    }

    return {
      ready: false,
      code: "missing_type_evidence",
      verifiedActualType: null,
      observedShopifyType: null,
      typeEvidenceSource: null,
      reason: `Neither live ${contract.owner} metafield definition nor stored metafield type is present for "${contract.destinationKey}". Guessing a type or creating a definition is forbidden.`
    };
  }

  if (liveDefType && storedType && liveDefType !== storedType) {
    return {
      ready: false,
      code: "live_vs_stored_type_conflict",
      verifiedActualType: null,
      observedShopifyType: null,
      typeEvidenceSource: null,
      reason: `Type conflict on "${contract.destinationKey}": live definition is "${liveDefType}" but stored metafield is "${storedType}".`
    };
  }

  const observedShopifyType = liveDefType || storedType;

  if (reviewedExactContractType && observedShopifyType !== reviewedExactContractType) {
    return {
      ready: false,
      code: "contract_type_mismatch",
      verifiedActualType: null,
      observedShopifyType,
      typeEvidenceSource: null,
      reason: `Type conflict on "${contract.destinationKey}": observed Shopify type is "${observedShopifyType}", which conflicts with reviewed destination contract "${reviewedExactContractType}".`
    };
  }

  const allowedTypes = Array.isArray(contract.allowedTypes) && contract.allowedTypes.length > 0
    ? contract.allowedTypes
    : [contract.expectedType];

  if (!allowedTypes.includes(observedShopifyType)) {
    return {
      ready: false,
      code: "contract_type_mismatch",
      verifiedActualType: null,
      observedShopifyType,
      typeEvidenceSource: null,
      reason: `Type mismatch on "${contract.destinationKey}": contract allows [${allowedTypes.join(", ")}], but Shopify reports "${observedShopifyType}".`
    };
  }

  const typeEvidenceSource =
    liveDefType && storedType
      ? "live_definition_and_stored"
      : liveDefType
        ? "live_definition"
        : "stored_metafield";

  return {
    ready: true,
    code: "type_and_completeness_verified",
    verifiedActualType: observedShopifyType,
    observedShopifyType,
    typeEvidenceSource,
    reason: null
  };
}