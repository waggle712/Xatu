# WhatsApp login codes

Login (and the re-check before account deletion) can send the one-time code on WhatsApp first,
with Firebase SMS as the backup. It is behind the `whatsapp_otp` server flag and starts **off**.
While it is off, or whenever WhatsApp fails, the app uses SMS exactly as before, so nobody is
locked out.

## How it works

- `GET /auth/methods` → `{ "whatsapp": true }` only when the flag is on **and** a real sender is
  configured (in production, `WHATSAPP_PROVIDER=fake` always reports `false`).
- `POST /auth/otp/start` sends a 6-digit code on WhatsApp. It lives 5 minutes and allows 5 tries.
  Limits: 30 s between codes for one number, 3 per 10 minutes and 10 per 24 hours per number,
  20 starts per hour per IP. Any refusal with `otp_unavailable` (503) sends the app to SMS.
- `POST /auth/otp/verify` returns a single-use phone proof (10 minutes) that sign-in and the
  deletion re-check accept instead of a Firebase token.
- Codes and proofs are stored only as hashes in `otp_challenges`; rows are deleted 24 hours after
  they were made (daily job at 03:40 IST, queue `otp-jobs`).

## Settings (Secrets Manager or `apps/api/.env`, never in git)

| Name                       | What                                                                        |
| -------------------------- | --------------------------------------------------------------------------- |
| `WHATSAPP_PROVIDER`        | `fake` (default: sends nothing, logs the code outside production) or `meta` |
| `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp Manager → API setup → the sender number's id (digits)              |
| `WHATSAPP_ACCESS_TOKEN`    | A system-user token with `whatsapp_business_messaging`                      |
| `WHATSAPP_OTP_TEMPLATE`    | The approved template's name (below)                                        |
| `WHATSAPP_GRAPH_VERSION`   | Graph API version from the Meta dashboard, e.g. `v23.0` (no default)        |
| `WHATSAPP_OTP_DAILY_MAX`   | Most codes sent per IST day, everyone together (default 2000)               |
| `OTP_CODE_SECRET`          | At least 32 random characters (`openssl rand -base64 48`); production only  |

With `WHATSAPP_PROVIDER=meta` the API refuses to start unless all four `WHATSAPP_*` values are
set. In production it also refuses to start without `OTP_CODE_SECRET`. Rotating that secret only
voids codes sent in the last few minutes.

## The template

In WhatsApp Manager → Message templates, create one template with:

- **Category:** Authentication.
- **Code delivery:** Copy code (a "Copy code" button). Not one-tap or zero-tap autofill: those
  need app signature hashes and are not built.
- **Languages:** English (`en`) and Tamil (`ta`), under the same template name. The API sends
  `ta` unless the app asked for `en`.
- Optional security note and expiry line ("expires in 5 minutes") may be switched on.

Meta writes the message text for Authentication templates; the API fills the code into the body
and into the copy-code button. Put the template's name in `WHATSAPP_OTP_TEMPLATE`.

## Turning it on

1. Meta has approved the business, the sender number and the template in both languages.
2. Set the settings above on staging, deploy, and sign in on a test phone with WhatsApp: the code
   arrives on WhatsApp and the copy-code button fills the boxes.
3. Staff console → Flags → `whatsapp_otp` → turn on, with a reason (audited; admin only). It
   reaches every API process within 15 seconds; no deploy is needed.
4. Do the same on production. To stop WhatsApp codes at once, turn the flag off: the app goes
   back to SMS.

## Checking that the SMS fallback works

Do this on staging before turning the flag on in production, and after any change to login:

1. **Flag off:** `GET /auth/methods` returns `{"whatsapp": false}` and the app shows the plain
   "Send code" (SMS) button.
2. **WhatsApp down:** with the flag on, set `WHATSAPP_ACCESS_TOKEN` to a wrong value on staging
   and restart. Asking for a code returns `otp_unavailable`; the app sends an SMS by itself and
   says so. Put the real token back.
3. **Message lost:** with the flag on, ask for a code on a number without WhatsApp. After 30 s the
   verify screen offers "Send by SMS instead"; the SMS code signs in.
4. **Limits:** asking again within 30 s is refused with `otp_rate_limited`; SMS still works.

## When it goes wrong

- `WhatsApp daily cap of N codes reached` (logged once a day at error level): the cap
  `WHATSAPP_OTP_DAILY_MAX` stopped WhatsApp sends until midnight IST; everyone gets SMS meanwhile.
  Raise it if the volume is real, or look for abuse (per-IP limits are on the routes).
- Many `WhatsApp code not sent` warnings in the API logs (each with an HTTP status and Meta's
  error number, never the code): check Meta's status page and the token's expiry. People are
  already falling back to SMS; turn the flag off if it lasts.
- Some numbers are not on WhatsApp, so their messages are never delivered (Meta reports this
  only through webhooks, which are not used). The 30 s SMS offer covers them.
