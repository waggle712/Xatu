-- WhatsApp login codes (whatsapp_otp). Times are timestamptz so the raw-SQL checks against now()
-- never depend on the session time zone.

-- CreateEnum
CREATE TYPE "OtpChannel" AS ENUM ('whatsapp');

-- CreateTable
CREATE TABLE "otp_challenges" (
    "id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "channel" "OtpChannel" NOT NULL DEFAULT 'whatsapp',
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "verified_at" TIMESTAMPTZ(3),
    "proof_hash" TEXT,
    "proof_expires_at" TIMESTAMPTZ(3),
    "used_at" TIMESTAMPTZ(3),
    "ip_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_challenges_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "otp_challenges_attempts_check" CHECK ("attempts" BETWEEN 0 AND 5),
    -- A proof exists only for a verified challenge, and always with its expiry.
    CONSTRAINT "otp_challenges_proof_check" CHECK (
        ("proof_hash" IS NULL AND "proof_expires_at" IS NULL)
        OR ("proof_hash" IS NOT NULL AND "proof_expires_at" IS NOT NULL AND "verified_at" IS NOT NULL)
    )
);

-- CreateIndex
CREATE UNIQUE INDEX "otp_challenges_proof_hash_key" ON "otp_challenges"("proof_hash");

-- CreateIndex
CREATE INDEX "otp_challenges_phone_created_at_idx" ON "otp_challenges"("phone", "created_at");

-- CreateIndex
CREATE INDEX "otp_challenges_created_at_idx" ON "otp_challenges"("created_at");
