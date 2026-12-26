-- Durable Command Center repair queue & execution receipts (Batch 1).
-- Only new repair queue objects. No existing tables are altered.
CREATE TYPE "RepairBatchStatus" AS ENUM ('PENDING', 'RUNNING', 'PARTIAL', 'VERIFIED', 'FAILED', 'UNCONFIRMED', 'DISCARDED');
CREATE TYPE "RepairItemStatus" AS ENUM ('PENDING', 'RUNNING', 'SUBMITTED', 'SAVED', 'VERIFIED', 'FAILED', 'UNCONFIRMED');

CREATE TABLE "RepairBatch" (
  "id" TEXT NOT NULL,
  "shop" TEXT NOT NULL,
  "batchTitle" TEXT NOT NULL,
  "summary" TEXT NOT NULL DEFAULT '',
  "sourceLabel" TEXT NOT NULL DEFAULT 'Gemini MCP',
  "status" "RepairBatchStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RepairBatch_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "RepairBatchItem" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "sortIndex" INTEGER NOT NULL,
  "kind" TEXT NOT NULL,
  "label" TEXT NOT NULL,
  "reason" TEXT NOT NULL DEFAULT '',
  "beforeSummary" TEXT NOT NULL DEFAULT '',
  "payloadJson" TEXT NOT NULL,
  "targetId" TEXT NOT NULL DEFAULT '',
  "status" "RepairItemStatus" NOT NULL DEFAULT 'PENDING',
  "attemptCount" INTEGER NOT NULL DEFAULT 0,
  "lockToken" TEXT,
  "lockedAt" TIMESTAMP(3),
  "resourceId" TEXT,
  "configuredApiVersion" TEXT,
  "observedApiVersion" TEXT,
  "submittedAt" TIMESTAMP(3),
  "savedAt" TIMESTAMP(3),
  "verifiedAt" TIMESTAMP(3),
  "readbackJson" TEXT,
  "readbackMatched" BOOLEAN,
  "error" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RepairBatchItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RepairBatch_shop_createdAt_idx" ON "RepairBatch"("shop", "createdAt");
CREATE INDEX "RepairBatch_shop_status_expiresAt_idx" ON "RepairBatch"("shop", "status", "expiresAt");
CREATE INDEX "RepairBatchItem_batchId_sortIndex_idx" ON "RepairBatchItem"("batchId", "sortIndex");
CREATE INDEX "RepairBatchItem_batchId_status_idx" ON "RepairBatchItem"("batchId", "status");
ALTER TABLE "RepairBatchItem" ADD CONSTRAINT "RepairBatchItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "RepairBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
