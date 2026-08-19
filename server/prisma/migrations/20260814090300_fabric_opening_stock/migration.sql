-- Marks the placeholder bundle that holds whatever stock a product already
-- had when it was turned into a fabric.
--
-- It was never a real bundle from a supplier, so counting it as one would
-- tell the shop its bundles hold less than they do.

ALTER TABLE "fabric_bundles" ADD COLUMN "openingStock" BOOLEAN NOT NULL DEFAULT false;

-- Any placeholder already created by an earlier run carries this exact note.
UPDATE "fabric_bundles"
   SET "openingStock" = true
 WHERE "note" = 'Stock already on hand when this product became a fabric';
