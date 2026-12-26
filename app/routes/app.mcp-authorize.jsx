// app/routes/app.mcp-authorize.jsx
import { Form, useLoaderData, useActionData, useNavigation, useRouteError } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { dispatchGateway } from "../utils/command-center.gateway-runtime.server.js";

// Each operation authenticates itself. A parent loader is not the authority.
export const loader = ({ request }) => dispatchGateway("consentLoader", request);
export const action = ({ request }) => dispatchGateway("consentAction", request);
export const headers = args => {
  const result = new Headers(boundary.headers(args));
  result.set("Cache-Control", "no-store");
  result.set("Referrer-Policy", "no-referrer");
  return result;
};
export function ErrorBoundary() { return boundary.error(useRouteError()); }

function hasWriteScope(scopeString) {
  return typeof scopeString === "string" && scopeString.split(/\s+/).includes("gateway:admin:write");
}

export default function GatewayConsent() {
  const data = useLoaderData();
  const result = useActionData();
  const navigation = useNavigation();
  if (result?.ok && result.returnTo) {
    const grantedWrite = hasWriteScope(result.scope);
    return (
      <main>
        <h1>{result.denied ? "Connection declined" : (grantedWrite ? "Read and admin-write access authorized" : "Read access authorized")}</h1>
        <p>{result.denied
          ? "No new access was granted."
          : (grantedWrite
            ? "The registered app may read captured Command Center reports, stage repair batches, and execute staged Shopify repair operations with readback verification."
            : "The registered app may read captured Command Center reports and stage drafts/batches. It cannot execute Shopify Admin writes.")}</p>
        <a href={result.returnTo} target="_top" rel="noopener noreferrer" referrerPolicy="no-referrer">Return to the connecting app</a>
      </main>
    );
  }
  if (!data?.ok) return <main><h1>Connection unavailable</h1><p>The gateway is not ready for this authorization request. No access was granted.</p></main>;
  const requestsWrite = hasWriteScope(data.scope);
  return (
    <main>
      <h1>Connect Command Center</h1>
      <p>{requestsWrite
        ? "Allow this registered app to read Command Center reports and execute staged Shopify repair writes for your store?"
        : "Allow this registered app to read existing captured reports for your store?"}</p>
      <p>{requestsWrite
        ? "This connection includes gateway:admin:write for bounded repair-queue execution (product_update, metafields_set, image_alt_update, url_redirect_create, collection_update) subject to Shopify's installed app grants."
        : "This read-only connection cannot execute Shopify Admin writes or save products. Captured reports can be stale."}</p>
      <dl>
        <dt>Store</dt><dd>{data.shop}</dd>
        <dt>Registered client</dt><dd>{data.clientId}</dd>
        <dt>Requested gateway scope</dt><dd>{data.scope}</dd>
        <dt>Return address</dt><dd>{data.redirectUri}</dd>
      </dl>
      {result && !result.ok ? <p role="alert">Authorization was not completed. Review the request before trying again.</p> : null}
      <Form method="post">
        <input type="hidden" name="consentToken" value={data.consentToken} />
        <button type="submit" name="decision" value="approve" disabled={navigation.state !== "idle"}>
          {requestsWrite ? "Allow reads and admin writes" : "Allow report reads"}
        </button>
        <button type="submit" name="decision" value="deny" disabled={navigation.state !== "idle"}>Decline</button>
      </Form>
    </main>
  );
}
