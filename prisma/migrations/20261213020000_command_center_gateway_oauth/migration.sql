-- PROPOSED ONLY. Not executed. Requires connected Prisma/migration review.
-- Only new gateway authorization objects. No existing tables are altered.
-- A pre-existing object causes failure rather than silently masking a conflict.
CREATE TYPE "GatewayOAuthGrantStatus" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED');
CREATE TYPE "GatewayOAuthCredentialKind" AS ENUM ('CONSENT', 'CODE', 'ACCESS', 'REFRESH');

CREATE TABLE "GatewayOAuthGrant" (
  "id" TEXT NOT NULL,
  "issuer" TEXT NOT NULL,
  "resource" TEXT NOT NULL,
  "shop" TEXT NOT NULL,
  "clientId" TEXT NOT NULL,
  "redirectUri" TEXT NOT NULL,
  "scope" TEXT NOT NULL DEFAULT 'gateway:reports:read',
  "state" TEXT NOT NULL,
  "codeChallenge" TEXT NOT NULL,
  "sessionHash" TEXT NOT NULL,
  "status" "GatewayOAuthGrantStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "authorizedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "GatewayOAuthGrant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GatewayOAuthCredential" (
  "tokenDigest" CHAR(64) NOT NULL,
  "kind" "GatewayOAuthCredentialKind" NOT NULL,
  "grantId" TEXT NOT NULL,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "revokedAt" TIMESTAMP(3),
  CONSTRAINT "GatewayOAuthCredential_pkey" PRIMARY KEY ("tokenDigest")
);

CREATE INDEX "GatewayOAuthGrant_shop_status_expiresAt_idx" ON "GatewayOAuthGrant"("shop", "status", "expiresAt");
CREATE INDEX "GatewayOAuthGrant_expiresAt_idx" ON "GatewayOAuthGrant"("expiresAt");
CREATE INDEX "GatewayOAuthCredential_grantId_kind_idx" ON "GatewayOAuthCredential"("grantId", "kind");
CREATE INDEX "GatewayOAuthCredential_expiresAt_idx" ON "GatewayOAuthCredential"("expiresAt");
ALTER TABLE "GatewayOAuthCredential" ADD CONSTRAINT "GatewayOAuthCredential_grantId_fkey" FOREIGN KEY ("grantId") REFERENCES "GatewayOAuthGrant"("id") ON DELETE CASCADE ON UPDATE CASCADE;