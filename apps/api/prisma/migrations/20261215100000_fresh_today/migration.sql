-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('announced', 'live', 'sold_out', 'closed');

-- AlterEnum
ALTER TYPE "StockMovementReason" ADD VALUE 'batch_posted';

-- CreateTable
CREATE TABLE "batches" (
    "id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "title" TEXT NOT NULL,
    "media_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "ready_at" TIMESTAMP(3) NOT NULL,
    "closes_at" TIMESTAMP(3) NOT NULL,
    "status" "BatchStatus" NOT NULL DEFAULT 'announced',
    "sold_out_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "batches_status_closes_at_idx" ON "batches"("status", "closes_at");

-- CreateIndex
CREATE INDEX "batches_seller_id_created_at_idx" ON "batches"("seller_id", "created_at");


ALTER TABLE "batches"
  ADD CONSTRAINT "batches_seller_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT,
  ADD CONSTRAINT "batches_product_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT,
  ADD CONSTRAINT "batches_variant_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT,
  ADD CONSTRAINT "batches_media_fkey" FOREIGN KEY ("media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT,
  ADD CONSTRAINT "batches_quantity_check" CHECK ("quantity" BETWEEN 1 AND 500),
  ADD CONSTRAINT "batches_title_check" CHECK (char_length("title") BETWEEN 1 AND 120),
  ADD CONSTRAINT "batches_ready_check" CHECK ("ready_at" <= "closes_at");

-- One open batch per option: a new batch of the same thing replaces stock, not doubles it.
CREATE UNIQUE INDEX "batches_one_open_per_variant" ON "batches" ("variant_id")
  WHERE "status" IN ('announced', 'live');
