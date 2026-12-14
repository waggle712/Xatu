# Pre-launch tests (prompt 22)

The 13 checks that must pass before any real money moves. Each one is a scenario file in `scenarios/`, driven over HTTP the way the app and the staff console use the API, against a running stack. The last run's results are in [REPORT.md](REPORT.md).

| #   | Test                                        | File                                                        |
| --- | ------------------------------------------- | ----------------------------------------------------------- |
| 1   | Last unit bought concurrently               | `scenarios/01-last-unit.test.ts`                            |
| 2   | App closed after payment                    | `scenarios/02-app-closed-after-payment.test.ts`             |
| 3   | Duplicate webhooks                          | `scenarios/03-duplicate-webhooks.test.ts`                   |
| 4   | Delayed or missing webhook                  | `scenarios/04-delayed-or-missing-webhook.test.ts`           |
| 5   | Seller cancels                              | `scenarios/05-seller-cancels.test.ts`                       |
| 6   | Full and partial refund                     | `scenarios/06-full-and-partial-refund.test.ts`              |
| 7   | Seller suspended with open orders           | `scenarios/07-seller-suspended-with-open-orders.test.ts`    |
| 8   | Seller edits another seller's product (403) | `scenarios/08-seller-edits-another-sellers-product.test.ts` |
| 9   | Admin KYC change is MFA-gated and audited   | `scenarios/09-admin-kyc-mfa-and-audit.test.ts`              |
| 10  | Account deletion                            | `scenarios/10-account-deletion.test.ts`                     |
| 11  | Media worker crash                          | `scenarios/11-media-worker-crash.test.ts`                   |
| 12  | Notification provider down                  | `scenarios/12-notification-provider-down.test.ts`           |
| 13  | DB point-in-time restore + API rollback     | `scenarios/13-restore-and-rollback.test.ts`                 |

The API's own e2e tests (`apps/api/test`) cover the same areas in more detail, in-process. These tests check the deployed shape: the real Docker image, the API and the worker as separate containers, real HTTP to Razorpay and Expo (fakes), signed webhooks, a killed worker, a WAL-archived database.

## Run it (local stack)

Needs Docker and about 15 minutes (test 4 waits for the 2-minute webhook grace; 11 and 12 wait for retries).

```bash
pnpm --filter @xatu/prelaunch prelaunch
```

This builds the API image from the working tree, starts `stack/compose.yml` (project `xatu-prelaunch`, ports 3300, 4599, 5445, 6391, separate from the laptop dev stack), runs the 13 scenarios one after another, writes `REPORT.md` and the timings in `docs/runbooks/restore.md`, and removes the stack.

Options:

- `PRELAUNCH_SKIP_BUILD=1` reuses the images from the last build.
- `PRELAUNCH_KEEP=1` leaves the stack running afterwards (`docker compose -p xatu-prelaunch down -v` removes it).
- `PRELAUNCH_ROLLBACK_REF=<git ref>` is the release test 13 rolls back to. Set it to what production runs; the default is the release before the privacy migration.
- Run one scenario: `pnpm --filter @xatu/prelaunch prelaunch 07`.

Every secret the stack uses is generated per run into a temp file; none is in the repo.

### How the local stack differs from staging

- `NODE_ENV=development`, so the development sign-in (`AUTH_DEV_BYPASS`) and local photo storage work without Firebase or R2. Staging runs the same image with `NODE_ENV=production`.
- Razorpay and Expo push are fakes (`stack/fakes.mjs`) reached over HTTP. They send webhooks signed with the run's webhook secret.
- Staff are made with the staff CLI inside the API container, then sign in to the console with an authenticator code, as on staging.

## Running on staging (not wired yet: launch blocker)

The owner's decision (14 Dec 2026): run locally now, and on staging once it exists. No real money until all 13 pass **on staging**. A staging run needs:

1. **Sign-in without the dev bypass.** Staging refuses `AUTH_DEV_BYPASS`, so `lib/people.ts` needs a Firebase sign-in for the staging Firebase project. Use Firebase test phone numbers, or custom tokens made with a staging service account. Keep the credentials in the runner's environment, never in the repo.
2. **Payments.** Either point staging's `RAZORPAY_API_URL` at a deployed copy of `stack/fakes.mjs` for the run, or run tests 2 to 7 by hand through the Razorpay test-mode checkout. The automated suite can't pay through the real checkout.
3. **Staff accounts.** One per role (support, ops, finance, admin, super_admin), made with the staff CLI on staging. Their phone numbers and authenticator secrets go in the runner's environment.
4. **Read access to the database**, from inside the VPC, for the checks the API can't show (ledger balance, stored webhooks).
5. **Infrastructure steps instead of `docker compose`.** For test 11, stop the worker ECS task. For test 13, follow `docs/runbooks/restore.md` on RDS and fill in its staging timings.
6. The per-IP rate limits apply on staging: allowlist the runner, or run with fewer new users per minute.
