# Error tracking and pilot analytics

Both are **off unless configured**. With no keys set (local development, tests) nothing is sent anywhere.

## Sentry (errors and crashes)

| Where | Setting                                         | Notes                                                                                                                                                  |
| ----- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| API   | `SENTRY_DSN`, `SENTRY_ENVIRONMENT`              | Captures unhandled errors (HTTP 500s) from the global error filter.                                                                                    |
| App   | `EXPO_PUBLIC_SENTRY_DSN`, `EXPO_PUBLIC_APP_ENV` | Native crashes and JS errors. Source maps upload during EAS builds when `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` are set as EAS secrets. |

Until the Sentry project exists, `SENTRY_DISABLE_AUTO_UPLOAD` in `apps/mobile/eas.json` keeps app
builds from failing at the upload. Remove it when the three `SENTRY_*` values are set in EAS, or
errors from the live app arrive without readable file names and lines.

Privacy (DPDP):

- **API:** no request or response bodies, cookies, query strings or user details are sent. Only `user-agent`, `content-type` and `accept-language` headers are kept. `Authorization` and `Idempotency-Key` headers are redacted again in `beforeSend`. This is tested in `src/instrument.spec.ts`.
- **App:**
  - `sendDefaultPii: false`
  - no screenshots, view hierarchy or accessibility identifiers
  - query strings removed from HTTP breadcrumbs
  - the Sentry user is only the Varor user id

## PostHog (pilot events and feature flags)

| Where | Setting                                               |
| ----- | ----------------------------------------------------- |
| API   | `POSTHOG_API_KEY`, `POSTHOG_HOST`                     |
| App   | `EXPO_PUBLIC_POSTHOG_KEY`, `EXPO_PUBLIC_POSTHOG_HOST` |

The default host is PostHog EU Cloud (`https://eu.i.posthog.com`). Whether pilot analytics may leave India, and which region to use, is a decision for the founder with the privacy adviser. Change the host if needed.

### Events (`packages/shared/src/analytics.ts`)

Typed with strict zod schemas shared by the API and the app. Unknown properties are rejected, so personal data cannot slip in. The distinct id is always the Varor user id (UUID), never a phone number.

