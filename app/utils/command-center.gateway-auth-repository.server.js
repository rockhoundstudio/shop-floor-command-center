// app/utils/command-center.gateway-auth-repository.server.js
// Private durable OAuth state owner. NO public route or Shopify API call.
// Requires the GatewayOAuthGrant/Credential Prisma models.
// HTTP callers MUST authenticate Shopify consent actions and OAuth clients;
// merchant.shop/sessionId MUST come from authenticate.admin, never form fields.
// validateClientRedirect MUST consult private registered-client configuration.
import { webcrypto } from "node:crypto";

const READ_SCOPE = "gateway:reports:read";
const WRITE_SCOPE = "gateway:admin:write";
const CANONICAL_SCOPE_ORDER = [READ_SCOPE, WRITE_SCOPE];
const ALLOWED_SCOPES = new Set(CANONICAL_SCOPE_ORDER);
const SHOP = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const HEX_TOKEN = /^[a-f0-9]{64}$/;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;
const CONSENT_MS = 5 * 60 * 1000;
const CODE_MS = 90 * 1000;
const ACCESS_MS = 60 * 60 * 1000;
const GRANT_MS = 30 * 24 * 60 * 60 * 1000;
// Local Google-profile inactivity window; never extends the consent grant.
const REFRESH_IDLE_MS = 24 * 60 * 60 * 1000;
const encoder = new TextEncoder();

export function normalizeGatewayScope(rawScope) {
  if (typeof rawScope !== "string") return null;
  const trimmed = rawScope.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  const parts = trimmed.split(/\s+/);
  const seen = new Set();
  for (const part of parts) {
    if (!ALLOWED_SCOPES.has(part)) return null;
    seen.add(part);
  }
  if (seen.size === 0) return null;
  return CANONICAL_SCOPE_ORDER.filter(s => seen.has(s)).join(" ");
}

