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

const MAX_URL_CHARS = 8192;
const SHOP_PATTERN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const DISCOVERY_METHODS = new Set(["serverMetadata", "resourceMetadata"]);
const PRIVATE_METHODS = new Set(["authorize", "consentLoader", "consentAction", "token", "revoke"]);
const ALL_METHODS = new Set([...DISCOVERY_METHODS, ...PRIVATE_METHODS, "mcp"]);

let cachedDiscoveryKey = null;
let cachedDiscovery = null;
let cachedPrivateKey = null;
let cachedPrivateHandlers = null;

function invalidRequestResponse() {
  return new Response(JSON.stringify({ error: "invalid_request" }), {
    status: 400,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Pragma": "no-cache",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function resolveCanonicalBase() {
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
  return configuredUrl;
}

function hasExactRawAuthority(rawUrl, scheme, expectedHost) {
  const prefix = `${scheme}//${expectedHost}`;
  if (!rawUrl.toLowerCase().startsWith(prefix.toLowerCase())) {
    return false;
  }
  if (rawUrl.length === prefix.length) {
    return true;
  }
  const nextChar = rawUrl.charAt(prefix.length);
  return nextChar === "/" || nextChar === "?" || nextChar === "#";
}

function adaptCanonicalRequest(request, base) {
  if (!request || typeof request.url !== "string" || request.url.length === 0 || request.url.length > MAX_URL_CHARS) {
    return { ok: false, response: invalidRequestResponse() };
  }
  let parsed;
  try {
    parsed = new URL(request.url);
  } catch {
    return { ok: false, response: invalidRequestResponse() };
  }
  if (parsed.username !== "" || parsed.password !== "") {
    return { ok: false, response: invalidRequestResponse() };
  }
  if (parsed.hostname !== base.hostname || parsed.port !== base.port || parsed.host !== base.host) {
    return { ok: false, response: invalidRequestResponse() };
  }
  if (parsed.protocol === "https:") {
    if (!hasExactRawAuthority(request.url, "https:", base.host)) {
      return { ok: false, response: invalidRequestResponse() };
    }
    return { ok: true, request };
  }
  if (parsed.protocol !== "http:") {
    return { ok: false, response: invalidRequestResponse() };
  }
  // Note: WHATWG URL / native Fetch Request may strip explicit default :80 upstream
  // before dispatchGateway executes; reject any explicit :80 still observable here.
  if (!hasExactRawAuthority(request.url, "http:", base.host)) {
    return { ok: false, response: invalidRequestResponse() };
  }
  const canonicalUrl = `${base.origin}${parsed.pathname}${parsed.search}${parsed.hash}`;
  if (canonicalUrl.length > MAX_URL_CHARS) {
    return { ok: false, response: invalidRequestResponse() };
  }
  const method = typeof request.method === "string" && request.method ? request.method : "GET";
  const upperMethod = method.toUpperCase();
  const canCarryBody = upperMethod !== "GET" && upperMethod !== "HEAD";
  if (canCarryBody && request.bodyUsed === true) {
    return { ok: false, response: invalidRequestResponse() };
  }
  const init = {
    method,
    headers: new Headers(request.headers),
    signal: request.signal,
  };
  if (typeof request.redirect === "string") init.redirect = request.redirect;
  if (typeof request.integrity === "string" && request.integrity) init.integrity = request.integrity;
  if (typeof request.keepalive === "boolean") init.keepalive = request.keepalive;
  if (typeof request.referrerPolicy === "string" && request.referrerPolicy) init.referrerPolicy = request.referrerPolicy;
  if (canCarryBody && request.body !== null && request.body !== undefined) {
    init.body = request.body;
    init.duplex = "half";
  }
  return { ok: true, request: new Request(canonicalUrl, init) };
}

function configureDiscovery() {
  const base = resolveCanonicalBase();
  const origin = base.origin;
  if (cachedDiscovery && cachedDiscoveryKey === origin) {
    return { base, origin, discovery: cachedDiscovery };
  }
  const discovery = createGatewayDiscoveryHandlers({ origin });
  cachedDiscoveryKey = origin;
  cachedDiscovery = discovery;
  return { base, origin, discovery };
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
  const adminAppKey = (process.env.SHOPIFY_API_KEY || "").trim();
  const continuationSecret = process.env.SHOPIFY_API_SECRET || "";
  const privateKey = `${origin}\n${shop}\n${clientJson}\n${adminAppKey}\n${continuationSecret}`;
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
    adminAppKey,
    continuationSecret,
    requireEmbeddedAuthorize: true,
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
    const { base, origin, discovery } = configureDiscovery();
    const adapted = adaptCanonicalRequest(request, base);
    if (!adapted.ok) {
      return adapted.response;
    }
    const canonicalRequest = adapted.request;
    if (DISCOVERY_METHODS.has(method)) {
      return await discovery[method](canonicalRequest);
    }
    if (method === "mcp" && isUnregisteredBootstrapState()) {
      return await discovery.mcpDiscoveryProbe(canonicalRequest);
    }
    const handlers = configurePrivate(origin);
    return await handlers[method](canonicalRequest);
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
