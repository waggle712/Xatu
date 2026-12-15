-- CreateTable
CREATE TABLE "feature_flags" (
    "key" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "rollout_percent" INTEGER NOT NULL DEFAULT 100,
    "reason" TEXT NOT NULL,
    "updated_by_id" UUID NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "feature_flags_pkey" PRIMARY KEY ("key")
);


ALTER TABLE "feature_flags"
  ADD CONSTRAINT "feature_flags_rollout_check" CHECK ("rollout_percent" BETWEEN 0 AND 100),
  ADD CONSTRAINT "feature_flags_reason_check" CHECK (char_length("reason") BETWEEN 5 AND 500);
