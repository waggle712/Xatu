-- Prompt 19: the Verified maker badge means an approved KYC. Shops marked verified without one
-- (before KYC existed) lose the badge until they complete KYC.
BEGIN;
UPDATE "seller_profiles" SET "verification_status" = 'unverified', "verified_at" = NULL
  WHERE "verification_status" = 'verified'
    AND NOT EXISTS (
      SELECT 1 FROM "seller_kyc" k WHERE k."seller_id" = "seller_profiles"."id" AND k."status" = 'approved'
    );
COMMIT;