function fail(error = "invalid_grant") { return { ok: false, error }; }
function short(value, max) {
  return typeof value === "string" && value.length > 0 && value.length <= max && value === value.trim() && !/[\u0000-\u001f\u007f]/.test(value);
}
function randomToken() {
  return Array.from(webcrypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
}
async function digest(value) {
  const bytes = await webcrypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, "0")).join("");
}
async function challengeFor(verifier) {
  const bytes = new Uint8Array(await webcrypto.subtle.digest("SHA-256", encoder.encode(verifier)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function createGatewayAuthRepository({
  prisma,
  issuer,
  resource,
  shop,
  validateClientRedirect,
  refreshTokenPolicy = "google_stable",
  now = Date.now,
} = {}) {
  if (!["google_stable", "rotating"].includes(refreshTokenPolicy)) throw new TypeError("Unsupported refresh-token policy.");
  const base = new URL(issuer);
  const target = new URL(resource);
  if (base.protocol !== "https:" || base.origin !== issuer || base.username || base.password || base.pathname !== "/" || base.search || base.hash || target.origin !== issuer || target.username || target.password || target.search || target.hash || target.href !== resource) throw new TypeError("Canonical app issuer/resource required.");
  if (!SHOP.test(shop || "") || typeof validateClientRedirect !== "function" || typeof now !== "function") throw new TypeError("Trusted shop, private client registry and clock required.");
  if (!prisma?.gatewayOAuthGrant || !prisma?.gatewayOAuthCredential || typeof prisma.$transaction !== "function") throw new TypeError("Gateway OAuth Prisma models/client are not available.");

  function instant() {
    const value = now();
    if (!Number.isSafeInteger(value) || value < 0) throw new TypeError("Invalid server clock.");
    return value;
  }
  async function clientAllowed(clientId, redirectUri) {
    if (!short(clientId, 256) || !short(redirectUri, 2048)) return false;
    try {
      const url = new URL(redirectUri);
      if (url.protocol !== "https:" || url.username || url.password || url.hash || url.href !== redirectUri) return false;
      return await validateClientRedirect({ clientId, redirectUri }) === true;
    } catch { return false; }
  }
  function grantValid(grant, at) {
    const normalized = normalizeGatewayScope(grant?.scope);
    return grant && grant.status === "ACTIVE" && grant.shop === shop && grant.resource === resource && grant.issuer === issuer && normalized !== null && grant.revokedAt === null && grant.expiresAt instanceof Date && grant.expiresAt.getTime() > at;
  }
  async function merchantKey(merchant) {
    if (!merchant || merchant.shop !== shop || !short(merchant.sessionId, 512)) return null;
    return digest(`${issuer}\nmerchant-session\n${merchant.sessionId}`);
  }
  async function transaction(callback) {
    // No automatic retry. On contention the caller receives an honest failure;
    // a consumed code or refresh token is never silently replayed.
    try { return await prisma.$transaction(callback, { isolationLevel: "Serializable" }); }
    catch { return fail("temporarily_unavailable"); }
  }
  async function createCredential(tx, kind, grantId, issuedAt, expiresAt) {
    const raw = randomToken();
    await tx.gatewayOAuthCredential.create({ data: {
      tokenDigest: await digest(raw), kind, grantId,
      issuedAt: new Date(issuedAt), expiresAt: new Date(expiresAt),
    } });
    return raw;
  }
  async function tokens(tx, grant, at, reusableRefreshToken = null) {
    const canonicalScope = normalizeGatewayScope(grant.scope) || READ_SCOPE;
    const accessUntil = Math.min(at + ACCESS_MS, grant.expiresAt.getTime());
    const accessToken = await createCredential(tx, "ACCESS", grant.id, at, accessUntil);
    const refreshUntil = refreshTokenPolicy === "google_stable"
      ? Math.min(at + REFRESH_IDLE_MS, grant.expiresAt.getTime())
      : grant.expiresAt.getTime();
    const refreshToken = reusableRefreshToken === null
      ? await createCredential(tx, "REFRESH", grant.id, at, refreshUntil)
      : reusableRefreshToken;
    return { ok: true, access_token: accessToken, token_type: "Bearer", expires_in: Math.floor((accessUntil - at) / 1000), refresh_token: refreshToken, scope: canonicalScope };
  }
  async function consume(tx, record, at) {
    const changed = await tx.gatewayOAuthCredential.updateMany({
      where: { tokenDigest: record.tokenDigest, kind: record.kind, usedAt: null, revokedAt: null, expiresAt: { gt: new Date(at) } },
      data: { usedAt: new Date(at) },
    });
    return changed.count === 1;
  }

  return Object.freeze({
    async createConsent({ merchant, clientId, redirectUri, codeChallenge, state, requestedResource, scope } = {}) {
      const sessionHash = await merchantKey(merchant);
      const canonicalScope = normalizeGatewayScope(scope);
      if (!sessionHash || !CHALLENGE.test(codeChallenge || "") || !short(state, 2048) || requestedResource !== resource || !canonicalScope || !await clientAllowed(clientId, redirectUri)) return fail("invalid_request");
      const at = instant();
      return transaction(async tx => {
        const pending = await tx.gatewayOAuthGrant.count({ where: { shop, status: "PENDING", expiresAt: { gt: new Date(at) } } });
        if (pending >= 20) return fail("temporarily_unavailable");
        const grant = await tx.gatewayOAuthGrant.create({ data: {
          issuer, resource, shop, clientId, redirectUri, scope: canonicalScope,
          state, codeChallenge, sessionHash, status: "PENDING",
          expiresAt: new Date(at + CONSENT_MS),
        } });
        const consentToken = await createCredential(tx, "CONSENT", grant.id, at, at + CONSENT_MS);
        return { ok: true, consentToken, clientId, redirectUri, shop, scope: canonicalScope, expiresAt: new Date(at + CONSENT_MS).toISOString() };
      });
    },

    async decideConsent({ merchant, consentToken, approved } = {}) {
      const sessionHash = await merchantKey(merchant);
      if (!sessionHash || !HEX_TOKEN.test(consentToken || "") || typeof approved !== "boolean") return fail("invalid_request");
      const key = await digest(consentToken);
      const at = instant();
      return transaction(async tx => {
        const record = await tx.gatewayOAuthCredential.findUnique({ where: { tokenDigest: key }, include: { grant: true } });
        const grant = record?.grant;
        const canonicalScope = normalizeGatewayScope(grant?.scope);
        if (!record || record.kind !== "CONSENT" || record.usedAt !== null || record.revokedAt !== null || record.expiresAt.getTime() <= at || !grant || grant.shop !== shop || grant.issuer !== issuer || grant.resource !== resource || !canonicalScope || grant.status !== "PENDING" || grant.revokedAt !== null || grant.expiresAt.getTime() <= at || grant.sessionHash !== sessionHash || !await clientAllowed(grant.clientId, grant.redirectUri)) return fail();
        if (!await consume(tx, record, at)) return fail();
        if (!approved) {
          await tx.gatewayOAuthGrant.update({ where: { id: grant.id }, data: { status: "REVOKED", revokedAt: new Date(at) } });
          return { ok: true, denied: true, scope: canonicalScope, redirectUri: grant.redirectUri, state: grant.state };
        }
        await tx.gatewayOAuthGrant.update({ where: { id: grant.id }, data: { status: "ACTIVE", authorizedAt: new Date(at), expiresAt: new Date(at + GRANT_MS) } });
        const code = await createCredential(tx, "CODE", grant.id, at, at + CODE_MS);
        return { ok: true, code, scope: canonicalScope, redirectUri: grant.redirectUri, state: grant.state };
      });
    },

    async exchangeCode({ code, clientId, redirectUri, codeVerifier, requestedResource } = {}) {
      if (!HEX_TOKEN.test(code || "") || !VERIFIER.test(codeVerifier || "") || requestedResource !== resource || !await clientAllowed(clientId, redirectUri)) return fail();
      const key = await digest(code);
      const challenge = await challengeFor(codeVerifier);
      const at = instant();
      return transaction(async tx => {
        const record = await tx.gatewayOAuthCredential.findUnique({ where: { tokenDigest: key }, include: { grant: true } });
        const grant = record?.grant;
        if (!record || record.kind !== "CODE" || record.usedAt !== null || record.revokedAt !== null || record.expiresAt.getTime() <= at || !grantValid(grant, at) || grant.clientId !== clientId || grant.redirectUri !== redirectUri || grant.codeChallenge !== challenge) return fail();
        if (!await consume(tx, record, at)) return fail();
        return tokens(tx, grant, at);
      });
    },

    async refresh({ refreshToken, clientId, requestedResource, requestedScope = null } = {}) {
      if (!HEX_TOKEN.test(refreshToken || "") || !short(clientId, 256) || requestedResource !== resource) return fail();
      const key = await digest(refreshToken);
      const at = instant();
      return transaction(async tx => {
        const record = await tx.gatewayOAuthCredential.findUnique({ where: { tokenDigest: key }, include: { grant: true } });
        const grant = record?.grant;
        if (!record || record.kind !== "REFRESH" || record.revokedAt !== null || record.expiresAt.getTime() <= at || !grantValid(grant, at) || grant.clientId !== clientId || !await clientAllowed(clientId, grant.redirectUri)) return fail();
        if (requestedScope !== null) {
          const normalizedReq = normalizeGatewayScope(requestedScope);
          const grantedSet = new Set((normalizeGatewayScope(grant.scope) || "").split(" ").filter(Boolean));
          if (!normalizedReq || normalizedReq.split(" ").some(s => !grantedSet.has(s))) return fail("invalid_scope");
        }
        if (refreshTokenPolicy === "google_stable") {
          if (record.usedAt !== null) return fail();
          const renewed = await tx.gatewayOAuthCredential.updateMany({
            where: { tokenDigest: key, kind: "REFRESH", grantId: grant.id, usedAt: null, revokedAt: null, expiresAt: { gt: new Date(at) } },
            data: { expiresAt: new Date(Math.min(at + REFRESH_IDLE_MS, grant.expiresAt.getTime())) },
          });
          if (renewed.count !== 1) return fail();
          return tokens(tx, grant, at, refreshToken);
        }
        if (record.usedAt !== null) {
          await tx.gatewayOAuthGrant.update({ where: { id: grant.id }, data: { status: "REVOKED", revokedAt: new Date(at) } });
          return fail();
        }
        if (!await consume(tx, record, at)) return fail();
        return tokens(tx, grant, at);
      });
    },

    async revoke({ token, clientId } = {}) {
      if (!HEX_TOKEN.test(token || "") || !short(clientId, 256)) return { ok: true };
      const key = await digest(token);
      const at = instant();
      return transaction(async tx => {
        const record = await tx.gatewayOAuthCredential.findUnique({ where: { tokenDigest: key }, include: { grant: true } });
        const grant = record?.grant;
        if (!record || !["ACCESS", "REFRESH"].includes(record.kind) || !grant || grant.clientId !== clientId || grant.shop !== shop || grant.resource !== resource || grant.issuer !== issuer || !await clientAllowed(clientId, grant.redirectUri)) return { ok: true };
        await tx.gatewayOAuthGrant.update({ where: { id: grant.id }, data: { status: "REVOKED", revokedAt: new Date(at) } });
        return { ok: true };
      });
    },

    async lookupTokenDigest(tokenDigest) {
      if (!HEX_TOKEN.test(tokenDigest || "")) return null;
      try {
        const at = instant();
        const record = await prisma.gatewayOAuthCredential.findUnique({ where: { tokenDigest }, include: { grant: true } });
        const grant = record?.grant;
        if (!record || record.kind !== "ACCESS" || record.usedAt !== null || !grantValid(grant, at) || !await clientAllowed(grant.clientId, grant.redirectUri)) return null;
        if (record.revokedAt !== null || record.expiresAt.getTime() <= at) return null;
        const canonicalScope = normalizeGatewayScope(grant.scope);
        if (!canonicalScope) return null;
        return {
          kind: "access", tokenDigest: record.tokenDigest,
          issuer: grant.issuer, resource: grant.resource, shop: grant.shop,
          scopes: canonicalScope.split(" "), issuedAtMs: record.issuedAt.getTime(),
          expiresAtMs: Math.min(record.expiresAt.getTime(), grant.expiresAt.getTime()),
          revokedAtMs: null, grantRevokedAtMs: null, grantActive: true,
        };
      } catch { return null; }
    },
  });
}
