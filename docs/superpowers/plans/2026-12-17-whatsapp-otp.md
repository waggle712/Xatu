# WhatsApp Login Code Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send the login (and deletion re-check) code on WhatsApp first, with Firebase SMS as a one-tap backup, behind the `whatsapp_otp` flag.

**Architecture:** The identity module gets a code service. `start` sends a hashed 6-digit code through a WhatsApp sender (Meta Cloud API, or a fake one). `verify` returns a single-use `phoneProof`. `POST /auth/session` and the deletion request accept either a Firebase ID token or a `phoneProof`. The app asks `/auth/methods` and offers SMS after 30 s.

**Tech Stack:** NestJS 11, Prisma 7 / Postgres 16, zod in `@xatu/shared`, Expo / React Native with TanStack Query and i18next, Jest, Vitest e2e with Testcontainers.

**Spec:** `docs/superpowers/specs/2026-12-17-whatsapp-otp-design.md`

## Global Constraints

- The code is 6 digits from `crypto.randomInt(0, 1_000_000)`, zero-padded. It is stored only as HMAC-SHA256(`OTP_CODE_SECRET`, `${challengeId}:${code}`) and compared with `timingSafeEqual`. It is never logged in production.
- Code life is 300 s. After 5 wrong attempts the challenge is dead. The proof lives 600 s and works once.
- Send limits:
  - per phone: 3 per 10 min and 10 per 24 h;
  - resend gap: 30 s;
  - per IP: `@RateLimit` 20 per hour on start and 30 per 10 min on verify;
  - `GET /auth/methods`: 60 per minute.
- Phone: `^\+91[6-9]\d{9}$`.
- Error codes (register each in `errors.ts` with en and ta messages):

  | Code                    | Status | Details             |
  | ----------------------- | ------ | ------------------- |
  | `otp_unavailable`       | 503    |                     |
  | `otp_rate_limited`      | 429    | `retryAfterSeconds` |
  | `otp_wrong_code`        | 400    | `attemptsLeft`      |
  | `otp_expired`           | 410    |                     |
  | `otp_too_many_attempts` | 429    |                     |
  | `invalid_phone_proof`   | 401    |                     |

- Env:
  - `WHATSAPP_PROVIDER` is `fake` or `meta` (default `fake`).
  - `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_OTP_TEMPLATE` and `WHATSAPP_GRAPH_VERSION` (pattern `^v\d+\.\d+$`) are required when the provider is `meta`.
  - `OTP_CODE_SECRET` (min 32 chars) is required when `NODE_ENV=production`; dev and test have a fixed fallback.
  - With `fake` in production, start always returns `otp_unavailable` and methods returns `whatsapp: false`.
- Repo rules:
  - The repo is public: secrets go only in `.env` (git-ignored) or Secrets Manager; `.env.example` gets empty placeholders.
  - Translation strings never contain the app name.
  - Tests come first: auth is a tests-first area.
  - Every commit message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Staff console login is unchanged (Firebase + TOTP).

## Review Focus

1. **A real person whose WhatsApp never delivers** (number not on WhatsApp, Meta outage). They must reach SMS in at most one tap after 30 s, or automatically on `otp_unavailable`. Tests: T3 verify-screen fallback, T1 Meta-error → 503.
2. **A proof replayed or raced.** Two concurrent `POST /auth/session` with one proof: exactly one succeeds. Test: T2 e2e.
3. **Account takeover.** A proof for phone A used to re-check deletion on account B → `reauth_wrong_number`. A WhatsApp login for a phone that belongs to an existing Firebase user signs in to that same account and creates no duplicate. Tests: T2 e2e.
4. **Code guessing and spam.** The 6th try on a challenge fails even with the right code. The 4th start for one phone within 10 min → 429 with `retryAfterSeconds`. Tests: T1 e2e.
5. **Pasting or autofilling 6 digits at once** (copy-code button, iOS SMS autofill). All six boxes fill and verify starts. Test: T3 component test.

---

### Task 1: Code challenges, sender and endpoints (API)

**Files:**

