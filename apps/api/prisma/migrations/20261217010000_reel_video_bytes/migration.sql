-- Reel videos are uploaded whole (up to REELS_MAX_BYTES, default 40 MB). Photos and voice notes
-- keep the 10 MB bound; a reel video may declare up to 100 MB (MAX_VIDEO_UPLOAD_BYTES in
-- @xatu/shared); the API enforces the configured REELS_MAX_BYTES below that.
ALTER TABLE "media_assets" DROP CONSTRAINT "media_assets_declared_bytes_check";
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_declared_bytes_check" CHECK (
  "declared_bytes" > 0 AND (
    "declared_bytes" <= 10485760
    OR ("purpose" = 'reel_video' AND "declared_bytes" <= 104857600)
  )
) NOT VALID;
-- Existing rows are checked in 20261217030000_reel_constraints_validate.
