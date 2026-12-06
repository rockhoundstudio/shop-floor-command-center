// FILE 1: app.meta-injector.jsx
import React from "react";
import { useLoaderData, useNavigate } from "react-router";
import {
  Page, Layout, Card, Box, Frame
} from "@shopify/polaris";

// --- IMPORT THE ENGINE (Loader & Action) ---
import { metaInjectorLoader as engineLoader, action as engineAction } from "../utils/meta-injector.loader.jsx";

// --- IMPORT OPERATIONS MATRIX ---
import { OperationsMatrixTab } from "./app.meta-injector.matrix.jsx";

// --- EXPORT THE ENGINE FOR REMIX TO RUN ---
export const loader = engineLoader;
export const action = engineAction;

// --- MAIN SHELL COMPONENT ---
export default function MetaInjectorV2() {
  const { products } = useLoaderData() || {};
  const navigate = useNavigate();

  return (
    <Frame>
      <Page
        fullWidth
        title="Meta Injector"
        subtitle="Data Integrity & Operations Hub"
        backAction={{ content: "Dashboard", onAction: () => navigate("/app"), accessibilityLabel: "Back to Dashboard" }}
      >
        <Layout>
          <Layout.Section>
            <Card padding="0">
              <Box padding="600" background="bg-surface-secondary">
                <OperationsMatrixTab products={products} />
              </Box>
            </Card>
          </Layout.Section>
        </Layout>
      </Page>
    </Frame>
  );
}