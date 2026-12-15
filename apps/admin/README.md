# Staff console (admin)

Next.js staff console for prompt 20: users, sellers (suspension, payout holds), KYC queue,
product moderation, orders and refunds, disputes, reports, grievances, settlements,
reconciliation, commission (second-admin approval) and the audit log. English only (owner
decision, 13 Dec 2026).

## Sign-in

1. Phone sign-in (Firebase) → the console's server exchanges it for an app session.
2. First time: set up an authenticator app (QR drawn in the page, key shown for typing).
3. The 6-digit code → an admin session in an httpOnly, SameSite=Strict cookie. The app
   session is ended. Sessions end after 30 minutes idle or 12 hours.

The browser never sees a token. Every call goes through `/api/admin/*`, which only reaches
`/admin` staff routes, adds the session and refuses changes from other sites. The API checks
roles on every request (`ADMIN_ROUTE_ROLES` in `@xatu/shared`); menus only hide what a role
can't use.

## Run on a laptop

```bash
cp apps/admin/.env.example apps/admin/.env.local
pnpm --filter admin dev   # http://localhost:3100
```

With `NEXT_PUBLIC_ADMIN_DEV_SIGNIN=true` (and the API's `AUTH_DEV_BYPASS=true`) any test phone
signs in with code 123456; it must be a staff member (`node dist/src/cli/staff.js grant ...`).
A number that already belongs to a real Firebase user can't use this shortcut.
