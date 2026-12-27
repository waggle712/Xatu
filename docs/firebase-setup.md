# Firebase phone login: settings to configure by hand

The app signs in with Firebase phone OTP. The API never sees the OTP: it verifies the Firebase ID token (`POST /auth/session`) and issues its own access token (15 minutes) and refresh token (30 days, rotated on every use).

Do this once for a **dev** project and again later for **prod**. The dev project exists: **Varor** (ID `varor-edc6e`, phone sign-in on, India-only SMS, Android and iOS apps `in.varor.app`, test number `+91 90000 00099` / `123456`). The live project is **varor-live** (Blaze, India-only SMS, Android and iPhone apps `in.varor.app`, **no team test numbers**: only the store reviewers' one number, added when the listing is sent, with a code that is not guessable and never a staff role). Phone sign-in is on, and the staff console web app and `admin.varorapp.com` are added. Still to do: app fingerprints, the Apple push key and the service account.

## 1. Project and phone sign-in

1. [console.firebase.google.com](https://console.firebase.google.com) → **Add project**. Google Analytics is not needed (we use PostHog).
2. **Build → Authentication → Get started → Sign-in method → Phone → Enable.**
3. Same page, **Phone numbers for testing**: add a few fake numbers with fixed codes, for example `+91 90000 00099` / `123456`. They never send an SMS and work on any plan. Use these for development and store review.
4. **Authentication → Settings → SMS region policy → Allow** only **India (+91)**. This blocks SMS-pumping fraud from other countries.
5. Real SMS needs the **Blaze (pay-as-you-go)** plan. Set a budget alert in Google Cloud Billing before switching.

### Lowest-cost login codes before launch

Checked on 22 Dec 2026 against Google's pricing pages:

- **Team testing: free.** Give each tester their own made-up number under "Phone numbers for testing", with a fixed code (dev project only). No SMS is sent and Blaze isn't needed.
- **Real SMS: the first 10 each day are free** on Blaze, then about US$0.07 per SMS to India. Every SMS sent counts, even if the code is never typed.
- Firebase has no documented setting to stop at 10 a day, and a budget alert only warns: it does not stop sending. Keep real numbers to a few testers, and use test numbers for everyone else.
- WhatsApp codes cost much less per message than Firebase SMS, but need the Meta setup in `docs/runbooks/whatsapp-otp.md`.

## 2. Android app

1. **Project settings → Your apps → Add app → Android.** Package name: `in.varor.app` (must match `android.package` in `apps/mobile/app.config.ts`).
2. Add the **SHA-1 and SHA-256** fingerprints:
   - local debug builds: `cd apps/mobile/android && ./gradlew signingReport` (after `npx expo prebuild`), or `keytool -list -v -keystore ~/.android/debug.keystore -alias androiddebugkey -storepass android`
   - EAS builds: `eas credentials` → Android → copy both fingerprints
   - Play Store: Play Console → App integrity → App signing key certificate
3. In Google Cloud console for the same project, enable the **Play Integrity API** (Firebase uses it to confirm the request comes from your real app; without it users see a reCAPTCHA page).
4. Download **google-services.json** and put it at `apps/mobile/google-services.json`. It is git-ignored; each developer downloads their own.

## 3. iOS app

1. **Add app → iOS.** Bundle ID: `in.varor.app` (matches `ios.bundleIdentifier`).
2. Download **GoogleService-Info.plist** to `apps/mobile/GoogleService-Info.plist` (git-ignored).
3. **Project settings → Cloud Messaging → Apple app configuration → upload an APNs Authentication Key** (from developer.apple.com → Keys, with Apple Push Notifications enabled). Firebase uses a silent push to verify the device; without it iOS falls back to a reCAPTCHA page. Needs a paid Apple Developer account.

## 4. API settings (`apps/api/.env`)

| Variable              | Value                                                                                             |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| `FIREBASE_PROJECT_ID` | Project settings → General → Project ID                                                           |
| `JWT_SECRET`          | `openssl rand -base64 48`; different per environment, kept in AWS Secrets Manager in staging/prod |

Verifying the token signature needs only the project ID. In **production** (and on the staging server) the API also checks whether the Firebase token was revoked, and deletes Firebase accounts when someone deletes theirs. Both need a service account: Project settings → Service accounts → **Generate new private key**, then put the file's JSON in `FIREBASE_SERVICE_ACCOUNT` through Secrets Manager (or give the server Application Default Credentials). Without it every SMS sign-in fails. Delete the downloaded file afterwards. Never commit the key.

## 5. What the API enforces

- Only `phone` sign-ins are accepted; tokens without a verified phone number are rejected.
- A Firebase user with the same phone as an existing account (for example a maker the team onboarded) is linked to that account.
- Refresh tokens are stored as SHA-256 hashes. Reusing an already-rotated refresh token revokes every session of that user.
- Suspended or deleted accounts cannot sign in or call protected endpoints.
- Rate limits (per IP, Redis): `POST /auth/session` 10/min, `/auth/refresh` 30/min, `/auth/logout` 30/min.

## 6. Testing on a laptop

- With `AUTH_DEV_BYPASS=true` the API accepts both the fake `dev|…` tokens and real Firebase tokens, so a build with the Firebase files works against a laptop API.
- Emulators often can't answer Play Integrity, so `signInWithPhoneNumber` hangs. In `apps/mobile/.env` set `EXPO_PUBLIC_FIREBASE_TEST_NUMBERS_ONLY=true` (development builds only; ignored in release builds) and sign in with a Firebase test number. Real numbers fail while it is on.
- Checked on 13 Dec 2026: Android emulator, test number → Firebase sign-in → `POST /auth/session` → account created → onboarding.

## 7. Staff console (Web app) — owner step, not done yet

The staff console (`apps/admin`) signs staff in with Firebase phone auth in the browser.

1. Firebase console → Project settings → Your apps → **Add app → Web**, nickname "Varor staff console". No Hosting.
2. Copy `apiKey`, `authDomain`, `projectId`, `appId` into the console's environment as `NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_APP_ID` (public values, but keep them in `.env.local` / the deploy settings, not in git).
3. Authentication → Settings → **Authorised domains**: add the console's domain (for example `console.varorapp.com`). `localhost` is there by default.
4. Phone sign-in uses an invisible reCAPTCHA in the browser; nothing else to set.

Until this is done, laptops use `NEXT_PUBLIC_ADMIN_DEV_SIGNIN=true` (any test phone, code 123456). A number that already belongs to a real Firebase user can't use that shortcut (the API refuses it), so use a fresh test number for staff on a laptop.
