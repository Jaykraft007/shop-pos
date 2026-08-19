-- One cloth, many colours.
--
-- A fabric shop thinks in designs ("Ankara Hollandais 402") but sells and
-- runs out per colour. So the shared setup moves up to a design, and what
-- was a standalone fabric product becomes one colour of one.
--
-- Stock deliberately stays on the colour: it is the colour that runs out,
-- and keeping it there means sales, stock movements, bundles and voids are
-- completely untouched by this change.

-- ------------------------------------------------------------ fabric_designs
CREATE TABLE "fabric_designs" (
    "id"               TEXT NOT NULL,
    "name"             TEXT NOT NULL,
    "unit"             TEXT NOT NULL DEFAULT 'yards',
    "saleStep"         DECIMAL(6,3) NOT NULL DEFAULT 0.5,
    "nominalPerBundle" DECIMAL(10,3) NOT NULL,
    "expectedMin"      DECIMAL(10,3) NOT NULL,
    "expectedMax"      DECIMAL(10,3) NOT NULL,
    "lowBundleLevel"   INTEGER NOT NULL DEFAULT 1,
    "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fabric_designs_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "fabric_designs_name_idx" ON "fabric_designs"("name");

-- ------------------------------------------------------------ fabric_details
-- Added nullable first so any fabric set up under the previous version keeps
-- its row, then backfilled, then locked down.
ALTER TABLE "fabric_details"
  ADD COLUMN "designId"  TEXT,
  ADD COLUMN "colorName" TEXT,
  ADD COLUMN "colorHex"  TEXT;

-- Every fabric that already existed becomes a design of its own, carrying the
-- settings it already had. Its colour is left unnamed rather than guessed at.
INSERT INTO "fabric_designs" (
    "id", "name", "unit", "saleStep",
    "nominalPerBundle", "expectedMin", "expectedMax", "lowBundleLevel", "updatedAt"
)
SELECT d."partId", p."name", p."unit", p."saleStep",
       d."nominalPerBundle", d."expectedMin", d."expectedMax", d."lowBundleLevel", CURRENT_TIMESTAMP
  FROM "fabric_details" d
  JOIN "parts" p ON p."id" = d."partId";

UPDATE "fabric_details"
   SET "designId"  = "partId",
       "colorName" = 'Not set',
       "colorHex"  = 'multi'
 WHERE "designId" IS NULL;

ALTER TABLE "fabric_details" ALTER COLUMN "designId"  SET NOT NULL;
ALTER TABLE "fabric_details" ALTER COLUMN "colorName" SET NOT NULL;
ALTER TABLE "fabric_details" ALTER COLUMN "colorHex"  SET NOT NULL;

-- These now live on the design, shared by every colour of the cloth.
ALTER TABLE "fabric_details"
  DROP COLUMN "nominalPerBundle",
  DROP COLUMN "expectedMin",
  DROP COLUMN "expectedMax",
  DROP COLUMN "lowBundleLevel";

CREATE UNIQUE INDEX "fabric_details_designId_colorName_key" ON "fabric_details"("designId", "colorName");
CREATE INDEX "fabric_details_designId_idx" ON "fabric_details"("designId");

ALTER TABLE "fabric_details" ADD CONSTRAINT "fabric_details_designId_fkey"
  FOREIGN KEY ("designId") REFERENCES "fabric_designs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
