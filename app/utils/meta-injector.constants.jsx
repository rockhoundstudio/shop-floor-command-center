// ==========================================================================
// ROCKHOUND STUDIO — BENCH CONSTANTS & DROPDOWNS
// File: app/utils/meta-injector.constants.jsx
// (Consolidated Field Catalog Architecture — Universal All-Product Contract)
// ==========================================================================

import {
  REMOVED_PARKED_CANONICAL_IDENTITY_LIST,
  REMOVED_PARKED_DESTINATION_LIST,
  REMOVED_PARKED_CUSTOM_INPUT_ALIAS_LIST,
  REMOVED_PARKED_CANONICAL_IDENTITIES,
  REMOVED_PARKED_DESTINATIONS,
  REMOVED_PARKED_CUSTOM_INPUT_ALIASES,
  UNIVERSAL_CAPABILITY_CONTRACT,
  OWNER_IDENTITY_REGISTRY,
  APPROVED_MEASUREMENT_ADDITIONS,
  REGISTRY_BY_OWNER_IDENTITY,
  PRIMARY_CANDIDATE_DESTINATIONS,
  COMPATIBILITY_REPRESENTATIONS,
  EXCLUDED_INPUT_ENTRIES,
  DUPLICATE_ALIAS_ENTRIES,
  PROTECTED_DATA_ENTRIES,
  UNVERIFIED_PROPOSED_MEASUREMENT_KEYS,
  PRODUCER_ALIGNMENT_PENDING_KEYS,
  TAB3_PARKED_DRAWER_HEADING,
  FIELD_CATALOG,
  isCanonicalCapabilityField,
  CANONICAL_CAPABILITY_FIELDS,
  COMPATIBILITY_ADAPTER_FIELDS,
  EXCLUDED_CATALOG_FIELDS,
  DUPLICATE_ALIAS_CATALOG_FIELDS,
} from "./meta-injector.field-catalog.jsx";

export {
  REMOVED_PARKED_CANONICAL_IDENTITY_LIST,
  REMOVED_PARKED_DESTINATION_LIST,
  REMOVED_PARKED_CUSTOM_INPUT_ALIAS_LIST,
  REMOVED_PARKED_CANONICAL_IDENTITIES,
  REMOVED_PARKED_DESTINATIONS,
  REMOVED_PARKED_CUSTOM_INPUT_ALIASES,
  UNIVERSAL_CAPABILITY_CONTRACT,
  OWNER_IDENTITY_REGISTRY,
  APPROVED_MEASUREMENT_ADDITIONS,
  REGISTRY_BY_OWNER_IDENTITY,
  PRIMARY_CANDIDATE_DESTINATIONS,
  COMPATIBILITY_REPRESENTATIONS,
  EXCLUDED_INPUT_ENTRIES,
  DUPLICATE_ALIAS_ENTRIES,
  PROTECTED_DATA_ENTRIES,
  UNVERIFIED_PROPOSED_MEASUREMENT_KEYS,
  PRODUCER_ALIGNMENT_PENDING_KEYS,
  TAB3_PARKED_DRAWER_HEADING,
  FIELD_CATALOG,
  isCanonicalCapabilityField,
  CANONICAL_CAPABILITY_FIELDS,
  COMPATIBILITY_ADAPTER_FIELDS,
  EXCLUDED_CATALOG_FIELDS,
  DUPLICATE_ALIAS_CATALOG_FIELDS,
};

// 🟢 TEMPORARY DEVELOPMENT AUDIT OVERRIDE
// Ensures every approved canonical template capability remains visible in UI audit views
// without unlocking writes, fabricating applicability, or exposing hidden compatibility adapters.
export const DEV_SHOW_ALL_TEMPLATE_FIELDS = true;

export const STUDIO_DEFAULTS = {
  is_ooak: "true",
  is_one_of_a_kind: "true",
  treated: "Untreated — Natural",
  google_age_group: "adult",
  google_target_gender: "unisex",
  google_condition: "new",
};

export const DROPDOWN_OPTIONS = {};

DROPDOWN_OPTIONS.stone_family = [
  { label: "Agate", value: "Agate" },
  { label: "Amazonite", value: "Amazonite" },
  { label: "Amethyst", value: "Amethyst" },
  { label: "Andesite", value: "Andesite" },
  { label: "Apatite", value: "Apatite" },
  { label: "Aquamarine", value: "Aquamarine" },
  { label: "Argillite", value: "Argillite" },
  { label: "Aventurine", value: "Aventurine" },
  { label: "Azurite", value: "Azurite" },
  { label: "Basalt", value: "Basalt" },
  { label: "Beryl", value: "Beryl" },
  { label: "Biggs Jasper", value: "Biggs Jasper" },
  { label: "Bloodstone", value: "Bloodstone" },
  { label: "Blue Lace Agate", value: "Blue Lace Agate" },
  { label: "Botswana Agate", value: "Botswana Agate" },
  { label: "Brecciated Jasper", value: "Brecciated Jasper" },
  { label: "Brecciated Quartz", value: "Brecciated Quartz" },
  { label: "Bumblebee Jasper", value: "Bumblebee Jasper" },
  { label: "Calcite", value: "Calcite" },
  { label: "Carnelian", value: "Carnelian" },
  { label: "Chalcedony", value: "Chalcedony" },
  { label: "Charoite", value: "Charoite" },
  { label: "Chrysocolla", value: "Chrysocolla" },
  { label: "Chrysoprase", value: "Chrysoprase" },
  { label: "Citrine", value: "Citrine" },
  { label: "Copper", value: "Copper" },
  { label: "Crazy Lace Agate", value: "Crazy Lace Agate" },
  { label: "Dallasite", value: "Dallasite" },
  { label: "Dalmatian Stone", value: "Dalmatian Stone" },
  { label: "Dendritic Agate", value: "Dendritic Agate" },
  { label: "Dumortierite", value: "Dumortierite" },
  { label: "Ellensburg Blue Agate", value: "Ellensburg Blue Agate" },
  { label: "Feldspar", value: "Feldspar" },
  { label: "Fire Agate", value: "Fire Agate" },
  { label: "Fluorite", value: "Fluorite" },
  { label: "Garnet", value: "Garnet" },
  { label: "Gold", value: "Gold" },
  { label: "Gold Sheen Obsidian", value: "Gold Sheen Obsidian" },
  { label: "Granite", value: "Granite" },
  { label: "Hawk's Eye", value: "Hawk's Eye" },
  { label: "Hematite", value: "Hematite" },
  { label: "Hornblende", value: "Hornblende" },
  { label: "Howlite", value: "Howlite" },
  { label: "Ironstone", value: "Ironstone" },
  { label: "Ironstone Matrix", value: "Ironstone Matrix" },
  { label: "Jadeite", value: "Jadeite" },
  { label: "Jasper", value: "Jasper" },
  { label: "Kambaba Jasper", value: "Kambaba Jasper" },
  { label: "Kyanite", value: "Kyanite" },
  { label: "Labradorite", value: "Labradorite" },
  { label: "Lace Agate", value: "Lace Agate" },
  { label: "Lapis Lazuli", value: "Lapis Lazuli" },
  { label: "Larvikite", value: "Larvikite" },
  { label: "Lepidolite", value: "Lepidolite" },
  { label: "Magnesite", value: "Magnesite" },
  { label: "Mahogany Obsidian", value: "Mahogany Obsidian" },
  { label: "Malachite", value: "Malachite" },
  { label: "Montana Agate", value: "Montana Agate" },
  { label: "Mookaite", value: "Mookaite" },
  { label: "Moonstone", value: "Moonstone" },
  { label: "Morrisonite", value: "Morrisonite" },
  { label: "Moss Agate", value: "Moss Agate" },
  { label: "Nephrite", value: "Nephrite" },
  { label: "Obsidian", value: "Obsidian" },
  { label: "Ocean Jasper", value: "Ocean Jasper" },
  { label: "Onyx Marble", value: "Onyx Marble" },
  { label: "Owyhee Jasper", value: "Owyhee Jasper" },
  { label: "Petrified Wood", value: "Petrified Wood" },
  { label: "Picture Jasper", value: "Picture Jasper" },
  { label: "Pietersite", value: "Pietersite" },
  { label: "Plume Agate", value: "Plume Agate" },
  { label: "Prasiolite", value: "Prasiolite" },
  { label: "Prehnite", value: "Prehnite" },
  { label: "Pumice", value: "Pumice" },
  { label: "Pyrite", value: "Pyrite" },
  { label: "Quartz", value: "Quartz" },
  { label: "Quartzite", value: "Quartzite" },
  { label: "Rainbow Obsidian", value: "Rainbow Obsidian" },
  { label: "Red Jasper", value: "Red Jasper" },
  { label: "Rhodochrosite", value: "Rhodochrosite" },
  { label: "Rhodonite", value: "Rhodonite" },
  { label: "Rhyolite", value: "Rhyolite" },
  { label: "Rose Quartz", value: "Rose Quartz" },
  { label: "Rutilated Quartz", value: "Rutilated Quartz" },
  { label: "Serpentine", value: "Serpentine" },
  { label: "Silver", value: "Silver" },
  { label: "Silver Sheen Obsidian", value: "Silver Sheen Obsidian" },
  { label: "Smithsonite", value: "Smithsonite" },
  { label: "Smoky Quartz", value: "Smoky Quartz" },
  { label: "Snowflake Obsidian", value: "Snowflake Obsidian" },
  { label: "Sodalite", value: "Sodalite" },
  { label: "Spinel", value: "Spinel" },
  { label: "Star Garnet", value: "Star Garnet" },
  { label: "Sunstone", value: "Sunstone" },
  { label: "Thunderegg", value: "Thunderegg" },
  { label: "Tiger's Eye", value: "Tiger's Eye" },
  { label: "Topaz", value: "Topaz" },
  { label: "Tourmalinated Quartz", value: "Tourmalinated Quartz" },
  { label: "Tourmaline", value: "Tourmaline" },
  { label: "Tree Agate", value: "Tree Agate" },
  { label: "Turquoise", value: "Turquoise" },
  { label: "Unakite", value: "Unakite" },
  { label: "Variscite", value: "Variscite" },
  { label: "Yellow Jasper", value: "Yellow Jasper" },
];

