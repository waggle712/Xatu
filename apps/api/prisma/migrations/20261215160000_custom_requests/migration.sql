-- CreateEnum
CREATE TYPE "CustomRequestStatus" AS ENUM ('open', 'accepted', 'expired', 'cancelled', 'removed');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('sent', 'accepted', 'declined', 'withdrawn', 'expired');

-- CreateEnum
CREATE TYPE "CustomReportReason" AS ENUM ('spam', 'abusive', 'not_allowed', 'other');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MediaPurpose" ADD VALUE 'request_photo';
ALTER TYPE "MediaPurpose" ADD VALUE 'request_voice_note';
ALTER TYPE "MediaPurpose" ADD VALUE 'gift_voice_note';

-- AlterEnum
ALTER TYPE "ProductStatus" ADD VALUE 'custom';

-- AlterTable
ALTER TABLE "media_assets" ADD COLUMN     "duration_ms" INTEGER;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "custom_for_id" UUID;

-- CreateTable
CREATE TABLE "custom_requests" (
    "id" UUID NOT NULL,
    "buyer_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,
    "text" TEXT,
    "voice_note_id" UUID,
    "photo_id" UUID,
    "budget_min_paise" BIGINT NOT NULL,
    "budget_max_paise" BIGINT NOT NULL,
    "needed_by" DATE NOT NULL,
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "status" "CustomRequestStatus" NOT NULL DEFAULT 'open',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "accepted_quote_id" UUID,
    "order_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "custom_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "price_paise" BIGINT NOT NULL,
    "ready_by" DATE NOT NULL,
    "note" TEXT,
    "status" "QuoteStatus" NOT NULL DEFAULT 'sent',
    "product_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "custom_request_reports" (
    "id" UUID NOT NULL,
    "request_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "reason" "CustomReportReason" NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "custom_request_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "custom_requests_accepted_quote_id_key" ON "custom_requests"("accepted_quote_id");

-- CreateIndex
CREATE UNIQUE INDEX "custom_requests_order_id_key" ON "custom_requests"("order_id");

-- CreateIndex
CREATE INDEX "custom_requests_buyer_id_status_idx" ON "custom_requests"("buyer_id", "status");

-- CreateIndex
CREATE INDEX "custom_requests_status_expires_at_idx" ON "custom_requests"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_product_id_key" ON "quotes"("product_id");

-- CreateIndex
CREATE INDEX "quotes_seller_id_created_at_idx" ON "quotes"("seller_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_request_id_seller_id_key" ON "quotes"("request_id", "seller_id");

-- CreateIndex
CREATE UNIQUE INDEX "custom_request_reports_request_id_seller_id_key" ON "custom_request_reports"("request_id", "seller_id");

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_custom_for_fkey" FOREIGN KEY ("custom_for_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "custom_requests" ADD CONSTRAINT "custom_requests_buyer_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "custom_requests" ADD CONSTRAINT "custom_requests_category_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "custom_requests" ADD CONSTRAINT "custom_requests_voice_fkey" FOREIGN KEY ("voice_note_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "custom_requests" ADD CONSTRAINT "custom_requests_photo_fkey" FOREIGN KEY ("photo_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_request_fkey" FOREIGN KEY ("request_id") REFERENCES "custom_requests"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_seller_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_product_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "custom_request_reports" ADD CONSTRAINT "custom_request_reports_request_fkey" FOREIGN KEY ("request_id") REFERENCES "custom_requests"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "custom_request_reports" ADD CONSTRAINT "custom_request_reports_seller_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;


-- Hand-written checks (prompt 26). Enum values just added are compared as text: Postgres can't
-- use a new enum value in the transaction that added it.
ALTER TABLE "products"
  ADD CONSTRAINT "products_custom_for_check" CHECK (("status"::text = 'custom') = ("custom_for_id" IS NOT NULL));
ALTER TABLE "custom_requests"
  ADD CONSTRAINT "custom_requests_budget_check" CHECK ("budget_min_paise" >= 0 AND "budget_max_paise" >= "budget_min_paise"),
  ADD CONSTRAINT "custom_requests_point_check" CHECK ("lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180),
  ADD CONSTRAINT "custom_requests_text_check" CHECK ("text" IS NULL OR char_length("text") <= 1000),
  ADD CONSTRAINT "custom_requests_says_something_check" CHECK ("text" IS NOT NULL OR "voice_note_id" IS NOT NULL);
ALTER TABLE "quotes"
  ADD CONSTRAINT "quotes_price_check" CHECK ("price_paise" > 0),
  ADD CONSTRAINT "quotes_note_check" CHECK ("note" IS NULL OR char_length("note") <= 500);
ALTER TABLE "media_assets"
  ADD CONSTRAINT "media_assets_duration_check" CHECK ("duration_ms" IS NULL OR "duration_ms" > 0);
