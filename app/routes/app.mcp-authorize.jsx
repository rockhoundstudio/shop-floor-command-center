// Proposed NEW app/routes/app.mcp-authorize.jsx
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

export default function GatewayConsent() {
  const data = useLoaderData();
  const result = useActionData();
  const navigation = useNavigation();
  if (result?.ok && result.returnTo) return (
    <main>
      <h1>{result.denied ? "Connection declined" : "Read access authorized"}</h1>
      <p>{result.denied ? "No new read access was granted." : "The registered app may read captured Command Center reports. No product changes were approved or saved."}</p>
      <a href={result.returnTo} target="_top" rel="noopener noreferrer" referrerPolicy="no-referrer">Return to the connecting app</a>
    </main>
  );
  if (!data?.ok) return <main><h1>Connection unavailable</h1><p>The gateway is not ready for this authorization request. No access was granted.</p></main>;
  return (
    <main>
      <h1>Connect Command Center</h1>
      <p>Allow this registered app to read existing captured reports for your store?</p>
      <p>This read-only connection cannot request scans or new AI generation, approve drafts, or save products. Captured reports can be stale.</p>
      <dl>
        <dt>Store</dt><dd>{data.shop}</dd>
        <dt>Registered client</dt><dd>{data.clientId}</dd>
        <dt>Return address</dt><dd>{data.redirectUri}</dd>
      </dl>
      {result && !result.ok ? <p role="alert">Authorization was not completed. Review the request before trying again.</p> : null}
      <Form method="post">
        <input type="hidden" name="consentToken" value={data.consentToken} />
        <button type="submit" name="decision" value="approve" disabled={navigation.state !== "idle"}>Allow report reads</button>
        <button type="submit" name="decision" value="deny" disabled={navigation.state !== "idle"}>Decline</button>
      </Form>
    </main>
  );
}