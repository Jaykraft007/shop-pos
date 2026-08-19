-- Quantities become decimals so cloth can be sold by the half yard.
--
-- This is a widening only. int -> numeric is lossless: a product holding 28
-- still holds exactly 28 afterwards, and every past sale keeps the exact
-- quantity it was rung up with. Nothing is recalculated and nothing is lost.
--
-- Three decimal places covers halves, quarters and eighths of a yard, which
-- is as fine as cloth is ever measured over a counter.

ALTER TABLE "parts" ALTER COLUMN "quantity" TYPE DECIMAL(14,3);
ALTER TABLE "parts" ALTER COLUMN "quantity" SET DEFAULT 0;

ALTER TABLE "sale_items" ALTER COLUMN "quantity" TYPE DECIMAL(14,3);

ALTER TABLE "stock_movements" ALTER COLUMN "quantityChange" TYPE DECIMAL(14,3);

-- The smallest sellable amount, per product. Every existing product gets 1,
-- which is what it has always been in practice — so nothing changes for a
-- shop that counts in whole pieces.
ALTER TABLE "parts" ADD COLUMN "saleStep" DECIMAL(6,3) NOT NULL DEFAULT 1;
