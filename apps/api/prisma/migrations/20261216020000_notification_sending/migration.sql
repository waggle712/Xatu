-- A delivery being sent is marked 'sending' so a second runner can't send it again.
ALTER TABLE "notification_deliveries" DROP CONSTRAINT "notification_deliveries_status_check";
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_status_check" CHECK ("status" IN ('pending', 'sending', 'sent', 'failed', 'skipped'));
