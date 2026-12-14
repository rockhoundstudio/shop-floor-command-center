# Command Center Tools

## Scope
- `list_meta_injector_reports` & `read_meta_injector_report`: read captured volatile reports; never load manifests/products, run scans/research, approve, repair/save, upload, or modify store data.
- `get_sidekick_research_request_status`: read one `sidekick_research_request` record's metadata, eligibility, `localProcessLock` (`single_process_ram_only`), `answerAvailability`, and `observedAt` without running research, reading answer bodies, or mutating records.
- `stage_bench_v2_draft_handoff` & `get_bench_v2_draft_handoff_status`: queue or inspect one volatile Bench V2 JSON draft packet (5-min RAM TTL, 256 KiB raw cap) for operator pull; never approve, save, or write to Shopify.
- `gemini_grounded_research` reports come from `/app/sidekick-queue` runs in 30-min process RAM cache; tools never execute research or recover restarts. Working-tree code never proves deployment or callability.

## Tools
- `list_meta_injector_reports`: optional `productId` (`gid://shopify/Product/<id>`), `mode` (`live_bench_state`, `channel_flow_inspection`, `bench_v2_browser_review`, `live_page_audit`, `theme_editor_readback`, `theme_preview_observation`, `gemini_grounded_research`), `limit` (1-5, default 3), `afterReportId`. Omit `productId` for product-free/non-product reports (`productId` excludes nulls). Follow `pagination.nextAfterReportId` while `hasNextPage=true`.
- `read_meta_injector_report`: requires `reportId`; optional `section` (`report`|`ui_audit`), `view` (`chunk`|`index`|`header`|`review`|`drawer`|`field`), `drawer`, `fieldKey`, `chunkIndex` (>=0). Organized views apply only to `live_bench_state`; other modes/`ui_audit` use `view=chunk`.
- `get_sidekick_research_request_status`: requires `metaobjectId` (`gid://shopify/Metaobject/<id>`); optional `requestKey`.
- `stage_bench_v2_draft_handoff`: requires `productId`, `benchSessionId`, `rawJsonText` (`bench_v2_json_draft_packet_v1`); optional `packetId`, `contractVersion`, `baselineLoadedAt`, `baselineRevisionToken`, `sourceLabel`.
- `get_bench_v2_draft_handoff_status`: requires `op` (`status` with `handoffId` + optional `packetId`/`productId`, or `peek` with `productId` + `benchSessionId`).

## Shared Rules
- Start chunks at `0`; follow `nextChunkIndex` while `hasMoreChunks=true` keeping all selectors fixed; join losslessly before JSON parsing.
- Keep `product`, `theme`, `file`, `reportId`, `session`, and `revision` distinct; re-list for newer captures. Use callable tools instead of asking for screenshots.
- `globalInactivityProven=false` reflects single-process RAM only. `eligible=true` is run-gate state, never permission to run. Neither `Ready to Run` nor empty fields proves retry safety. Never bypass blocked website/Mohs reports.
- Process RAM cache does not survive restarts or separate workers. Empty cache, `unavailable`, or `not_found` is unknown state--never proof of blank fields, passing checks, or nonexistent work. Report exact error codes and partial coverage.

## Bench: live_bench_state
- Match exact `productId` and `benchSessionId` (newest is not necessarily active). Read `index`, `header`, `review` first, then `drawer` or `field`; `Description Review` uses `view=drawer`, `drawer="Description Review"`.
- Keep `native_description` and `custom.generated_description` separate across baselines, proposals, approvals, conflicts, and saves. Inspect unchanged drawers too; empty `review` alone does not prove accuracy.
- `rawStoredBaseline` is last loaded manifest (not live Shopify); `evaluatedBaseline` may have placeholders; `workingState` holds unsaved drafts/approvals. Proposed, approved, and saved are distinct; cache sync never writes to Shopify or proves storefront DOM.