DROPDOWN_OPTIONS.surface_finish = [
  { label: "High Polish", value: "High Polish" },
  { label: "Satin Polish", value: "Satin Polish" },
  { label: "Matte", value: "Matte" },
  { label: "Waxy", value: "Waxy" },
  { label: "Waxy to Dull", value: "Waxy to Dull" },
  { label: "Vitreous to Pearly", value: "Vitreous to Pearly" },
  { label: "Natural / Rough", value: "Natural / Rough" },
  { label: "Tumbled", value: "Tumbled" }
];

DROPDOWN_OPTIONS.is_ooak = [
  { label: "Yes — one of a kind", value: "true" },
  { label: "No", value: "No" }
];

DROPDOWN_OPTIONS.is_one_of_a_kind = DROPDOWN_OPTIONS.is_ooak;

DROPDOWN_OPTIONS.treated = [
  { label: "Untreated — Natural", value: "Untreated — Natural" },
  { label: "Stabilized", value: "Stabilized" },
  { label: "Dyed", value: "Dyed" },
  { label: "Resined", value: "Resined" },
  { label: "Enhanced", value: "Enhanced" }
];

DROPDOWN_OPTIONS.found_object = [
  { label: "Yes — found in the wild", value: "true" },
  { label: "No — purchased rough", value: "No — purchased rough" }
];

DROPDOWN_OPTIONS.setting_ready = [
  { label: "Yes", value: "true" },
  { label: "No", value: "No" }
];

DROPDOWN_OPTIONS.bail_included = [
  { label: "Yes", value: "true" },
  { label: "No", value: "No" }
];

DROPDOWN_OPTIONS.chain_material = [
  { label: "Silver Plated Snake Chain", value: "Silver Plated Snake Chain" },
  { label: "Gold Plated Snake Chain", value: "Gold Plated Snake Chain" },
  { label: "Sterling Silver Chain", value: "Sterling Silver Chain" },
  { label: "Cord", value: "Cord" },
  { label: "Black Cord", value: "Black Cord" },
  { label: "Brown Cord", value: "Brown Cord" },
  { label: "Tan Cord", value: "Tan Cord" },
  { label: "Ivory Cord", value: "Ivory Cord" },
  { label: "White Cord", value: "White Cord" },
  { label: "Gold Cord", value: "Gold Cord" },
  { label: "Red Cord", value: "Red Cord" },
  { label: "Burgundy Cord", value: "Burgundy Cord" },
  { label: "Steel Blue Cord", value: "Steel Blue Cord" },
  { label: "Purple Cord", value: "Purple Cord" },
  { label: "Olive Green Cord", value: "Olive Green Cord" },
  { label: "None", value: "None" }
];

// 🟢 DERIVED EXPORTS (Retained for existing callers)

export const TARGET_KEYS = FIELD_CATALOG
  .filter(f => f.targetIndex !== undefined)
  .sort((a, b) => a.targetIndex - b.targetIndex)
  .map(f => f.key);

export const ROCKHOUND_FIELDS = FIELD_CATALOG
  .filter(f => f.rockhoundIndex !== undefined)
  .sort((a, b) => a.rockhoundIndex - b.rockhoundIndex)
  .map(f => {
    const field = {
      key: f.key,
      label: f.rockhoundLabel || f.label
    };
    if (f.rockhoundConfig?.type) field.type = f.rockhoundConfig.type;
    if (f.rockhoundConfig?.isDropdown) field.isDropdown = true;
    if (f.rockhoundConfig?.multiline) field.multiline = true;
    return field;
  });

const GROUP_DEFINITIONS = [
  { heading: "Core Ignition & Lore", color: "#2E7D32", id: "green" },
  { heading: "Physical Specs & Lapidary Bench", color: "#1565C0", id: "blue" },
  { heading: "Geo-Vault Science", color: "#00695C", id: "teal" },
  { heading: "Jewelry & Hardware Settings", color: "#6A1B9A", id: "purple" },
  { heading: "Google Channels & Attributes", color: "#F9A825", id: "yellow" }
];

export const FULL_META_GROUPS = GROUP_DEFINITIONS.map(groupDef => {
  const groupFields = FIELD_CATALOG.filter(f => f.colorGroup === groupDef.id && f.uiConfig !== undefined);
  return {
    heading: groupDef.heading,
    color: groupDef.color,
    fields: groupFields.map(f => {
      const field = {
        key: f.key,
        label: f.label,
        type: f.uiConfig.type
      };
      if (f.uiConfig.multiline) field.multiline = true;
      return field;
    })
  };
});

export const METAFIELD_CONFIG = FIELD_CATALOG
  .filter(f => f.metaConfig !== undefined && f.metaConfig.definitionVerified !== false)
  .map(f => ({
    namespace: f.metaConfig.namespace || "custom",
    key: f.metaKey || f.key,
    type: f.metaConfig.type,
    label: f.label,
    colorGroup: f.colorGroup,
    options: f.optionsKey ? DROPDOWN_OPTIONS[f.optionsKey] : []
  }));

const TEMPLATE_GROUP_DEFINITIONS = [
  { heading: "Identity", color: "#2E7D32" },
  { heading: "Origin and collection", color: "#1565C0" },
  { heading: "Appearance and character", color: "#00695C" },
  { heading: "Manual measurements", color: "#6A1B9A" },
  { heading: "Treatment", color: "#F9A825" },
  { heading: "Conditional setting/accessory facts", color: "#D84315" },
  { heading: "Geology", color: "#4E342E" },
  { heading: "Other", color: "#424242" },
  { heading: "Standardized Attributes", color: "#546E7A" },
  { heading: "Native and Staging Roles", color: "#37474F" }
];

function projectCatalogFieldForTemplateGroup(f) {
  const isVariantOwned =
    f.owner === "variant_metafield" ||
    (f.registryOwner === "PRODUCTVARIANT" && f.owner !== "native" && f.namespace !== "native");
  const resolvedNamespace =
    f.namespace ||
    (typeof f.registryIdentity === "string" && f.registryIdentity.includes(".")
      ? f.registryIdentity.split(".")[0]
      : "custom");
  const resolvedMetaKey =
    f.metaKey ||
    (typeof f.registryIdentity === "string" && f.registryIdentity.includes(".")
      ? f.registryIdentity.split(".").slice(1).join(".")
      : f.key);
  const resolvedOwner =
    f.owner || (isVariantOwned ? "variant_metafield" : "metafield");
  const resolvedType =
    resolvedOwner === "native" || resolvedNamespace === "native"
      ? (f.type || "native")
      : (f.metaConfig?.type || f.type || "single_line_text_field");

  return {
    key: f.key,
    label: f.label,
    namespace: resolvedNamespace,
    owner: resolvedOwner,
    role: f.role || "custom_fact",
    applicability: f.applicability || "all",
    mappingStatus: f.mappingStatus || "active",
    metaKey: resolvedMetaKey,
    type: resolvedType,
    registryOwner: f.registryOwner || "PRODUCT",
    registryIdentity: f.registryIdentity || `${resolvedNamespace}.${resolvedMetaKey}`,
    registryRole: f.registryRole || "PRIMARY_CANDIDATE_DESTINATION",
    ...(f.capabilityNumber !== undefined ? { capabilityNumber: f.capabilityNumber } : {}),
    ...(f.unit !== undefined ? { unit: f.unit } : {}),
    ...(f.storageVerified !== undefined ? { storageVerified: f.storageVerified } : {}),
    ...(f.writerVerified !== undefined ? { writerVerified: f.writerVerified } : {}),
    ...(f.producerAlignmentPending !== undefined ? { producerAlignmentPending: f.producerAlignmentPending } : {}),
    ...(f.capabilityNote ? { capabilityNote: f.capabilityNote } : {}),
    ...(f.expandsToMediaControls ? { expandsToMediaControls: true } : {}),
    ...(f.control ? { control: f.control } : {}),
    ...(f.optionsKey ? { optionsKey: f.optionsKey } : {}),
    ...(f.canonicalTarget ? { canonicalTarget: f.canonicalTarget } : {})
  };
}

// Normal template projection built strictly from the 62 canonical capabilities (57 core + 5 measurement additions),
// excluding compatibility adapters, source-context, staging, protected, and retired copies.
export const PRODUCT_TEMPLATE_GROUPS = TEMPLATE_GROUP_DEFINITIONS.map(groupDef => {
  const groupFields = FIELD_CATALOG
    .filter(f => f.templateGroup === groupDef.heading && isCanonicalCapabilityField(f))
    .map(projectCatalogFieldForTemplateGroup);
  return {
    heading: groupDef.heading,
    color: groupDef.color,
    fields: groupFields
  };
});

