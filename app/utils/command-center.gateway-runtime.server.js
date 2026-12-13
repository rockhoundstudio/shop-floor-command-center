// app/utils/command-center.gateway-runtime.server.js
// Disabled by default. Shares the existing Prisma and Shopify auth owners.
import prisma from "../db.server";
import { authenticate } from "../shopify.server";
import { createGatewayClientRegistry } from "./command-center.gateway-client-registry.server.js";
import { createGatewayAuthRepository } from "./command-center.gateway-auth-repository.server.js";
import { createGatewayBearerAuthorizer } from "./command-center.gateway-bearer.server.js";
import { createGatewayReadService } from "./command-center.gateway-read.server.js";
import { createGatewayMcpHandler } from "./command-center.gateway-mcp.server.js";
import {
  createGatewayDiscoveryHandlers,
  createGatewayHttpHandlers,
} from "./command-center.gateway-http.server.js";

const SHOP_PATTERN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const DISCOVERY_METHODS = new Set(["serverMetadata", "resourceMetadata"]);
const PRIVATE_METHODS = new Set(["authorize", "consentLoader", "consentAction", "token", "revoke"]);
const ALL_METHODS = new Set([...DISCOVERY_METHODS, ...PRIVATE_METHODS, "mcp"]);

let cachedDiscoveryKey = null;
let cachedDiscovery = null;
let cachedPrivateKey = null;
let cachedPrivateHandlers = null;

function resolveCanonicalOrigin() {
  if (process.env.COMMAND_CENTER_MCP_ENABLED !== "true") {
    throw new Error("Gateway disabled.");
  }
  const rawUrl = process.env.SHOPIFY_APP_URL || "";
  const configuredUrl = new URL(rawUrl);
  if (
    configuredUrl.protocol !== "https:" ||
    configuredUrl.username ||
    configuredUrl.password ||
    configuredUrl.pathname !== "/" ||
    configuredUrl.search ||
    configuredUrl.hash
  ) {
    throw new Error("Canonical HTTPS app URL required.");
  }
  return configuredUrl.origin;
}

function configureDiscovery() {
  const origin = resolveCanonicalOrigin();
  if (cachedDiscovery && cachedDiscoveryKey === origin) {
    return { origin, discovery: cachedDiscovery };
  }
  const discovery = createGatewayDiscoveryHandlers({ origin });
  cachedDiscoveryKey = origin;
  cachedDiscovery = discovery;
  return { origin, discovery };
}

function isUnregisteredBootstrapState() {
  const rawClients = process.env.COMMAND_CENTER_MCP_CLIENTS_JSON;
  if (typeof rawClients === "string" && rawClients.trim() !== "") {
    return false;
  }
  const rawShop = process.env.COMMAND_CENTER_MCP_SHOP;
  if (typeof rawShop === "string" && rawShop !== "" && !SHOP_PATTERN.test(rawShop)) {
    throw new Error("Malformed gateway shop configuration.");
  }
  return true;
}

function configurePrivate(origin) {
  const shop = process.env.COMMAND_CENTER_MCP_SHOP || "";
  const clientJson = process.env.COMMAND_CENTER_MCP_CLIENTS_JSON || "";
  const privateKey = `${origin}\n${shop}\n${clientJson}`;
  if (cachedPrivateHandlers && cachedPrivateKey === privateKey) {
    return cachedPrivateHandlers;
  }
  if (!SHOP_PATTERN.test(shop)) {
    throw new Error("Trusted shop configuration required.");
  }
  if (!clientJson.trim() || new TextEncoder().encode(clientJson).length > 65536) {
    throw new Error("Private client registry required.");
  }
  const resource = `${origin}/mcp`;
  const registry = createGatewayClientRegistry({ clients: JSON.parse(clientJson) });
  const repository = createGatewayAuthRepository({
    prisma,
    issuer: origin,
    resource,
    shop,
    validateClientRedirect: registry.validateClientRedirect,
  });
  const authorizeRequest = createGatewayBearerAuthorizer({
    issuer: origin,
    resource,
    shop,
    lookupTokenDigest: repository.lookupTokenDigest,
  });
  const handleMcp = createGatewayMcpHandler({
    origin,
    authorizeRequest,
    serviceFactory: createGatewayReadService,
  });
  const handlers = createGatewayHttpHandlers({
    origin,
    shop,
    registry,
    repository,
    handleMcp,
    authenticateMerchantRequest: request => authenticate.admin(request),
  });
  cachedPrivateKey = privateKey;
  cachedPrivateHandlers = handlers;
  return handlers;
}

export async function dispatchGateway(method, request) {
  try {
    if (!ALL_METHODS.has(method)) {
      throw new Error("Unknown gateway handler.");
    }
    const { origin, discovery } = configureDiscovery();
    if (DISCOVERY_METHODS.has(method)) {
      return await discovery[method](request);
    }
    if (method === "mcp" && isUnregisteredBootstrapState()) {
      return await discovery.mcpDiscoveryProbe(request);
    }
    const handlers = configurePrivate(origin);
    return await handlers[method](request);
  } catch (error) {
    if (error instanceof Response) throw error;
    // Never return configuration text, token material or Prisma error details.
    return new Response(JSON.stringify({ error: "gateway_not_available" }), {
      status: 503,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
}