| Event                      | Fired by                     | When                                                                                                                                  | Properties                                                              |
| -------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `buyer_signed_up`          | API                          | First sign-in creates the account                                                                                                     | `language`                                                              |
| `seller_signed_up`         | API (with seller onboarding) | A seller profile is created                                                                                                           | `seller_id`, `category_slug?`, `city`                                   |
| `product_listed`           | API (with catalogue)         | A product goes live for the first time (not when a paused product resumes)                                                            | `product_id`, `seller_id`, `category_slug?`, `price_paise`              |
| `product_draft_started`    | API                          | A seller starts a new listing                                                                                                         | `product_id`, `seller_id`                                               |
| `product_viewed`           | App                          | A buyer opens a product page                                                                                                          | `product_id`, `shop_handle`                                             |
| `search_performed`         | App                          | A search finished                                                                                                                     | `query_length`, `results`, `transliterated` (never the words)           |
| `feed_item_opened`         | App                          | A product opened from the feed or search                                                                                              | `product_id`, `position`, `source`                                      |
| `product_saved`            | App                          | A buyer saved a product (heart)                                                                                                       | `product_id`, `source`                                                  |
| `product_unsaved`          | App                          | A buyer removed a saved product                                                                                                       | `product_id`                                                            |
| `shop_followed`            | App                          | A buyer followed a maker                                                                                                              | `shop_handle`                                                           |
| `shop_unfollowed`          | App                          | A buyer unfollowed a maker                                                                                                            | `shop_handle`                                                           |
| `share_tapped`             | App                          | The share sheet opened for a product or shop                                                                                          | `target_type`                                                           |
| `share_link_opened`        | App                          | The app was opened from a shared link                                                                                                 | `target_type`, `signed_in`                                              |
| `report_submitted`         | App                          | A report was sent                                                                                                                     | `target_type`, `reason` (never the details text)                        |
| `cart_item_added`          | App                          | A buyer added an item to the bag                                                                                                      | `product_id`, `quantity`                                                |
| `order_created`            | API                          | An order was created and its stock held (awaiting payment)                                                                            | `order_id`, `seller_id`, `total_paise`, `fulfilment_mode`, `item_count` |
| `order_failed`             | App                          | Placing an order was refused or failed                                                                                                | `reason` (code only)                                                    |
| `payment_started`          | App                          | Pay tapped and Razorpay Checkout opened (never means paid)                                                                            | `order_id`                                                              |
| `order_cancelled`          | API                          | An order was cancelled: by the buyer (unpaid, or paid before the maker accepted), the maker (reject) or the system (no reply in time) | `order_id`, `by`, `paid?`                                               |
| `order_accepted`           | API (with fulfilment)        | The maker accepted a paid order                                                                                                       | `order_id`, `seller_id`, `minutes_to_respond`                           |
| `order_rejected`           | API (with fulfilment)        | The maker rejected a paid order (refunded automatically)                                                                              | `order_id`, `seller_id`, `reason`                                       |
| `chat_message_sent`        | API (with fulfilment)        | A chat message about an order (never its text)                                                                                        | `order_id`, `from`, `masked`                                            |
| `order_paid`               | API (with payments)          | Payment **verified** by webhook or server fetch, never the app callback                                                               | `order_id`, `seller_id`, `total_paise`, `fulfilment_mode`               |
| `order_delivered`          | API (with fulfilment)        | Order reaches `completed`                                                                                                             | `order_id`, `seller_id`, `fulfilment_mode`                              |
| `media_upload_started`     | App                          | A seller picked or took a photo and the upload began                                                                                  | `purpose`, `source`, `retry`                                            |
| `media_upload_succeeded`   | App                          | The worker marked the photo ready                                                                                                     | `purpose`, `media_id`, `byte_size`, `duration_ms`                       |
| `media_upload_failed`      | App                          | Permission refused, network error, timeout or rejected by the worker                                                                  | `purpose`, `reason`, `reject_reason`                                    |
| `quick_view_opened`        | App                          | A product opened over a reel or a collection photo                                                                                    | `product_id`, `source` (`reel` or `collection`)                         |
| `reel_commented`           | App                          | Someone commented on a reel (never the words)                                                                                         | `reel_id`                                                               |
| `reorder_tapped`           | App                          | Order again tapped on Home or Orders                                                                                                  | `order_id`, `source`                                                    |
| `fresh_rail_viewed`        | App                          | The Fresh Today row was shown on Home                                                                                                 | `batch_count`                                                           |
| `batch_posted`             | API                          | A maker posted a batch                                                                                                                | `batch_id`, `seller_id`, `quantity`                                     |
| `batch_sold_out`           | API                          | A batch sold out                                                                                                                      | `batch_id`, `seller_id`, `minutes_to_sell_out`                          |
| `batch_push_sent`          | API                          | A new-batch push was handed to the push provider                                                                                      | `batch_id`, `seller_id`                                                 |
| `batch_push_opened`        | App                          | The app was opened from a new-batch push                                                                                              | `batch_id`                                                              |
| `custom_request_created`   | API                          | A buyer asked for something custom                                                                                                    | `request_id`, `has_voice`, `has_photo`                                  |
| `custom_quote_sent`        | API                          | A maker sent a price for a custom request                                                                                             | `request_id`, `seller_id`, `quote_count`                                |
| `custom_quote_accepted`    | API                          | The buyer accepted a price                                                                                                            | `request_id`, `quote_count`                                             |
| `custom_order_placed`      | API                          | An accepted custom request became an order                                                                                            | `request_id`, `order_id`                                                |
| `preorder_window_opened`   | API                          | A maker opened a festival pre-order                                                                                                   | `window_id`, `campaign`, `slot_cap`                                     |
| `preorder_placed`          | API                          | A festival pre-order was placed                                                                                                       | `window_id`, `order_id`, `campaign`                                     |
| `gift_order_placed`        | API                          | An order was sent as a gift                                                                                                           | `order_id`, `has_voice_note`                                            |
| `gift_claimed`             | API                          | The person receiving a gift opened it and chose                                                                                       | `order_id`                                                              |
| `gift_recipient_signed_up` | API                          | The person receiving a gift made an account                                                                                           | `order_id`                                                              |
| `group_order_created`      | API                          | A group order started                                                                                                                 | `group_id`                                                              |
| `group_order_joined`       | API                          | Someone joined a group order                                                                                                          | `group_id`                                                              |
| `group_order_closed`       | API                          | A group order closed                                                                                                                  | `group_id`, `paid_members`, `dropped`                                   |
| `otp_sent`                 | API                          | A login code went out on WhatsApp (never the phone number)                                                                            | `channel`, `language`                                                   |
| `otp_sms_fallback`         | App                          | The code was sent by SMS instead                                                                                                      | `reason`                                                                |

