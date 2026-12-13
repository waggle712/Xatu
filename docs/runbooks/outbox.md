# Outbox runbook

Events (`outbox_events`) are written in the same transaction as the change and delivered by
`OutboxRelay` in the worker. A failing handler is retried with backoff: 5 s, doubling, at most
1 hour between tries. Sentry gets an alert at the 5th failure. After 15 failures the event is
**parked**: `dead_at` is set and it is not retried again.

## See what is stuck

```sql
SELECT id, topic, attempts, last_error, next_attempt_at, dead_at
FROM outbox_events
WHERE published_at IS NULL
ORDER BY created_at;
```

## Retry parked events

Fix the cause first (the `last_error` column says what failed), then:

```sql
UPDATE outbox_events
SET dead_at = NULL, attempts = 0, next_attempt_at = now(), last_error = NULL
WHERE id = '<event id>';
```

The relay picks it up within a few seconds. Handlers must be idempotent, so a retry of an
event that partly ran is safe.

## Give up on an event

Only when the work is done another way (for example a refund made by hand). Record why in the
staff audit log first, then mark it published:

```sql
UPDATE outbox_events SET published_at = now() WHERE id = '<event id>';
```
