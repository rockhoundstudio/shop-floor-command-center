// app/utils/command-center.gateway-http.server.js
// Framework-neutral handlers; route modules and consent UI are separate.
import { createHmac, timingSafeEqual } from "node:crypto";
import { normalizeGatewayScope } from "./command-center.gateway-auth-repository.server.js";

const READ_SCOPE = "gateway:reports:read";
const WRITE_SCOPE = "gateway:admin:write";
const SUPPORTED_SCOPES = [READ_SCOPE, WRITE_SCOPE];
const MAX_FORM_BYTES = 8192;
const MAX_URL_CHARS = 8192;
const OAUTH_KEYS = ["client_id", "redirect_uri", "response_type", "scope", "state", "resource", "code_challenge", "code_challenge_method"];
const TICKET_PARAM = "mcp_ticket";
const TICKET_DOMAIN = "command-center:mcp-authorize:v1";
const TICKET_TTL_MS = 5 * 60 * 1000;
const MAX_TICKET_CHARS = 4096;
const ADMIN_APP_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
class InputError extends Error {
  constructor(status = 400) { super("Invalid gateway request"); this.status = status; }
}
function json(value, status = 200, extra = {}) {
  return new Response(JSON.stringify(value), { status, headers: {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Pragma": "no-cache",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    ...extra,
  } });
}
function assertCanonicalOrigin(origin) {
  const base = new URL(origin);
  if (base.protocol !== "https:" || base.origin !== origin || base.pathname !== "/" || base.search || base.hash || base.username || base.password) {
    throw new TypeError("Canonical HTTPS app origin required.");
  }
  return base;
}
function validateRequestUrl(request, origin) {
  if (typeof request?.url !== "string" || request.url.length > MAX_URL_CHARS) throw new InputError(400);
  const url = new URL(request.url);
  if (url.origin !== origin) throw new InputError(400);
  return url;
}
function checkCrossOriginHeader(request, origin) {
  if (request.headers.has("origin") && request.headers.get("origin") !== origin) {
    return json({ error: "origin_not_allowed" }, 403);
  }
  return null;
}
function checkMethod(request, expected) {
  if (request.method !== expected) return json({ error: "method_not_allowed" }, 405, { Allow: expected });
  return null;
}
async function guarded(action) {
  try { return await action(); }
  catch (error) {
    // Preserve Shopify login/token-exchange redirects and boundaries.
    if (error instanceof Response) throw error;
    return json({ error: error instanceof InputError ? "invalid_request" : "temporarily_unavailable" }, error instanceof InputError ? error.status : 503);
  }
}
async function formBody(request, allowed) {
  if ((request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase() !== "application/x-www-form-urlencoded") throw new InputError(415);
  const length = request.headers.get("content-length");
  if (length !== null && (!/^\d{1,9}$/.test(length) || Number(length) > MAX_FORM_BYTES)) throw new InputError(413);
  const reader = request.body?.getReader();
  let text = "";
  let bytes = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  try {
    if (reader) {
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > MAX_FORM_BYTES) { await reader.cancel(); throw new InputError(413); }
        text += decoder.decode(chunk.value, { stream: true });
      }
    }
    text += decoder.decode();
  } catch (error) { throw error instanceof InputError ? error : new InputError(); }
  finally { if (reader) reader.releaseLock(); }
  if (/%(?![0-9a-f]{2})/i.test(text)) throw new InputError();
  const form = new URLSearchParams(text);
  const keys = [...form.keys()];
  if (keys.length > 16 || keys.some(key => !allowed.includes(key) || form.getAll(key).length !== 1)) throw new InputError();
  if ([...form.values()].some(value => value.length > 4096)) throw new InputError();
  return form;
}
function clientError() { return json({ error: "invalid_client" }, 401, { "WWW-Authenticate": "Basic realm=\"CommandCenterGateway\"" }); }
function repoError(result) { return json({ error: result.error || "invalid_grant" }, result.error === "temporarily_unavailable" ? 503 : 400); }
function signContinuationPayload(secret, payloadB64) {
  return createHmac("sha256", secret).update(`${TICKET_DOMAIN}\0${payloadB64}`, "utf8").digest();
}

