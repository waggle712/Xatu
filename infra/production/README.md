# The live site

The same small setup as the [test server](../staging/README.md) (one server, a private database,
about USD 33 a month before tax), with its own names, secrets, database and files. It is for the
first release, **which takes no payments**. Before real money: the 13 pre-launch tests, the lawyer
and CA sign-off, and the setup in [docs/deploy.md](../../docs/deploy.md).

`STAGE=production` is the only difference between the two. On the live site:

- the database can't be deleted, not even together with the stack. Backups are meant to be kept 14
  days, but the AWS Free plan allows only 1: raise it as soon as the account is on the paid plan;
- makers are checked by staff (`VERIFICATION_PROVIDER=manual`); PAN and bank are not collected;
- the API refuses to start with the fake KYC checker, with live Razorpay keys, or with manual
  checks and payment keys together;
- `infra/production/release.sh` releases only commits that are on `main`, after typing `live`.

## Before creating anything

It costs money every month and needs the owner's yes. If the AWS account is on the Free plan,
its credit is used about twice as fast while both servers run.

Use a **separate Firebase project** for the live app. The test project has test numbers with a
known code, and they would sign in here too. The live project has one test number only, for the
store reviewers, and that number never gets a staff role.

## First time

1. Create the server and the alerts (`<email>` is the owner's):

   ```bash
   aws cloudformation deploy --profile varor-staging --region ap-south-1 --stack-name xatu-production \
     --template-file infra/staging/template.yml --capabilities CAPABILITY_IAM \
     --parameter-overrides Stage=production BackupDays=1 AlertEmail=<email>
   ```

   On the paid plan use `BackupDays=14`. Don't redeploy this file just to change it on a running
   site, because that can replace the server; use
   `aws rds modify-db-instance --db-instance-identifier xatu-production --backup-retention-period 14 --apply-immediately`.

2. Cloudflare DNS, all **DNS only** (grey cloud), `A` records to the `ServerIp` output:
   `varorapp.com`, `www`, `api`, `admin`.
3. A new R2 bucket for the live photos with its own address (not the test one): `xatu-production-media`
   at `img.varorapp.com`. The Cloudflare security rule that shows only public media must name that
   address too, or resized photos are blocked and private files are not.
4. `STAGE=production FIREBASE_PROJECT_ID=varor-live AWS_PROFILE=varor-staging API_DOMAIN=api.varorapp.com infra/staging/init-secrets.sh`
   (without `FIREBASE_PROJECT_ID` it fills in the test project)
5. The owner fills the empty values in AWS → Secrets Manager → `xatu/production/app`:

   | Setting                                                                   | Value                                           |
   | ------------------------------------------------------------------------- | ----------------------------------------------- |
   | `ADMIN_DOMAIN`, `WEB_DOMAIN`                                              | `admin.varorapp.com`, `varorapp.com`            |
   | `FIREBASE_PROJECT_ID`, `FIREBASE_SERVICE_ACCOUNT`, `ADMIN_FIREBASE_*`     | the live Firebase project                       |
   | `R2_*`, `MEDIA_PUBLIC_BASE_URL`                                           | the live bucket                                 |
   | `LEGAL_ENTITY_NAME`, `LEGAL_ENTITY_ADDRESS`                               | the person who runs the app; later the company  |
   | `GRIEVANCE_OFFICER_NAME`, `_EMAIL`, `_PHONE`, `_ADDRESS`, `SUPPORT_EMAIL` | shown to everyone on the website and in the app |
   | `ANDROID_CERT_SHA256`, `APPLE_TEAM_ID`, `APP_STORE_URL`, `PLAY_STORE_URL` | after the store accounts exist (app links)      |
   | `ANDROID_LATEST_BUILD`, `IOS_LATEST_BUILD`                                | newest build in the store: older apps say so    |
   | `RAZORPAY_*`                                                              | **leave empty**                                 |

6. `AWS_PROFILE=varor-staging infra/production/release.sh`
7. The alerts stack: the commands in the test server's README with `xatu-production`,
   `varor-production-alerts`, `Stage=production` and `DatabaseId=xatu-production`.
8. First staff member, as on the test server (`docker exec varor-production-api-1 …`), then the
   authenticator **straight away**.
9. Staff console → Features: turn on Shop chat, Reels and Approve new reels first. Leave Online orders and
   payment off.

## Check before the first real person

`/health`, `/`, `/support`, `/privacy`, `/terms`, `/account-deletion` answer over HTTPS; a real
phone number signs in by SMS; a photo uploads and shows; an order is refused
(`payments_unavailable`); a backup has been restored once into a throwaway database.

## Turning payments on later

1. Lawyer and CA sign off ([docs/launch-signoff.md](../../docs/launch-signoff.md)); the 13
   pre-launch tests pass; an outside developer has read the payments and ledger code.
2. Razorpay account activated in the name that runs the app; a KYC provider chosen and built in
   (`VERIFICATION_PROVIDER`), and the guard against live keys removed in `apps/api/src/config/env.ts`.
3. Keys in Secrets Manager; release the server.
4. Every maker adds PAN and bank account in the app and is checked again. Pause those who have
   not: their orders could not be paid out.
5. Send the stores an updated listing (it must mention buying) and wait for approval.
6. The Home film has told people that 20% off starts the day ordering opens. **Build that discount
   first** (who pays for it, how long, a cap) and turn on `home_animation` with it. The app has no
   discount today, so opening orders without it breaks the promise.
7. Staff console → Online orders and payment → on, for a few people first. The apps already on
   phones open the bag and checkout within a minute or so; no new app build is needed.

## Demo shops for testers

`demo-shops.mjs` adds five shops marked "(Demo)" with 20 products, so testers don't see an empty
Home. They are not verified, have no reviews and nobody can sign in to them. There is no food shop
among them: food needs a real FSSAI number. Pipe the script into the API container on the server:

```bash
docker exec -i varor-production-api-1 node --input-type=module - add < demo-shops.mjs
```

**Run it with `remove` instead of `add` before the public launch, and before ordering or payments
are turned on.** That hides the shops and their products; nothing is deleted.
