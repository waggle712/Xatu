-- Prompt 19: seller KYC, reviews (photos + maker reply), disputes, grievances.
BEGIN;
-- CreateEnum
CREATE TYPE "KycStatus" AS ENUM ('not_started', 'submitted', 'in_review', 'approved', 'rejected', 'expired');

-- CreateEnum
CREATE TYPE "DisputeStatus" AS ENUM ('awaiting_seller', 'under_review', 'resolved_refund', 'resolved_no_refund', 'withdrawn');

-- CreateEnum
CREATE TYPE "DisputeReason" AS ENUM ('not_as_described', 'damaged', 'missing_items', 'not_received', 'quality', 'other');

-- CreateEnum
CREATE TYPE "GrievanceStatus" AS ENUM ('open', 'acknowledged', 'resolved');

-- CreateEnum
CREATE TYPE "GrievanceCategory" AS ENUM ('order', 'payment_refund', 'seller', 'account_privacy', 'content', 'other');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "MediaPurpose" ADD VALUE 'review_photo';
ALTER TYPE "MediaPurpose" ADD VALUE 'dispute_evidence';

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "requires_fssai" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "reviews" ADD COLUMN     "replied_at" TIMESTAMP(3),
ADD COLUMN     "reply_body" TEXT,
ADD COLUMN     "product_id" UUID;

-- Product pages list reviews by product (copied from the order item when the review is made).
CREATE INDEX "reviews_product_id_created_at_idx" ON "reviews"("product_id", "created_at");

-- CreateTable
CREATE TABLE "seller_kyc" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "status" "KycStatus" NOT NULL DEFAULT 'not_started',
    "legal_name" TEXT,
    "pan_last4" TEXT,
    "pan_verified" BOOLEAN NOT NULL DEFAULT false,
    "bank_token" TEXT,
    "bank_last4" TEXT,
    "bank_ifsc" TEXT,
    "fssai_number" TEXT,
    "fssai_valid_until" DATE,
    "rejection_reason" TEXT,
    "submitted_at" TIMESTAMP(3),
    "reviewed_at" TIMESTAMP(3),
    "reviewer_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "seller_kyc_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "disputes" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "buyer_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "status" "DisputeStatus" NOT NULL DEFAULT 'awaiting_seller',
    "reason" "DisputeReason" NOT NULL,
    "description" TEXT NOT NULL,
    "evidence_media_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "seller_response" TEXT,
    "seller_evidence_media_ids" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "seller_responded_at" TIMESTAMP(3),
    "respond_by" TIMESTAMP(3) NOT NULL,
    "decision" TEXT,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "refund_request_id" UUID,
    "refund_paise" BIGINT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "disputes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "grievances" (
    "id" UUID NOT NULL,
    "ticket" TEXT NOT NULL,
    "user_id" UUID NOT NULL,
    "category" "GrievanceCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "order_id" UUID,
    "status" "GrievanceStatus" NOT NULL DEFAULT 'open',
    "acknowledge_by" TIMESTAMP(3) NOT NULL,
    "resolve_by" TIMESTAMP(3) NOT NULL,
    "acknowledged_at" TIMESTAMP(3),
    "resolved_at" TIMESTAMP(3),
    "resolution" TEXT,
    "handled_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "grievances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seller_kyc_seller_id_key" ON "seller_kyc"("seller_id");

-- CreateIndex
CREATE INDEX "seller_kyc_status_submitted_at_idx" ON "seller_kyc"("status", "submitted_at");

-- CreateIndex
CREATE UNIQUE INDEX "disputes_order_id_key" ON "disputes"("order_id");

-- CreateIndex
CREATE INDEX "disputes_status_created_at_idx" ON "disputes"("status", "created_at");

-- CreateIndex
CREATE INDEX "disputes_seller_id_created_at_idx" ON "disputes"("seller_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "grievances_ticket_key" ON "grievances"("ticket");

-- CreateIndex
CREATE INDEX "grievances_status_acknowledge_by_idx" ON "grievances"("status", "acknowledge_by");

-- CreateIndex
CREATE INDEX "grievances_user_id_created_at_idx" ON "grievances"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "seller_kyc" ADD CONSTRAINT "seller_kyc_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "grievances" ADD CONSTRAINT "grievances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Food categories need an FSSAI number in KYC.
UPDATE "categories" SET "requires_fssai" = true WHERE "slug" IN ('cakes', 'sweets', 'snacks', 'pickles', 'homemade-food');

-- Only ever the last 4 characters of a PAN or account number.
ALTER TABLE "seller_kyc" ADD CONSTRAINT "seller_kyc_last4_check"
  CHECK (("pan_last4" IS NULL OR length("pan_last4") = 4) AND ("bank_last4" IS NULL OR length("bank_last4") = 4));
ALTER TABLE "seller_kyc" ADD CONSTRAINT "seller_kyc_fssai_check"
  CHECK ("fssai_number" IS NULL OR ("fssai_number" ~ '^[0-9]{14}$' AND "fssai_valid_until" IS NOT NULL));
ALTER TABLE "seller_kyc" ADD CONSTRAINT "seller_kyc_approved_check"
  CHECK ("status" <> 'approved' OR ("pan_verified" AND "bank_token" IS NOT NULL AND "reviewer_id" IS NOT NULL));

ALTER TABLE "reviews" ADD CONSTRAINT "reviews_photos_check" CHECK (cardinality("photo_keys") <= 3);
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_reply_check"
  CHECK (("reply_body" IS NULL) = ("replied_at" IS NULL) AND ("reply_body" IS NULL OR length("reply_body") BETWEEN 1 AND 500));

ALTER TABLE "disputes" ADD CONSTRAINT "disputes_evidence_check"
  CHECK (cardinality("evidence_media_ids") <= 5 AND cardinality("seller_evidence_media_ids") <= 5);
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_decided_check"
  CHECK (("status" IN ('resolved_refund', 'resolved_no_refund')) = ("decided_at" IS NOT NULL));

ALTER TABLE "grievances" ADD CONSTRAINT "grievances_deadlines_check"
  CHECK ("acknowledge_by" > "created_at" AND "resolve_by" > "acknowledge_by");

COMMIT;
