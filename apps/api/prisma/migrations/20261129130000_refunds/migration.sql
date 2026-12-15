-- Prompt 18: staff refunds (full and partial), refund kinds, seller cancel after acceptance.
BEGIN;

CREATE TYPE "RefundKind" AS ENUM ('order_cancelled', 'never_placed', 'staff');
CREATE TYPE "StaffRole" AS ENUM ('support', 'ops', 'finance', 'admin', 'super_admin');

-- A payment some of whose money went back (staff refunds).
ALTER TYPE "PaymentStatus" ADD VALUE 'partially_refunded';

-- Every existing refund was automatic: from a cancelled order, or for an order that was never
-- placed (late payment with no stock, order already closed, a second payment).
ALTER TABLE "refund_requests" ADD COLUMN "kind" "RefundKind" NOT NULL DEFAULT 'never_placed';
UPDATE "refund_requests" SET "kind" = 'order_cancelled'
  WHERE "reason" IN ('buyer_cancelled', 'no_reply_in_time') OR "reason" LIKE 'seller_rejected:%';
ALTER TABLE "refund_requests" ALTER COLUMN "kind" DROP DEFAULT;

-- Staff refunds always name who asked; automatic ones never do.
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_staff_requester_check"
  CHECK (("kind" = 'staff') = ("requested_by_id" IS NOT NULL));
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_amount_positive_check"
  CHECK ("amount_paise" > 0);

CREATE TABLE "staff_members" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "StaffRole" NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "granted_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_members_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "staff_members_user_id_key" ON "staff_members"("user_id");
ALTER TABLE "staff_members" ADD CONSTRAINT "staff_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
