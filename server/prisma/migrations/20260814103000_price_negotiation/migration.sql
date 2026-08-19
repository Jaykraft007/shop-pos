-- Haggling: an agreed price on a single item, kept apart from a discount off
-- the whole sale.
--
-- The two are genuinely different. A discount rounds a bill down — 77,000 to
-- 75,000. A negotiation is one item sold for less: two trousers of Jaman wool
-- at 11,500 instead of 12,500. Recording the second as the first would lose
-- which cloth was cut and by how much, so margin per product becomes fiction.

-- --------------------------------------------------------------- sale_items
-- Added nullable, backfilled, then locked. Nobody haggled on a past sale, so
-- every existing line's asking price was exactly what it was charged at — and
-- no old receipt starts claiming a discount that never happened.
ALTER TABLE "sale_items" ADD COLUMN "listPrice" DECIMAL(12,2);

UPDATE "sale_items" SET "listPrice" = "unitPrice";

ALTER TABLE "sale_items" ALTER COLUMN "listPrice" SET NOT NULL;

-- -------------------------------------------------------------------- sales
-- Rolled up so "how much has this cashier given away this week" is one query.
-- Zero for every past sale, which is the truth.
ALTER TABLE "sales" ADD COLUMN "negotiatedOff" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- ----------------------------------------------------------- shop_settings
-- Off by default: a shop with fixed prices upgrades and sees nothing new.
ALTER TABLE "shop_settings"
  ADD COLUMN "negotiationEnabled"    BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "maxNegotiationPercent" DECIMAL(5,2) NOT NULL DEFAULT 10;