// Tab 3 Complete Inspectable Inventory (64 logical slots = 62 canonical working slots + 2 surviving parked/excluded entries).
// Reconciled directly from EXCLUDED_INPUT_ENTRIES in registry order so surviving parked entries are owner-aware and unique.
const TAB3_PARKED_TEMPLATE_FIELDS = Object.freeze(
  EXCLUDED_INPUT_ENTRIES.map(regEntry => {
    const matchedCatalogEntry = FIELD_CATALOG.find(
      f =>
        f.registryRole === "EXCLUDED_INPUT" &&
        f.registryOwner === regEntry.owner &&
        f.registryIdentity === regEntry.identity
    );
    if (matchedCatalogEntry) {
      return Object.freeze({
        ...projectCatalogFieldForTemplateGroup(matchedCatalogEntry),
        templateGroup: TAB3_PARKED_DRAWER_HEADING,
        mappingStatus: "pending_read_only",
        isParkedExcluded: true
      });
    }
    const dotIndex = regEntry.identity.indexOf(".");
    const fallbackNamespace = dotIndex > 0 ? regEntry.identity.slice(0, dotIndex) : "custom";
    const fallbackMetaKey = dotIndex > 0 ? regEntry.identity.slice(dotIndex + 1) : regEntry.identity;
    return Object.freeze({
      key: regEntry.identity,
      label: fallbackMetaKey
        .replace(/[_-]/g, " ")
        .replace(/\b\w/g, c => c.toUpperCase()),
      namespace: fallbackNamespace,
      owner: regEntry.owner === "PRODUCTVARIANT" ? "variant_metafield" : "metafield",
      role: "parked_excluded",
      applicability: "parked_excluded",
      mappingStatus: "pending_read_only",
      metaKey: fallbackMetaKey,
      type: "single_line_text_field",
      registryOwner: regEntry.owner,
      registryIdentity: regEntry.identity,
      registryRole: "EXCLUDED_INPUT",
      templateGroup: TAB3_PARKED_DRAWER_HEADING,
      isParkedExcluded: true
    });
  })
);

export const TAB3_INSPECTABLE_TEMPLATE_GROUPS = Object.freeze([
  ...PRODUCT_TEMPLATE_GROUPS,
  Object.freeze({
    heading: TAB3_PARKED_DRAWER_HEADING,
    color: "#616161",
    isParkedGroup: true,
    fields: TAB3_PARKED_TEMPLATE_FIELDS
  })
]);

// ==========================================================================
// PURE TEMPLATE AUDIT COUNT & EXPLICIT APPLICABILITY HELPERS
// ==========================================================================

const isGeneralAltCompatibilityRowKey = (rawKey) =>
  rawKey === "custom.alt_text" || rawKey === "alt_text";

/**
- Pure helper that computes logical capability counts, group subtotals, actual rendered-row
- counts, and explicit media-expansion, compatibility-row, and non-media row discrepancies
- without hardcoding 62 or substituting group.fields.length for missing rendered measurements.
 *
- When an existing `custom.alt_text` compatibility row is rendered alongside `native_image_alt`
- controls, it is counted accurately in `renderedCount` / `totalRenderedRows` and tracked
- explicitly in `compatibilityRowCount` (and group `compatibilityRenderedCount`) so it never
- inflates logical capability counts, never inflates `mediaControlCount`
- (per-photo alt rows), and never produces a false `nonMediaDiscrepancy`.
 *
- @param {Array} templateGroups - Array of template group objects (defaults to PRODUCT_TEMPLATE_GROUPS).
- @param {Object|null} renderedMeasurements - Optional consumer-supplied measurements:
-   - renderedCountByGroup: { [groupHeading]: number }
-   - renderedKeysByGroup: { [groupHeading]: string[] }
-   - mediaControlCount: number (actual rendered per-image native_image_alts_* controls)
-   - hasZeroImagePlaceholder: boolean (whether 1 zero-image native_image_alt placeholder row is rendered)
-   - compatibilityRowCount: number (optional explicit count of rendered compatibility rows such as custom.alt_text)
 */
export function computeTemplateAuditCounts(
  templateGroups = PRODUCT_TEMPLATE_GROUPS,
  renderedMeasurements = null
) {
  const safeGroups = Array.isArray(templateGroups) ? templateGroups : [];
  const hasMeasurementsObj =
    renderedMeasurements !== null &&
    renderedMeasurements !== undefined &&
    typeof renderedMeasurements === "object";

  const renderedCountByGroup =
    hasMeasurementsObj &&
    renderedMeasurements.renderedCountByGroup &&
    typeof renderedMeasurements.renderedCountByGroup === "object"
      ? renderedMeasurements.renderedCountByGroup
      : null;

  const renderedKeysByGroup =
    hasMeasurementsObj &&
    renderedMeasurements.renderedKeysByGroup &&
    typeof renderedMeasurements.renderedKeysByGroup === "object"
      ? renderedMeasurements.renderedKeysByGroup
      : null;

  let totalLogicalCapabilities = 0;
  let totalLogicalImageAltCapabilities = 0;
  let totalRenderedRows = 0;
  let measuredGroupCount = 0;
  let unmeasuredGroupCount = 0;
  let observedMediaControlCount =
    hasMeasurementsObj && typeof renderedMeasurements.mediaControlCount === "number" && Number.isFinite(renderedMeasurements.mediaControlCount)
      ? Math.max(0, Math.floor(renderedMeasurements.mediaControlCount))
      : null;
  let observedZeroImagePlaceholder =
    hasMeasurementsObj && typeof renderedMeasurements.hasZeroImagePlaceholder === "boolean"
      ? renderedMeasurements.hasZeroImagePlaceholder
      : null;
  let observedCompatibilityRowCount =
    hasMeasurementsObj && typeof renderedMeasurements.compatibilityRowCount === "number" && Number.isFinite(renderedMeasurements.compatibilityRowCount)
      ? Math.max(0, Math.floor(renderedMeasurements.compatibilityRowCount))
      : null;

  let derivedMediaControlsFromKeys = 0;
  let derivedPlaceholderFromKeys = false;
  let derivedCompatibilityRowsFromKeys = 0;
  let sawAnyKeysList = false;

  const groupSubtotals = safeGroups.map((group) => {
    const heading = group?.heading || "Unnamed Group";
    const fields = Array.isArray(group?.fields) ? group.fields : [];
    const logicalCount = fields.length;
    const logicalImageAltCount = fields.filter(
      (f) => f && (f.key === "native_image_alt" || f.registryIdentity === "native_image_alt" || f.expandsToMediaControls === true)
    ).length;

    totalLogicalCapabilities += logicalCount;
    totalLogicalImageAltCapabilities += logicalImageAltCount;

    let groupRenderedCount = null;
    let groupRenderedKeys = null;
    let groupCompatibilityRenderedCount = null;

    if (renderedKeysByGroup && Array.isArray(renderedKeysByGroup[heading])) {
      sawAnyKeysList = true;
      groupRenderedKeys = renderedKeysByGroup[heading];
      groupRenderedCount = groupRenderedKeys.length;
      groupCompatibilityRenderedCount = 0;
      groupRenderedKeys.forEach((k) => {
        if (typeof k === "string") {
          if (k.startsWith("native_image_alts_")) {
            derivedMediaControlsFromKeys += 1;
          } else if (k === "native_image_alt") {
            derivedPlaceholderFromKeys = true;
          } else if (isGeneralAltCompatibilityRowKey(k)) {
            derivedCompatibilityRowsFromKeys += 1;
            groupCompatibilityRenderedCount += 1;
          }
        }
      });
    } else if (
      renderedCountByGroup &&
      typeof renderedCountByGroup[heading] === "number" &&
      Number.isFinite(renderedCountByGroup[heading])
    ) {
      groupRenderedCount = Math.max(0, Math.floor(renderedCountByGroup[heading]));
    }

    const isMeasured = groupRenderedCount !== null;
    if (isMeasured) {
      measuredGroupCount += 1;
      totalRenderedRows += groupRenderedCount;
    } else {
      unmeasuredGroupCount += 1;
    }

    // For groups without native_image_alt, any difference between canonical rendered rows and logical slots is a non-media discrepancy.
    // When rendered keys are provided, exclude native_image_alt, per-image native_image_alts_*, and the existing custom.alt_text
    // compatibility row from nonMediaRenderedCount so the compatibility row is accounted for separately without a false discrepancy.
    const nonMediaLogicalCount = logicalCount - logicalImageAltCount;
    let nonMediaRenderedCount = null;
    if (groupRenderedKeys) {
      nonMediaRenderedCount = groupRenderedKeys.filter(
        (k) =>
          typeof k === "string" &&
          k !== "native_image_alt" &&
          !k.startsWith("native_image_alts_") &&
          !isGeneralAltCompatibilityRowKey(k)
      ).length;
    } else if (isMeasured && logicalImageAltCount === 0) {
      nonMediaRenderedCount = groupRenderedCount;
    }

    const nonMediaDiscrepancy =
      nonMediaRenderedCount !== null ? nonMediaRenderedCount - nonMediaLogicalCount : null;

    return {
      heading,
      logicalCount,
      logicalImageAltCount,
      renderedCount: groupRenderedCount,
      compatibilityRenderedCount: groupCompatibilityRenderedCount,
      measurementStatus: isMeasured ? "measured" : "unmeasured",
      delta: isMeasured ? groupRenderedCount - logicalCount : null,
      nonMediaLogicalCount,
      nonMediaRenderedCount,
      nonMediaDiscrepancy
    };
  });

  if (observedMediaControlCount === null && sawAnyKeysList) {
    observedMediaControlCount = derivedMediaControlsFromKeys;
  }
  if (observedZeroImagePlaceholder === null && sawAnyKeysList) {
    observedZeroImagePlaceholder = derivedPlaceholderFromKeys;
  }
  if (observedCompatibilityRowCount === null && sawAnyKeysList) {
    observedCompatibilityRowCount = derivedCompatibilityRowsFromKeys;
  }

  const allGroupsMeasured = safeGroups.length > 0 && unmeasuredGroupCount === 0;
  const anyGroupMeasured = measuredGroupCount > 0;
  const measurementStatus = allGroupsMeasured
    ? "complete"
    : anyGroupMeasured
      ? "partial_incomplete"
      : "unmeasured";

  const imageAltRenderedRows =
    observedMediaControlCount !== null
      ? observedMediaControlCount + (observedZeroImagePlaceholder ? 1 : 0)
      : null;

  const mediaExpansionDelta =
    imageAltRenderedRows !== null
      ? imageAltRenderedRows - totalLogicalImageAltCapabilities
      : null;

  const compatibilityRowDelta =
    observedCompatibilityRowCount !== null ? observedCompatibilityRowCount : 0;

  const totalLogicalMinusRenderedDelta = allGroupsMeasured
    ? totalRenderedRows - totalLogicalCapabilities
    : null;

  const nonMediaRowDiscrepancy =
    allGroupsMeasured && mediaExpansionDelta !== null
      ? totalLogicalMinusRenderedDelta - mediaExpansionDelta - compatibilityRowDelta
      : null;

  return {
    totalLogicalCapabilities,
    totalLogicalImageAltCapabilities,
    totalRenderedRows: allGroupsMeasured ? totalRenderedRows : null,
    partialRenderedRowsSum: anyGroupMeasured ? totalRenderedRows : null,
    measuredGroupCount,
    unmeasuredGroupCount,
    totalGroupCount: safeGroups.length,
    measurementStatus,
    mediaControlCount: observedMediaControlCount,
    hasZeroImagePlaceholder: observedZeroImagePlaceholder,
    compatibilityRowCount: observedCompatibilityRowCount,
    imageAltRenderedRows,
    mediaExpansionDelta,
    compatibilityRowDelta: observedCompatibilityRowCount !== null ? compatibilityRowDelta : null,
    totalDelta: totalLogicalMinusRenderedDelta,
    nonMediaRowDiscrepancy,
    groupSubtotals
  };
}

