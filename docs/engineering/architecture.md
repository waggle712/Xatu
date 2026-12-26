# How Varor fits together

```
Phone app (Expo) ──┐
                   ├─ HTTPS ─▶ API (NestJS) ─▶ PostgreSQL + PostGIS   what is true
Staff console ─────┘              │        └─▶ Redis                  queues, limits, short memory
(Next.js)                         │
                                  ├─ outbox ─▶ Worker ─▶ push, payouts, video, clean-up
                                  ├─ Cloudflare R2        pictures and videos (sent there directly)
                                  ├─ Razorpay             payments; its signed messages come back here
                                  └─ Firebase             proves a phone number at sign-in
```

| Folder            | What                                                | Goes to                               |
| ----------------- | --------------------------------------------------- | ------------------------------------- |
| `apps/mobile`     | Buyers and makers, one app                          | Phones                                |
| `apps/admin`      | Staff console                                       | Browser, staff only                   |
| `apps/api`        | All rules live here: who may do what, money, orders | Server (API and worker are one image) |
| `packages/shared` | The shapes both sides agree on (zod)                | Used by all                           |
| `packages/ui`     | Colours, type and small parts                       | App                                   |
| `packages/config` | Name, lint and TypeScript settings                  | All                                   |
| `infra`           | Laptop database, test server, checks                | –                                     |

One repository on purpose: when a shape in `packages/shared` changes, the API, app and console are checked together.

## Things that surprise newcomers

- **The app and console never decide.** They may hide a button; the API refuses.
- **Money is a whole number of paise** (`bigint`). Never a decimal.
- **A payment is true only when Razorpay says so**, by a signed message or when we ask them.
- **The ledger only grows.** Mistakes get an opposite entry.
- **Things that must not be lost** (push, payout) are written to the outbox in the same transaction, then sent by the worker.
- **New features hide behind a flag** that staff can switch off without a release.
- **Database changes only add.** Going back to an older version must still work.
