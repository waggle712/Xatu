-- Two empty columns: the refund sent in place of a failed one, and how a mismatch was solved.
-- The version before this one ignores both.
ALTER TABLE "refund_requests" ADD COLUMN "replaced_by_id" UUID;
CREATE UNIQUE INDEX "refund_requests_replaced_by_id_key" ON "refund_requests"("replaced_by_id");
ALTER TABLE "refund_requests" ADD CONSTRAINT "refund_requests_replaced_by_id_fkey"
  FOREIGN KEY ("replaced_by_id") REFERENCES "refund_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "reconciliation_issues" ADD COLUMN "resolution" TEXT;
