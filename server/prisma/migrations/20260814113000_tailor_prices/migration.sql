-- Trade prices for tailors.
--
-- A tailor price is an automatic, pre-approved version of an agreed price:
-- the line simply starts from a different number, and every rule already in
-- place — the floor, the cost backstop, the record of what was asked — works
-- on it unchanged.
--
-- All four columns are additive and default to "no tailor pricing anywhere",
-- so a shop upgrades and nothing about its prices moves.

-- Only an owner may set this; the API enforces it.
ALTER TABLE "customers" ADD COLUMN "isTailor" BOOLEAN NOT NULL DEFAULT false;

-- Nullable on purpose: no trade price means a tailor pays the normal price,
-- which is a safer default than assuming a discount nobody asked for.
ALTER TABLE "parts" ADD COLUMN "tailorPrice" DECIMAL(12,2);

ALTER TABLE "fabric_designs" ADD COLUMN "tailorPrice" DECIMAL(12,2);

-- A snapshot. Every past sale was rung up at ordinary prices, which is true.
ALTER TABLE "sales" ADD COLUMN "pricedAsTailor" BOOLEAN NOT NULL DEFAULT false;