/**
- Pure helper that reports Applicable / Inapplicable ONLY when explicit existing evidence
- supports it (e.g., confirmed category eligibility on standardized attributes).
- Never infers Inapplicable from blank, false, or zero values.
 */
export function resolveExplicitApplicabilityState(fieldConfig, evaluationMeta = null) {
  const catElig = evaluationMeta?.categoryEligibility || null;
  if (catElig && catElig.isComplete === true) {
    if (catElig.isEligible === false) {
      return {
        status: "Inapplicable",
        tone: "warning",
        reason: catElig.reason || "Confirmed ineligible for this product's taxonomy category"
      };
    }
    if (catElig.isEligible === true) {
      return {
        status: "Applicable",
        tone: "success",
        reason: catElig.reason || "Confirmed eligible for this product's taxonomy category"
      };
    }
  }

  if (fieldConfig?.applicability === "all_products") {
    return {
      status: "Applicable",
      tone: "success",
      reason: "Universal all-product capability"
    };
  }

  return {
    status: "Not evaluated",
    tone: "info",
    reason: fieldConfig?.applicability
      ? `Scope: ${fieldConfig.applicability} (not evaluated against product instance)`
      : "Applicability not evaluated"
  };
}

export const CHANNEL_REQUIREMENTS = {
  online_store: [
    "piece_name", "primary_medium", "is_ooak", "is_one_of_a_kind",
    "treated", "material", "stone_family",
    "surface_finish", "dimensions_mm", "weight_grams", "origin_story",
    "collection_name", "origin_handle", "origin_page_handle"
  ],
  point_of_sale: [
    "piece_name", "primary_medium", "material", "price",
    "weight_grams", "dimensions_mm"
  ],
  shop_app: [
    "piece_name", "primary_medium", "material", "stone_family",
    "surface_finish", "origin_story",
    "is_ooak", "is_one_of_a_kind", "treated"
  ],
  facebook_instagram: [
    "piece_name", "primary_medium", "material", "price",
    "is_ooak", "is_one_of_a_kind", "treated",
    "surface_finish", "dimensions_mm", "weight_grams"
  ],
  google_youtube: [
    "piece_name", "primary_medium", "material", "price",
    "setting_ready", "bail_included",
    "is_ooak", "is_one_of_a_kind", "treated", "surface_finish",
    "dimensions_mm", "weight_grams", "found_object", "condition",
    "age_group", "target_gender", "color_pattern"
  ],
  inbox: [
    "piece_name", "primary_medium", "material", "price"
  ]
};

export function getFieldStatus(key, value, context = {}) {
  const isFilled = value !== undefined && value !== null && value.toString().trim() !== "";
  if (isFilled) return "green";

  const JEWELRY_ONLY_FIELDS = [
    "jewelry_type", "chain_link_type", "chain_material",
    "jewelry_finding_type", "bail_included", "setting_ready", "wire_material",
    "chain_cord_length_in", "fitting_opening_mm"
  ];

  const ALWAYS_OPTIONAL_FIELDS = [
    "honest_flaws_and_character",
    "secondary_medium", "collection_date", "wire_material",
    "custom_product", "trip_or_series", "alt_text",
    "overall_solid_length_in", "whole_product_weight_grams",
    "chain_cord_length_in", "accessory_dimensions_mm", "fitting_opening_mm"
  ];

  if (ALWAYS_OPTIONAL_FIELDS.includes(key)) return "yellow";

  if (JEWELRY_ONLY_FIELDS.includes(key)) {
    return "yellow";
  }

  const isRequiredByAnyChannel = Object.values(CHANNEL_REQUIREMENTS).some(fields => fields.includes(key));
  if (isRequiredByAnyChannel) return "red";
  return "yellow";
}

// UPGRADED: Kept all original options + added Smart Switch triggers for Tab 1
export const productTypeOptions = [
  "Cabochon", 
  "Pendant (Finished Jewelry)", 
  "Necklace", 
  "Earrings", 
  "Ring / Bezel Setting", 
  "Bracelet", 
  "Wire Wrap (Finished Jewelry)", 
  "Driftwood Art", 
  "Display Specimen", 
  "Collector Piece", 
  "Other"
];

export const collectionLocationOptions = [
  "Spokane River",
  "Yakima Canyon",
  "Yellowstone River",
  "Richardson's Rock Ranch",
  "The 3,000-Mile Run",
  "Nickel Back",
  "Rufus Serpentine",
  "The Shopped Rock",
  "The Gallery"
];

export const EXCLUDED_TITLES = [
  "Black Cord Necklace", 
  "Sterling Silver Pinch Bail"
];

export const COLOR_GROUP_LABELS = {
  green: { label: "Core Ignition & Lore", color: "#2E7D32" },
  blue: { label: "Physical Specs & Bench", color: "#1565C0" },
  teal: { label: "Geo-Vault Science", color: "#00695C" },
  purple: { label: "Jewelry & Hardware", color: "#6A1B9A" },
  yellow: { label: "Google / SEO", color: "#F9A825" }
};

export function normalizeDropdownValue(key, rawValue) {
  if (!rawValue || rawValue.includes("gid://")) return "";
  if (rawValue === undefined || rawValue === null) return "";
  
  const options = DROPDOWN_OPTIONS[key];
  if (!options || options.length === 0) return String(rawValue);
  
  let cleanRaw = String(rawValue);
  if (cleanRaw.startsWith('[') && cleanRaw.endsWith(']')) {
    try {
      const parsed = JSON.parse(cleanRaw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        cleanRaw = String(parsed[0]);
      }
    } catch (e) {
      // Ignore parse failure, fall back to string cleaning below
    }
  }

  const raw = cleanRaw.toLowerCase().trim();
  const match = options.find(opt =>
    String(opt.value).toLowerCase().trim() === raw ||
    String(opt.label).toLowerCase().trim() === raw
  );
  
  return match ? match.value : String(rawValue);
}

export function getLabelForValue(value, metaobjectHandles = {}) {
  if (!value) return "-";

  try {
    const parsed = JSON.parse(value);
    if (Array.isArray(parsed)) {
      return parsed.map(gid => {
        return metaobjectHandles[gid] || gid.split('/').pop();
      }).join(", ");
    }
  } catch (e) {}

  if (typeof value === "string" && value.includes("gid://shopify/Metaobject/")) {
    return metaobjectHandles[value] || value.split('/').pop();
  }

  return value;
}

