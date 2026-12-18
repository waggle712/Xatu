-- AlterEnum
ALTER TYPE "MediaPurpose" ADD VALUE 'chat_photo';

-- AlterEnum
ALTER TYPE "ReportTargetType" ADD VALUE 'conversation';

-- CreateTable
CREATE TABLE "shop_conversations" (
    "id" UUID NOT NULL,
    "buyer_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "context_type" TEXT,
    "context_id" UUID,
    "source_reel_id" UUID,
    "buyer_last_read_at" TIMESTAMP(3),
    "seller_last_read_at" TIMESTAMP(3),
    "last_message_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shop_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shop_messages" (
    "id" UUID NOT NULL,
    "conversation_id" UUID NOT NULL,
    "sender_id" UUID NOT NULL,
    "sender_role" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "photo_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "redacted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shop_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_blocks" (
    "seller_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "blocked_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_blocks_pkey" PRIMARY KEY ("seller_id","user_id")
);

-- CreateIndex
CREATE INDEX "shop_conversations_seller_id_last_message_at_idx" ON "shop_conversations"("seller_id", "last_message_at");

-- CreateIndex
CREATE INDEX "shop_conversations_buyer_id_last_message_at_idx" ON "shop_conversations"("buyer_id", "last_message_at");

-- CreateIndex
CREATE UNIQUE INDEX "shop_conversations_buyer_id_seller_id_key" ON "shop_conversations"("buyer_id", "seller_id");

-- CreateIndex
CREATE INDEX "shop_messages_conversation_id_created_at_idx" ON "shop_messages"("conversation_id", "created_at");

-- AddForeignKey
ALTER TABLE "shop_conversations" ADD CONSTRAINT "shop_conversations_buyer_id_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_conversations" ADD CONSTRAINT "shop_conversations_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_messages" ADD CONSTRAINT "shop_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "shop_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shop_messages" ADD CONSTRAINT "shop_messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_blocks" ADD CONSTRAINT "chat_blocks_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chat_blocks" ADD CONSTRAINT "chat_blocks_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

