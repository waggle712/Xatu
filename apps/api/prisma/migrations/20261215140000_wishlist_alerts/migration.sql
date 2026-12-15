-- AlterTable
ALTER TABLE "users" ADD COLUMN     "digest_lat" DOUBLE PRECISION,
ADD COLUMN     "digest_lng" DOUBLE PRECISION,
ADD COLUMN     "weekly_digest" BOOLEAN NOT NULL DEFAULT false;


ALTER TABLE "users"
  ADD CONSTRAINT "users_digest_point_check" CHECK (NOT "weekly_digest" OR ("digest_lat" IS NOT NULL AND "digest_lng" IS NOT NULL));