export const DEFAULT_DROPDOWNS = {
  stone_family: "",
  surface_finish: "",
  is_ooak: "",
  is_one_of_a_kind: "",
  treated: "",
  found_object: "",
  setting_ready: "",
  bail_included: "",
  chain_material: "",
  collection_location: "",
  product_type: ""
};

// ==========================================================================
// PURE BROWSER-SAFE MULTI-CONSUMER TAXONOMY & CHANNEL FLOW CONTRACTS
// ==========================================================================
// Strictly additive, zero server imports, zero network/storage side effects,
// zero dynamic code evaluation (no eval / Function / arbitrary Liquid),
// zero writes, and zero automatic approvals.

export const CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION = "1.0.0";

export const CHANNEL_FLOW_EPISTEMIC_STAGES = Object.freeze({
  SAVED_AT_SOURCE: "SAVED_AT_SOURCE",
  SAVED_WITH_QUALIFICATION: "SAVED_WITH_QUALIFICATION",
  SAVED_REFERENCES_RETAINED: "SAVED_REFERENCES_RETAINED",
  EXPLICIT_NONE_OR_NA: "EXPLICIT_NONE_OR_NA",
  DOCUMENTED_HOLD_OR_PARKED: "DOCUMENTED_HOLD_OR_PARKED",
  CATEGORY_ELIGIBLE_LIVE_DEF: "CATEGORY_ELIGIBLE_LIVE_DEF",
  CATEGORY_INELIGIBLE_LIVE_DEF: "CATEGORY_INELIGIBLE_LIVE_DEF",
  PRESENT_IN_MAPPED_SOURCE: "PRESENT_IN_MAPPED_SOURCE",
  SIMULATED_SOURCE_OUTPUT: "SIMULATED_SOURCE_OUTPUT",
  SENT: "SENT",
  RECEIVED: "RECEIVED",
  APPROVED: "APPROVED",
  DISPLAYED: "DISPLAYED",
  UNKNOWN: "UNKNOWN"
});

export const CHANNEL_FLOW_SOURCE_STATES = Object.freeze({
  UNREAD_OR_INCOMPLETE: "UNREAD_OR_INCOMPLETE",
  SAVED_VALUE_PRESENT: "SAVED_VALUE_PRESENT",
  SAVED_WITH_QUALIFICATION: "SAVED_WITH_QUALIFICATION",
  SAVED_REFERENCES_RETAINED: "SAVED_REFERENCES_RETAINED",
  EXPLICIT_NONE_OR_NA: "EXPLICIT_NONE_OR_NA",
  DOCUMENTED_HOLD_OR_PARKED: "DOCUMENTED_HOLD_OR_PARKED",
  ABSENT_NOT_APPLICABLE_CONFIRMED: "ABSENT_NOT_APPLICABLE_CONFIRMED",
  ABSENT_UNKNOWN_APPLICABILITY: "ABSENT_UNKNOWN_APPLICABILITY",
  GENUINELY_MISSING_APPLICABLE: "GENUINELY_MISSING_APPLICABLE"
});

// Separate consumer definitions (keeping Online Store HTML/JSON-LD, Storefront Facet Filters,
// Shop App, Shopify Catalog, Google & YouTube, Meta Facebook & Instagram, POS, and Inbox
// strictly distinct with independent evidence requirements).
export const CHANNEL_FLOW_CONSUMERS = Object.freeze([
  Object.freeze({
    consumerId: "public_web_html_jsonld",
    label: "Public Website HTML & JSON-LD",
    kind: "public_storefront",
    requiresThemeTemplateEvidence: true,
    requiresExternalAccountEvidence: false,
    evidenceBoundaryNote:
      "Public storefront HTML and Schema.org JSON-LD depend on active Online Store theme templates/sections; never inferred from saved metafields alone."
  }),
  Object.freeze({
    consumerId: "storefront_facet_filters",
    label: "Storefront Facet Filters (Search & Discovery)",
    kind: "storefront_discovery",
    requiresThemeTemplateEvidence: false,
    requiresExternalAccountEvidence: false,
    evidenceBoundaryNote:
      "Storefront filter display depends on configured Search & Discovery filter bindings; uninspected filter configuration remains UNKNOWN."
  }),
  Object.freeze({
    consumerId: "shop_app",
    label: "Shop App",
    kind: "shopify_surface",
    requiresThemeTemplateEvidence: false,
    requiresExternalAccountEvidence: true,
    evidenceBoundaryNote:
      "Shop app catalog display and category facet usage require separate Shop channel publication and surface verification."
  }),
  Object.freeze({
    consumerId: "shopify_catalog",
    label: "Shopify Catalog",
    kind: "shopify_catalog_network",
    requiresThemeTemplateEvidence: false,
    requiresExternalAccountEvidence: true,
    evidenceBoundaryNote:
      "Shopify Catalog mapping rules, per-product overrides, and downstream partner ingestion remain UNKNOWN until explicitly inspected."
  }),
  Object.freeze({
    consumerId: "google_youtube",
    label: "Google & YouTube / Merchant Center",
    kind: "external_feed_channel",
    requiresThemeTemplateEvidence: false,
    requiresExternalAccountEvidence: true,
    evidenceBoundaryNote:
      "Google & YouTube native mapping rules, embedded sync behavior, and Google Merchant Center receipt/approval/product_detail usage remain UNKNOWN without direct inspection."
  }),
  Object.freeze({
    consumerId: "meta_facebook_instagram",
    label: "Facebook & Instagram / Meta Catalog",
    kind: "external_feed_channel",
    requiresThemeTemplateEvidence: false,
    requiresExternalAccountEvidence: true,
    evidenceBoundaryNote:
      "Historical 8-field native mapping editor snapshot covers only those 8 mapped sources at inspection; per-product overrides, embedded attribute sync, and Meta Commerce Manager receipt/approval/display remain UNKNOWN."
  }),
  Object.freeze({
    consumerId: "point_of_sale",
    label: "Shopify Point of Sale (POS)",
    kind: "internal_channel",
    requiresThemeTemplateEvidence: false,
    requiresExternalAccountEvidence: false,
    evidenceBoundaryNote:
      "POS publication state and device tile/detail display are distinct from Inbox and external ad feeds; uninspected POS publication/display remains UNKNOWN."
  }),
  Object.freeze({
    consumerId: "inbox",
    label: "Shopify Inbox",
    kind: "internal_channel",
    requiresThemeTemplateEvidence: false,
    requiresExternalAccountEvidence: false,
    evidenceBoundaryNote:
      "Shopify Inbox product card rendering is separate from POS and storefront HTML; uninspected Inbox display remains UNKNOWN."
  })
]);

export const CHANNEL_FLOW_CONSUMERS_BY_ID = Object.freeze(
  CHANNEL_FLOW_CONSUMERS.reduce((acc, item) => {
    acc[item.consumerId] = item;
    return acc;
  }, {})
);

