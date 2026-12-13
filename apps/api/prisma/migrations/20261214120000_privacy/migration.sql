-- AlterEnum
ALTER TYPE "SellerStatus" ADD VALUE 'closed';

-- AlterTable
ALTER TABLE "outbox_events" ADD COLUMN     "dead_at" TIMESTAMP(3),
ADD COLUMN     "last_error" TEXT,
ADD COLUMN     "next_attempt_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "order_messages" ADD COLUMN     "redacted_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "deletion_requested_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "account_deletions" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "requested_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" TIMESTAMP(3) NOT NULL,
    "cancelled_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "shop_status_before" "SellerStatus",
    "summary" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "account_deletions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retained_records" (
    "id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "retain_until" DATE NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retained_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "account_deletions_due_at_idx" ON "account_deletions"("due_at");

-- CreateIndex
CREATE INDEX "retained_records_retain_until_idx" ON "retained_records"("retain_until");

-- CreateIndex
CREATE UNIQUE INDEX "retained_records_kind_source_id_key" ON "retained_records"("kind", "source_id");

-- AddForeignKey
ALTER TABLE "account_deletions" ADD CONSTRAINT "account_deletions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ── Hand-written (prompt 21) ──

-- One open deletion request per user.
CREATE UNIQUE INDEX "account_deletions_one_open_per_user"
  ON "account_deletions"("user_id") WHERE "cancelled_at" IS NULL AND "completed_at" IS NULL;
ALTER TABLE "account_deletions"
  ADD CONSTRAINT "account_deletions_due_check" CHECK ("due_at" >= "requested_at"),
  ADD CONSTRAINT "account_deletions_closed_once_check"
    CHECK (NOT ("cancelled_at" IS NOT NULL AND "completed_at" IS NOT NULL));

ALTER TABLE "retained_records"
  ADD CONSTRAINT "retained_records_kind_check"
    CHECK ("kind" IN ('order', 'shop', 'kyc', 'dispute', 'grievance'));

-- The retention store is insert-only for the app role (like the ledger and the audit log).
-- Purging after retain_until is an operator job run as the owner.
REVOKE UPDATE, DELETE, TRUNCATE ON "retained_records" FROM xatu_app;

-- A deleted sender's chat messages are emptied (the other side's stay).
ALTER TABLE "order_messages" DROP CONSTRAINT "order_messages_body_check";
ALTER TABLE "order_messages" ADD CONSTRAINT "order_messages_body_check"
  CHECK (("redacted_at" IS NOT NULL AND "body" = '') OR char_length("body") BETWEEN 1 AND 1000);

-- Outbox: due rows, oldest first, skipping parked ones.
CREATE INDEX "outbox_events_due_idx" ON "outbox_events"("created_at")
  WHERE "published_at" IS NULL AND "dead_at" IS NULL;
