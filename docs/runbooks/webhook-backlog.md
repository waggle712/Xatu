# Runbook: webhook backlog

Razorpay webhooks are stored first (`payment_webhook_events`, raw body and signature), then
processed by the `razorpay-webhooks` queue in the worker. A backlog means rows are stored but not
processed.

## How you know

```sql
SELECT count(*) AS waiting, min(created_at) AS oldest
FROM payment_webhook_events
WHERE signature_valid AND processed_at IS NULL;
```

More than a handful older than 5 minutes is a backlog. Sentry shows `razorpay-webhooks` job
failures if processing itself fails.

## What still works

Payments are **not** stuck because of this alone: the payments poller (every minute) fetches
pending payments from Razorpay and verifies them, and it also processes any valid webhook left
unprocessed for over a minute (`processPending`). So a backlog usually means **the worker itself
is down or can't reach Redis or the database**.

## Steps

1. **Is the worker running?** ECS → the worker service (`RUN_WORKERS=true`): desired vs running
   tasks, and its logs. Restart it if it's crashed or stuck. The API container never processes
   webhooks.
2. **Redis reachable?** Worker logs show connection errors. Fix ElastiCache / security groups.
3. **Processing failing?** Look at the newest rows' `attempts` and Sentry. A code bug: roll the
   worker back to the previous image ([restore.md](restore.md), part A), then fix forward.
4. **Once the worker is healthy** it drains the backlog by itself (each minute the poller
   processes up to 200 old rows; the queue does the rest). Watch the count above fall.
5. Duplicate or out-of-order deliveries are harmless (unique on the provider event id among
   valid events; payments verify by comparing with what Razorpay says).

## Don't

- Don't replay webhooks from the Razorpay dashboard in bulk "to be safe": the stored copies are
  already there, and replays only add duplicate rows to skip.
- Don't set `processed_at` by hand. If a row really must be skipped (proved irrelevant, e.g. an
  event type we ignore), leave it: the processor marks it `ignored` itself.
- Invalid-signature rows (`signature_valid = false`) are never processed. A burst of them means
  someone is posting to the endpoint or the secret changed: check `RAZORPAY_WEBHOOK_SECRET`
  matches the dashboard.
