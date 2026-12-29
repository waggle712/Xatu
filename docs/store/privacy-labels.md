# Privacy labels: Play "Data safety" and App Store "App Privacy" (prompt 30)

Written from what the code collects (see [`../privacy-data-map.md`](../privacy-data-map.md) and
`apps/mobile/app.config.ts` permissions), not from what a marketplace usually collects. Re-check
this file whenever a new table, permission or SDK is added. **The lawyer reviews these answers
together with the privacy policy before submission.**

## First release (no ordering or payment)

Answer the forms from the table below with these differences. Go back to the full table before
`online_orders` is turned on.

- **Purchase history:** No. **Financial info (PAN, bank, IFSC):** No; staff check a maker's legal
  name and, for food, the FSSAI number.
- **Physical address:** Yes, makers only (their pickup address, never shown to buyers yet).
- **Videos:** Yes, optional, linked to the user: reels that makers post.
- **In-app messages:** the chat between a buyer and a shop.
- **Voice recordings:** Yes only if voice notes can be reached (custom requests and gifts are off);
  the microphone is used for the sound of a reel.
- **Processors:** no Razorpay.
- **User ids:** Yes, required (our internal id, used for the account, analytics and crash tags).
- **In-app search history:** Yes, optional. Search words reach our server to give results. Words that
  found something are counted for about a week for "popular searches", without the user's id (the
  network address is kept only as a keyed hash). Analytics only gets the length.

**Entered in Play Console on 29 Dec 2026 (draft):** approximate and precise location, name, user
ids, address, phone number, other info (FSSAI), in-app messages, photos, videos, app interactions,
in-app search history, other user content, crash logs, diagnostics, device ids. All "collected",
none "shared". Crash logs and diagnostics are under "Analytics", which is Play's word for app
health. Voice recordings are left out because voice notes can't be reached; add them before
`custom_requests` or `gifts` is turned on.

## Shared answers

- **Encrypted in transit:** yes (HTTPS only, terminated at the load balancer; check that plain HTTP redirects on the final domain).
- **Users can request deletion:** yes, in the app (Settings → Delete account) and on the web at
  `/account-deletion`. 30-day cooling-off, then wiped; tax, order and KYC records kept for
  `RETENTION_YEARS` (CA to confirm the number).
- **Tracking (App Store definition):** **no.** No ads, no ad ids, no data shared with data brokers
  or used across other companies' apps. App Tracking Transparency is not needed.
- **Data sold:** no.
- **Processors (not "sharing" under Play's definition, but name them in the policy):** Firebase
  Auth (phone sign-in), Razorpay (payments), Cloudflare R2/Images (photos, voice notes), PostHog
  EU (product analytics, internal user id only), Sentry (crash reports, no IP), Expo push
  (push tokens), AWS ap-south-1 (servers and database), the SMS provider once chosen.

## Data types

| Data type (store wording)                       | Collected | Why                                             | Optional?   | Linked to the user | Notes                                                                                                                                                  |
| ----------------------------------------------- | --------- | ----------------------------------------------- | ----------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Phone number                                    | Yes       | Account (sign-in), app functionality            | No          | Yes                | The only sign-in. Also a gift recipient's number (cleared 7 days after delivery).                                                                      |
| Name                                            | Yes       | App functionality                               | Yes         | Yes                | Profile name; shop name for makers.                                                                                                                    |
| Physical address                                | Yes       | App functionality (delivery)                    | Yes         | Yes                | Only for local delivery; maker's pickup address. Shown to the maker after acceptance.                                                                  |
| Approximate location                            | Yes       | App functionality (makers near you)             | Yes         | Yes                | Rounded on the phone before it is sent; needs the location consent.                                                                                    |
| Precise location                                | Yes       | App functionality (maker sets the pickup point) | Yes         | Yes                | Makers only; buyers see an approximate area.                                                                                                           |
| Purchase history                                | Yes       | App functionality, analytics                    | No          | Yes                | Orders.                                                                                                                                                |
| Financial info: payment info                    | **No**    | –                                               | –           | –                  | Card / UPI details go to Razorpay's SDK and never reach us.                                                                                            |
| Financial info: other (PAN, bank account, IFSC) | Yes       | App functionality (maker payouts, tax law)      | Makers      | Yes                | Makers only. The full PAN and account number reach our server once, go to the verification provider, and only the last 4 digits (and IFSC) are stored. |
| Government id: FSSAI number                     | Yes       | App functionality (food safety law)             | Food makers | Yes                | Food makers' FSSAI registration number and expiry.                                                                                                     |
| Photos                                          | Yes       | App functionality                               | Yes         | Yes                | Product and shop photos; reference photos in custom requests. Location data stripped.                                                                  |
| Voice or sound recordings                       | Yes       | App functionality                               | Yes         | Yes                | Voice notes the user chooses to record (custom requests, gift messages).                                                                               |
| In-app messages                                 | Yes       | App functionality                               | Yes         | Yes                | Order chat between buyer and maker.                                                                                                                    |
| Other user-generated content                    | Yes       | App functionality                               | Yes         | Yes                | Listings, reviews, reports, custom requests.                                                                                                           |
| App interactions / product interaction          | Yes       | Analytics                                       | No          | Yes                | PostHog, keyed by our internal user id; no name, phone or address in events.                                                                           |
| Crash logs, diagnostics                         | Yes       | App functionality (stability)                   | No          | Yes                | Sentry, tagged with our internal user id; no IP, screenshots or view trees.                                                                            |
| Device or other ids                             | Yes       | App functionality (push notifications)          | Yes         | Yes                | Expo push token, only if notifications are allowed.                                                                                                    |
| Contacts, calendar, health, browsing history    | No        | –                                               | –           | –                  | –                                                                                                                                                      |
| Email address                                   | No        | –                                               | –           | –                  | Support email is the user's choice, outside the app.                                                                                                   |

## Android permissions in the build

Checked on 15 Dec 2026 with `npx expo config --type introspect` on a clean copy (no generated
`android/` folder). A fresh build (what EAS makes) requests: `ACCESS_COARSE_LOCATION`,
`ACCESS_FINE_LOCATION`, `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`, `READ_EXTERNAL_STORAGE`
(Android 12 and older only, photo picking), `INTERNET`, `VIBRATE`.

- Blocked in `app.config.ts` because nothing uses them: `SYSTEM_ALERT_WINDOW`,
  `WRITE_EXTERNAL_STORAGE`.
- Background audio is off (`expo-audio` `enableBackgroundPlayback: false`), so there is no
  foreground-service permission on Android and no `audio` background mode on iOS.
- Fixed on 15 Dec 2026: the image picker's `microphonePermission: false` had been **removing
  `RECORD_AUDIO`**, which voice notes need. Any Android build made before this fix can't record.
  A local `apps/mobile/android/` folder generated earlier still has the old manifest: regenerate
  it (`npx expo prebuild --clean --platform android`) before the next local Android build.
- **Check on a release build** that photo picking and voice notes work (not yet done on a device).

## Permissions to explain in the review notes

- **Location (when in use):** makers set their pickup point; buyers' area for nearby makers.
- **Camera / photos:** product and shop pictures, custom-request photos.
- **Microphone:** voice notes the person chooses to record.
- **Notifications:** order updates; marketing pushes only with the separate opt-in.