- Create:
  - `apps/api/src/modules/identity/otp/otp.service.ts`
  - `apps/api/src/modules/identity/otp/whatsapp-sender.ts`
  - `apps/api/src/modules/identity/otp/otp.controller.ts`
  - `apps/api/prisma/migrations/<ts>_otp_challenges/migration.sql`
  - `apps/api/test/otp.e2e-spec.ts`
  - `apps/api/src/modules/identity/otp/whatsapp-sender.spec.ts`
  - `docs/runbooks/whatsapp-otp.md`
- Modify:
  - `apps/api/prisma/schema.prisma`
  - `apps/api/src/config/env.ts`
  - `apps/api/.env.example`
  - `apps/api/src/common/errors.ts`
  - `packages/shared/src/auth.ts`
  - `packages/shared/src/flags.ts` (add `'whatsapp_otp'` to `FLAG_KEYS`)
  - the identity module file
  - `apps/api/src/modules/privacy/data-map.ts` (OtpChallenge: phone, kept 24 h, pruned daily)
  - `apps/api/test/support/*`: add a fake-sender handle so tests can read the last code

**Interfaces:**

- Produces, in `@xatu/shared`:
  - `otpStartRequestSchema {phone, language?: 'ta'|'en'}`
  - `OtpStartResponse {challengeId, expiresInSeconds, resendInSeconds}`
  - `otpVerifyRequestSchema {challengeId: uuid, code: /^\d{6}$/}`
  - `OtpVerifyResponse {phoneProof: string}`
  - `AuthMethods {whatsapp: boolean}`
- Produces, in the API:
  - `abstract class WhatsAppOtpSender { send(phoneE164: string, code: string, language: 'ta'|'en'): Promise<void>; readonly real: boolean }`, with `MetaCloudOtpSender` and `FakeOtpSender` (`lastCode(phone): string | undefined`).
  - `OtpService.consumeProofTx(tx, proof): Promise<{ phone: string; verifiedAt: Date }>`. It throws `invalid_phone_proof`. It is consumed with `UPDATE … SET used_at = now() WHERE proof_hash = $1 AND used_at IS NULL AND proof_expires_at > now() RETURNING phone, verified_at`.
  - `OtpService.pruneExpired(): Promise<number>`, which deletes rows older than 24 h. It is scheduled daily with the existing repeatable-job pattern.
- Routes:
  - `GET /auth/methods`
  - `POST /auth/otp/start` (200)
  - `POST /auth/otp/verify` (200)

- [ ] **Step 1: Write failing e2e tests** in `test/otp.e2e-spec.ts`. With the flag on and the fake sender:
  - `start` → 200 with `{challengeId, expiresInSeconds: 300, resendInSeconds: 30}`; the fake has a 6-digit code.
  - The DB row has no plain code (`code_hash` ≠ code).
  - `verify` with a wrong code → 400 `otp_wrong_code` `attemptsLeft: 4`.
  - After 5 wrong codes, the right code → 429 `otp_too_many_attempts`.
  - The right code → `{phoneProof}` (≥ 40 chars).
  - Verify after the clock passes 300 s → 410 `otp_expired` (move `created_at`/`expires_at` back in SQL).
  - A second start within 30 s → 429 `otp_rate_limited` with `retryAfterSeconds` ≤ 30.
  - The 4th start in 10 min for one phone (rows moved past 30 s) → 429.
  - Start with `+15551234567` → 400.
  - Flag off: `GET /auth/methods` → `{whatsapp: false}`, and start → 503 `otp_unavailable`.
  - Sender throws → 503 `otp_unavailable`, and the challenge cannot be verified.
  - `pruneExpired` removes a 25-hour-old row and keeps a fresh one.
- [ ] **Step 2: Write a failing unit test** in `whatsapp-sender.spec.ts`. `MetaCloudOtpSender` with a mocked `fetch` sends POST `https://graph.facebook.com/${version}/${phoneNumberId}/messages` with `Authorization: Bearer …` and this body:

  ```json
  {"messaging_product":"whatsapp","to":"919876543210","type":"template","template":{"name":TEMPLATE,"language":{"code":"ta"},"components":[{"type":"body","parameters":[{"type":"text","text":"123456"}]},{"type":"button","sub_type":"url","index":"0","parameters":[{"type":"text","text":"123456"}]}]}}
  ```

  A non-2xx response or a timeout (10 s via `AbortSignal.timeout`) throws `WhatsAppSendError`. The error message never contains the code or the token.

