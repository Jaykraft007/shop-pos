-- The fabric module's switch.
--
-- Defaults to false, so an existing shop upgrades to this version and sees
-- absolutely nothing new until its owner turns the module on deliberately.

ALTER TABLE "shop_settings" ADD COLUMN "fabricEnabled" BOOLEAN NOT NULL DEFAULT false;
