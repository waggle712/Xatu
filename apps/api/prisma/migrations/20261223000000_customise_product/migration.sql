-- "Customise this product": what a maker lets buyers change, the request between one buyer and one
-- maker (the maker approves first, then the buyer pays), and the agreed details on the order.
-- Only adds tables and empty columns; nothing existing changes.


-- CreateEnum
CREATE TYPE "CustomisePhoto" AS ENUM ('off', 'optional', 'required');

-- CreateEnum
CREATE TYPE "CustomisationStatus" AS ENUM ('requested', 'question', 'offered', 'accepted', 'ordered', 'declined', 'cancelled', 'expired');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "customisation" JSONB;

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "customisation" JSONB;

-- CreateTable
CREATE TABLE "product_customise" (
    "product_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT,
    "options" JSONB NOT NULL DEFAULT '[]',
    "text" JSONB,
    "photo" "CustomisePhoto" NOT NULL DEFAULT 'off',
    "allow_note" BOOLEAN NOT NULL DEFAULT true,
    "fee_paise" BIGINT NOT NULL DEFAULT 0,
    "min_days" INTEGER NOT NULL,
    "max_days" INTEGER NOT NULL,
    "restrictions" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "product_customise_pkey" PRIMARY KEY ("product_id")
);

-- CreateTable
CREATE TABLE "customisations" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "seller_id" UUID NOT NULL,
    "buyer_id" UUID NOT NULL,
    "status" "CustomisationStatus" NOT NULL DEFAULT 'requested',
    "quantity" INTEGER NOT NULL,
    "lines" JSONB NOT NULL,
    "note" TEXT,
    "photo_id" UUID,
    "needed_by" DATE,
    "estimate_paise" BIGINT NOT NULL,
    "min_days" INTEGER NOT NULL,
    "max_days" INTEGER NOT NULL,
    "offer_paise" BIGINT,
    "offer_days" INTEGER,
    "offer_note" TEXT,
    "decline_reason" TEXT,
    "custom_product_id" UUID,
    "order_id" UUID,
    "expires_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "customisations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customisation_messages" (
    "id" UUID NOT NULL,
    "customisation_id" UUID NOT NULL,
    "from_buyer" BOOLEAN NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "customisation_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "customisations_custom_product_id_key" ON "customisations"("custom_product_id");

-- CreateIndex
CREATE INDEX "customisations_buyer_id_created_at_idx" ON "customisations"("buyer_id", "created_at");

-- CreateIndex
CREATE INDEX "customisations_seller_id_status_created_at_idx" ON "customisations"("seller_id", "status", "created_at");

-- CreateIndex
CREATE INDEX "customisations_status_expires_at_idx" ON "customisations"("status", "expires_at");

-- CreateIndex
CREATE INDEX "customisation_messages_customisation_id_created_at_idx" ON "customisation_messages"("customisation_id", "created_at");

-- AddForeignKey
ALTER TABLE "product_customise" ADD CONSTRAINT "product_customise_product_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "customisations" ADD CONSTRAINT "customisations_product_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "customisations" ADD CONSTRAINT "customisations_seller_fkey" FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "customisations" ADD CONSTRAINT "customisations_buyer_fkey" FOREIGN KEY ("buyer_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "customisations" ADD CONSTRAINT "customisations_photo_fkey" FOREIGN KEY ("photo_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "customisations" ADD CONSTRAINT "customisations_custom_product_fkey" FOREIGN KEY ("custom_product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "customisation_messages" ADD CONSTRAINT "customisation_messages_customisation_fkey" FOREIGN KEY ("customisation_id") REFERENCES "customisations"("id") ON DELETE CASCADE ON UPDATE NO ACTION;


-- Hand-written checks.
ALTER TABLE "product_customise"
  ADD CONSTRAINT "product_customise_fee_check" CHECK ("fee_paise" >= 0),
  ADD CONSTRAINT "product_customise_days_check" CHECK ("min_days" BETWEEN 1 AND 60 AND "max_days" BETWEEN "min_days" AND 60);
ALTER TABLE "customisations"
  ADD CONSTRAINT "customisations_quantity_check" CHECK ("quantity" BETWEEN 1 AND 20),
  ADD CONSTRAINT "customisations_money_check" CHECK ("estimate_paise" >= 0 AND ("offer_paise" IS NULL OR "offer_paise" > 0)),
  ADD CONSTRAINT "customisations_offer_check" CHECK (("offer_paise" IS NULL) = ("offer_days" IS NULL)),
  -- Nobody can be asked to pay without an approved price, or have an order without the item.
  ADD CONSTRAINT "customisations_state_check" CHECK (
    ("status" NOT IN ('offered', 'accepted', 'ordered') OR "offer_paise" IS NOT NULL)
    AND ("status" NOT IN ('accepted', 'ordered') OR "custom_product_id" IS NOT NULL)
    AND ("status" <> 'ordered' OR "order_id" IS NOT NULL)
  );

-- What was agreed on a paid order never changes. Clearing it (account deletion) is allowed.
CREATE FUNCTION order_items_customisation_fixed() RETURNS trigger AS $$
BEGIN
  IF NEW."customisation" IS NOT NULL AND NEW."customisation" IS DISTINCT FROM OLD."customisation" THEN
    RAISE EXCEPTION 'order_items.customisation never changes once the order is made';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER order_items_customisation_no_update
  BEFORE UPDATE OF "customisation" ON "order_items"
  FOR EACH ROW EXECUTE FUNCTION order_items_customisation_fixed();