- [ ] **Step 3: Run both and see them fail.**
  - `cd apps/api && pnpm vitest run --config ./vitest.config.e2e.ts test/otp.e2e-spec.ts`
  - `pnpm vitest run src/modules/identity/otp`
- [ ] **Step 4: Implement** the schema and migration, env validation, sender, service, controller and error codes; register the module; write the shared schemas; add the flag key.
  - The per-phone limit counts `otp_challenges` rows for that phone under a `pg_advisory_xact_lock(hashtext(phone))`, so concurrent starts cannot pass the limit.
  - `ip_hash` is sha256 of the IP with `OTP_CODE_SECRET`.
  - Insert the challenge before sending. If the send fails, set `expires_at = now()`.
- [ ] **Step 5: Write `docs/runbooks/whatsapp-otp.md`.** It covers:
  - the env names;
  - the template: Authentication category, copy-code button, en and ta;
  - how to turn on `whatsapp_otp` in the console;
  - how to check that the SMS fallback works.

  It contains no secret values.

- [ ] **Step 6: Run the tests until they pass**, then `pnpm --filter api lint typecheck` and `pnpm format:check`.
- [ ] **Step 7: Commit** with `feat(api): WhatsApp login codes behind whatsapp_otp flag`.

### Task 2: Sign in and re-check deletion with a phone proof (API)

**Files:**

- Modify:
  - `packages/shared/src/auth.ts` (`createSessionRequestSchema`)
  - the deletion-request schema in `packages/shared/src/privacy.ts`
  - `apps/api/prisma/schema.prisma` (`firebaseUid String? @unique`) with a migration
  - `apps/api/src/modules/identity/identity.service.ts`
  - `apps/api/src/modules/privacy/privacy.service.ts`
  - every `firebaseUid` reader that assumes non-null (the privacy wipe outbox payload, and the dev-bypass regex check in `findOrCreateTx`)
- Test:
  - `apps/api/test/auth.e2e-spec.ts`
  - `apps/api/test/privacy.e2e-spec.ts`
  - `packages/shared/src/auth.test.ts`

**Interfaces:**

- Consumes `OtpService.consumeProofTx` from Task 1.
- Produces:
  - `createSessionRequestSchema`: `firebaseIdToken?` and `phoneProof?` (string, 20–200), refined to exactly one.
  - The deletion request body: `firebaseIdToken?` or `phoneProof?`, exactly one.
  - `buyer_signed_up` analytics gains `method: 'whatsapp' | 'sms'`.

- [ ] **Step 1: Write failing tests.**
  - Shared: both fields given → parse fails; neither given → fails.
  - e2e:
    - A proof for a new phone → 200 `AuthSession`, `isNewUser: true`, and the user's `firebase_uid` IS NULL.
    - The same proof again → 401 `invalid_phone_proof`.
    - Two parallel sessions with one fresh proof → exactly one 200.
    - A proof for the phone of an existing Firebase-linked user → that same user id, and the user count is unchanged.
    - A user created by WhatsApp, then a Firebase login for the same phone → the same user, now with a `firebase_uid`.
    - A proof older than 600 s → 401.
    - Deletion request with a proof for the account's phone → scheduled; with a proof for another phone → 403 `reauth_wrong_number`.
    - The wipe of a WhatsApp-only user (null `firebase_uid`) completes, and no Firebase delete is attempted.
- [ ] **Step 2: Run the tests and see them fail.**
- [ ] **Step 3: Implement.**
  - `createSession` branches on the credential kind. The proof path calls `consumeProofTx` inside the same `$transaction` as find-or-create, so a failed sign-in (`assertCanSignIn`) throws after consuming. That is acceptable: the person asks for a new code.
  - Match by phone; create with `firebaseUid: null`.
  - The `AUTH_DEV_BYPASS` takeover guard applies only to the Firebase path, and must handle a null `firebaseUid`.
