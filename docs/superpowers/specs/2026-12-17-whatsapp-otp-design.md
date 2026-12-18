# WhatsApp login code — design

Date: 2026-12-17 · Status: approved by the owner ("WhatsApp first, SMS backup"; "Yes, build it")

## Why

Today, login and the account-deletion re-check send a one-time code by SMS through Firebase phone auth. Most buyers and makers in Tamil Nadu use WhatsApp all day. A code on WhatsApp gets through more reliably, costs about ₹0.115 a message (before GST; see Meta's rate card), and has a one-tap "Copy code" button. SMS stays as the backup, so nobody is locked out when WhatsApp is slow, the number isn't on WhatsApp, or Meta is down.

## Goals

- Send the login code on WhatsApp first, using a Meta Cloud API **authentication template** with a copy-code button.
- After 30 s, offer "Send by SMS instead", which falls back to the existing Firebase SMS. If WhatsApp can't be used at all, fall back to SMS automatically.
- Use the same path for the re-check before account deletion.
- Keep it off behind a feature flag (`whatsapp_otp`) until Meta approves the business, number and template. Staff turn it on in the console; no redeploy is needed.
- Sign-in still issues the same Varor tokens as today (same `AuthSession`).

## Non-goals

- The staff console login stays Firebase + TOTP.
- No zero-tap or one-tap autofill templates yet (they need app-signature hashes). Copy-code is enough for now.
- No Meta delivery webhooks. The 30 s fallback covers lost messages.
- No marketing or order messages on WhatsApp. That is the separate `whatsapp_opt_in` work.

## Anti-goals (it fails if…)

- A code is ever stored or logged in plain text in production, or a code can be guessed (≤5 tries, then the code is dead).
- Someone can use WhatsApp sends to spam a number or run up Meta charges (per-phone and per-IP limits).
- A person cannot log in because WhatsApp failed (SMS must always be one tap away).
- A WhatsApp sign-in can take over a different person's account.

## Approaches considered

1. **Server-issued code plus a single-use "phone proof" (chosen).** `POST /auth/otp/start` sends the code; `POST /auth/otp/verify` returns an opaque single-use `phoneProof`. `POST /auth/session` (and the deletion request) accept either `firebaseIdToken` or `phoneProof`. The code is checked in one place, and every flow that needs "proved this phone just now" reuses the proof.
2. Verify returns a session directly. Simpler for login, but deletion re-check would need a second verify path.
3. Mint a Firebase custom token after a WhatsApp check, so everything stays "Firebase". This ties the server to a Firebase service account, adds a round trip, and still needs our own code store. Rejected.

## Design

**API (identity module)**

- New table `otp_challenges`, kept 24 h then pruned daily. Fields:
  - `id`, `phone` (E.164), `channel` = `whatsapp`
  - `code_hash` = HMAC-SHA256(`OTP_CODE_SECRET`, id + code), `attempts`
  - `expires_at` (+5 min), `verified_at`
  - `proof_hash` (sha256), `proof_expires_at` (+10 min after verify), `used_at`
  - `ip_hash`, `created_at`
- `GET /auth/methods` → `{ whatsapp: boolean }`. It is true only when the flag is on and a real sender is configured.
- `POST /auth/otp/start {phone, language}`:
  - Phone must be an Indian mobile number (`+91` followed by 6–9 and 9 more digits).
  - Limits:
    - per phone: 3 per 10 min and 10 per 24 h;
    - per IP: 20 per hour;
    - a new code for the same phone no sooner than 30 s after the last one.
  - Returns `{challengeId, expiresInSeconds: 300, resendInSeconds: 30}`.
  - When the flag is off, the sender is fake in production, or Meta errors, it returns 503 `otp_unavailable` and the app goes to SMS.
- `POST /auth/otp/verify {challengeId, code}`:
  - Wrong code → `otp_wrong_code` with `attemptsLeft`.
  - The 5th wrong try kills the challenge → `otp_too_many_attempts`.
  - Expired → `otp_expired`.
  - Correct → `{phoneProof}`, valid 10 min and usable once.
- `POST /auth/session` accepts exactly one of `firebaseIdToken` or `phoneProof`.
  - The proof is consumed with a conditional update inside the session transaction.
  - The user is matched by phone. A new user gets `firebase_uid = NULL`, so `users.firebase_uid` becomes nullable.
  - A later Firebase SMS login links `firebase_uid` the same way as today.
- The account-deletion request accepts `phoneProof` too. The proof's phone must equal the account's phone, and a 10-minute proof meets the re-check age.
- **Sender:**
  - `WhatsAppOtpSender` interface with two implementations.
  - `MetaCloudOtpSender`: calls the Graph `/{phone_number_id}/messages` endpoint with the template's body and URL-button parameters set to the code, a 10 s timeout, and the language chosen from `en`/`ta`.
  - `FakeOtpSender`, for dev and tests: keeps the last code per phone for tests and logs it outside production.
  - Settings: `WHATSAPP_PROVIDER=fake|meta`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_OTP_TEMPLATE`, `WHATSAPP_GRAPH_VERSION`, `OTP_CODE_SECRET`. All the `meta` ones are required when `WHATSAPP_PROVIDER=meta`, and `OTP_CODE_SECRET` is required in production. Secrets live only in `.env` or Secrets Manager.

**Mobile**

- The phone screen asks `/auth/methods`.
  - If `whatsapp` is on: the primary button is "Send code on WhatsApp", with a "Get the code by SMS" link.
  - If it is off, or the call fails, the screen works as today.
- The verify screen says where the code went.
  - After 30 s it shows "Didn't get it? Send by SMS instead".
  - On `otp_unavailable` it switches to SMS by itself and shows a short note.
  - Pasting or autofilling 6 digits fills all the boxes. This fixes a bug found in the walkthrough, and the copy-code button depends on it.
- Delete-account uses the same send/verify helper.
- Copy is in English and Tamil and never names the app. The welcome line changes to "by WhatsApp or SMS".

**Console:** `whatsapp_otp` appears in the flags page with the other flags (audited, as today).

## Left to the builder

Exact file layout inside `identity/`, the prune job's mechanism (follow the existing repeatable-job pattern), and the analytics event names (`otp_sent`, `otp_sms_fallback`; channel on `buyer_signed_up`).
