-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MediaPurpose" ADD VALUE 'reel_video';
ALTER TYPE "MediaPurpose" ADD VALUE 'reel_cover';

-- AlterEnum
ALTER TYPE "ReportTargetType" ADD VALUE 'reel';

-- AlterTable
ALTER TABLE "shop_follows" ADD COLUMN     "source_reel_id" UUID;

-- CreateTable
CREATE TABLE "reels" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "video_media_id" UUID NOT NULL,
    "cover_media_id" UUID NOT NULL,
    "caption" TEXT NOT NULL DEFAULT '',
    "duration_ms" INTEGER NOT NULL,
    "moderation_status" "ModerationStatus" NOT NULL DEFAULT 'live',
    "held_reason" TEXT,
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "product_tap_count" INTEGER NOT NULL DEFAULT 0,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reel_products" (
    "reel_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "reel_products_pkey" PRIMARY KEY ("reel_id","product_id")
);

-- CreateTable
CREATE TABLE "reel_likes" (
    "user_id" UUID NOT NULL,
    "reel_id" UUID NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reel_likes_pkey" PRIMARY KEY ("user_id","reel_id")
);

-- CreateTable
CREATE TABLE "reel_views" (
    "reel_id" UUID NOT NULL,
    "viewer_key" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "last_seen_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "reel_views_pkey" PRIMARY KEY ("reel_id","viewer_key","day")
);

-- CreateTable
CREATE TABLE "reel_edits" (
    "id" UUID NOT NULL,
    "reel_id" UUID NOT NULL,
    "before" JSONB NOT NULL,
    "after" JSONB NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reel_edits_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reels_video_media_id_key" ON "reels"("video_media_id");

-- CreateIndex
CREATE UNIQUE INDEX "reels_cover_media_id_key" ON "reels"("cover_media_id");

-- CreateIndex
CREATE INDEX "reels_seller_id_created_at_idx" ON "reels"("seller_id", "created_at");

-- CreateIndex
CREATE INDEX "reels_moderation_status_created_at_idx" ON "reels"("moderation_status", "created_at");

-- CreateIndex
CREATE INDEX "reel_products_product_id_idx" ON "reel_products"("product_id");

-- CreateIndex
CREATE INDEX "reel_likes_reel_id_idx" ON "reel_likes"("reel_id");

-- CreateIndex
CREATE INDEX "reel_views_viewer_key_last_seen_at_idx" ON "reel_views"("viewer_key", "last_seen_at");

-- CreateIndex
CREATE INDEX "reel_edits_reel_id_created_at_idx" ON "reel_edits"("reel_id", "created_at");

-- Clear dangling reel ids that existed before the FK.
UPDATE "shop_conversations" SET "source_reel_id" = NULL WHERE "source_reel_id" IS NOT NULL;

-- AddForeignKey
ALTER TABLE "shop_follows" ADD CONSTRAINT "shop_follows_source_reel_id_fkey" FOREIGN KEY ("source_reel_id") REFERENCES "reels"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "shop_conversations" ADD CONSTRAINT "shop_conversations_source_reel_id_fkey" FOREIGN KEY ("source_reel_id") REFERENCES "reels"("id") ON DELETE SET NULL ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reels" ADD CONSTRAINT "reels_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reels" ADD CONSTRAINT "reels_video_media_id_fkey" FOREIGN KEY ("video_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reels" ADD CONSTRAINT "reels_cover_media_id_fkey" FOREIGN KEY ("cover_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reel_products" ADD CONSTRAINT "reel_products_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "reels"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reel_products" ADD CONSTRAINT "reel_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reel_likes" ADD CONSTRAINT "reel_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reel_likes" ADD CONSTRAINT "reel_likes_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "reels"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reel_views" ADD CONSTRAINT "reel_views_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "reels"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- AddForeignKey
ALTER TABLE "reel_edits" ADD CONSTRAINT "reel_edits_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "reels"("id") ON DELETE CASCADE ON UPDATE CASCADE NOT VALID;

-- Foreign keys are added NOT VALID: existing shop_follows and shop_conversations rows are
-- checked in 20261217030000_reel_constraints_validate, without holding this lock.