`buyer_signed_up`, `product_draft_started`, `product_listed`, `product_viewed`, `search_performed`, `feed_item_opened`, the three `media_upload_*` events and the seven save, follow, share and report events, the four bag and order events, `payment_started`, and `order_paid` (from the API after a verified payment places the order) are wired today. The others are defined so each feature sends them in the agreed shape when it is built. Money events are sent from the API, not the app, so they count only what really happened.

Analytics is fire-and-forget: a PostHog failure is logged and never changes a login, order or payment. An integration test checks that sign-in still works while analytics throws.

### Feature flags

Every new feature ships behind a flag (`FEATURE_FLAGS` in `packages/shared`):

| Flag                | PostHog key         | Default                                                               |
| ------------------- | ------------------- | --------------------------------------------------------------------- |
| `checkout`          | `checkout`          | off                                                                   |
| `seller_onboarding` | `seller-onboarding` | off                                                                   |
| `catalog`           | `catalog`           | off                                                                   |
| `discovery`         | `discovery`         | off (needs `catalog`)                                                 |
| `social`            | `social`            | off (needs `catalog`)                                                 |
| `fulfilment`        | `fulfilment`        | off (needs `checkout`): maker's order list, chat, notifications, push |

In the app use `useFeatureFlag('checkout')` from `src/lib/analytics`. It returns `false` when PostHog is not configured or unreachable. Create the flag in PostHog with the same key before turning it on.

App settings: no autocapture, no session replay, no app-lifecycle events, geo-IP off, person profiles only for signed-in users (`identify` on sign-in, `reset` on sign-out).

### Pilot targets these events measure

Sellers signed up (20), products listed (100), buyer sign-ups (150) and real orders (20) in the first 30 days.

## Launch dashboard

The **Pilot launch** dashboard in PostHog (prompt 30) is defined in code,
`apps/api/src/analytics/launch-dashboard.ts`, and its test fails if it ever names an event the
app and API don't send. Create or update it (safe to run again):

```bash
POSTHOG_PERSONAL_API_KEY=phx_... POSTHOG_PROJECT_ID=<id> pnpm --filter api launch:dashboard
```

| Insight                     | What it shows                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Weekly repeat buyers        | Per week: buyers with a verified payment, how many had paid in an earlier week, and the share.                                    |
| Pilot funnel (14 days)      | `buyer_signed_up` → `product_viewed` → `cart_item_added` → `order_created` → `payment_started` → `order_paid` → `order_delivered` |
| Paid orders per day         | Verified payments only. A sudden drop: [payment outage](runbooks/payment-outage.md).                                              |
| Supply: makers and listings | `seller_signed_up` and `product_listed` per week.                                                                                 |
| Checkout problems           | `order_failed` by reason code.                                                                                                    |

"Repeat buyer" means paid in an earlier week, by our user id (PostHog never gets a phone
number). `order_paid` comes from the server after verification, so it counts real payments,
never the app's success screen.

### Crash-free target (≥ 99.5%)

Sentry release health counts sessions automatically in the app (`xatu@<version>` releases). Before
promoting a build from the internal beta to production:

```bash
SENTRY_AUTH_TOKEN=... SENTRY_ORG=... SENTRY_PROJECT=... \
  pnpm --filter api launch:crash-free -- xatu@0.1.0 7 500
```

It counts only the internal beta's sessions (`environment:staging`, which the preview build
sets; `SENTRY_ENVIRONMENT=production` for the store build) and exits 0 only with at least 500
sessions in the last 7 days and crash-free sessions ≥ 99.5%.
See [release.md](release.md).
