-- Validates the constraints the reels migrations added NOT VALID. A migration runs as one
-- transaction, so this is its own file: VALIDATE takes only SHARE UPDATE EXCLUSIVE (reads and
-- writes go on) while existing rows are checked; the ADD in the earlier file held its stronger
-- lock only for a moment.
ALTER TABLE "media_assets" VALIDATE CONSTRAINT "media_assets_declared_bytes_check";
ALTER TABLE "shop_follows" VALIDATE CONSTRAINT "shop_follows_source_reel_id_fkey";
ALTER TABLE "shop_conversations" VALIDATE CONSTRAINT "shop_conversations_source_reel_id_fkey";
ALTER TABLE "reels" VALIDATE CONSTRAINT "reels_seller_id_fkey";
ALTER TABLE "reels" VALIDATE CONSTRAINT "reels_video_media_id_fkey";
ALTER TABLE "reels" VALIDATE CONSTRAINT "reels_cover_media_id_fkey";
ALTER TABLE "reel_products" VALIDATE CONSTRAINT "reel_products_reel_id_fkey";
ALTER TABLE "reel_products" VALIDATE CONSTRAINT "reel_products_product_id_fkey";
ALTER TABLE "reel_likes" VALIDATE CONSTRAINT "reel_likes_user_id_fkey";
ALTER TABLE "reel_likes" VALIDATE CONSTRAINT "reel_likes_reel_id_fkey";
ALTER TABLE "reel_views" VALIDATE CONSTRAINT "reel_views_reel_id_fkey";
ALTER TABLE "reel_edits" VALIDATE CONSTRAINT "reel_edits_reel_id_fkey";
