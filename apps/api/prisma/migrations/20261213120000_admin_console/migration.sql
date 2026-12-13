-- Prompt 20: admin console. Staff two-step sign-in (TOTP) and sessions, payout holds for
-- suspended shops, commission changes approved by a second admin, insert-only audit log.
BEGIN;
-- CreateEnum
CREATE TYPE "CommissionProposalStatus" AS ENUM ('pending', 'approved', 'rejected');

-- AlterTable
ALTER TABLE "seller_profiles" ADD COLUMN     "payouts_held_at" TIMESTAMP(3),
ADD COLUMN     "payouts_held_reason" TEXT;

-- CreateTable
CREATE TABLE "staff_mfa" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "secret_ciphertext" TEXT NOT NULL,
    "confirmed_at" TIMESTAMP(3),
    "last_step" BIGINT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_mfa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_sessions" (
    "id" UUID NOT NULL,
    "staff_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "last_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_rule_proposals" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "category_id" UUID,
    "rate_bps" INTEGER NOT NULL,
    "valid_from" TIMESTAMP(3) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "CommissionProposalStatus" NOT NULL DEFAULT 'pending',
    "proposed_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMP(3),
    "decision_reason" TEXT,
    "rule_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "commission_rule_proposals_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "staff_mfa_staff_id_key" ON "staff_mfa"("staff_id");

-- CreateIndex
CREATE UNIQUE INDEX "admin_sessions_token_hash_key" ON "admin_sessions"("token_hash");

-- CreateIndex
CREATE INDEX "admin_sessions_staff_id_idx" ON "admin_sessions"("staff_id");

-- CreateIndex
CREATE INDEX "commission_rule_proposals_status_created_at_idx" ON "commission_rule_proposals"("status", "created_at");

-- AddForeignKey
ALTER TABLE "staff_mfa" ADD CONSTRAINT "staff_mfa_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_sessions" ADD CONSTRAINT "admin_sessions_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff_members"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- A proposal is decided by someone other than the proposer, and only once.
ALTER TABLE "commission_rule_proposals"
  ADD CONSTRAINT "commission_rule_proposals_second_admin_check"
    CHECK ("decided_by_id" IS NULL OR "decided_by_id" <> "proposed_by_id"),
  ADD CONSTRAINT "commission_rule_proposals_decision_check"
    CHECK (("status" = 'pending') = ("decided_by_id" IS NULL AND "decided_at" IS NULL)),
  ADD CONSTRAINT "commission_rule_proposals_rate_check" CHECK ("rate_bps" BETWEEN 0 AND 5000);

ALTER TABLE "admin_sessions"
  ADD CONSTRAINT "admin_sessions_expiry_check" CHECK ("expires_at" > "created_at");

-- The audit log is append-only for the app role, like the ledger.
REVOKE UPDATE, DELETE, TRUNCATE ON "admin_audit_logs" FROM xatu_app;
-- Audit search by action (prompt 20).
CREATE INDEX "admin_audit_logs_action_created_at_idx" ON "admin_audit_logs"("action", "created_at");

COMMIT;
