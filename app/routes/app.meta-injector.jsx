// Meta Injector: restore the isolated intake without changing Bench 2 or its writers.
import React, { useState } from "react";
import { useLoaderData, useNavigate, useFetcher } from "react-router";
import { Page, Layout, Card, Box, Tabs, Frame } from "@shopify/polaris";
import { metaInjectorLoader as engineLoader, action as engineAction } from "../utils/meta-injector.loader.jsx";
import { OperationsMatrixTab } from "./app.meta-injector.matrix.jsx";
import { NewProductIntakeTab } from "../components/RestoredNewProductIntakeTab.jsx";

export const loader = engineLoader;
export const action = engineAction;

export default function MetaInjectorV2() {
  const { products } = useLoaderData() || {};
  const navigate = useNavigate();
  const intakeFetcher = useFetcher();
  const [selectedTab, setSelectedTab] = useState(0);
  const tabs = [
    { id: "new-product-intake", content: "1. New Product Intake", accessibilityLabel: "New Product Intake" },
    { id: "operations-matrix", content: "Operations Matrix", accessibilityLabel: "Operations Matrix" }
  ];

  return (
    <Frame>
      <Page
        fullWidth
        title="Meta Injector"
        subtitle="Data Integrity & Operations Hub"
        backAction={{ content: "Dashboard", onAction: () => navigate("/app"), accessibilityLabel: "Back to Dashboard" }}
        primaryAction={{ content: "New Product Intake", onAction: () => setSelectedTab(0) }}
      >
        <Layout>
          <Layout.Section>
            <Card padding="0">
              <Tabs tabs={tabs} selected={selectedTab} onSelect={setSelectedTab} fitted>
                <Box padding="600" background="bg-surface-secondary">
                  {/* Keep both views mounted so switching tabs preserves their local drafts. */}
                  <div hidden={selectedTab !== 0}>
                    <NewProductIntakeTab fetcher={intakeFetcher} />
                  </div>
                  <div hidden={selectedTab !== 1}>
                    <OperationsMatrixTab products={products} />
                  </div>
                </Box>
              </Tabs>
            </Card>
          </Layout.Section>
        </Layout>
      </Page>
    </Frame>
  );
}
