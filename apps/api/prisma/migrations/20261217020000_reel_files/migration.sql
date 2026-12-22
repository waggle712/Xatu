-- Reel uploads stay private until a reel is posted (Ruling 24). attached_at marks the uploads a
-- posted reel took; ready reel uploads with none are swept after 24 hours.
ALTER TABLE "media_assets" ADD COLUMN "attached_at" TIMESTAMP(3);

-- Uploads already used by a reel count as attached.
UPDATE "media_assets" m SET "attached_at" = r."created_at"
FROM "reels" r
WHERE m."id" = r."video_media_id" OR m."id" = r."cover_media_id";

-- The sweeper's lookup: only ready, unattached reel uploads.
CREATE INDEX "media_assets_unattached_reel_idx" ON "media_assets"("ready_at")
  WHERE "attached_at" IS NULL AND "status" = 'ready' AND "purpose" IN ('reel_video', 'reel_cover');

-- Seller reel stats count follows and chats started from a reel; most rows have no reel.
CREATE INDEX "shop_follows_source_reel_id_idx" ON "shop_follows"("source_reel_id")
  WHERE "source_reel_id" IS NOT NULL;
CREATE INDEX "shop_conversations_source_reel_id_idx" ON "shop_conversations"("source_reel_id")
  WHERE "source_reel_id" IS NOT NULL;
