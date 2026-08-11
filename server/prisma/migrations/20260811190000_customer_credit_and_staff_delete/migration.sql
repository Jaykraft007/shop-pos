-- Customer credit accounts, and staff accounts that can be truly deleted.
--
-- Every name column added here is a snapshot: it is written when the record
-- is created and never changes, so a sale, stock movement or audit entry
-- still says who was responsible after that staff account is deleted.
-- The FKs are relaxed to SET NULL so the delete can actually happen.

-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'CREDIT');

-- ---------------------------------------------------------------- customers
ALTER TABLE "customers" ADD COLUMN "note" TEXT;

CREATE INDEX "customers_name_idx" ON "customers"("name");

-- ------------------------------------------------------------------- sales
-- Added nullable first so existing rows survive, backfilled, then locked to
-- NOT NULL. Past sales were all paid in full at the till, so amountPaid is
-- backfilled to total and they contribute nothing to anyone's debt.
ALTER TABLE "sales"
  ADD COLUMN "customerName"  TEXT,
  ADD COLUMN "cashierName"   TEXT,
  ADD COLUMN "paymentMethod" "PaymentMethod" NOT NULL DEFAULT 'CASH',
  ADD COLUMN "amountPaid"    DECIMAL(12,2)   NOT NULL DEFAULT 0;

UPDATE "sales" s
   SET "cashierName" = COALESCE(u."name", 'Deleted staff')
  FROM "users" u
 WHERE u."id" = s."cashierId";

UPDATE "sales" SET "cashierName" = 'Deleted staff' WHERE "cashierName" IS NULL;

UPDATE "sales" s
   SET "customerName" = c."name"
  FROM "customers" c
 WHERE c."id" = s."customerId";

UPDATE "sales" SET "amountPaid" = "total";

ALTER TABLE "sales" ALTER COLUMN "cashierName" SET NOT NULL;
ALTER TABLE "sales" ALTER COLUMN "cashierId"   DROP NOT NULL;

ALTER TABLE "sales" DROP CONSTRAINT "sales_cashierId_fkey";
ALTER TABLE "sales" ADD CONSTRAINT "sales_cashierId_fkey"
  FOREIGN KEY ("cashierId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "sales_customerId_idx" ON "sales"("customerId");

-- --------------------------------------------------------- stock_movements
ALTER TABLE "stock_movements" ADD COLUMN "userName" TEXT;

UPDATE "stock_movements" m
   SET "userName" = COALESCE(u."name", 'Deleted staff')
  FROM "users" u
 WHERE u."id" = m."userId";

UPDATE "stock_movements" SET "userName" = 'Deleted staff' WHERE "userName" IS NULL;

ALTER TABLE "stock_movements" ALTER COLUMN "userName" SET NOT NULL;
ALTER TABLE "stock_movements" ALTER COLUMN "userId"   DROP NOT NULL;

ALTER TABLE "stock_movements" DROP CONSTRAINT "stock_movements_userId_fkey";
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- --------------------------------------------------------------- audit_logs
ALTER TABLE "audit_logs" ADD COLUMN "userName" TEXT;

UPDATE "audit_logs" a
   SET "userName" = COALESCE(u."name", 'Deleted staff')
  FROM "users" u
 WHERE u."id" = a."userId";

UPDATE "audit_logs" SET "userName" = 'Deleted staff' WHERE "userName" IS NULL;

ALTER TABLE "audit_logs" ALTER COLUMN "userName" SET NOT NULL;
ALTER TABLE "audit_logs" ALTER COLUMN "userId"   DROP NOT NULL;

ALTER TABLE "audit_logs" DROP CONSTRAINT "audit_logs_userId_fkey";
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- -------------------------------------------------------- customer_payments
CREATE TABLE "customer_payments" (
    "id"             TEXT NOT NULL,
    "customerId"     TEXT NOT NULL,
    "amount"         DECIMAL(12,2) NOT NULL,
    "method"         TEXT NOT NULL DEFAULT 'CASH',
    "note"           TEXT,
    "receivedById"   TEXT,
    "receivedByName" TEXT NOT NULL,
    "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customer_payments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "customer_payments_customerId_idx" ON "customer_payments"("customerId");
CREATE INDEX "customer_payments_createdAt_idx"  ON "customer_payments"("createdAt");

ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_customerId_fkey"
  FOREIGN KEY ("customerId") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "customer_payments" ADD CONSTRAINT "customer_payments_receivedById_fkey"
  FOREIGN KEY ("receivedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