export function createGatewayDiscoveryHandlers({ origin } = {}) {
  assertCanonicalOrigin(origin);
  const resource = `${origin}/mcp`;
  const resourceMetadataUrl = `${origin}/.well-known/oauth-protected-resource`;

  return Object.freeze({
    serverMetadata(request) { return guarded(async () => {
      validateRequestUrl(request, origin);
      const forbiddenOrigin = checkCrossOriginHeader(request, origin);
      if (forbiddenOrigin) return forbiddenOrigin;
      const wrong = checkMethod(request, "GET");
      if (wrong) return wrong;
      return json({
        issuer: origin,
        authorization_endpoint: `${origin}/mcp/authorize`,
        token_endpoint: `${origin}/mcp/token`,
        revocation_endpoint: `${origin}/mcp/revoke`,
        response_types_supported: ["code"],
        grant_types_supported: ["authorization_code", "refresh_token"],
        scopes_supported: SUPPORTED_SCOPES,
        code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
        revocation_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
      });
    }); },
    resourceMetadata(request) { return guarded(async () => {
      validateRequestUrl(request, origin);
      const forbiddenOrigin = checkCrossOriginHeader(request, origin);
      if (forbiddenOrigin) return forbiddenOrigin;
      const wrong = checkMethod(request, "GET");
      if (wrong) return wrong;
      return json({ resource, authorization_servers: [origin], scopes_supported: SUPPORTED_SCOPES, bearer_methods_supported: ["header"] });
    }); },
    mcpDiscoveryProbe(request) { return guarded(async () => {
      const url = validateRequestUrl(request, origin);
      if (url.pathname !== "/mcp") return json({ error: "not_found" }, 404);
      const forbiddenOrigin = checkCrossOriginHeader(request, origin);
      if (forbiddenOrigin) return forbiddenOrigin;
      const wrong = checkMethod(request, "POST");
      if (wrong) return wrong;
      return json({ error: "invalid_token" }, 401, {
        "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl}", scope="${READ_SCOPE} ${WRITE_SCOPE}"`,
      });
    }); },
  });
}

export function createGatewayHttpHandlers({ origin, shop, registry, repository, authenticateMerchantRequest, handleMcp, adminAppKey, continuationSecret, requireEmbeddedAuthorize = false, now = Date.now } = {}) {
  assertCanonicalOrigin(origin);
  if (!/^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop || "")) throw new TypeError("Canonical app origin and trusted shop required.");
  if (typeof registry?.authenticateClient !== "function" || typeof registry?.validateClientRedirect !== "function" || !repository || typeof authenticateMerchantRequest !== "function" || typeof handleMcp !== "function" || typeof now !== "function") throw new TypeError("Complete private gateway dependencies required.");
  const hasAdminKey = typeof adminAppKey === "string" ? adminAppKey.length > 0 : adminAppKey !== undefined;
  const hasSecret = typeof continuationSecret === "string" ? continuationSecret.length > 0 : continuationSecret !== undefined;
  if (hasAdminKey !== hasSecret) throw new TypeError("Embedded Admin continuation requires both app key and secret.");
  if (hasAdminKey && (typeof adminAppKey !== "string" || !ADMIN_APP_KEY_PATTERN.test(adminAppKey) || typeof continuationSecret !== "string" || continuationSecret.length < 16)) throw new TypeError("Valid Shopify app key and continuation secret required.");
  const embeddedContinuationEnabled = hasAdminKey && hasSecret;
  const storeHandle = shop.slice(0, -".myshopify.com".length);
  const resource = `${origin}/mcp`;
  const discovery = createGatewayDiscoveryHandlers({ origin });
  // Local per-process burst guard, not a distributed or platform limit.
  let windowStartedAt = null;
  let credentialRequests = 0;
  function admitted() {
    const at = now();
    if (windowStartedAt === null || at - windowStartedAt >= 60000 || at < windowStartedAt) { windowStartedAt = at; credentialRequests = 0; }
    credentialRequests += 1;
    return credentialRequests <= 100;
  }
  function urlFor(request) {
    return validateRequestUrl(request, origin);
  }
  function merchant(context) {
    const session = context?.session;
    if (session?.shop !== shop || typeof session.id !== "string" || !session.id) return null;
    return { shop: session.shop, sessionId: session.id };
  }
  async function authorizationParameters(url, embedded = false) {
    // Embedded Shopify navigation can add its own session parameters; they
    // are never copied into OAuth state, callback URLs or consent records.
    if (!embedded && [...url.searchParams.keys()].some(key => !OAUTH_KEYS.includes(key))) throw new InputError();
    if (OAUTH_KEYS.some(key => url.searchParams.getAll(key).length > 1)) throw new InputError();
    const p = Object.fromEntries(OAUTH_KEYS.map(key => [key, url.searchParams.get(key)]));
    p.scope = normalizeGatewayScope(p.scope || `${READ_SCOPE} ${WRITE_SCOPE}`);
    p.resource = p.resource || resource;
    if (p.response_type !== "code" || p.code_challenge_method !== "S256" || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge || "") || !p.scope || p.resource !== resource || !p.state || p.state.length > 2048 || /[\u0000-\u001f\u007f]/.test(p.state) || !await registry.validateClientRedirect({ clientId: p.client_id, redirectUri: p.redirect_uri })) throw new InputError();
    return p;
  }
  async function resolveConsentParameters(url) {
    if (!url.searchParams.has(TICKET_PARAM)) {
      return authorizationParameters(url, true);
    }
    if (!embeddedContinuationEnabled) {
      throw new Error("Embedded Shopify Admin continuation configuration required.");
    }
    if (url.searchParams.getAll(TICKET_PARAM).length !== 1) throw new InputError(400);
    if (OAUTH_KEYS.some(key => url.searchParams.has(key))) throw new InputError(400);
    const rawTicket = url.searchParams.get(TICKET_PARAM) || "";
    if (!rawTicket || rawTicket.length > MAX_TICKET_CHARS) throw new InputError(400);
    const dot = rawTicket.indexOf(".");
    if (dot < 1 || rawTicket.indexOf(".", dot + 1) !== -1) throw new InputError(400);
    const payloadB64 = rawTicket.slice(0, dot);
    const sigB64 = rawTicket.slice(dot + 1);
    if (!/^[A-Za-z0-9_-]+$/.test(payloadB64) || !/^[A-Za-z0-9_-]{43}$/.test(sigB64)) throw new InputError(400);
    const payloadBytes = Buffer.from(payloadB64, "base64url");
    const providedSig = Buffer.from(sigB64, "base64url");
    if (payloadBytes.toString("base64url") !== payloadB64 || providedSig.toString("base64url") !== sigB64) throw new InputError(400);
    const expectedSig = signContinuationPayload(continuationSecret, payloadB64);
    if (providedSig.length !== expectedSig.length || !timingSafeEqual(providedSig, expectedSig)) throw new InputError(400);
    let parsed;
    try {
      const jsonText = new TextDecoder("utf-8", { fatal: true }).decode(payloadBytes);
      parsed = JSON.parse(jsonText);
    } catch {
      throw new InputError(400);
    }
    const at = now();
    if (!Number.isSafeInteger(at) || at < 0) throw new Error("Invalid server clock.");
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || parsed.v !== 1 || parsed.origin !== origin || parsed.shop !== shop || !Number.isSafeInteger(parsed.exp) || parsed.exp <= at || parsed.exp > at + TICKET_TTL_MS + 30000 || !parsed.p || typeof parsed.p !== "object" || Array.isArray(parsed.p)) {
      throw new InputError(400);
    }
    const synthetic = new URL(`${origin}/mcp/authorize`);
    for (const [key, value] of Object.entries(parsed.p)) {
      if (!OAUTH_KEYS.includes(key)) throw new InputError(400);
      if (value !== null && value !== undefined) {
        if (typeof value !== "string") throw new InputError(400);
        synthetic.searchParams.set(key, value);
      }
    }
    return authorizationParameters(synthetic, false);
  }
  function callback(result) {
    const target = new URL(result.redirectUri);
    // Exact redirect was registered and validated when the consent was made.
    target.searchParams.set("state", result.state);
    if (result.denied) target.searchParams.set("error", "access_denied");
    else target.searchParams.set("code", result.code);
    return target.href;
  }

  return Object.freeze({
    serverMetadata: discovery.serverMetadata,
    resourceMetadata: discovery.resourceMetadata,
    authorize(request) { return guarded(async () => {
      const url = urlFor(request); const wrong = checkMethod(request, "GET"); if (wrong) return wrong;
      const p = await authorizationParameters(url);
      if (requireEmbeddedAuthorize && !embeddedContinuationEnabled) {
        throw new Error("Embedded Shopify Admin continuation configuration required.");
      }
      if (embeddedContinuationEnabled) {
        const at = now();
        if (!Number.isSafeInteger(at) || at < 0) throw new Error("Invalid server clock.");
        const payloadB64 = Buffer.from(JSON.stringify({ v: 1, origin, shop, exp: at + TICKET_TTL_MS, p }), "utf8").toString("base64url");
        const sigB64 = signContinuationPayload(continuationSecret, payloadB64).toString("base64url");
        const ticket = `${payloadB64}.${sigB64}`;
        if (ticket.length > MAX_TICKET_CHARS) throw new InputError(400);
        const destination = new URL(`https://admin.shopify.com/store/${storeHandle}/apps/${adminAppKey}/app/mcp-authorize`);
        destination.searchParams.set(TICKET_PARAM, ticket);
        if (destination.href.length > MAX_URL_CHARS) throw new InputError(400);
        return new Response(null, { status: 302, headers: { Location: destination.href, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
      }
      const destination = new URL(`${origin}/app/mcp-authorize`);
      for (const [key, value] of Object.entries(p)) destination.searchParams.set(key, value);
      destination.searchParams.set("shop", shop);
      return new Response(null, { status: 302, headers: { Location: destination.href, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
    }); },
    consentLoader(request) { return guarded(async () => {
      const url = urlFor(request); const wrong = checkMethod(request, "GET"); if (wrong) return wrong;
      const context = await authenticateMerchantRequest(request);
      const actor = merchant(context);
      if (!actor) return json({ error: "not_authorized" }, 403);
      const p = await resolveConsentParameters(url);
      const result = await repository.createConsent({ merchant: actor, clientId: p.client_id, redirectUri: p.redirect_uri, codeChallenge: p.code_challenge, state: p.state, requestedResource: p.resource, scope: p.scope });
      return result.ok ? json(result) : repoError(result);
    }); },
    consentAction(request) { return guarded(async () => {
      urlFor(request); const wrong = checkMethod(request, "POST"); if (wrong) return wrong;
      if (request.headers.get("origin") !== origin) return json({ error: "origin_not_allowed" }, 403);
      const context = await authenticateMerchantRequest(request);
      const actor = merchant(context);
      if (!actor) return json({ error: "not_authorized" }, 403);
      const form = await formBody(request, ["consentToken", "decision"]);
      if (!["approve", "deny"].includes(form.get("decision")) || !/^[a-f0-9]{64}$/.test(form.get("consentToken") || "")) throw new InputError();
      const result = await repository.decideConsent({ merchant: actor, consentToken: form.get("consentToken"), approved: form.get("decision") === "approve" });
      return result.ok ? json({ ok: true, denied: result.denied === true, scope: result.scope, returnTo: callback(result) }) : repoError(result);
    }); },
    token(request) { return guarded(async () => {
      urlFor(request); const wrong = checkMethod(request, "POST"); if (wrong) return wrong;
      if (!admitted()) return json({ error: "temporarily_unavailable" }, 429, { "Retry-After": "60" });
      const form = await formBody(request, ["grant_type", "code", "redirect_uri", "code_verifier", "refresh_token", "scope", "resource", "client_id", "client_secret"]);
      const client = await registry.authenticateClient(request, form);
      if (!client) return clientError();
      let requestedScope = null;
      if (form.has("scope")) {
        requestedScope = normalizeGatewayScope(form.get("scope"));
        if (!requestedScope) return json({ error: "invalid_scope" }, 400);
      }
      const requestedResource = form.get("resource") || resource;
      if (requestedResource !== resource) return json({ error: "invalid_target" }, 400);
      let result;
      if (form.get("grant_type") === "authorization_code") {
        if (form.has("refresh_token")) throw new InputError();
        result = await repository.exchangeCode({ code: form.get("code"), clientId: client.clientId, redirectUri: form.get("redirect_uri"), codeVerifier: form.get("code_verifier"), requestedResource });
      } else if (form.get("grant_type") === "refresh_token") {
        if (["code", "code_verifier", "redirect_uri"].some(key => form.has(key))) throw new InputError();
        result = await repository.refresh({ refreshToken: form.get("refresh_token"), clientId: client.clientId, requestedResource, requestedScope });
      } else return json({ error: "unsupported_grant_type" }, 400);
      if (!result.ok) return repoError(result);
      const { ok, ...payload } = result;
      return json(payload);
    }); },
    revoke(request) { return guarded(async () => {
      urlFor(request); const wrong = checkMethod(request, "POST"); if (wrong) return wrong;
      if (!admitted()) return json({ error: "temporarily_unavailable" }, 429, { "Retry-After": "60" });
      const form = await formBody(request, ["token", "token_type_hint", "client_id", "client_secret"]);
      const client = await registry.authenticateClient(request, form);
      if (!client) return clientError();
      if (!form.has("token")) throw new InputError();
      const result = await repository.revoke({ token: form.get("token"), clientId: client.clientId });
      return result.ok ? json({}) : repoError(result);
    }); },
    mcp(request) { return guarded(async () => { urlFor(request); return handleMcp(request); }); },
  });
}
