-- Tells "refused" apart from "sent back to correct" (both keep the status `rejected`, which older
-- apps and servers know). Every row so far was a request for a correction.
ALTER TABLE "seller_kyc" ADD COLUMN "refused" BOOLEAN NOT NULL DEFAULT false;

-- What staff told the maker when they suspended the shop. Empty for suspensions before this.
ALTER TABLE "seller_profiles" ADD COLUMN "suspension_reason" TEXT;
