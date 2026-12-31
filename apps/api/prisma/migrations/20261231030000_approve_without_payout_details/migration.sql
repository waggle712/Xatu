-- A site without payments takes no PAN or bank account (VERIFICATION_PROVIDER=manual), so its shops
-- could never be approved: the old rule wanted both. Now an approval needs a reviewer, and the two
-- payout details come together or not at all. Paying a maker still needs the bank token
-- (KycService.payoutDetails), so a shop approved without one is never paid out.
ALTER TABLE "seller_kyc" DROP CONSTRAINT "seller_kyc_approved_check";
ALTER TABLE "seller_kyc" ADD CONSTRAINT "seller_kyc_approved_check"
  CHECK ("status" <> 'approved'
    OR ("reviewer_id" IS NOT NULL AND "pan_verified" = ("bank_token" IS NOT NULL)));
