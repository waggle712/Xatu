# Runbooks (prompt 30)

What to do when something goes wrong in production. Each one starts with how you know, then the
first five minutes, then the cleanup. Rules that hold in every runbook:

- **Never edit or delete ledger, payment or webhook rows by hand.** Money mistakes are fixed with
  reversing entries through the finance tools.
- **Never mark an order paid by hand.** Payments are verified only by a signed webhook or a server
  fetch from Razorpay.
- **Every console action needs a reason**; it lands in the staff audit log. Write what you saw,
  not just "incident".
- Kill switches (console → Flags; ops, admin and super admin may flip them, audited) stop a thing
  at once without a deploy: `checkout`, `seller_signups`, `push_campaigns`.

| Situation                                  | Runbook                                      |
| ------------------------------------------ | -------------------------------------------- |
| Razorpay down or payments failing          | [payment-outage.md](payment-outage.md)       |
| Webhooks piling up unprocessed             | [webhook-backlog.md](webhook-backlog.md)     |
| A maker must be stopped (fraud, safety)    | [seller-suspension.md](seller-suspension.md) |
| Personal data exposed or suspected exposed | [data-breach.md](data-breach.md)             |
| Bad deploy, or data damaged                | [restore.md](restore.md)                     |
| Outbox events stuck or parked              | [outbox.md](outbox.md)                       |
| WhatsApp login codes (setup, fallback)     | [whatsapp-otp.md](whatsapp-otp.md)           |
| Releasing the app (builds, OTA rollout)    | [../release.md](../release.md)               |
