// app/utils/command-center.gateway-bearer.server.js
// Verification ONLY. No token issuance, OAuth flow, database schema or route.
// lookupTokenDigest must be a private, server-side durable repository adapter.
// It must return null for a missing/deleted grant, or include its revocation.
import { webcrypto } from "node:crypto";

const READ_SCOPE = "gateway:reports:read";
const WRITE_SCOPE = "gateway:admin:write";
const ALLOWED_SCOPES = new Set([READ_SCOPE, WRITE_SCOPE]);
const SHOP = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const BEARER = /^Bearer ([A-Za-z0-9._~+\/\-]{16,512}={0,2})$/i;
const DEFAULT_MAX_LIFETIME_MS = 60 * 60 * 1000;
const MAX_FUTURE_SKEW_MS = 30 * 1000;

function plain(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function canonicalHttps(value, originOnly) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new TypeError("Canonical HTTPS configuration required.");
  const canonical = originOnly ? url.origin : url.href;
  if (originOnly && url.pathname !== "/") throw new TypeError("Issuer must be the app origin.");
  if (value !== canonical) throw new TypeError("Configuration must use its canonical URL.");
  return canonical;
}

export function createGatewayBearerAuthorizer({
  issuer,
  resource,
  shop,
  lookupTokenDigest,
  now = Date.now,
  maxLifetimeMs = DEFAULT_MAX_LIFETIME_MS,
} = {}) {
  const expectedIssuer = canonicalHttps(issuer, true);
  const expectedResource = canonicalHttps(resource, false);
  if (new URL(expectedResource).origin !== expectedIssuer) throw new TypeError("Resource must belong to the configured app issuer.");
  if (typeof shop !== "string" || !SHOP.test(shop)) throw new TypeError("A trusted configured shop is required.");
  if (typeof lookupTokenDigest !== "function" || typeof now !== "function") throw new TypeError("Server-side token repository and clock required.");
  if (!Number.isSafeInteger(maxLifetimeMs) || maxLifetimeMs < 1) throw new TypeError("A positive local token-lifetime policy is required.");
  const encoder = new TextEncoder();

  return async function authorizeRequest(request, options = {}) {
    // This service never accepts shop, scopes, expiry or issuer from HTTP
    // parameters. The MCP adapter and the private token repository own them.
    if (options.resource !== undefined && options.resource !== expectedResource) return null;
    const header = request.headers.get("authorization") || "";
    const match = BEARER.exec(header);
    if (!match) return null;
    let tokenDigest;
    let record;
    try {
      const digest = await webcrypto.subtle.digest("SHA-256", encoder.encode(match[1]));
      tokenDigest = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      record = await lookupTokenDigest(tokenDigest);
    } catch { return null; }
    if (!plain(record) || record.kind !== "access" || record.tokenDigest !== tokenDigest) return null;
    if (record.issuer !== expectedIssuer || record.resource !== expectedResource || record.shop !== shop) return null;
    // Opaque access-token and parent-grant revocation must both be represented
    // by this repository contract. Undefined is rejected, not treated as null.
    if (record.revokedAtMs !== null || record.grantRevokedAtMs !== null || record.grantActive !== true) return null;
    if (!Array.isArray(record.scopes) || record.scopes.length === 0) return null;
    const validScopes = [...new Set(record.scopes.filter(s => typeof s === "string" && ALLOWED_SCOPES.has(s)))];
    if (validScopes.length !== record.scopes.length || validScopes.length === 0) return null;
    const at = now();
    if (!Number.isSafeInteger(at) || !Number.isSafeInteger(record.issuedAtMs) || !Number.isSafeInteger(record.expiresAtMs)) return null;
    if (record.issuedAtMs < 0 || record.issuedAtMs > at + MAX_FUTURE_SKEW_MS) return null;
    if (record.expiresAtMs <= at || record.expiresAtMs <= record.issuedAtMs) return null;
    if (record.expiresAtMs - record.issuedAtMs > maxLifetimeMs) return null;
    // Return only the validated gateway scopes, never raw tokens or Shopify credentials.
    return Object.freeze({
      authenticated: true,
      shop,
      scopes: Object.freeze(validScopes),
    });
  };
}
