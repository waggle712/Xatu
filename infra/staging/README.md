# The small staging server

One small AWS server (Mumbai) running the production image, plus a private RDS database. About
USD 33 a month before tax. The owner chose this on 22 Dec 2026 for team testing.

It is **not** the launch setup in [docs/deploy.md](../../docs/deploy.md) (ECS, load balancer,
ElastiCache). All 13 pre-launch tests must pass again on that setup before any real money.

| File                  | What it does                                                                        |
| --------------------- | ----------------------------------------------------------------------------------- |
| `template.yml`        | CloudFormation: network, server, database, image store, secret, budget alert        |
| `init-secrets.sh`     | Fills `xatu/staging/app` with random secrets once; never replaces an existing value |
| `release.sh`          | Builds the current commit, pushes the image, deploys it                             |
| `compose.yml`         | API, worker, staff console, Redis and the HTTPS proxy                               |
| `server/deploy.sh`    | On the server: migrates, starts the new version, goes back if it is not healthy     |
| `server/fetch-env.sh` | On the server: reads the secrets into memory-only files                             |
| `server/watch.sh`     | On the server, every 5 minutes: emails the owner when something is wrong            |
| `alerts.yml`          | CloudFormation, on its own: that email address and two alarms                       |

## First time

1. Create everything (the budget alert is part of it):
   ```bash
   aws cloudformation deploy --profile varor-staging --region ap-south-1 --stack-name xatu-staging \
     --template-file infra/staging/template.yml --capabilities CAPABILITY_IAM \
     --parameter-overrides AlertEmail=<your email>
   ```
2. In Cloudflare, add an `A` record for the API domain pointing at the `ServerIp` output, **DNS only**
   (grey cloud). The server gets its own certificate, and rate limits need the real client address.
3. `AWS_PROFILE=varor-staging API_DOMAIN=<api domain> infra/staging/init-secrets.sh`
4. The owner fills in the empty values (R2, the Firebase service account key, Razorpay **test** keys) in AWS console → Secrets
   Manager → `xatu/staging/app`. Never paste them in chat or a file.
5. `AWS_PROFILE=varor-staging infra/staging/release.sh`

## Staff console

It runs at `ADMIN_DOMAIN` (same kind of DNS record as the API). Add `ADMIN_DOMAIN`,
`ADMIN_FIREBASE_API_KEY` and `ADMIN_FIREBASE_APP_ID` to `xatu/staging/app`, and the domain to
Firebase → Authentication → Settings → Authorised domains.

The first staff member signs in once in the app, then on the server:
`docker exec varor-staging-api-1 node dist/src/cli/staff.js grant --phone +91… --role super_admin --reason "First staff member"`.
**They must open the console and set up their authenticator straight away**: until then, the phone
code alone is enough to claim the account. Don't use a test number the team shares.

## Emails when something is wrong

`server/watch.sh` looks at Redis (75% full), the disk (80%), the API, the console and the worker.
AWS itself watches whether the server is there and the database's disk. Once, or after changing
`alerts.yml`:

```bash
stack() { aws cloudformation describe-stacks --profile varor-staging --region ap-south-1 --stack-name xatu-staging --query "$1" --output text; }
aws cloudformation deploy --profile varor-staging --region ap-south-1 --stack-name varor-staging-alerts \
  --template-file infra/staging/alerts.yml --capabilities CAPABILITY_IAM --parameter-overrides \
  AlertEmail="$(stack "Stacks[0].Parameters[?ParameterKey=='AlertEmail'].ParameterValue")" \
  ServerId="$(stack "Stacks[0].Outputs[?OutputKey=='ServerId'].OutputValue")" \
  ServerRoleName="$(aws cloudformation describe-stack-resource --profile varor-staging --region ap-south-1 --stack-name xatu-staging --logical-resource-id ServerRole --query StackResourceDetail.PhysicalResourceId --output text)"
```

Then the owner presses **Confirm subscription** in the email from AWS; nothing arrives before that.
What it last found: `journalctl -u varor-watch -n 5` on the server. Email and two alarms are inside
AWS's always-free amounts.

Don't redeploy `template.yml` for a small change: it picks up the newest server image, which
**replaces the server** (and Redis with it).

## Every release

Push the commit, then run step 5 again. After changing a secret, run step 5 again too.

## Good to know

- No SSH. Open a shell with `aws ssm start-session --target <ServerId>`.
- `AUTH_DEV_BYPASS` is never set here: sign in with Firebase test numbers.
- `ALLOW_FAKE_KYC` is on because no KYC provider is chosen. Never copy it to the real site.
- The database password is made and rotated by AWS (every 7 days). Only migrations use it, and each
  release reads the current one.
- The server is on one machine: a restart is a short outage, and Redis lives on its disk.

## Stop paying

Delete `varor-staging-alerts` first, then the main stack: `aws cloudformation delete-stack --stack-name xatu-staging`. This removes the
server and the images; the database is kept as a final snapshot, which costs a little until you
delete it in RDS → Snapshots.