## Bench Draft Handoff
- Bind exact `productId` and `benchSessionId` from `live_bench_state`. `accepted_for_bench_pull` means queued in process RAM for operator click on **Pull Sidekick Drafts** in Bench V2--never staged, approved, or saved.
- `rawJsonText` contract: `{"schema":"bench_v2_json_draft_packet_v1","contractVersion":"2.0.0-batch-1","packetId":"<trimmed-id>","productId":"gid://shopify/Product/<id>","benchSessionId":"<session>","entries":[{"destinationKey":"<key>","owner":"PRODUCT|PRODUCTVARIANT|INVENTORYITEM|MEDIAIMAGE","proposedValue":"<string>"}]}`. Every `proposedValue` must be a string matching exact `owner` from `live_bench_state`.
- `get_bench_v2_draft_handoff_status` is non-consuming and returns lifecycle plus `clientReceipt`. On `unavailable` or `claim_unconfirmed_expired`, state is unknown; do not blindly retry--re-read `live_bench_state` first.

## Theme: theme_editor_readback
- Point-in-time MAIN-theme snapshot (not live/Bench/unsaved Theme Customizer state). Match `capturedAt`, `reportId`, `theme`, `productId`, `runIdentity`, `selectedEditorFile`.
- Read `ui_audit` chunks first (`provenanceBoundaries`, `completenessAndCaps`, `savedTemplateOrderIndex`, `thisAppDraftTemplateOrderIndex`, `sharedShellGroupOrderIndex`, `reportSectionPointers`), then `report` chunks (`referencedSectionSchemasAndOptions`, `globalThemeSettings`, `productIdentityAndValues`, `selectedEditorFileReadback`).
- Distinguish saved MAIN assets, app unsaved buffer, and native Theme Customizer unsaved state (`UNKNOWN_NOT_CAPTURED_BY_THIS_ROUTE`). Check `sharedSectionGroups` (`availability`, `status`, `error`, `parseOk`) and `completenessAndCaps` (`hasNextPage`, `isComplete`, `omittedSectionAssetKeys`). Static paths do not prove live Liquid/layout/accessibility.

## Research: gemini_grounded_research
- List with `mode="gemini_grounded_research"`, omit `productId` for product-free reports; read one `reportId` via `view=chunk` from `0` to completion before parsing `modelSynthesisAnswer`, `sourcesByOriginalChunkIndex`, `modelAnswerSpanAttributions`.
- Preserve `chunkIndex`, `uri`, `title`. `isVerbatimSourceQuotation=false` spans are synthesis mappings, not verbatim quotes. Citations do not prove accuracy, dates, or authorship; `searchEntryPoint` is provider metadata.

## Preview: theme_preview_observation
- List with `mode="theme_preview_observation"` (omit `productId` when `null`); read `section="report"`, `view="chunk"` from `0` (`ui_audit` is `not_measured`).
- Bind `reportId`, `observationSessionId`, `boundThemeId`, `previewRevision`. Treat `clientClaims`/`allowlistedDom` as `UNTRUSTED_CLIENT_DESIGN_MODE_DOM_OBSERVATION` (`isSavedThemeState=false`, `authorizesWritesOrProviders=false`).
- Check `observedAt`, `serverReceivedAt`, `observationAgeSeconds`, `isStale` (>90s; age only, not broken editor). Missing/expired observations never authorize scans, repairs, embeds, or writes. Never ask for pairing codes/tokens, never claim continuous live state, and keep native Save separate.

## Page Audit, Flow & Browser Review
- List `live_page_audit` (omit `productId` when `null`), `channel_flow_inspection`, or `bench_v2_browser_review`; read via `section="report"`, `view="chunk"` from `0` through completion.
- `live_page_audit` captures Audit Browser DOM, image, layout-overflow, typography, and SEO telemetry; treat captured DOM as untrusted observation, never saved Shopify state.
