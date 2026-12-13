// Proposed NEW app/utils/command-center.gateway-client-registry.server.js
// Private pre-registered OAuth clients. No DCR, URL fetch or pasted secrets.
import { webcrypto, timingSafeEqual } from "node:crypto";

const HEX = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();
function text(value, maximum) {
  return typeof value === "string" && value.length > 0 && value.length <= maximum && value === value.trim() && !/[\u0000-\u0020\u007f]/.test(value);
}
function httpsRedirect(value) {
  if (!text(value, 2048)) return false;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && !url.hash && url.href === value; } catch { return false; }
}
function hexBytes(value) { return Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16)); }

export function createGatewayClientRegistry({ clients } = {}) {
  if (!Array.isArray(clients) || clients.length < 1 || clients.length > 10) throw new TypeError("One to ten private client registrations required.");
  const registrations = new Map();
  for (const client of clients) {
    if (!client || !text(client.clientId, 256) || !HEX.test(client.clientSecretSha256 || "") || !Array.isArray(client.redirectUris) || client.redirectUris.length < 1 || client.redirectUris.length > 16 || !client.redirectUris.every(httpsRedirect) || registrations.has(client.clientId)) throw new TypeError("Invalid or duplicate private client registration.");
    registrations.set(client.clientId, {
      clientId: client.clientId,
      digest: client.clientSecretSha256,
      redirectUris: new Set(client.redirectUris),
    });
  }

  return Object.freeze({
    async validateClientRedirect({ clientId, redirectUri } = {}) {
      return httpsRedirect(redirectUri) && registrations.get(clientId)?.redirectUris.has(redirectUri) === true;
    },
    async authenticateClient(request, form) {
      // The bounded HTTP parser rejects duplicate fields before this method.
      let clientId;
      let secret;
      const header = request.headers.get("authorization");
      if (header !== null) {
        if (form.has("client_secret") || header.length > 8192) return null;
        const match = /^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(header);
        if (!match) return null;
        try {
          const binary = atob(match[1]);
          if (btoa(binary) !== match[1]) return null;
          const decoded = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
          const colon = decoded.indexOf(":");
          if (colon < 1) return null;
          clientId = decodeURIComponent(decoded.slice(0, colon).replace(/\+/g, " "));
          secret = decodeURIComponent(decoded.slice(colon + 1).replace(/\+/g, " "));
        } catch { return null; }
        if (form.has("client_id") && form.get("client_id") !== clientId) return null;
      } else {
        clientId = form.get("client_id");
        secret = form.get("client_secret");
      }
      if (!text(clientId, 256) || !text(secret, 512) || secret.length < 32) return null;
      const entry = registrations.get(clientId);
      const digest = new Uint8Array(await webcrypto.subtle.digest("SHA-256", encoder.encode(secret)));
      // Native constant-time comparison; even unknown IDs take the hash path.
      const matches = timingSafeEqual(digest, hexBytes(entry?.digest || "0".repeat(64)));
      return entry && matches ? Object.freeze({ clientId: entry.clientId }) : null;
    },
  });
}