-- Shopping from reels: comments, staff approval of new reels, photos with product dots, and a
-- short text for each category page. Only additions: the version before this one ignores them all.
ALTER TYPE "MediaPurpose" ADD VALUE IF NOT EXISTS 'collection_photo';
ALTER TYPE "ReportTargetType" ADD VALUE IF NOT EXISTS 'reel_comment';

ALTER TABLE "categories" ADD COLUMN "about_en" TEXT, ADD COLUMN "about_ta" TEXT;

ALTER TABLE "reels" ADD COLUMN "needs_review" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "comment_count" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "reel_comments" (
    "id" UUID NOT NULL,
    "reel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "body" TEXT NOT NULL,
    "moderation_status" "ModerationStatus" NOT NULL DEFAULT 'live',
    "held_reason" TEXT,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reel_comments_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "reel_comments_reel_id_created_at_idx" ON "reel_comments"("reel_id", "created_at");
CREATE INDEX "reel_comments_user_id_idx" ON "reel_comments"("user_id");
ALTER TABLE "reel_comments" ADD CONSTRAINT "reel_comments_reel_id_fkey"
  FOREIGN KEY ("reel_id") REFERENCES "reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "reel_comments" ADD CONSTRAINT "reel_comments_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "collections" (
    "id" UUID NOT NULL,
    "seller_id" UUID,
    "created_by_id" UUID NOT NULL,
    "title_en" TEXT NOT NULL,
    "title_ta" TEXT,
    "body_en" TEXT NOT NULL DEFAULT '',
    "body_ta" TEXT,
    "category_id" UUID,
    "photo_media_id" UUID NOT NULL,
    "moderation_status" "ModerationStatus" NOT NULL DEFAULT 'pending',
    "held_reason" TEXT,
    "position" INTEGER NOT NULL DEFAULT 100,
    "deleted_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "collections_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "collections_moderation_status_position_created_at_idx" ON "collections"("moderation_status", "position", "created_at");
CREATE INDEX "collections_seller_id_created_at_idx" ON "collections"("seller_id", "created_at");
ALTER TABLE "collections" ADD CONSTRAINT "collections_seller_id_fkey"
  FOREIGN KEY ("seller_id") REFERENCES "seller_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "collections" ADD CONSTRAINT "collections_created_by_id_fkey"
  FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "collections" ADD CONSTRAINT "collections_category_id_fkey"
  FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "collections" ADD CONSTRAINT "collections_photo_media_id_fkey"
  FOREIGN KEY ("photo_media_id") REFERENCES "media_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "collection_products" (
    "collection_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "x" DOUBLE PRECISION,
    "y" DOUBLE PRECISION,

    CONSTRAINT "collection_products_pkey" PRIMARY KEY ("collection_id","product_id"),
    -- A dot has both numbers, inside the photo, or neither.
    CONSTRAINT "collection_products_dot_check" CHECK (
      ("x" IS NULL AND "y" IS NULL) OR ("x" BETWEEN 0 AND 1 AND "y" BETWEEN 0 AND 1))
);
CREATE INDEX "collection_products_product_id_idx" ON "collection_products"("product_id");
ALTER TABLE "collection_products" ADD CONSTRAINT "collection_products_collection_id_fkey"
  FOREIGN KEY ("collection_id") REFERENCES "collections"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "collection_products" ADD CONSTRAINT "collection_products_product_id_fkey"
  FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- What each category page says at the top.
UPDATE "categories" SET "about_en" = v.en, "about_ta" = v.ta FROM (VALUES
  ('cakes', 'Cakes, biscuits and sweets baked in home kitchens. Check how many days the maker needs before you order.',
            'வீட்டுச் சமையலறையில் செய்த கேக், பிஸ்கட், இனிப்புகள். ஆர்டர் செய்யும் முன் எத்தனை நாள் ஆகும் என்று பார்க்கவும்.'),
  ('terracotta', 'Lamps, pots and planters shaped from clay and fired by hand. No two come out quite the same.',
                 'களிமண்ணில் கையால் செய்து சுட்ட விளக்கு, பானை, செடித் தொட்டி. ஒவ்வொன்றும் சற்று வேறுபடும்.'),
  ('jewellery', 'Earrings, chains and sets made by hand in small numbers.',
                'கையால் குறைந்த எண்ணிக்கையில் செய்த கம்மல், சங்கிலி, நகை செட்.'),
  ('henna', 'Henna cones and designs from people who do this for weddings and festivals.',
            'திருமணம், பண்டிகைகளுக்கு மருதாணி போடுபவர்களிடமிருந்து கோன்களும் டிசைன்களும்.'),
  ('plants', 'Plants raised by growers nearby. Ask the maker how much sun and water each one needs.',
             'அருகில் உள்ளவர்கள் வளர்த்த செடிகள். எவ்வளவு வெயில், தண்ணீர் தேவை என்று கேட்டு வாங்கவும்.')
) AS v(slug, en, ta) WHERE "categories"."slug" = v.slug AND "categories"."about_en" IS NULL;
