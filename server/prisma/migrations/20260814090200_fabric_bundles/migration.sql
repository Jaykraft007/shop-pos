-- Bundle tracking for fabric.
--
-- Purely additive: three new tables and one new enum. No existing table is
-- touched, so a shop that never turns the module on carries three empty
-- tables and is otherwise identical.

-- CreateEnum
CREATE TYPE "FabricBundleStatus" AS ENUM ('SEALED', 'OPEN', 'FINISHED');

-- ------------------------------------------------------------ fabric_details
-- One row per fabric product. Its presence is what marks a product as cloth.
CREATE TABLE "fabric_details" (
    "partId"           TEXT NOT NULL,
    "nominalPerBundle" DECIMAL(10,3) NOT NULL,
    "expectedMin"      DECIMAL(10,3) NOT NULL,
    "expectedMax"      DECIMAL(10,3) NOT NULL,
    "lowBundleLevel"   INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "fabric_details_pkey" PRIMARY KEY ("partId")
);

ALTER TABLE "fabric_details" ADD CONSTRAINT "fabric_details_partId_fkey"
  FOREIGN KEY ("partId") REFERENCES "parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ------------------------------------------------------------ fabric_bundles
-- One row per physical bundle standing in the shop.
CREATE TABLE "fabric_bundles" (
    "id"           TEXT NOT NULL,
    "partId"       TEXT NOT NULL,
    "code"         INTEGER NOT NULL,
    "status"       "FabricBundleStatus" NOT NULL DEFAULT 'SEALED',
    "nominalUnits" DECIMAL(10,3) NOT NULL,
    "expectedMin"  DECIMAL(10,3) NOT NULL,
    "expectedMax"  DECIMAL(10,3) NOT NULL,
    "remaining"    DECIMAL(14,3) NOT NULL,
    "dispensed"    DECIMAL(14,3) NOT NULL DEFAULT 0,
    "costPerUnit"  DECIMAL(12,2),
    "supplier"     TEXT,
    "note"         TEXT,
    "receivedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt"   TIMESTAMP(3),

    CONSTRAINT "fabric_bundles_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "fabric_bundles_partId_code_key" ON "fabric_bundles"("partId", "code");
CREATE INDEX "fabric_bundles_partId_status_idx" ON "fabric_bundles"("partId", "status");

ALTER TABLE "fabric_bundles" ADD CONSTRAINT "fabric_bundles_partId_fkey"
  FOREIGN KEY ("partId") REFERENCES "parts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- --------------------------------------------------------------- fabric_cuts
-- Which bundle each piece of cloth came off. One sale line can span two
-- bundles, so this cannot be a column on sale_items.
CREATE TABLE "fabric_cuts" (
    "id"         TEXT NOT NULL,
    "saleItemId" TEXT NOT NULL,
    "bundleId"   TEXT NOT NULL,
    "quantity"   DECIMAL(14,3) NOT NULL,

    CONSTRAINT "fabric_cuts_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "fabric_cuts_saleItemId_idx" ON "fabric_cuts"("saleItemId");
CREATE INDEX "fabric_cuts_bundleId_idx"   ON "fabric_cuts"("bundleId");

ALTER TABLE "fabric_cuts" ADD CONSTRAINT "fabric_cuts_saleItemId_fkey"
  FOREIGN KEY ("saleItemId") REFERENCES "sale_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "fabric_cuts" ADD CONSTRAINT "fabric_cuts_bundleId_fkey"
  FOREIGN KEY ("bundleId") REFERENCES "fabric_bundles"("id") ON DELETE CASCADE ON UPDATE CASCADE;
