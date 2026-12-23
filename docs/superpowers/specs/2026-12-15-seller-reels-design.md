# Seller reels: design

Status: draft for the owner's approval · 2026-12-15

## Why

The owner wants Instagram-style short videos in Varor's **first release**, for two jobs:

1. **Sell products.** A reel shows a product in use (a saree draped, a dish cooked, a craft being
   made) better than photos, and a buyer can tap straight through to buy.
2. **Build followers.** Reels give shops a reason to post often and buyers a reason to follow
   them and come back.

This reverses the founder's architecture audit (10 Nov 2026: "marketplace first: no posts,
reels … yet", see `apps/api/prisma/schema.prisma` header). The owner made that call on
2026-12-15.

## Goals

- Approved shops post short vertical videos that tag their own products.
- Buyers watch them in a full-screen vertical swipe feed and can follow, like, share, ask the
  seller, see verified-buyer ratings, and buy.
- Admins can review, hold and remove reels, with every action audited.
- Costs stay low as views grow: no per-view charges.

## Non-goals (first release)

- **No public comments.** Buyers talk to sellers through the existing private chat ("Ask the
  seller"). Social proof comes from **verified-buyer reviews** of the tagged products (only
  people who bought can review, so nothing new to moderate).
- No buyer-posted reels: only shops post.
- No music library, filters, stickers, duets, remixes or in-app video editing beyond trimming
  to the time limit.
- No live video.
- No server-side transcoding into multiple qualities.
- No personalised ranking or recommendation model.

## Anti-goals (would make it a failure even if it works)

- A chat that lets scammers move buyers to off-platform payments.
- A bill that grows with every view (rules out Cloudflare Stream and AWS S3/CloudFront egress).
- Fake or unverified sellers using reels to spam or scam (only KYC-approved shops post).
- Illegal or abusive video staying up after a report (IT Rules 2021 duties).
- Reels slowing the core buying flow, or making the app heavy on low-end Android phones and
  4G.
- Anything that breaks the project rules: Tamil and English, light and dark, every screen
  state, 48dp touch targets, 200% text.

## Constraints

- Storage is Cloudflare R2 behind the media domain (`MEDIA_PUBLIC_BASE_URL`, e.g.
  `media.varorapp.com` in production, `img-staging.varorapp.com` on staging). Serving video
  from R2 through Cloudflare is allowed by Cloudflare's terms.
- The existing media pipeline (`apps/api/src/modules/media/`) is reused: upload ticket →
  phone uploads to R2 → BullMQ job verifies and stores a clean copy → asset becomes `ready`.
- `audio-processor.ts` already reads an MP4's length from its `mvhd` box (`mp4DurationMs`), so
  the server can enforce the time limit without ffmpeg.
- The API image is `node:24-slim`; no ffmpeg in it today.
- Mobile is Expo 58. New native modules mean a new dev/production build (not an OTA update).
- Feature flags already exist (`apps/api/src/modules/flags`, `useFeatureFlag` on mobile).
- Media files are referenced by storage key, never full URL (schema convention).
- Account deletion already deletes a user's media files (`MediaService.deleteFiles`); reels
  must be included.

## Approaches considered

|                                                  | How                                                                                                          | Cost as views grow                                                     | Effort     | Verdict                                                           |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | ---------- | ----------------------------------------------------------------- |
| **A. Compress on phone → R2 → Cloudflare cache** | Phone shrinks to 720p H.264 MP4; server checks it and stores it; buyers stream the MP4 from the media domain | Storage only (~$0.015/GB-month); views ₹0                              | ~1 week    | **Picked**                                                        |
| B. Cloudflare Stream                             | Upload to Stream; it encodes and serves adaptive video                                                       | Per minute watched; ~$3,000/month at 10k daily users watching 20 reels | Least code | Rejected: bill grows with every view                              |
| C. Own transcoding (ffmpeg worker → HLS in R2)   | Server makes several qualities                                                                               | Ongoing compute, slower posting                                        | ~2 weeks   | Rejected: weeks of work for a quality gain 4G buyers won't notice |

The owner agreed to A on 2026-12-15.

## The design

### Seller: posting a reel

- Entry: the existing **Create** tab gets a "Post a reel" option, shown only to shops with
  `SellerStatus.active` (KYC approved).
