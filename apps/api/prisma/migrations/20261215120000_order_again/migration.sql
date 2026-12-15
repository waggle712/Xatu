-- AlterTable
ALTER TABLE "notification_deliveries" ADD COLUMN     "not_before" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "data" JSONB,
ADD COLUMN     "kind" TEXT NOT NULL DEFAULT 'transactional',
ADD COLUMN     "seller_id" UUID;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "auto_follow_makers" BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX "notifications_user_id_kind_created_at_idx" ON "notifications"("user_id", "kind", "created_at");


ALTER TABLE "notifications"
  ADD CONSTRAINT "notifications_kind_check" CHECK ("kind" IN ('transactional', 'marketing')),
  ADD CONSTRAINT "notifications_marketing_seller_check" CHECK ("kind" = 'transactional' OR "seller_id" IS NOT NULL OR "data" IS NOT NULL);