// Bounded, honest initial channel-mapping snapshot registry.
// Historical Meta 8-field native mapping read is recorded as a bounded snapshot
// with no invented timestamp, unknown per-product overrides, and unknown embedded sync.
export const INITIAL_CHANNEL_MAPPING_SNAPSHOT_REGISTRY = Object.freeze({
  public_web_html_jsonld: Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId: "public_web_html_jsonld",
    label: "Online Store Theme Templates & JSON-LD",
    mappingStatus: "unknown_not_inspected",
    inspectedAt: null,
    inspectionContextLabel: "Theme section Liquid & JSON-LD output not loaded in Bench snapshot",
    freshnessStatus: "unknown_not_inspected",
    scopeCoverage: "none",
    perProductOverridesStatus: "unknown_not_inspected",
    embeddedChannelSyncStatus: "not_applicable",
    externalReceiptStatus: "unknown_not_inspected",
    rules: Object.freeze({})
  }),
  storefront_facet_filters: Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId: "storefront_facet_filters",
    label: "Shopify Search & Discovery Filter Configuration",
    mappingStatus: "unknown_not_inspected",
    inspectedAt: null,
    inspectionContextLabel: "Search & Discovery active filter definitions not inspected",
    freshnessStatus: "unknown_not_inspected",
    scopeCoverage: "none",
    perProductOverridesStatus: "not_applicable",
    embeddedChannelSyncStatus: "unknown_not_inspected",
    externalReceiptStatus: "unknown_not_inspected",
    rules: Object.freeze({})
  }),
  shop_app: Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId: "shop_app",
    label: "Shop Channel",
    mappingStatus: "unknown_not_inspected",
    inspectedAt: null,
    inspectionContextLabel: "Shop channel publication & attribute consumption not inspected",
    freshnessStatus: "unknown_not_inspected",
    scopeCoverage: "none",
    perProductOverridesStatus: "unknown_not_inspected",
    embeddedChannelSyncStatus: "unknown_not_inspected",
    externalReceiptStatus: "unknown_external_surface",
    rules: Object.freeze({})
  }),
  shopify_catalog: Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId: "shopify_catalog",
    label: "Shopify Catalog Channel Mapping",
    mappingStatus: "unknown_not_inspected",
    inspectedAt: null,
    inspectionContextLabel: "Shopify Catalog native channel mapping editor not inspected",
    freshnessStatus: "unknown_not_inspected",
    scopeCoverage: "none",
    perProductOverridesStatus: "unknown_not_inspected",
    embeddedChannelSyncStatus: "unknown_not_inspected",
    externalReceiptStatus: "unknown_external_surface",
    rules: Object.freeze({})
  }),
  google_youtube: Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId: "google_youtube",
    label: "Google & YouTube Channel Mapping",
    mappingStatus: "unknown_not_inspected",
    inspectedAt: null,
    inspectionContextLabel: "Google & YouTube native channel mapping & GMC diagnostics not inspected",
    freshnessStatus: "unknown_not_inspected",
    scopeCoverage: "none",
    perProductOverridesStatus: "unknown_not_inspected",
    embeddedChannelSyncStatus: "unknown_not_inspected",
    externalReceiptStatus: "unknown_external_account",
    rules: Object.freeze({})
  }),
  meta_facebook_instagram: Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId: "meta_facebook_instagram",
    label: "Meta (Facebook & Instagram) Native Mapping Editor Snapshot",
    mappingStatus: "bounded_historical_snapshot",
    inspectedAt: null,
    inspectionContextLabel:
      "Bounded historical read of Meta native mapping editor (8 core default rules; exact timestamp not recorded; verify live Admin if rules changed)",
    freshnessStatus: "historical_bounded_snapshot_verify_current_live_state",
    scopeCoverage: "native_mapping_editor_8_core_fields_only",
    perProductOverridesStatus: "unknown_not_inspected",
    embeddedChannelSyncStatus: "unknown_not_inspected",
    externalReceiptStatus: "unknown_external_account",
    rules: Object.freeze({
      title: "product.title",
      description: "product.description",
      vendor: "product.vendor",
      media: "product.media",
      image: "variant.image",
      link: "product.url",
      sku: "variant.sku",
      barcode: "variant.barcode"
    })
  }),
  point_of_sale: Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId: "point_of_sale",
    label: "Shopify Point of Sale (POS)",
    mappingStatus: "unknown_not_inspected",
    inspectedAt: null,
    inspectionContextLabel: "POS publication & tile configuration not inspected",
    freshnessStatus: "unknown_not_inspected",
    scopeCoverage: "none",
    perProductOverridesStatus: "not_applicable",
    embeddedChannelSyncStatus: "unknown_not_inspected",
    externalReceiptStatus: "unknown_not_inspected",
    rules: Object.freeze({})
  }),
  inbox: Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId: "inbox",
    label: "Shopify Inbox",
    mappingStatus: "unknown_not_inspected",
    inspectedAt: null,
    inspectionContextLabel: "Shopify Inbox publication & card configuration not inspected",
    freshnessStatus: "unknown_not_inspected",
    scopeCoverage: "none",
    perProductOverridesStatus: "not_applicable",
    embeddedChannelSyncStatus: "unknown_not_inspected",
    externalReceiptStatus: "unknown_not_inspected",
    rules: Object.freeze({})
  })
});

export const CHANNEL_FLOW_FACT_GROUPS = Object.freeze([
  Object.freeze({
    groupId: "core_identity_and_offer",
    label: "1. Core Stone-Art Identity, Category & Offer Sources"
  }),
  Object.freeze({
    groupId: "geology_custom_and_references",
    label: "2. Geological Specifications & Standardized Companions (AGE vs. ERA Distinct)"
  }),
  Object.freeze({
    groupId: "wearable_setting_and_measurements",
    label: "3. Wearable, Setting, Chain & Manual Measurement Facts"
  }),
  Object.freeze({
    groupId: "channel_demographics_and_holds",
    label: "4. Variant Channel Demographics, Category Text & Documented Holds"
  })
]);

