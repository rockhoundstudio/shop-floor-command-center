import { Form, useActionData, useLoaderData } from "react-router";
import { Page, Card, BlockStack, Text } from "@shopify/polaris";
import { LoginErrorType } from "@shopify/shopify-app-react-router/server";
import { login } from "../shopify.server";

function formatLoginErrors(errors) {
  if (errors?.shop === LoginErrorType.MissingShop) {
    return { shop: "Please enter your shop domain to log in." };
  }
  if (errors?.shop === LoginErrorType.InvalidShop) {
    return { shop: "Please enter a valid shop domain to log in." };
  }
  return {};
}

export const loader = async ({ request }) => {
  const errors = formatLoginErrors(await login(request));
  return { errors };
};

export const action = async ({ request }) => {
  const errors = formatLoginErrors(await login(request));
  return { errors };
};

export default function AuthLogin() {
  const loaderData = useLoaderData();
  const actionData = useActionData();
  const { errors } = actionData || loaderData || { errors: {} };

  return (
    <Page narrowWidth title="Log in">
      <Card>
        <Form method="post">
          <BlockStack gap="400">
            <Text as="p" variant="bodyMd">
              Enter your Shopify store domain to continue to Shop Floor Command Center.
            </Text>
            <BlockStack gap="100">
              <label htmlFor="shop-domain-input" style={{ fontWeight: 600 }}>
                Shop domain
              </label>
              <input
                id="shop-domain-input"
                name="shop"
                type="text"
                autoComplete="on"
                placeholder="example.myshopify.com"
                style={{
                  padding: "8px 12px",
                  fontSize: "16px",
                  border: "1px solid #8a8a8a",
                  borderRadius: "8px",
                  width: "100%",
                  boxSizing: "border-box",
                }}
              />
              {errors?.shop ? (
                <p role="alert" style={{ color: "#b42318", margin: 0, fontWeight: 600 }}>
                  {errors.shop}
                </p>
              ) : null}
            </BlockStack>
            <div>
              <button
                type="submit"
                style={{
                  padding: "8px 16px",
                  fontSize: "16px",
                  fontWeight: 600,
                  borderRadius: "8px",
                  border: "1px solid #303030",
                  background: "#303030",
                  color: "#ffffff",
                  cursor: "pointer",
                }}
              >
                Log in
              </button>
            </div>
          </BlockStack>
        </Form>
      </Card>
    </Page>
  );
}
