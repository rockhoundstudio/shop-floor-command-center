// app/routes/app.repair-queue.jsx
import { useEffect, useRef, useState } from "react";
import { EMPTY_REPAIR_DRAFT, fillRepairDraft } from "../utils/repair-queue-form.js";
import { Form, useLoaderData, useActionData, useNavigation, useNavigate } from "react-router";
import { Page, Layout, Card, BlockStack, InlineStack, Text, Button, Badge, Banner, Divider } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import {
  stageRepairBatch,
  getShopRepairBatchesFull,
  executeRepairItem,
  executeRepairBatch,
  discardRepairBatch,
} from "../utils/repair-queue.server.js";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  return {
    shop: session.shop,
    batches: await getShopRepairBatchesFull(session.shop),
  };
};

export const action = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent") || "");
  const batchId = String(form.get("batchId") || "");
  const itemId = String(form.get("itemId") || "");

  if (intent === "stage_batch") {
    try {
      const result = await stageRepairBatch({
        shop: session.shop,
        batchTitle: String(form.get("batchTitle") || "Imported repair batch"),
        summary: String(form.get("summary") || ""),
        sourceLabel: "Command Center UI",
        itemsJson: String(form.get("itemsJson") || ""),
      });
      return result.ok
        ? { ok: true, operation: "stage_batch", batchId: result.batchId, itemCount: result.itemCount, message: "Staged batch " + result.batchId + " (" + result.itemCount + " items). No Shopify changes made." }
        : { ok: false, message: "Import rejected: " + (result.message || result.status || "invalid batch") };
    } catch {
      return { ok: false, message: "Could not stage the batch. Check the application logs before retrying." };
    }
  }

  if (intent === "discard_batch") {
    const discarded = await discardRepairBatch(session.shop, batchId);
    return discarded
      ? { ok: true, message: `Discarded batch ${batchId}.` }
      : { ok: false, message: `Could not discard batch ${batchId}.` };
  }

  if (intent === "save_item") {
    const res = await executeRepairItem(admin, session.shop, batchId, itemId);
    if (res.status === "verified") {
      return {
        ok: true,
        message: res.alreadyVerified
          ? `Already verified (${res.resourceId || itemId}); no duplicate write performed.`
          : `Saved and verified on Shopify (${res.resourceId || itemId}).`,
      };
    }
    return {
      ok: false,
      message: `${res.status}: ${res.error || "Save did not verify."}`,
    };
  }

  if (intent === "save_batch") {
    const res = await executeRepairBatch(admin, session.shop, batchId);
    return {
      ok: res.ok,
      message: `Batch ${res.status}: ${res.verifiedCount} verified, ${res.unconfirmedCount} unconfirmed, ${res.failedCount} failed.`,
    };
  }

  return { ok: false, message: "Unknown action." };
};

function statusTone(status) {
  if (status === "verified" || status === "saved") return "success";
  if (status === "failed") return "critical";
  if (status === "unconfirmed") return "warning";
  return "attention";
}

