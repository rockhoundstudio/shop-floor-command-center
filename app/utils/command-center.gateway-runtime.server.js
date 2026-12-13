// Proposed NEW app/utils/command-center.gateway-runtime.server.js
// Disabled by default. Shares the existing Prisma and Shopify auth owners.
import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import { createGatewayClientRegistry } from "./command-center.gateway-client-registry.server.js";
import { createGatewayAuthRepository } from "./command-center.gateway-auth-repository.server.js";
import { createGatewayBearerAuthorizer } from "./command-center.gateway-bearer.server.js";
import { createGatewayReadService } from "./command-center.gateway-read.server.js";
import { createGatewayMcpHandler } from "./command-center.gateway-mcp.server.js";
import { createGatewayHttpHandlers } from "./command-center.gateway-http.server.js";

let configuredHandlers = null;
function configure() {
  if (configuredHandlers) return configuredHandlers;
  if (process.env.COMMAND_CENTER_MCP_ENABLED !== "true") throw new Error("Gateway disabled.");
  const configuredUrl = new URL(process.env.SHOPIFY_APP_URL || "");
  if (configuredUrl.protocol !== "https:" || configuredUrl.username || configuredUrl.password || configuredUrl.pathname !== "/" || configuredUrl.search || configuredUrl.hash) throw new Error("Canonical HTTPS app URL required.");
  const origin = configuredUrl.origin;
  const resource = `${origin}/mcp`;
  const shop = process.env.COMMAND_CENTER_MCP_SHOP || "";
  const clientJson = process.env.COMMAND_CENTER_MCP_CLIENTS_JSON || "";
  if (!clientJson || new TextEncoder().encode(clientJson).length > 65536) throw new Error("Private client registry required.");
  const registry = createGatewayClientRegistry({ clients: JSON.parse(clientJson) });
  const repository = createGatewayAuthRepository({ prisma, issuer: origin, resource, shop, validateClientRedirect: registry.validateClientRedirect });
  const authorizeRequest = createGatewayBearerAuthorizer({ issuer: origin, resource, shop, lookupTokenDigest: repository.lookupTokenDigest });
  const handleMcp = createGatewayMcpHandler({ origin, authorizeRequest, serviceFactory: createGatewayReadService });
  configuredHandlers = createGatewayHttpHandlers({
    origin, shop, registry, repository, handleMcp,
    authenticateMerchantRequest: request => authenticate.admin(request),
  });
  return configuredHandlers;
}

export async function dispatchGateway(method, request) {
  try {
    const handlers = configure();
    const allowed = new Set(["serverMetadata", "resourceMetadata", "authorize", "consentLoader", "consentAction", "token", "revoke", "mcp"]);
    if (!allowed.has(method)) throw new Error("Unknown gateway handler.");
    return await handlers[method](request);
  } catch (error) {
    if (error instanceof Response) throw error;
    // Never return configuration text, token material or Prisma error details.
    return new Response(JSON.stringify({ error: "gateway_not_available" }), {
      status: 503,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
    });
  }
}