export const CHANNEL_FLOW_FACT_CONTRACTS = Object.freeze([
  // Group 1: Core Identity & Offer
  Object.freeze({
    destinationKey: "native_title",
    owner: "PRODUCT",
    namespace: "native",
    groupId: "core_identity_and_offer",
    label: "Native Product Title (product.title)",
    applicabilityRule: "core_required",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "native_description",
    owner: "PRODUCT",
    namespace: "native",
    groupId: "core_identity_and_offer",
    label: "Native Product Description (product.descriptionHtml)",
    applicabilityRule: "core_required",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "native_price",
    owner: "PRODUCTVARIANT",
    namespace: "native",
    groupId: "core_identity_and_offer",
    label: "Single-Variant Price (variant.price)",
    applicabilityRule: "core_required",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.piece_name",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "core_identity_and_offer",
    label: "Piece Name",
    applicabilityRule: "all_products",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.material",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "core_identity_and_offer",
    label: "Dominant Stone Material (custom.material)",
    applicabilityRule: "stone_bearing",
    companionReferenceKey: "shopify.material",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.stone_family",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "core_identity_and_offer",
    label: "Base Stone Family (custom.stone_family)",
    applicabilityRule: "stone_bearing",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.material",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "core_identity_and_offer",
    label: "Standardized Material (shopify.material)",
    applicabilityRule: "live_category_constraint",
    sourceCustomKey: "custom.material",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.color_pattern",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "core_identity_and_offer",
    label: "Color Pattern (custom.color_pattern)",
    applicabilityRule: "stone_bearing",
    companionReferenceKey: "shopify.color-pattern",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.color-pattern",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "core_identity_and_offer",
    label: "Standardized Color Pattern (shopify.color-pattern)",
    applicabilityRule: "live_category_constraint",
    sourceCustomKey: "custom.color_pattern",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "shopify.product-classification",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "core_identity_and_offer",
    label: "Standardized Product Classification (shopify.product-classification)",
    applicabilityRule: "live_category_constraint",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "shopify.product-use",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "core_identity_and_offer",
    label: "Standardized Product Use (shopify.product-use)",
    applicabilityRule: "live_category_constraint",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "shopify.material-origin",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "core_identity_and_offer",
    label: "Standardized Material Origin (shopify.material-origin)",
    applicabilityRule: "live_category_constraint",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.origin_location",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "core_identity_and_offer",
    label: "Origin Location (custom.origin_location)",
    applicabilityRule: "origin_context",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.treated",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "core_identity_and_offer",
    label: "Treated Disclosure (custom.treated)",
    applicabilityRule: "stone_bearing",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.is_one_of_a_kind",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "core_identity_and_offer",
    label: "Is One of a Kind (custom.is_one_of_a_kind)",
    applicabilityRule: "all_products",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.is_ooak",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "core_identity_and_offer",
    label: "Is OOAK (custom.is_ooak)",
    applicabilityRule: "all_products",
    checkInDescriptionHtml: false
  }),

  // Group 2: Geological Specifications & Standardized Companions (AGE vs. ERA Distinct)
  Object.freeze({
    destinationKey: "custom.mohs_hardness",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Mohs Hardness (Preserves Owner Specimen Values e.g. Dalmatian 4.5)",
    applicabilityRule: "stone_bearing",
    unitKind: "mohs",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.specific_gravity",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Specific Gravity (Preserves Reference vs. Specimen Qualifications)",
    applicabilityRule: "stone_bearing_or_reference_qualified",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.crystal_system",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Crystal System (custom.crystal_system)",
    applicabilityRule: "stone_bearing",
    companionReferenceKey: "shopify.crystal-system",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.crystal-system",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "geology_custom_and_references",
    label: "Standardized Crystal System (shopify.crystal-system)",
    applicabilityRule: "live_category_constraint",
    sourceCustomKey: "custom.crystal_system",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.mineral_class",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Mineral Class (custom.mineral_class)",
    applicabilityRule: "stone_bearing",
    companionReferenceKey: "shopify.mineral-class",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.mineral-class",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "geology_custom_and_references",
    label: "Standardized Mineral Class (shopify.mineral-class)",
    applicabilityRule: "live_category_constraint",
    sourceCustomKey: "custom.mineral_class",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.rock_composition",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Rock Composition (custom.rock_composition)",
    applicabilityRule: "stone_bearing",
    companionReferenceKey: "shopify.rock-composition",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.rock-composition",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "geology_custom_and_references",
    label: "Standardized Rock Composition (shopify.rock-composition)",
    applicabilityRule: "live_category_constraint",
    sourceCustomKey: "custom.rock_composition",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.rock_formation",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Rock Formation (custom.rock_formation)",
    applicabilityRule: "stone_bearing_or_reference_qualified",
    companionReferenceKey: "shopify.rock-formation",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.rock-formation",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "geology_custom_and_references",
    label: "Standardized Rock Formation (shopify.rock-formation)",
    applicabilityRule: "live_category_constraint",
    sourceCustomKey: "custom.rock_formation",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.luster",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Luster (custom.luster)",
    applicabilityRule: "stone_bearing",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.cleavage",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Cleavage (custom.cleavage — Explicit 'None' Valid)",
    applicabilityRule: "stone_bearing",
    allowsExplicitNone: true,
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.fracture_pattern",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Fracture Pattern (custom.fracture_pattern)",
    applicabilityRule: "stone_bearing",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.diaphaneity",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Diaphaneity (custom.diaphaneity)",
    applicabilityRule: "stone_bearing",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.tenacity",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Tenacity (custom.tenacity)",
    applicabilityRule: "stone_bearing_optional",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.geological_age",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Geological Age (custom.geological_age — Distinct from ERA)",
    applicabilityRule: "stone_bearing_optional",
    temporalMeaning: "AGE_DISTINCT_FROM_ERA",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.geological_era",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "geology_custom_and_references",
    label: "Stored Geological Era (custom.geological_era — App-Retired; Preserved Read-Only)",
    applicabilityRule: "retired_era_preserved_read_only",
    temporalMeaning: "ERA_DISTINCT_FROM_AGE_PRESERVED",
    isRetiredEraInspectionOnly: true,
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.geological-era",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "geology_custom_and_references",
    label: "Stored Standardized Era (shopify.geological-era — App-Retired; Preserved Read-Only)",
    applicabilityRule: "retired_era_preserved_read_only",
    temporalMeaning: "ERA_DISTINCT_FROM_AGE_PRESERVED",
    isRetiredEraInspectionOnly: true,
    checkInDescriptionHtml: false
  }),

  // Group 3: Wearable, Setting, Chain & Manual Measurements
  Object.freeze({
    destinationKey: "custom.jewelry_type",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Jewelry Type (custom.jewelry_type — Explicit 'N/A' Valid)",
    applicabilityRule: "conditional_wearable_classification",
    allowsExplicitNa: true,
    companionReferenceKey: "shopify.jewelry-type",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.jewelry-type",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "wearable_setting_and_measurements",
    label: "Standardized Jewelry Type (shopify.jewelry-type — Live Constraint + Retained Refs)",
    applicabilityRule: "live_category_constraint",
    sourceCustomKey: "custom.jewelry_type",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.secondary_medium",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Secondary Medium / Hardware Metal (custom.secondary_medium)",
    applicabilityRule: "conditional_mounted_or_hardware",
    companionReferenceKey: "shopify.jewelry-material",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "shopify.jewelry-material",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "wearable_setting_and_measurements",
    label: "Standardized Jewelry Material (shopify.jewelry-material — Live Constraint + Retained Refs)",
    applicabilityRule: "live_category_constraint",
    sourceCustomKey: "custom.secondary_medium",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "shopify.construction",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "wearable_setting_and_measurements",
    label: "Standardized Construction (shopify.construction — Live Constraint + Retained Refs)",
    applicabilityRule: "live_category_constraint",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.setting_ready",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Setting Ready (custom.setting_ready)",
    applicabilityRule: "conditional_wearable_or_cabochon",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.bail_included",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Bail Included (custom.bail_included)",
    applicabilityRule: "conditional_bail_or_pendant",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.jewelry_finding_type",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Jewelry Finding Type (custom.jewelry_finding_type)",
    applicabilityRule: "conditional_bail_or_finding",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.wire_material",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Wire Material (custom.wire_material)",
    applicabilityRule: "conditional_wire_wrap",
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.chain_material",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Chain or Cord Material (custom.chain_material — Explicit 'None' Valid)",
    applicabilityRule: "conditional_chain_or_cord",
    allowsExplicitNone: true,
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.chain_link_type",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Chain Link Type (custom.chain_link_type)",
    applicabilityRule: "conditional_chain_or_cord",
    allowsExplicitNone: true,
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.chain_cord_length_in",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Chain or Cord Length in Inches (custom.chain_cord_length_in)",
    applicabilityRule: "conditional_confirmed_chain_present",
    unitKind: "inches",
    isManualMeasurementProtected: true,
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.dimensions_mm",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Stone Dimensions in mm (custom.dimensions_mm — Manual Hold)",
    applicabilityRule: "manual_stone_measurement",
    unitKind: "mm",
    isManualMeasurementProtected: true,
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.weight_grams",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Stone Weight in Grams (custom.weight_grams — Manual Hold)",
    applicabilityRule: "manual_stone_measurement",
    unitKind: "grams",
    isManualMeasurementProtected: true,
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.whole_product_weight_grams",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Actual Whole-Product Weight in Grams (custom.whole_product_weight_grams — Manual Hold)",
    applicabilityRule: "manual_optional_measurement",
    unitKind: "grams",
    isManualMeasurementProtected: true,
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.accessory_dimensions_mm",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Accessory Exterior Dimensions in mm (custom.accessory_dimensions_mm — Manual Hold)",
    applicabilityRule: "manual_optional_measurement",
    unitKind: "mm",
    isManualMeasurementProtected: true,
    checkInDescriptionHtml: true
  }),
  Object.freeze({
    destinationKey: "custom.fitting_opening_mm",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Fitting / Opening / Grip Dimensions in mm (custom.fitting_opening_mm — Manual Hold)",
    applicabilityRule: "conditional_bail_opening_manual_measurement",
    unitKind: "mm",
    isManualMeasurementProtected: true,
    checkInDescriptionHtml: true
  }),

  // Group 4: Channel Demographics & Documented Holds
  Object.freeze({
    destinationKey: "custom.google_product_category",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "channel_demographics_and_holds",
    label: "Product Google Product Category Text (custom.google_product_category)",
    applicabilityRule: "channel_category_text_separate_from_native_taxonomy",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "mm-google-shopping.age_group",
    owner: "PRODUCTVARIANT",
    namespace: "mm-google-shopping",
    groupId: "channel_demographics_and_holds",
    label: "Variant Google Age Group (mm-google-shopping.age_group)",
    applicabilityRule: "variant_channel_demographic",
    companionReferenceKey: "shopify.age-group",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "mm-google-shopping.condition",
    owner: "PRODUCTVARIANT",
    namespace: "mm-google-shopping",
    groupId: "channel_demographics_and_holds",
    label: "Variant Google Condition (mm-google-shopping.condition)",
    applicabilityRule: "variant_channel_demographic",
    companionReferenceKey: "shopify.condition",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "mm-google-shopping.gender",
    owner: "PRODUCTVARIANT",
    namespace: "mm-google-shopping",
    groupId: "channel_demographics_and_holds",
    label: "Variant Google Gender (mm-google-shopping.gender)",
    applicabilityRule: "variant_channel_demographic",
    companionReferenceKey: "shopify.target-gender",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "shopify.age-group",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "channel_demographics_and_holds",
    label: "Standardized Age Group (shopify.age-group)",
    applicabilityRule: "live_category_constraint",
    sourceVariantKey: "mm-google-shopping.age_group",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "shopify.condition",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "channel_demographics_and_holds",
    label: "Standardized Condition (shopify.condition)",
    applicabilityRule: "live_category_constraint",
    sourceVariantKey: "mm-google-shopping.condition",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "shopify.target-gender",
    owner: "PRODUCT",
    namespace: "shopify",
    groupId: "channel_demographics_and_holds",
    label: "Standardized Target Gender (shopify.target-gender)",
    applicabilityRule: "live_category_constraint",
    sourceVariantKey: "mm-google-shopping.gender",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "mm-google-shopping.custom_product",
    owner: "PRODUCT",
    namespace: "mm-google-shopping",
    groupId: "channel_demographics_and_holds",
    label: "Google Custom Product Flag (mm-google-shopping.custom_product — Contract Hold)",
    applicabilityRule: "documented_contract_hold",
    isDocumentedHold: true,
    holdReason: "Held read-only pending verified live boolean definition and channel polarity rules.",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.collection_date",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "channel_demographics_and_holds",
    label: "Collection Date (custom.collection_date — Manual Hold)",
    applicabilityRule: "documented_manual_hold",
    isDocumentedHold: true,
    holdReason: "Manual-only field; intentional absence stays absent and placeholder tokens are never written.",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "native_shipping_weight",
    owner: "INVENTORYITEM",
    namespace: "native",
    groupId: "channel_demographics_and_holds",
    label: "Inventory Shipping Weight (native_shipping_weight — Task-Restricted Hold)",
    applicabilityRule: "documented_contract_hold",
    isDocumentedHold: true,
    holdReason: "Task-restricted read-only shipping weight baseline.",
    checkInDescriptionHtml: false
  }),
  Object.freeze({
    destinationKey: "custom.shipping_weight_oz",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "channel_demographics_and_holds",
    label: "Shipping Weight Oz Metafield (custom.shipping_weight_oz — Task-Restricted Hold)",
    applicabilityRule: "documented_contract_hold",
    isDocumentedHold: true,
    holdReason: "Task-restricted read-only shipping weight compatibility baseline.",
    checkInDescriptionHtml: false
  })
]);

const FLOW_EXACT_METAOBJECT_GID_REGEX = /^gid:\/\/shopify\/Metaobject\/([0-9]+)$/;
const FLOW_EXACT_METAOBJECT_DEF_GID_REGEX = /^gid:\/\/shopify\/MetaobjectDefinition\/[0-9]+$/;

const FLOW_ROCK_COMPOSITION_EXACT_LABELS = Object.freeze({
  agate: "Agate",
  "banded iron": "Banded iron",
  basalt: "Basalt",
  chert: "Chert",
  conglomerate: "Conglomerate",
  gabbro: "Gabbro",
  gneiss: "Gneiss",
  granite: "Granite",
  jasper: "Jasper",
  limestone: "Limestone",
  marble: "Marble",
  obsidian: "Obsidian",
  peridotite: "Peridotite",
  pumice: "Pumice",
  quartzite: "Quartzite",
  rhyolite: "Rhyolite",
  sandstone: "Sandstone",
  schist: "Schist",
  scoria: "Scoria",
  shale: "Shale",
  slate: "Slate"
});

