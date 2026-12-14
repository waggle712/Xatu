# Runbook: restore the database to a point in time, and roll the API back

Two separate tools for two different problems:

- **Bad image** (the new release misbehaves, the data is fine): roll the API back to the previous image. Minutes, no data loss.
- **Bad data** (a bad migration, a script that damaged rows): restore the database to just before the damage, as a **new** instance, check it, then switch the API to it. Everything written after the restore point is lost from the live copy, so decide this with the owner.

Never edit or delete ledger rows by hand in either case. Money mistakes are fixed with reversing entries.

## Timings

Measured by pre-launch test 13 (`tests/prelaunch/scenarios/13-restore-and-rollback.test.ts`), which writes this table. **RDS times are still to be measured on staging** (launch blocker, see below).

<!-- prelaunch-timings:start -->

Last measured 14 Dec 2026, 10:39 am IST on the **local pre-launch stack** (Docker on a laptop, commit `2b1abf3`), not on RDS.

| Step                                                                            | Time  | Notes                                                                                                                     |
| ------------------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------- |
| Point-in-time restore (base backup + WAL replay to the target, open for writes) | 2.9 s | target 2026-12-14 05:09:34.493003+00                                                                                      |
| Check the restored copy (marker orders, ledger balanced)                        | 0.3 s | first order present, second absent                                                                                        |
| API rollback: previous release up and healthy on the current schema             | 2.4 s | previous release origin/feat/admin-console (2076e7a); building that image took 3.6 s (in production it is already in ECR) |

<!-- prelaunch-timings:end -->

| On staging (RDS)                                         | Time               | Measured on |
| -------------------------------------------------------- | ------------------ | ----------- |
| `restore-db-instance-to-point-in-time` until `available` | _not measured yet_ | –           |
| Checks on the restored instance                          | _not measured yet_ | –           |
| Switch `DATABASE_URL`, API and worker healthy            | _not measured yet_ | –           |
| API rollback to the previous image, healthy              | _not measured yet_ | –           |

Fill in the staging rows the first time this runbook is rehearsed there. That rehearsal is pre-launch test 13 on staging, and real money waits for it.

## A. Roll the API back (bad image)

1. Find the previous image tag (the one before the current deploy) in ECR, or in the last deploy notes.
2. Point the API service, then the worker service, at it:
   ```bash
   aws ecs update-express-gateway-service --region ap-south-1 --cluster xatu-staging \
     --service-name xatu-staging-api --primary-container '{ ...as in deploy.md, with "image": "'$REPO:$PREVIOUS_TAG'" ... }'
   ```
   Repeat for the worker service with the same tag.
3. Wait until the service is stable and `/health` returns 200. ECS only moves traffic after `/health` passes.
4. Check sign-in, the home feed and `/admin/me` in the staff console. Check CloudWatch logs and Sentry for errors.
5. Do **not** run any down-migration. Migrations are expand-only (see deploy.md, "Migrations must be backwards compatible"), so the previous image works on the current schema. Test 13 proves this on every pre-launch run by starting the previous release against the current database.

## B. Restore the database to a point in time (bad data)

1. **Stop the damage.** Pause whatever is writing bad data. If needed, scale the worker service to 0 so jobs stop:
   ```bash
   aws ecs update-service --region ap-south-1 --cluster xatu-staging --service xatu-staging-worker --desired-count 0
   ```
2. **Pick the restore time** (UTC), just before the damage. Use CloudWatch logs, Sentry or `admin_audit_logs.created_at` to find it. Write it down.
3. **Restore to a new instance.** RDS never restores over the existing one:
   ```bash
   aws rds restore-db-instance-to-point-in-time --region ap-south-1 \
     --source-db-instance-identifier xatu-staging-db \
     --target-db-instance-identifier xatu-staging-db-restore-$(date +%Y%m%d%H%M) \
     --restore-time 2026-12-14T04:30:00Z \
     --db-subnet-group-name <same as the source> \
     --vpc-security-group-ids <xatu-staging-db security group> \
     --no-publicly-accessible
   aws rds wait db-instance-available --region ap-south-1 \
     --db-instance-identifier xatu-staging-db-restore-...
   ```
   Note the time from start to `available`.
4. **Check the restored copy** from a one-off ECS task or a bastion inside the VPC (never open it to the internet):
   - the last good rows are there and the damaged ones are not;
   - the ledger balances:
     ```sql
     SELECT transaction_id FROM ledger_entries GROUP BY transaction_id
     HAVING SUM(CASE WHEN direction = 'debit' THEN amount_paise ELSE 0 END)
         <> SUM(CASE WHEN direction = 'credit' THEN amount_paise ELSE 0 END);  -- expect no rows
     ```
   - `SELECT count(*) FROM payments WHERE created_at > '<restore time>'` is 0. Payments Razorpay took after that time are **not** in the restored copy. List them from the old instance or the Razorpay dashboard before switching; they need to be re-verified (the payments poller does this for pending ones) or refunded.
5. **Switch the API to it.** Update the `xatu/staging/DATABASE_URL` secret (and `MIGRATION_DATABASE_URL`) to the restored endpoint. Re-check that the app role (`xatu_api`) still has only its grants. Force a new deployment of the API and the worker so they pick up the secret, then scale the worker back up.
6. **Check** `/health`, sign-in, an order page and the staff console. Watch Sentry for 15 minutes.
7. **Keep the old instance** (stopped, or with deletion protection) until the owner agrees the restore is good. Snapshot it before deleting it.
8. Write a short incident note: restore time, data lost between the restore point and the switch, payments re-checked or refunded.

## How test 13 rehearses this locally

The local pre-launch stack runs Postgres with WAL archiving (`archive_mode=on`), takes a base backup after the migrations, and then:

1. places one paid order, notes the time, places a second paid order;
2. restores a new Postgres container from the base backup plus the WAL archive up to that time (`recovery_target_time`), and checks the first order is there, the second is not, and the ledger balances;
3. builds the previous release (`PRELAUNCH_ROLLBACK_REF`) and starts it against the current database, then signs in and reads through it.

It is a rehearsal of the steps, not a measure of RDS speed: RDS restore times depend on database size and are usually several minutes or more.
