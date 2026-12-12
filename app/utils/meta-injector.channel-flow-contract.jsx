// ==========================================================================
// ROCKHOUND STUDIO — CHANNEL FLOW FACTS, CONTRACTS & POLICY REGISTRIES
// File: app/utils/meta-injector.channel-flow-contract.jsx
// Pure browser-safe leaf module: zero server imports, zero network/storage
// side effects, zero dynamic code evaluation, zero writes, zero auto-approvals.
// ==========================================================================

export const EXCLUDED_TITLES = [
  "Black Cord Necklace", 
  "Sterling Silver Pinch Bail"
];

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
  // Whole-product assembled weight applies to every product as an operator manual scale
  // measurement; never substitute shipping weight or loose stone weight.
  Object.freeze({
    destinationKey: "custom.whole_product_weight_grams",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Actual Whole-Product Assembled Weight in Grams (custom.whole_product_weight_grams — All-Product Manual Measurement; Never Shipping or Stone Weight)",
    applicabilityRule: "all_products_manual_measurement",
    unitKind: "grams",
    isManualMeasurementProtected: true,
    checkInDescriptionHtml: false
  }),
  // Accessory exterior dimensions require positive included-accessory/setting evidence to
  // confirm applicability; otherwise applicability remains unresolved rather than inferred
  // absent from loose-stone or negative-jewelry metadata.
  Object.freeze({
    destinationKey: "custom.accessory_dimensions_mm",
    owner: "PRODUCT",
    namespace: "custom",
    groupId: "wearable_setting_and_measurements",
    label: "Accessory Exterior Dimensions in mm (custom.accessory_dimensions_mm — Manual Measurement When Included Accessory/Setting Evidenced; Unresolved Otherwise)",
    applicabilityRule: "conditional_accessory_manual_measurement",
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

export const FLOW_EXACT_METAOBJECT_GID_REGEX = /^gid:\/\/shopify\/Metaobject\/([0-9]+)$/;
export const FLOW_EXACT_METAOBJECT_DEF_GID_REGEX = /^gid:\/\/shopify\/MetaobjectDefinition\/[0-9]+$/;

export const FLOW_ROCK_COMPOSITION_EXACT_LABELS = Object.freeze({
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

export const FLOW_HARDWARE_ONLY_TOKEN_REGEX =
  /\b(plated|plating|electroplated|alloy|sterling|925|fine\s+silver|nickel\s+silver|pewter|brass|bronze|stainless|steel|vermeil|gold[-\s]?filled|silver[-\s]?filled|bezel|bail|pinch\s+bail|glue[-\s]?on|glue[-\s]?in|wire[-\s]?wrap(?:ped)?|craft\s+wire|copper\s+wire|silver\s+wire|gold\s+wire|snake\s+chain|chain|cord|finding|clasp)\b/i;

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