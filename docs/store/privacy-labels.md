# Privacy labels: Play "Data safety" and App Store "App Privacy" (prompt 30)

Written from what the code collects (see [`../privacy-data-map.md`](../privacy-data-map.md) and
`apps/mobile/app.config.ts` permissions), not from what a marketplace usually collects. Re-check
this file whenever a new table, permission or SDK is added. **The lawyer reviews these answers
together with the privacy policy before submission.**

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

| Data type (store wording)                       | Collected | Why                                             | Optional? | Linked to the user | Notes                                                                                 |
| ----------------------------------------------- | --------- | ----------------------------------------------- | --------- | ------------------ | ------------------------------------------------------------------------------------- |
| Phone number                                    | Yes       | Account (sign-in), app functionality            | No        | Yes                | The only sign-in. Also a gift recipient's number (cleared 7 days after delivery).     |
| Name                                            | Yes       | App functionality                               | Yes       | Yes                | Profile name; shop name for makers.                                                   |
| Physical address                                | Yes       | App functionality (delivery)                    | Yes       | Yes                | Only for local delivery; maker's pickup address. Shown to the maker after acceptance. |
| Approximate location                            | Yes       | App functionality (makers near you)             | Yes       | Yes                | Rounded on the phone before it is sent; needs the location consent.                   |
| Precise location                                | Yes       | App functionality (maker sets the pickup point) | Yes       | Yes                | Makers only; buyers see an approximate area.                                          |
| Purchase history                                | Yes       | App functionality, analytics                    | No        | Yes                | Orders.                                                                               |
| Financial info: payment info                    | **No**    | –                                               | –         | –                  | Card / UPI details go to Razorpay's SDK and never reach us.                           |
| Financial info: other (PAN last 4, bank last 4) | Yes       | App functionality (maker payouts, tax law)      | Makers    | Yes                | Makers only. Full bank details are tokenised by the provider.                         |
| Photos                                          | Yes       | App functionality                               | Yes       | Yes                | Product and shop photos; reference photos in custom requests. Location data stripped. |
| Voice or sound recordings                       | Yes       | App functionality                               | Yes       | Yes                | Voice notes the user chooses to record (custom requests, gift messages).              |
| In-app messages                                 | Yes       | App functionality                               | Yes       | Yes                | Order chat between buyer and maker.                                                   |
| Other user-generated content                    | Yes       | App functionality                               | Yes       | Yes                | Listings, reviews, reports, custom requests.                                          |
| App interactions / product interaction          | Yes       | Analytics                                       | No        | Yes                | PostHog, keyed by our internal user id; no name, phone or address in events.          |
| Crash logs, diagnostics                         | Yes       | App functionality (stability)                   | No        | No                 | Sentry; no IP, screenshots or view trees.                                             |
| Device or other ids                             | Yes       | App functionality (push notifications)          | Yes       | Yes                | Expo push token, only if notifications are allowed.                                   |
| Contacts, calendar, health, browsing history    | No        | –                                               | –         | –                  | –                                                                                     |
| Email address                                   | No        | –                                               | –         | –                  | Support email is the user's choice, outside the app.                                  |

## Permissions to explain in the review notes

- **Location (when in use):** makers set their pickup point; buyers' area for nearby makers.
- **Camera / photos:** product and shop pictures, custom-request photos.
- **Microphone:** voice notes the person chooses to record.
- **Notifications:** order updates; marketing pushes only with the separate opt-in.