export default function RepairQueuePage() {
  const { batches } = useLoaderData();
  const actionData = useActionData();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const busy = navigation.state !== "idle";
  const [draft, setDraft] = useState(() => ({ ...EMPTY_REPAIR_DRAFT }));
  const [bridgeError, setBridgeError] = useState("");
  const draftRef = useRef(draft);
  const dirtyRef = useRef(false);
  const busyRef = useRef(busy);
  const handledRequest = useRef(null);
  const handledResult = useRef(null);
  busyRef.current = busy;

  const editDraft = (key, value) => {
    const next = { ...draftRef.current, [key]: value };
    draftRef.current = next;
    dirtyRef.current = true;
    setDraft(next);
  };

  useEffect(() => {
    const api = window.shopify;
    if (!api?.tools?.register) return;
    const fill = (input) => {
      const next = fillRepairDraft(draftRef.current, input, dirtyRef.current, busyRef.current);
      draftRef.current = next;
      setDraft(next);
      setBridgeError("");
      return { status: "draft_filled", imported: false, shopifySaved: false, draft: next };
    };
    const cleanups = [
      api.tools.register("read_repair_draft", async () => ({
        draft: { ...draftRef.current }, dirty: dirtyRef.current, busy: busyRef.current,
        imported: false, shopifySaved: false,
      })),
      api.tools.register("fill_repair_draft", async (input) => fill(input)),
    ];
    const hydrate = (request) => {
      if (!request || request === handledRequest.current ||
          request.type?.toLowerCase() !== "application/optimization-plan" || request.action !== "create") return;
      handledRequest.current = request;
      const input = request.data || {};
      if (!Object.keys(input).length) return;
      try { fill(input); } catch (error) { setBridgeError(error.message); }
    };
    hydrate(api.intents?.request?.value);
    const unsubscribe = api.intents?.request?.subscribe?.(hydrate);
    return () => {
      for (const cleanup of cleanups) if (typeof cleanup === "function") cleanup();
      if (typeof unsubscribe === "function") unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!actionData?.ok || actionData.operation !== "stage_batch" ||
        handledResult.current === actionData.batchId) return;
    handledResult.current = actionData.batchId;
    const api = window.shopify;
    const request = api?.intents?.request?.value;
    if (request?.type?.toLowerCase() !== "application/optimization-plan" || request.action !== "create") return;
    if (typeof api.intents.response?.ok === "function") {
      Promise.resolve(api.intents.response.ok({
        batchId: actionData.batchId, itemCount: actionData.itemCount,
        status: "plan_created", shopifySaved: false,
      })).catch(() => setBridgeError("The plan was imported, but its return receipt could not be delivered. Do not import it again."));
    }
  }, [actionData]);

  return (
    <Page
      title="Repair Queue (Durable -> Verified Save)"
      backAction={{ content: "Command Center", onAction: () => navigate("/") }}
    >
      <Layout>
        <Layout.Section>
          <BlockStack gap="400">
            {actionData?.message ? (
              <Banner tone={actionData.ok ? "success" : "critical"}>
                <p>{actionData.message}</p>
              </Banner>
            ) : null}

            {bridgeError ? <Banner tone="warning"><p>{bridgeError}</p></Banner> : null}

            <Card>
              <BlockStack gap="200">
                <Text variant="headingMd" as="h2">Import repair batch</Text>
                <Text as="p">Paste an array of repair items. Import stages the batch only; use the existing Save controls to execute it.</Text>
                <Form method="post">
                  <input type="hidden" name="intent" value="stage_batch" />
                  <BlockStack gap="200">
                    <label htmlFor="repair-batch-title">Batch title</label>
                    <input id="repair-batch-title" name="batchTitle" value={draft.batchTitle} onChange={(event) => editDraft("batchTitle", event.target.value)} required disabled={busy} />
                    <label htmlFor="repair-batch-summary">Summary (optional)</label>
                    <input id="repair-batch-summary" name="summary" value={draft.summary} onChange={(event) => editDraft("summary", event.target.value)} disabled={busy} />
                    <label htmlFor="repair-batch-items">Repair items JSON array</label>
                    <textarea id="repair-batch-items" name="itemsJson" value={draft.itemsJson} onChange={(event) => editDraft("itemsJson", event.target.value)} rows={10} required spellCheck={false} disabled={busy} style={{ width: "100%", fontFamily: "monospace" }} />
                    <InlineStack gap="200">
                      <Button submit disabled={busy}>Import repair batch</Button>
                      <Button disabled={busy} onClick={() => {
                        const next = { ...EMPTY_REPAIR_DRAFT };
                        draftRef.current = next;
                        dirtyRef.current = false;
                        setDraft(next);
                        setBridgeError("");
                      }}>Clear import draft</Button>
                    </InlineStack>
                  </BlockStack>
                </Form>
              </BlockStack>
            </Card>

            {batches.length === 0 ? (
              <Card>
                <BlockStack gap="200">
                  <Text variant="headingMd" as="h2">No staged repairs waiting</Text>
                  <Text as="p" tone="subdued">
                    When Gemini stages a repair batch via MCP (stage_repair_batch), it is stored durably in Postgres for review here or authenticated execution via execute_repair_batch.
                  </Text>
                </BlockStack>
              </Card>
            ) : (
              batches.map((batch) => (
                <Card key={batch.batchId}>
                  <BlockStack gap="400">
                    <InlineStack align="space-between" blockAlign="center">
                      <BlockStack gap="100">
                        <InlineStack gap="200" blockAlign="center">
                          <Text variant="headingMd" as="h2">{batch.batchTitle}</Text>
                          <Badge tone={statusTone(batch.status)}>{batch.status}</Badge>
                        </InlineStack>
                        <Text as="p" tone="subdued">
                          {batch.summary || "Repair batch"} — {batch.items.length} item(s) — {batch.batchId}
                        </Text>
                      </BlockStack>
                      <InlineStack gap="200">
                        <Form method="post">
                          <input type="hidden" name="intent" value="save_batch" />
                          <input type="hidden" name="batchId" value={batch.batchId} />
                          <Button submit variant="primary" disabled={busy}>
                            Save Entire Batch
                          </Button>
                        </Form>
                        <Form method="post">
                          <input type="hidden" name="intent" value="discard_batch" />
                          <input type="hidden" name="batchId" value={batch.batchId} />
                          <Button submit tone="critical" disabled={busy}>
                            Discard
                          </Button>
                        </Form>
                      </InlineStack>
                    </InlineStack>

                    <Divider />

                    {batch.items.map((item) => (
                      <Card key={item.itemId} background="bg-surface-secondary">
                        <BlockStack gap="200">
                          <InlineStack align="space-between" blockAlign="center">
                            <InlineStack gap="200" blockAlign="center">
                              <Badge tone={statusTone(item.status)}>{item.status}</Badge>
                              <Badge>{item.kind}</Badge>
                              <Text variant="headingSm" as="h3">{item.label}</Text>
                            </InlineStack>
                            {item.status !== "verified" ? (
                              <Form method="post">
                                <input type="hidden" name="intent" value="save_item" />
                                <input type="hidden" name="batchId" value={batch.batchId} />
                                <input type="hidden" name="itemId" value={item.itemId} />
                                <Button submit variant="primary" size="slim" disabled={busy}>
                                  {item.status === "unconfirmed" ? "Reconcile Readback" : "Save to Shopify"}
                                </Button>
                              </Form>
                            ) : (
                              <Text as="span" tone="success">Verified {item.verifiedAt || item.savedAt}</Text>
                            )}
                          </InlineStack>

                          {item.reason ? <Text as="p">{item.reason}</Text> : null}
                          {item.beforeSummary ? (
                            <Text as="p" tone="subdued">Before: {item.beforeSummary}</Text>
                          ) : null}
                          {item.resourceId ? (
                            <Text as="p" tone="subdued">
                              Resource: {item.resourceId} | API: {item.observedApiVersion || item.configuredApiVersion}
                            </Text>
                          ) : null}
                          {item.error ? (
                            <Text as="p" tone="critical">Error: {item.error}</Text>
                          ) : null}

                          <pre style={{ margin: 0, padding: "8px", background: "#fff", borderRadius: "6px", overflowX: "auto", fontSize: "12px" }}>
                            {JSON.stringify(item.payload, null, 2)}
                          </pre>
                        </BlockStack>
                      </Card>
                    ))}
                  </BlockStack>
                </Card>
              ))
            )}
          </BlockStack>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
