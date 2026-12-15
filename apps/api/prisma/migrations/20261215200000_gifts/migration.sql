-- CreateEnum
CREATE TYPE "GiftStatus" AS ENUM ('awaiting_recipient', 'confirmed', 'cancelled');

-- CreateTable
CREATE TABLE "gift_orders" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "recipient_name" TEXT NOT NULL,
    "recipient_phone" TEXT,
    "recipient_phone_hash" TEXT NOT NULL,
    "card_text" TEXT,
    "voice_note_id" UUID,
    "status" "GiftStatus" NOT NULL DEFAULT 'awaiting_recipient',
    "claim_by" TIMESTAMP(3) NOT NULL,
    "delivery_slot_start" TIMESTAMP(3),
    "delivery_slot_end" TIMESTAMP(3),
    "claimed_at" TIMESTAMP(3),
    "link_sent_at" TIMESTAMP(3),
    "note_gone_at" TIMESTAMP(3),
    "recipient_signed_up_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gift_orders_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "gift_orders_order_id_key" ON "gift_orders"("order_id");

-- CreateIndex
CREATE INDEX "gift_orders_status_claim_by_idx" ON "gift_orders"("status", "claim_by");

-- CreateIndex
CREATE INDEX "gift_orders_recipient_phone_hash_idx" ON "gift_orders"("recipient_phone_hash");

-- CreateIndex
CREATE INDEX "gift_orders_sender_id_created_at_idx" ON "gift_orders"("sender_id", "created_at");

-- AddForeignKey
ALTER TABLE "gift_orders" ADD CONSTRAINT "gift_orders_order_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "gift_orders" ADD CONSTRAINT "gift_orders_sender_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "gift_orders" ADD CONSTRAINT "gift_orders_voice_note_fkey" FOREIGN KEY ("voice_note_id") REFERENCES "media_assets"("id") ON DELETE SET NULL ON UPDATE NO ACTION;


-- Hand-written checks (prompt 28).
ALTER TABLE "gift_orders"
  ADD CONSTRAINT "gift_orders_says_something_check" CHECK ("card_text" IS NOT NULL OR "voice_note_id" IS NOT NULL OR "note_gone_at" IS NOT NULL),
  ADD CONSTRAINT "gift_orders_card_length_check" CHECK ("card_text" IS NULL OR char_length("card_text") <= 300),
  ADD CONSTRAINT "gift_orders_claimed_check" CHECK ("status" <> 'confirmed' OR ("delivery_slot_start" IS NOT NULL AND "claimed_at" IS NOT NULL));