- Pick from gallery or record in-app (`expo-image-picker` with video, which the app already
  ships). **5–90 seconds** for launch (owner, 2026-12-15), vertical preferred. The maximum is a **server setting**
  sent to the app (not hard-coded), so it can be raised (or lowered) without an app update;
  the server check uses the same setting. Longer clips are trimmed to the limit, or rejected if
  the trim UI is not ready (builder's call).
- The phone **compresses to 720p H.264/AAC MP4, ~2 Mbps** before upload (target 3–5 MB for
  30 s) and **makes a cover image** from the first frame (or a frame the seller picks).
- Seller adds a **caption** (up to 300 characters, Tamil or English) and tags **0–5 of their
  own live products**.
- Upload shows progress and survives the app going to the background where possible; on
  failure it can be retried without re-picking.
- **A reel goes live as soon as it is processed. No admin approval** (owner's decision,
  2026-12-15). Safety comes from reports, automatic hiding and admin takedown (see Admin).
- Limit: at most 10 new reels per shop per day, to stop feed spam.
- Seller can **delete** a reel at any time (deletes the files too) and edit the caption and
  tagged products. Edits go live at once; every edit is kept in the reel's history so an admin
  handling a report sees what was changed.
- Seller sees, per reel: views, likes, product taps, new followers who followed from the
  reel, and chats started from it.

### Buyer: watching reels

- A new **Reels** tab in the bottom bar, between Discover and Create (or the builder may
  replace a tab if six is too many; must keep 48dp targets).
- Full-screen vertical feed, one reel per screen, swipe up/down. The reel on screen autoplays
  muted-off with sound, loops; others are paused. The next reel is preloaded; at most 2
  players exist at once (low-end phones).
- Overlay on each reel:
  - Shop name and avatar → shop page; **Follow** button (existing `ShopFollow`).
  - Caption (expandable).
  - **Like** (heart) with count. Double-tap also likes.
  - **Share** → a share link (existing share-link system) that opens the reel in the app or
    on the web share page.
  - **Ask the seller** → opens the new **shop chat** (below) with that shop, with the reel
    attached as the first message's context.
  - **Report**.
  - **Tagged products** strip: photo, price, and **★ rating · N reviews** from verified
    buyers (existing `Review` rows for that product, `moderationStatus = live`). Tap a product
    → product page; tap the rating → that product's reviews.
- Feed order (simple, no ML):
  1. New reels from shops the buyer follows (newest first).
  2. Then recent popular reels from nearby shops, using **the same area rule and location
     source as the existing home feed** (rounded shop location and feed radius; signed-out
     visitors use the location they set on the location screen), ranked by a simple score
     (likes and product taps per view, decaying with age). Courier shops outside the radius
     are not included in this part.
  3. Then the reels this viewer watched to the end in the last 7 days, the one watched longest
     ago first (owner's decision, 2026-12-23; before, they were hidden for 7 days, which left the
     tab empty while there are few reels).
- Signed-out visitors can watch the feed; liking, following and chatting ask them to sign in.
- States: loading, empty ("No reels yet in your city"), offline, failed video (skip to next),
  removed reel (from a share link: "This reel is no longer available").

### Shop chat (new, before purchase)

Chat today exists only inside an order (`OrderMessage`, `orders/:id/messages`). The owner chose
(2026-12-15) to build a **buyer↔shop chat that works before any order**, opened from reels and
also from the shop page and product page ("Ask the seller"). It is a feature in its own right,
built first, because reels depend on it.

- One conversation per buyer and shop. Opening "Ask the seller" from a reel or product attaches
  that reel or product as a card in the thread.
- Messages: text and photos (existing image pipeline, `MediaPurpose` gains `chat_photo`). Voice
  notes reuse the existing audio pipeline if cheap; otherwise later (builder's call).
- Only signed-in buyers start a conversation; only the shop (owner and its staff, if any)
  replies. A shop can't start a conversation with a buyer who never wrote to it.
- **Off-platform protection:** phone numbers, UPI IDs, emails and payment links in messages are
  masked before delivery, and the thread shows a standing note that payments must go through
  Varor. Keeps buyers covered by Varor's order and dispute flow and blocks the commonest scam.
- **Abuse controls:** limit on new conversations per buyer per day; message rate limit; either
  side can **block** the other; either side can **report** a conversation
  (`ReportTargetType` gains `conversation`). Admins see a conversation's messages **only when
  it is reported**, and that access is audited.
- Push notification for new messages (existing notifications module), with unread counts; an
  inbox screen for buyers (in Profile) and for shops (in the seller area).
- Seller stats: chats started from each reel (`sourceReelId` on the conversation).
- Account deletion: the deleting user's messages are emptied with a placeholder, like
  `OrderMessage` today; the other side keeps the thread.
- When the buyer later orders from that shop, the order keeps its own order chat; the shop chat
  links to the order. (Merging the two is out of scope.)
- Same project rules: Tamil and English, light and dark, all screen states, 48dp, 200% text.

### Admin: moderation

- New reels are **live** at once (`moderationStatus = live`). The console has a **Recent
  reels** list (newest first, filter by shop) so admins can spot-check, and a reel page where
  they can **Hold** (hidden, reason shown to the seller, seller can appeal) or **Remove**.
- **Automatic hide:** when reports from 3 different users are open on a reel, it is hidden
  (`held`) until an admin decides. The number is a server setting.
- Reported reels must be handled in time for the IT Rules 2021 (complaints acknowledged within
  24 hours, resolved within 15 days; unlawful content removed within 36 hours of a lawful order;
  intimate or impersonating content within 24 hours of a complaint).
- `ReportTargetType` gains `reel`. Reported reels appear in the existing reports queue.
- Every approve/hold/remove is written to the admin audit log.
- An admin can remove a reel immediately (takes it out of all feeds and makes its share link
  show "no longer available").
- If a shop is suspended, its reels drop out of feeds.

### Data (proposed)

- `MediaPurpose` gains `reel_video` and `reel_cover`.
- New `Reel`: id, sellerId, videoMediaId, coverMediaId, caption, durationMs,
  moderationStatus (default `live`), counters (views, likes, productTaps), timestamps,
  deletedAt.
- New `ReelProduct`: reelId, productId, position (max 5; products must belong to the same
  seller).
- New `ReelLike`: userId, reelId (one per user).
- New `ReelView`: deduplicated per user (or device for signed-out) per reel per day, with
  `completed` flag; used for counts, ranking and the 7-day "already watched" rule. Counters on
  `Reel` are updated in the background, not on every request.
- Attribution in our own database (not PostHog, which the API can't read and which misses
  buyers who decline tracking): nullable `sourceReelId` on `ShopFollow`, and the same on
  whatever "Ask the seller" creates. Seller stats read these.

### Server processing of a reel video

In the existing media worker, a new video branch:

1. Check the upload really is an MP4 video (container and a video track), size ≤ 40 MB (90 s at ~2 Mbps is ~23 MB; headroom for variable bitrate).
2. Read the duration with `mp4DurationMs`; reject if under 5 s or over the server's
   maximum + 1 s.
3. Copy to the clean storage key (no re-encode). Metadata stripping (location tags in `udta`)
   is required; the builder picks how (box rewrite or a light tool).
4. Mark ready. No image variants for the video file itself; the cover goes through the normal
   image pipeline (thumb/card/full sizes).
5. The video is served from `MEDIA_PUBLIC_BASE_URL/<storageKey>`; Cloudflare caches it and
   supports range requests for seeking.

### Feature flag

Everything sits behind a `reels` flag (server and mobile) so it can be switched off at once
without an app update.

### Cost guide (R2, approach A)

| Reels stored      | Storage per month | Views |
| ----------------- | ----------------- | ----- |
| 10,000 (~50 GB)   | ~$0.75            | ₹0    |
| 100,000 (~500 GB) | ~$7.50            | ₹0    |

Read operations are $0.36 per million beyond the free 10 million; most views are served from
Cloudflare's cache and never reach R2.

## Decided by the owner

- **Shop chat and reels ship on launch day.** The launch app build includes the video
  compression module, and launch waits for both features (about 2–3 weeks of work). The
  `reels` flag stays as a kill switch, not a delayed launch.
- **No admin approval before a reel goes live.** Sellers post and it's live; admins act on
  reports and spot-checks. Someone still has to handle reports daily (IT Rules time limits);
  **who is still to be named by the owner**.
- "Ask the seller" opens a **new pre-order shop chat**, built as part of this work (adds about
  1–2 weeks on top of reels).
- Reels are in the first release.
- Both goals: selling products and building followers.
- No public comments; chat is enough; social proof from verified-buyer reviews.
- Approach A (compress on phone, R2, Cloudflare cache).

## Builder's calls (proposed, owner may override)

- Only KYC-approved shops post; buyers don't.
- Up to 5 tagged products, 300-character caption.
- A separate Reels tab.
- Nearby feed after followed shops, same area rule as the home feed; simple score, no ML.
- Follow and chat attribution stored in our database.
- Which compression library (must work with Expo 58 dev builds and on low-end Android).
- Trim UI vs rejecting long clips in the first cut.
- How MP4 metadata is stripped.
- Exact screen layouts, following the existing design system and `docs/design/ui-ux-prompt.md`.

## Testing

- API: tests first for posting rules (only active shops, own products only, max 5), the
  duration and type checks, moderation state changes and audit entries, report flow, feed
  ordering and the 7-day rule, deletion (files removed, account deletion includes reels).
- Mobile: feed states, Tamil/English, light/dark, 200% text, 48dp targets; manual check on a
  low-end Android phone on 4G.
- Staging: upload and play through R2 and the media domain end to end.
