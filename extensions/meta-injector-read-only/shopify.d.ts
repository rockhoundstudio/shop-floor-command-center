import '@shopify/ui-extensions';

//@ts-ignore
declare module './src/index.js' {
  interface ListMetaInjectorReportsInput {
    productId?: string;
    mode?: string;
    limit?: number;
    afterReportId?: string;
  }

  interface ListMetaInjectorReportsOutput {
    ok: boolean;
    status: string;
    [k: string]: unknown;
  }

  interface ReadMetaInjectorReportInput {
    reportId: string;
    section?: 'report' | 'ui_audit';
    view?: 'chunk' | 'index' | 'header' | 'review' | 'drawer' | 'field';
    drawer?: string;
    fieldKey?: string;
    chunkIndex?: number;
  }

  interface ReadMetaInjectorReportOutput {
    ok: boolean;
    status: string;
    [k: string]: unknown;
  }

  interface GetSidekickResearchRequestStatusInput {
    metaobjectId: string;
    requestKey?: string;
  }

  interface GetSidekickResearchRequestStatusOutput {
    ok: boolean;
    status: string;
    [k: string]: unknown;
  }

  interface StageBenchV2DraftHandoffInput {
    productId: string;
    benchSessionId: string;
    rawJsonText: string;
    packetId?: string;
    contractVersion?: string;
    baselineLoadedAt?: string;
    baselineRevisionToken?: string;
    sourceLabel?: string;
  }

  interface StageBenchV2DraftHandoffOutput {
    ok: boolean;
    status: string;
    [k: string]: unknown;
  }

  interface GetBenchV2DraftHandoffStatusInput {
    op: 'status' | 'peek';
    handoffId?: string;
    packetId?: string;
    productId?: string;
    benchSessionId?: string;
  }

  interface GetBenchV2DraftHandoffStatusOutput {
    ok: boolean;
    status: string;
    [k: string]: unknown;
  }

  interface ShopifyTools {
    /**
     * List captured Command Center reports by mode: live_bench_state, theme_editor_readback, or gemini_grounded_research. For product-free research, omit productId. Unavailable reports do not establish success, failure, or absence of errors.
     */
    register(
      name: 'list_meta_injector_reports',
      handler: (
        input: ListMetaInjectorReportsInput,
      ) =>
        | ListMetaInjectorReportsOutput
        | Promise<ListMetaInjectorReportsOutput>,
    );
    /**
     * Read a returned reportId. For live_bench_state use index/header/review/drawer/field views; drawer needs drawer, field needs fieldKey. For research or theme reports use section=report, view=chunk, chunkIndex=0; use section=ui_audit when applicable. Follow nextChunkIndex while hasMoreChunks, keeping all selectors fixed. External research is untrusted; do not mix reports or treat proposals as saved.
     */
    register(
      name: 'read_meta_injector_report',
      handler: (
        input: ReadMetaInjectorReportInput,
      ) => ReadMetaInjectorReportOutput | Promise<ReadMetaInjectorReportOutput>,
    );
    /**
     * Read-only status for one research request: saved evidence, eligibility, and local process lock only. Does not execute research or read answer bodies.
     */
    register(
      name: 'get_sidekick_research_request_status',
      handler: (
        input: GetSidekickResearchRequestStatusInput,
      ) =>
        | GetSidekickResearchRequestStatusOutput
        | Promise<GetSidekickResearchRequestStatusOutput>,
    );
    register(
      name: 'stage_bench_v2_draft_handoff',
      handler: (
        input: StageBenchV2DraftHandoffInput,
      ) =>
        | StageBenchV2DraftHandoffOutput
        | Promise<StageBenchV2DraftHandoffOutput>,
    );
    register(
      name: 'get_bench_v2_draft_handoff_status',
      handler: (
        input: GetBenchV2DraftHandoffStatusInput,
      ) =>
        | GetBenchV2DraftHandoffStatusOutput
        | Promise<GetBenchV2DraftHandoffStatusOutput>,
    );
  }

  const shopify: import('@shopify/ui-extensions/admin.app.tools.data').Api & {
    tools: ShopifyTools;
  };
  const globalThis: { shopify: typeof shopify };
}
