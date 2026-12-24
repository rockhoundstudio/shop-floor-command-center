// app/routes/app.repair-queue.jsx
import { Form, useLoaderData, useActionData, useNavigation, useNavigate } from "react-router";
import { Page, Layout, Card, BlockStack, InlineStack, Text, Button, Badge, Banner, Divider } from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import {
  getShopRepairBatchesFull,
  executeRepairItem,
  discardRepairBatch,
} from "../utils/repair-queue.server.js";

export const loader = async ({ request }) => {
  const { session } = await authenticate.admin(request);
  return {
    shop: session.shop,
    batches: getShopRepairBatchesFull(session.shop),
  };
};

export const action = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  const intent = String(form.get("intent") || "");
  const batchId = String(form.get("batchId") || "");
  const itemId = String(form.get("itemId") || "");

  if (intent === "discard_batch") {
    discardRepairBatch(session.shop, batchId);
    return { ok: true, message: `Discarded batch ${batchId}.` };
  }

  if (intent === "save_item") {
    const res = await executeRepairItem(admin, session.shop, batchId, itemId);
    return res.ok
      ? { ok: true, message: "Saved repair item to Shopify." }
      : { ok: false, message: res.error || "Save failed." };
  }

  if (intent === "save_batch") {
    const batch = getShopRepairBatchesFull(session.shop).find((b) => b.batchId === batchId);
    if (!batch) return { ok: false, message: "Batch not found or expired." };
    let saved = 0;
    let failed = 0;
    for (const item of batch.items) {
      if (item.status === "saved") continue;
      const res = await executeRepairItem(admin, session.shop, batchId, item.itemId);
      if (res.ok) saved += 1;
      else failed += 1;
    }
    return {
      ok: failed === 0,
      message: `Batch complete: ${saved} saved, ${failed} failed.`,
    };
  }

  return { ok: false, message: "Unknown action." };
};

function statusTone(status) {
  if (status === "saved") return "success";
  if (status === "failed") return "critical";
  return "attention";
}

export default function RepairQueuePage() {
  const { batches } = useLoaderData();
  const actionData = useActionData();
  const navigation = useNavigation();
  const navigate = useNavigate();
  const busy = navigation.state !== "idle";

  return (
    <Page
      title="Repair Queue (Gemini -> Save)"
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

            {batches.length === 0 ? (
              <Card>
                <BlockStack gap="200">
                  <Text variant="headingMd" as="h2">No staged repairs waiting</Text>
                  <Text as="p" tone="subdued">
                    When Gemini stages a repair batch via MCP (stage_repair_batch), it appears here for 30 minutes so you can review the diff and click Save.
                  </Text>
                </BlockStack>
              </Card>
            ) : (
              batches.map((batch) => (
                <Card key={batch.batchId}>
                  <BlockStack gap="400">
                    <InlineStack align="space-between" blockAlign="center">
                      <BlockStack gap="100">
                        <Text variant="headingMd" as="h2">{batch.batchTitle}</Text>
                        <Text as="p" tone="subdued">
                          {batch.summary || "Staged via MCP"} — {batch.items.length} item(s) — expires {batch.expiresAt}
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
                            {item.status !== "saved" ? (
                              <Form method="post">
                                <input type="hidden" name="intent" value="save_item" />
                                <input type="hidden" name="batchId" value={batch.batchId} />
                                <input type="hidden" name="itemId" value={item.itemId} />
                                <Button submit variant="primary" size="slim" disabled={busy}>
                                  Save to Shopify
                                </Button>
                              </Form>
                            ) : (
                              <Text as="span" tone="success">Saved {item.savedAt}</Text>
                            )}
                          </InlineStack>

                          {item.reason ? <Text as="p">{item.reason}</Text> : null}
                          {item.beforeSummary ? (
                            <Text as="p" tone="subdued">Before: {item.beforeSummary}</Text>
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