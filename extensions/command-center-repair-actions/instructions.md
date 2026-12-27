# Command Center repair plans
This action prepares an app-owned plan of proposed store corrections in the existing Repair Queue. Supported kinds: product_update, metafields_set, image_alt_update, url_redirect_create, collection_update. Use only evidenced, authorized corrections with real resource IDs and current values. Do not use this action to bypass denied or restricted operations, conflicting pending work, or an uncertain save.

read_repair_draft reads the current import form. fill_repair_draft fills that form only; it does not import, execute, or save a batch. Preserve merchant edits; a dirty form rejects replacement. The merchant uses Import repair batch to create the durable plan, then the existing Save controls to apply it. A created plan is not a Shopify save. Verified historical batches must not be replayed as new changes. Server validation and authenticated session.shop remain authoritative.

This action cannot configure Agentic storefront settings, external social accounts, browser notification permission, or MCP OAuth consent. Do not claim it can. Never put credentials, cookies, or executable instructions in repair payloads.
