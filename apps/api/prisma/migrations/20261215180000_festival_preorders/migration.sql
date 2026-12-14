-- CreateEnum
CREATE TYPE "PreorderWindowStatus" AS ENUM ('open', 'closed');

-- AlterEnum
ALTER TYPE "ProductStatus" ADD VALUE 'preorder';

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "scheduled_for" DATE;

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "available_on" DATE;

-- CreateTable
CREATE TABLE "festival_campaigns" (
    "id" UUID NOT NULL,
    "slug" TEXT NOT NULL,
    "name_en" TEXT NOT NULL,
    "name_ta" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "banner" TEXT NOT NULL,
    "preorders_open_on" DATE NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "festival_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "preorder_windows" (
    "id" UUID NOT NULL,
    "campaign_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "source_product_id" UUID NOT NULL,
    "source_variant_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "variant_id" UUID NOT NULL,
    "slot_cap" INTEGER NOT NULL,
    "fulfilment_date" DATE NOT NULL,
    "status" "PreorderWindowStatus" NOT NULL DEFAULT 'open',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "preorder_windows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "festival_campaigns_slug_key" ON "festival_campaigns"("slug");

-- CreateIndex
CREATE INDEX "festival_campaigns_city_ends_on_idx" ON "festival_campaigns"("city", "ends_on");

-- CreateIndex
CREATE UNIQUE INDEX "preorder_windows_product_id_key" ON "preorder_windows"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "preorder_windows_variant_id_key" ON "preorder_windows"("variant_id");

-- CreateIndex
CREATE INDEX "preorder_windows_campaign_id_status_idx" ON "preorder_windows"("campaign_id", "status");

-- CreateIndex
CREATE INDEX "preorder_windows_seller_id_created_at_idx" ON "preorder_windows"("seller_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "preorder_windows_campaign_id_source_variant_id_key" ON "preorder_windows"("campaign_id", "source_variant_id");

-- AddForeignKey
ALTER TABLE "preorder_windows" ADD CONSTRAINT "preorder_windows_campaign_fkey" FOREIGN KEY ("campaign_id") REFERENCES "festival_campaigns"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "preorder_windows" ADD CONSTRAINT "preorder_windows_seller_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "preorder_windows" ADD CONSTRAINT "preorder_windows_source_fkey" FOREIGN KEY ("source_product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "preorder_windows" ADD CONSTRAINT "preorder_windows_product_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;


-- Hand-written checks (prompt 27). New enum values compared as text (same transaction).
ALTER TABLE "products"
  ADD CONSTRAINT "products_preorder_date_check" CHECK ("status"::text <> 'preorder' OR "available_on" IS NOT NULL);
ALTER TABLE "festival_campaigns"
  ADD CONSTRAINT "festival_campaigns_dates_check" CHECK ("preorders_open_on" <= "starts_on" AND "starts_on" <= "ends_on");
ALTER TABLE "preorder_windows"
  ADD CONSTRAINT "preorder_windows_cap_check" CHECK ("slot_cap" BETWEEN 1 AND 500);
