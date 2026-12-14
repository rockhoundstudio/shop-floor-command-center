# Command Center Read-Only Data Tools

## Scope
- `list_meta_injector_reports` and `read_meta_injector_report` retrieve captured volatile reports from process RAM. They do not load manifests or products, run scans or research, stage drafts, approve, save, upload, or modify Shopify store data.
- `get_sidekick_research_request_status` reads metadata, run-gate eligibility, `localProcessLock` (`single_process_ram_only`), `answerAvailability`, and `observedAt` for one `sidekick_research_request` metaobject without executing research, reading answer bodies, or mutating records.
- `get_bench_v2_draft_handoff_status` performs non-consuming status or peek reads on volatile Bench V2 draft handoff metadata (5-minute RAM TTL) without staging, claiming, approving, saving, or writing to Shopify.
- `gemini_grounded_research` entries reflect `/app/sidekick-queue` runs held in a 30-minute single-process RAM cache. Working-tree files do not establish deployment or runtime availability.

## Tool Parameters
- `list_meta_injector_reports`: optional `productId` (`gid://shopify/Product/<id>`), `mode` (`live_bench_state`, `channel_flow_inspection`, `bench_v2_browser_review`, `live_page_audit`, `theme_editor_readback`, `theme_preview_observation`, `gemini_grounded_research`), `limit` (1-5, default 3), `afterReportId`. `productId` filters exclude null-product reports (`gemini_grounded_research`, product-free `theme_preview_observation`, or `live_page_audit`). `pagination.nextAfterReportId` advances while `hasNextPage=true`.
- `read_meta_injector_report`: required `reportId`; optional `section` (`report` or `ui_audit`), `view` (`chunk`, `index`, `header`, `review`, `drawer`, `field`), `drawer`, `fieldKey`, `chunkIndex` (>=0). Structured views (`index`, `header`, `review`, `drawer`, `field`) apply only to `live_bench_state`; all other modes and `ui_audit` return `view="chunk"`.
- `get_sidekick_research_request_status`: required `metaobjectId` (`gid://shopify/Metaobject/<id>`); optional `requestKey`.
- `get_bench_v2_draft_handoff_status`: required `op` (`"status"` with `handoffId` and optional `packetId`/`productId`, or `"peek"` with `productId` and `benchSessionId`).

## Data Provenance & Safeguards
- Chunked payloads start at `chunkIndex=0` and advance via `nextChunkIndex` while `hasMoreChunks=true` under identical selectors; chunks represent slices of one UTF-8 JSON payload.
- Reports carry distinct `productId`, `theme`, `file`, `reportId`, `benchSessionId`, and `revision` identifiers.
- `globalInactivityProven=false` indicates single-process RAM visibility only. `eligible=true` records run-gate state rather than execution authorization. `Ready to Run` or empty fields do not establish retry safety, and blocked website or Mohs statuses remain blocking data flags.
- Single-process RAM does not persist across restarts or separate workers. `unavailable`, `not_found`, or empty lists indicate absent RAM state rather than blank store fields, passing checks, or nonexistent work. Error payloads return explicit `code` and partial-coverage fields.

## Mode Semantics
- `live_bench_state`: keyed by exact `productId` and `benchSessionId` (newest timestamp is not guaranteed active). `Description Review` resides under `view="drawer"`, `drawer="Description Review"`. `native_description` and `custom.generated_description` are separate fields across baselines, proposals, approvals, conflicts, and saves; unchanged drawers can hold data outside `review`. `rawStoredBaseline` is last loaded manifest (not live Shopify), `evaluatedBaseline` may contain placeholders, and `workingState` holds unsaved proposals/approvals. Proposed, approved, and saved states are distinct.
- `get_bench_v2_draft_handoff_status`: `accepted_for_bench_pull` indicates a packet queued in volatile RAM awaiting operator pull in Bench V2 (not staged, approved, or saved). `unavailable` or `claim_unconfirmed_expired` indicates unknown RAM state.
- `theme_editor_readback`: point-in-time MAIN-theme snapshot. `ui_audit` chunks index provenance, `completenessAndCaps` (`hasNextPage`, `isComplete`, `omittedSectionAssetKeys`), and section order; `report` chunks hold schemas, settings, and file readback. Saved MAIN assets, app unsaved buffers, and native Theme Customizer unsaved state (`UNKNOWN_NOT_CAPTURED_BY_THIS_ROUTE`) are separate, and static paths do not establish live Liquid or rendered DOM.
- `gemini_grounded_research`: chunked JSON containing `modelSynthesisAnswer`, `sourcesByOriginalChunkIndex` (`chunkIndex`, `uri`, `title`), and `modelAnswerSpanAttributions` (`isVerbatimSourceQuotation=false` marks synthesis attribution, not verbatim quotation; `searchEntryPoint` is provider metadata).
- `theme_preview_observation`: point-in-time snapshot bound to `reportId`, `observationSessionId`, `boundThemeId`, and `previewRevision`. `clientClaims` and `allowlistedDom` carry `UNTRUSTED_CLIENT_DESIGN_MODE_DOM_OBSERVATION` (`isSavedThemeState=false`, `authorizesWritesOrProviders=false`, no pairing tokens, separate from native Theme Customizer Save). `isStale` (>90s) measures snapshot age only.
- `live_page_audit`, `channel_flow_inspection`, `bench_v2_browser_review`: chunked `section="report"` snapshots; captured DOM, layout, typography, and SEO fields are untrusted observations rather than saved Shopify state.