const FLOW_HARDWARE_ONLY_TOKEN_REGEX =
  /\b(plated|plating|electroplated|alloy|sterling|925|fine\s+silver|nickel\s+silver|pewter|brass|bronze|stainless|steel|vermeil|gold[-\s]?filled|silver[-\s]?filled|bezel|bail|pinch\s+bail|glue[-\s]?on|glue[-\s]?in|wire[-\s]?wrap(?:ped)?|craft\s+wire|copper\s+wire|silver\s+wire|gold\s+wire|snake\s+chain|chain|cord|finding|clasp)\b/i;

function isHardwareOnlyMediumString(rawVal) {
  if (rawVal === undefined || rawVal === null) return false;
  const trimmed = String(rawVal).trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (lower === "stone" || lower === "metal" || lower === "none" || lower === "n/a" || lower === "unknown") {
    return true;
  }
  return FLOW_HARDWARE_ONLY_TOKEN_REGEX.test(trimmed);
}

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
- Validates an operator-supplied or historical channel mapping snapshot record.
- Never invents timestamps or assumes per-product overrides or embedded sync were inspected.
 */
export function validateChannelMappingSnapshotRecord(rawSnapshot) {
  if (!rawSnapshot || typeof rawSnapshot !== "object" || Array.isArray(rawSnapshot)) {
    return { valid: false, error: "Snapshot must be a plain object.", record: null };
  }
  const consumerId =
    typeof rawSnapshot.consumerId === "string" ? rawSnapshot.consumerId.trim() : "";
  if (!consumerId || !CHANNEL_FLOW_CONSUMERS_BY_ID[consumerId]) {
    return {
      valid: false,
      error: `Unknown or unsupported consumerId "${consumerId}".`,
      record: null
    };
  }

  const allowedMappingStatuses = new Set([
    "unknown_not_inspected",
    "bounded_historical_snapshot",
    "operator_inspected_snapshot"
  ]);
  const mappingStatus = allowedMappingStatuses.has(rawSnapshot.mappingStatus)
    ? rawSnapshot.mappingStatus
    : "unknown_not_inspected";

  const inspectedAt =
    typeof rawSnapshot.inspectedAt === "string" && rawSnapshot.inspectedAt.trim() !== ""
      ? rawSnapshot.inspectedAt.trim()
      : null;

  const perProductOverridesStatus =
    rawSnapshot.perProductOverridesStatus === "inspected_none_present" ||
    rawSnapshot.perProductOverridesStatus === "inspected_overrides_present" ||
    rawSnapshot.perProductOverridesStatus === "not_applicable"
      ? rawSnapshot.perProductOverridesStatus
      : "unknown_not_inspected";

  const embeddedChannelSyncStatus =
    rawSnapshot.embeddedChannelSyncStatus === "inspected_documented" ||
    rawSnapshot.embeddedChannelSyncStatus === "not_applicable"
      ? rawSnapshot.embeddedChannelSyncStatus
      : "unknown_not_inspected";

  const rawRules =
    rawSnapshot.rules && typeof rawSnapshot.rules === "object" && !Array.isArray(rawSnapshot.rules)
      ? rawSnapshot.rules
      : {};
  const cleanRules = {};
  for (const [fieldKey, expr] of Object.entries(rawRules)) {
    const cleanField = typeof fieldKey === "string" ? fieldKey.trim() : "";
    const cleanExpr = typeof expr === "string" ? expr.trim() : "";
    if (cleanField && cleanExpr) {
      cleanRules[cleanField] = cleanExpr;
    }
  }

  const record = Object.freeze({
    schemaVersion: CHANNEL_MAPPING_SNAPSHOT_SCHEMA_VERSION,
    consumerId,
    label:
      typeof rawSnapshot.label === "string" && rawSnapshot.label.trim() !== ""
        ? rawSnapshot.label.trim()
        : CHANNEL_FLOW_CONSUMERS_BY_ID[consumerId].label,
    mappingStatus,
    inspectedAt,
    inspectionContextLabel:
      typeof rawSnapshot.inspectionContextLabel === "string" &&
      rawSnapshot.inspectionContextLabel.trim() !== ""
        ? rawSnapshot.inspectionContextLabel.trim()
        : mappingStatus === "unknown_not_inspected"
          ? "Not inspected"
          : "Operator-recorded channel mapping snapshot",
    freshnessStatus:
      typeof rawSnapshot.freshnessStatus === "string" && rawSnapshot.freshnessStatus.trim() !== ""
        ? rawSnapshot.freshnessStatus.trim()
        : mappingStatus === "unknown_not_inspected"
          ? "unknown_not_inspected"
          : inspectedAt
            ? "inspected_at_recorded_timestamp"
            : "timestamp_not_recorded_verify_live_state",
    scopeCoverage:
      typeof rawSnapshot.scopeCoverage === "string" && rawSnapshot.scopeCoverage.trim() !== ""
        ? rawSnapshot.scopeCoverage.trim()
        : Object.keys(cleanRules).length > 0
          ? "recorded_mapping_rules_only"
          : "none",
    perProductOverridesStatus,
    embeddedChannelSyncStatus,
    externalReceiptStatus:
      typeof rawSnapshot.externalReceiptStatus === "string" &&
      rawSnapshot.externalReceiptStatus.trim() !== ""
        ? rawSnapshot.externalReceiptStatus.trim()
        : "unknown_external_account",
    rules: Object.freeze(cleanRules)
  });

  return { valid: true, error: null, record };
}

export function buildEffectiveChannelMappingRegistry(customSnapshotsByConsumer = null) {
  const merged = { ...INITIAL_CHANNEL_MAPPING_SNAPSHOT_REGISTRY };
  if (
    customSnapshotsByConsumer &&
    typeof customSnapshotsByConsumer === "object" &&
    !Array.isArray(customSnapshotsByConsumer)
  ) {
    for (const [consumerId, candidateSnap] of Object.entries(customSnapshotsByConsumer)) {
      if (!CHANNEL_FLOW_CONSUMERS_BY_ID[consumerId]) continue;
      const validated = validateChannelMappingSnapshotRecord({
        ...candidateSnap,
        consumerId
      });
      if (validated.valid && validated.record) {
        merged[consumerId] = validated.record;
      }
    }
  }
  return Object.freeze(merged);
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

function detectValueQualifications(destinationKey, rawValue, productTitle = "") {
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

function normalizeInputSnapshotShape(rawSnapshot) {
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

  const isPositiveToken = (v) =>
    Boolean(v) && !/^(no|false|0|none|n\/a|unknown|not\s+applicable)$/i.test(v);
  const isExplicitNegativeOrNone = (v) =>
    Boolean(v) && /^(no|false|0|none|n\/a|not\s+applicable)$/i.test(v);

  // Note: jewelry_type merely differing from "N/A" is NOT sufficient hardware evidence alone.
  const hasConfirmedChainOrCord =
    isPositiveToken(chainMaterial) || isPositiveToken(chainLinkType);
  const hasExplicitNoChain =
    /^none$/i.test(chainMaterial) ||
    (isExplicitNegativeOrNone(chainMaterial) && (!chainLinkType || isExplicitNegativeOrNone(chainLinkType)));

  const hasConfirmedBailOrFinding =
    isPositiveToken(bailIncluded) || isPositiveToken(findingType);
  const hasExplicitNoBail =
    /^(no|false|0|none)$/i.test(bailIncluded) && !isPositiveToken(findingType);

  const hasConfirmedWireWrap = isPositiveToken(wireMaterial);
  const hasExplicitNoWire = isExplicitNegativeOrNone(wireMaterial);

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

  return Object.freeze({
    hasConfirmedChainOrCord,
    hasExplicitNoChain,
    hasConfirmedBailOrFinding,
    hasExplicitNoBail,
    hasConfirmedWireWrap,
    hasExplicitNoWire,
    hasConfirmedMountedHardware,
    hasExplicitLooseNonWearableEvidence,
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
        rule === "conditional_bail_or_finding" ||
        rule === "conditional_bail_opening_manual_measurement"
      ) {
        if (wearableContext.hasConfirmedBailOrFinding) {
          sourceState =
            rule === "conditional_bail_opening_manual_measurement"
              ? CHANNEL_FLOW_SOURCE_STATES.DOCUMENTED_HOLD_OR_PARKED
              : CHANNEL_FLOW_SOURCE_STATES.GENUINELY_MISSING_APPLICABLE;
          sourceStateNote =
            rule === "conditional_bail_opening_manual_measurement"
              ? "Bail/finding hardware present; manual caliper measurement held blank until measured by operator."
              : "Bail/finding hardware is evidenced on this product, but this companion hardware field is blank.";
        } else if (wearableContext.hasExplicitNoBail || wearableContext.hasExplicitLooseNonWearableEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote = "Explicitly no bail/finding on this product.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote = "Blank; wearable bail/finding applicability is unconfirmed (not assumed intentional blank).";
        }
      } else if (rule === "conditional_wire_wrap") {
        if (wearableContext.hasExplicitNoWire || wearableContext.hasExplicitLooseNonWearableEvidence) {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_NOT_APPLICABLE_CONFIRMED;
          sourceStateNote = "Not wire-wrapped.";
        } else {
          sourceState = CHANNEL_FLOW_SOURCE_STATES.ABSENT_UNKNOWN_APPLICABILITY;
          sourceStateNote = "Blank; wire-wrap applicability not positively asserted.";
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
        const sim = simulateChannelMappingSourceOutput({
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