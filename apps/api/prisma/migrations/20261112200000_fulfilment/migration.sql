-- Prompt 17: fulfilment, pickup codes, chat, notifications. One transaction.
BEGIN;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "accepted_at" TIMESTAMP(3),
ADD COLUMN     "pickup_code_attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "pickup_code_hash" TEXT,
ADD COLUMN     "pickup_code_nonce" TEXT,
ADD COLUMN     "pickup_code_used_at" TIMESTAMP(3),
ADD COLUMN     "pickup_slot_end" TIMESTAMP(3),
ADD COLUMN     "pickup_slot_start" TIMESTAMP(3),
ADD COLUMN     "respond_by" TIMESTAMP(3),
ADD COLUMN     "seller_final_reminded_at" TIMESTAMP(3),
ADD COLUMN     "seller_reminded_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "order_messages" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "sender_role" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "order_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "template" TEXT NOT NULL,
    "params" JSONB NOT NULL,
    "order_id" UUID,
    "dedupe_key" TEXT NOT NULL,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notification_deliveries" (
    "id" UUID NOT NULL,
    "notification_id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_error" TEXT,
    "sent_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "notification_deliveries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_messages_order_id_created_at_idx" ON "order_messages"("order_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_dedupe_key_key" ON "notifications"("dedupe_key");

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "notification_deliveries_status_updated_at_idx" ON "notification_deliveries"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "notification_deliveries_notification_id_channel_key" ON "notification_deliveries"("notification_id", "channel");

-- CreateIndex
CREATE INDEX "orders_status_respond_by_idx" ON "orders"("status", "respond_by");

-- AddForeignKey
ALTER TABLE "order_messages" ADD CONSTRAINT "order_messages_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_fkey" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ── Hand-written ──
ALTER TABLE "orders" ADD CONSTRAINT "orders_pickup_code_attempts_check" CHECK ("pickup_code_attempts" BETWEEN 0 AND 5);
ALTER TABLE "orders" ADD CONSTRAINT "orders_pickup_slot_check" CHECK (
  ("pickup_slot_start" IS NULL AND "pickup_slot_end" IS NULL) OR "pickup_slot_end" > "pickup_slot_start");
ALTER TABLE "order_messages" ADD CONSTRAINT "order_messages_role_check" CHECK ("sender_role" IN ('buyer', 'seller'));
ALTER TABLE "order_messages" ADD CONSTRAINT "order_messages_body_check" CHECK (char_length("body") BETWEEN 1 AND 1000);
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_channel_check" CHECK ("channel" IN ('push', 'sms'));
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_status_check" CHECK ("status" IN ('pending', 'sent', 'failed', 'skipped'));

COMMIT;