- [ ] **Step 4: Run the tests until they pass**, including the full `auth`, `privacy` and `admin-auth` e2e files; then lint, typecheck and format.
- [ ] **Step 5: Commit** with `feat(api): sign in and confirm deletion with a WhatsApp phone proof`.

### Task 3: WhatsApp-first login in the app

**Files:**

- Modify:
  - `apps/mobile/src/features/auth/phone-auth.ts`
  - `apps/mobile/src/features/auth/api.ts`
  - `apps/mobile/src/features/auth/errors.ts`
  - `apps/mobile/src/features/auth/pending.ts`
  - `apps/mobile/app/(auth)/phone.tsx`
  - `apps/mobile/app/(auth)/verify.tsx`
  - `apps/mobile/app/(auth)/welcome.tsx` (copy only)
  - `apps/mobile/app/delete-account.tsx`
  - `apps/mobile/src/i18n/locales/{en,ta}.json` (or wherever the locales live)
- Test:
  - `apps/mobile/src/features/auth/phone-auth.test.ts`
  - `apps/mobile/app/(auth)/__tests__/verify.test.tsx` (or the repo's screen-test location)

**Interfaces:**

- Consumes the Task 1 routes and the Task 2 `createSession` body.
- Produces:
  - `type PhoneCredential = { firebaseIdToken: string } | { phoneProof: string }`
  - `sendVerificationCode(phoneE164, channel: 'whatsapp' | 'sms', language): Promise<PendingVerification>`, where `PendingVerification { channel; confirm(code): Promise<PhoneCredential>; resendInSeconds }`.
  - The WhatsApp `confirm` maps `otp_wrong_code` to `WrongCodeError(attemptsLeft)` and `otp_expired` to `CodeExpiredError`.
  - The WhatsApp `send` throws `WhatsAppUnavailableError` on `otp_unavailable`.
  - `useAuthMethods()`: TanStack query on `/auth/methods`, staleTime 5 min; an error counts as `{whatsapp: false}`.
  - Dev `AUTH_MODE` still works through the SMS path.

- [ ] **Step 1: Write failing tests.**
  - `phone-auth`: the WhatsApp send POSTs start, then confirm POSTs verify and returns `{phoneProof}`; a 503 → `WhatsAppUnavailableError`; a 400 wrong code → `WrongCodeError` with `attemptsLeft: 4`.
  - Verify screen:
    - channel whatsapp → "Send by SMS instead" is hidden at first and shown after 30 s (fake timers); pressing it calls `sendVerificationCode(phone, 'sms')`.
    - Typing or pasting `"123456"` into the first box fills all six and calls confirm once.
  - Phone screen: methods `{whatsapp:true}` → the primary button label is "Send code on WhatsApp" and an SMS link is shown; `{whatsapp:false}` → today's "Send code".
  - Copy (en; ta to match in meaning):
    - "Send code on WhatsApp"
    - "Get the code by SMS"
    - "We sent a code on WhatsApp to"
    - "Didn't get it? Send by SMS instead"
    - "WhatsApp isn't available right now, so we sent an SMS."
    - "Wrong code. {{count}} tries left."
    - "This code has expired. Send a new one."
    - "Too many tries. Try again in {{minutes}} min."
    - welcome: "We send a one-time code on WhatsApp or by SMS."
- [ ] **Step 2: Run the tests and see them fail:** `pnpm --filter mobile test -- auth verify phone`.
- [ ] **Step 3: Implement.**
  - The phone screen uses `useAuthMethods`. On `WhatsAppUnavailableError` it calls the SMS send and shows the note on the verify screen.
  - `delete-account.tsx` uses the same helper and channel logic, and sends the credential (proof or token) in the deletion body.
  - The OTP input handles multi-character `onChangeText` (paste/autofill) by spreading digits across the boxes. `textContentType="oneTimeCode"` and `autoComplete="sms-otp"` go on the first box.
  - All text: 48dp targets, works at 200% text, light and dark.
- [ ] **Step 4: Run the tests until they pass**, then `pnpm --filter mobile typecheck lint test` and `pnpm format:check`.
- [ ] **Step 5: Commit** with `feat(mobile): WhatsApp-first login code with SMS backup`.
