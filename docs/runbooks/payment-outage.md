# Runbook: payment outage

Razorpay (or the banks / UPI behind it) is down or failing, so buyers can't pay.

## How you know

- Sentry: errors from `POST /orders/:id/pay` (`payments_unavailable`, Razorpay 5xx or timeouts).
- PostHog: `payment_started` keeps coming but `order_paid` drops to near zero.
- Buyers or makers report "payment failed" / "stuck on paying".
- https://status.razorpay.com shows an incident (check UPI and the specific method too).

## First five minutes

1. **Confirm it's not us:** `GET /health` is fine, other endpoints work, and the Razorpay status
   page or a test-mode payment from your phone fails the same way.
2. **Stop new checkouts:** console → Flags → `checkout` → off, reason "Razorpay outage, <link to
   status page>". Placing an order and starting a payment now return 503 with "This is paused for
   a short while"; browsing, chat and makers' work go on.
3. Tell makers in the pilot WhatsApp group that new orders are paused (existing orders are fine).

## While it's down

- **Do nothing to pending payments.** The payments poller asks Razorpay about every pending
  payment every minute and expired ones hourly for 72 hours. Anything captured during the outage
  is found and placed (or refunded if the stock is gone) once Razorpay answers again.
- Unpaid orders expire after 15 minutes as usual and release their stock.
- A buyer charged but showing "not paid": tell them it will settle by itself within the hour after
  Razorpay recovers, or be refunded automatically. Don't promise a time Razorpay hasn't given.

## After it's back

1. Make a test-mode (staging) or small real payment yourself and see the order placed.
2. Console → Flags → `checkout` → on, reason "Razorpay recovered at <time>".
3. Next morning: the nightly reconciliation report for that day. Every payment captured during
   the outage must be either on a placed order or refunded; anything in `reconciliation_issues`
   is worked by finance.
4. Check `payments` stuck in `pending` older than 72 hours (Razorpay no longer auto-captures):
   ```sql
   SELECT id, order_id, status, created_at FROM payments
   WHERE status = 'pending' AND created_at < now() - interval '72 hours';
   ```
   These are left for finance to confirm against the Razorpay dashboard; don't change them.
