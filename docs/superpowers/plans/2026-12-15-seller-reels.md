# Seller Reels Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Approved shops post 5–90 s vertical videos tagging up to 5 of their products; buyers watch them in a full-screen swipe feed and can follow, like, share, ask the seller, see verified-buyer ratings and buy; admins act on reports and spot-checks.

**Architecture:** The phone compresses video to 720p H.264 MP4 and makes a cover image; both go through the existing media upload pipeline to R2 (`reel_video` is checked and stored as-is, `reel_cover` goes through the image pipeline). A new `reels` API module owns `reels`, `reel_products`, `reel_likes`, `reel_views`, `reel_edits`. The feed is followed shops first, then nearby reels using the home feed's area rule. Reels are live on posting; 3 distinct open reports hide one automatically.

**Tech Stack:** As the shop chat plan, plus `expo-video` (playback), `expo-video-thumbnails` (cover), `react-native-compressor` (phone-side compression; needs a dev build).

**Spec:** `docs/superpowers/specs/2026-12-15-seller-reels-design.md`. **Depends on:** `docs/superpowers/plans/2026-12-15-shop-chat.md` (uses `<AskSellerButton>` and `shop_conversations.source_reel_id`).

## Global Constraints

- Reel length **5–90 s**; video file ≤ **40 MB**; ≤ **5** tagged products, all the seller's own and visible; caption ≤ **300** characters; ≤ **10** new reels per shop per IST day; auto-hide at **3** distinct open reporters.
- Limits come from env (`REELS_MAX_SECONDS=90`, `REELS_MIN_SECONDS=5`, `REELS_MAX_BYTES=41943040`, `REELS_PER_DAY=10`, `REELS_AUTOHIDE_REPORTS=3`) and are served to the app at `GET /reels/config`; the app never hard-codes them.
- Only shops with `SellerStatus.active` post. Reels are `moderationStatus = 'live'` on posting; no pre-approval.
- Feature flag `reels` (server feature, starts OFF; turned on for launch day). Off → reel routes `404 feature_off` (`FlagsService.require('reels', userId)`), Reels tab hidden.
- Video URLs are `MEDIA_PUBLIC_BASE_URL/<storageKey>`; storage keys only in the DB.
- Admin hold/remove/restore audited in `AdminAuditLog`.
- App rules: Tamil and English (no app name in strings), light and dark, every screen state, 48dp, 200% text. Console English only.
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Seller uploads a 92 s or 4 s clip, or a renamed `.mov`/image as `.mp4` → server rejects (`too_long`/`too_short`/`not_video`), app shows a clear message and lets them pick again.
2. A tagged product later goes out of stock, paused or removed → the reel stays, that product card disappears from the strip; a reel with no visible products still plays.
3. A shop is suspended or closes, or the seller deletes their account → its reels vanish from every feed and share links show "no longer available".
4. Low-end Android on slow 4G: swiping fast never creates more than 2 players; a failed video skips to the next instead of a black screen.
5. A signed-out visitor watches, then signs in → likes/follows work and "already watched" doesn't reset in a way that floods them with repeats.

---

## File map

- Create `packages/shared/src/reels.ts` (+ test); modify `flags.ts` (`reels`), `media.ts` (`reel_video`, `reel_cover`), `trust.ts` (report target `reel`), `social.ts` (`ShareTarget` `{ type: 'reel'; id }`), `index.ts`.
- `apps/api/prisma/schema.prisma` + migration `20261217000000_reels`.
- Create `apps/api/src/modules/media/video-processor.ts` (+ spec); modify `media.worker.ts`, `media.service.ts`.
- Create `apps/api/src/modules/reels/{reels.module,reels.controller,reels.service,reels-feed.service,reels-admin.controller}.ts`; modify `apps/api/src/config/env.ts`, `profiles.service.ts` (follow source), `content/social.controller.ts`, `trust/reports.service.ts`, `privacy/privacy.service.ts`, share-link web page in `content/web.controller.ts`.
- Tests: `apps/api/test/reels.e2e-spec.ts`, `apps/api/test/reels-feed.e2e-spec.ts`.
- Mobile: `apps/mobile/src/features/reels/{api.ts,useVideoUpload.ts,PostReelScreen.tsx,ReelsFeed.tsx,ReelCard.tsx,ProductStrip.tsx,MyReels.tsx}` (+ tests); routes `apps/mobile/app/(tabs)/reels.tsx`, `apps/mobile/app/reel/[id].tsx`, `apps/mobile/app/reel-new.tsx`, `apps/mobile/app/my-reels.tsx`; modify `(tabs)/_layout.tsx`, `(tabs)/create.tsx`, `app.config.ts`, locales.
- Admin: `apps/admin/src/app/(console)/reels/page.tsx`, `apps/admin/src/app/(console)/reels/[id]/page.tsx`.

---

### Task 1: Shared contracts and config

**Files:** `packages/shared/src/reels.ts`, `reels.test.ts`; `flags.ts`, `media.ts`, `trust.ts`, `social.ts`, `index.ts`; `apps/api/src/config/env.ts`

**Interfaces:**

- Produces:
  - `type ReelsConfig = { minSeconds: number; maxSeconds: number; maxBytes: number; maxProducts: 5; captionMax: 300; perDay: number }`
  - `createReelSchema = { videoId: uuid; coverId: uuid; caption: string (trim, 0..300); productIds: uuid[] (0..5, unique) }` (strict)
  - `updateReelSchema = { caption?: string; productIds?: uuid[] }` (strict, at least one key)
  - `reelFeedQuerySchema = { lat?; lng?; radiusKm (same bounds as feedQuerySchema); cursor?: string(≤300) }`
  - `reelViewSchema = { watchedMs: int ≥0; completed: boolean; deviceId?: string(8..64) }`
  - `type ReelView = { id; shop: { handle; businessName; coverUrl: string|null; verified: boolean; following: boolean }; videoUrl: string; coverUrl: string; durationMs: number; caption: string; likes: number; liked: boolean; products: { id; title; titleTa: string|null; priceFromPaise: string; imageUrl: string|null; rating: { average: number|null; count: number } }[]; createdAt: string }`
  - `type ReelSellerView = ReelView & { status: 'processing'|'live'|'held'|'removed'; heldReason: string|null; stats: { views: number; likes: number; productTaps: number; follows: number; chats: number } }`
  - `sharePath({ type: 'reel', id })` → `/r/<id>`
  - `'reels'` in `SERVER_FEATURES`; `'reel_video'`, `'reel_cover'` in `MediaPurpose` (public, not private); `'reel'` report target.
  - env: `REELS_MAX_SECONDS` (int, default 90), `REELS_MIN_SECONDS` (5), `REELS_MAX_BYTES` (41943040), `REELS_PER_DAY` (10), `REELS_AUTOHIDE_REPORTS` (3).

- [ ] **Step 1: Write failing tests:** `createReelSchema` rejects 6 productIds, duplicate productIds, 301-char caption, extra keys; `updateReelSchema` rejects `{}`; `sharePath({type:'reel',id})` equals `/r/<id>` and `parseShareLink` (existing, `social.ts:105`) round-trips it.
- [ ] **Step 2: Run** `pnpm --filter @xatu/shared test` → FAIL.
- [ ] **Step 3: Implement** the above; add env keys with defaults in `env.ts`.
- [ ] **Step 4: Run** → PASS; `pnpm --filter api build` passes.
- [ ] **Step 5: Commit** `feat(shared): reels contracts`.

### Task 2: Database

**Files:** `apps/api/prisma/schema.prisma`, migration `20261217000000_reels`

**Interfaces:**

- Produces:
  - `Reel { id uuid7; sellerId; videoMediaId (unique); coverMediaId (unique); caption String default ""; durationMs Int; moderationStatus ModerationStatus default live; heldReason String?; viewCount Int 0; likeCount Int 0; productTapCount Int 0; deletedAt DateTime?; createdAt; updatedAt; @@index([sellerId, createdAt]); @@index([moderationStatus, createdAt]); @@map("reels") }`
  - `ReelProduct { reelId; productId; position Int; @@id([reelId, productId]); @@map("reel_products") }`
  - `ReelLike { userId; reelId; createdAt; @@id([userId, reelId]); @@index([reelId]); @@map("reel_likes") }`
  - `ReelView { reelId; viewerKey String ('u:<userId>' or 'd:<deviceId>'); day DateTime @db.Date (IST); completed Boolean; lastSeenAt DateTime; @@id([reelId, viewerKey, day]); @@index([viewerKey, lastSeenAt]); @@map("reel_views") }`
  - `ReelEdit { id uuid7; reelId; before Json; after Json; createdAt; @@index([reelId, createdAt]); @@map("reel_edits") }`
  - `ShopFollow.sourceReelId String? @db.Uuid`; add FK `ShopConversation.sourceReelId → Reel` (`onDelete: SetNull`).
  - Enum additions: `MediaPurpose.reel_video`, `reel_cover`; `ReportTargetType.reel`.

- [ ] **Step 1:** Add models/fields; `--create-only` migration renamed to `20261217000000_reels`.
- [ ] **Step 2: Run** `prisma migrate reset --force` and `pnpm --filter api build` → succeeds.
- [ ] **Step 3: Commit** `feat(api): reels tables`.

### Task 3: Video processing in the media worker

**Files:** Create `apps/api/src/modules/media/video-processor.ts`, `video-processor.spec.ts`; modify `media.worker.ts`, `media.service.ts` (accept `video/mp4` for `reel_video` with `declaredBytes ≤ REELS_MAX_BYTES`), `storage.ts` if a `publicUrl(storageKey)` helper is missing.

**Interfaces:**

- Consumes: `mp4DurationMs(buf)` from `audio-processor.ts`.
- Produces: `processVideo(buf: Buffer, limits: { minMs: number; maxMs: number; maxBytes: number }): VideoResult` where `VideoResult = { ok: true; body: Buffer; contentType: 'video/mp4'; durationMs: number; width: number; height: number } | { ok: false; reason: 'not_video' | 'too_long' | 'too_short' | 'too_large' }`. `MediaService.videoUrl(storageKey: string): string`.

- [ ] **Step 1: Write failing unit tests** with small fixture MP4s generated once into `apps/api/test/fixtures/video/` (3 s, 30 s, 95 s 64×114 H.264 clips made with ffmpeg on the dev machine and committed, each < 200 KB; an `.m4a` audio-only file; a JPEG renamed `.mp4`; a 30 s clip with a `udta/©xyz` location box): 30 s → ok with durationMs ≈ 30000 and width/height read from `tkhd`; 3 s → `too_short`; 95 s → `too_long`; audio-only → `not_video` (no `vide` handler in any `trak/mdia/hdlr`); JPEG → `not_video`; size over `maxBytes` → `too_large`; the location clip → output buffer contains no `©xyz` bytes and still parses with the same duration.
- [ ] **Step 2: Run** `pnpm --filter api test -- video-processor` → FAIL.
- [ ] **Step 3: Implement** box walking (reuse/extend the walker in `audio-processor.ts`; export it rather than copying). Strip metadata by overwriting `udta` and `meta` box types under `moov` with `free` (same size, no offsets change). Worker: `reel_video` → `processVideo`, store clean copy, mark ready with `durationMs/width/height`, no image variants; reject reasons stored in `rejectReason`.
- [ ] **Step 4: Run** unit tests and `pnpm --filter api test:e2e -- media` → PASS.
- [ ] **Step 5: Commit** `feat(api): reel video checks in the media worker`.

### Task 4: Posting, editing, deleting and seller stats

**Files:** Create `apps/api/src/modules/reels/{reels.module,reels.controller,reels.service}.ts`, `apps/api/test/reels.e2e-spec.ts`; modify `apps/api/src/modules/index.ts`; extend `apps/api/test/support/media.ts` with a helper that creates a ready `reel_video`/`reel_cover` asset.

**Interfaces:**

- Consumes: Tasks 1–3; `ReviewsService.summaries('productId', ids)`; `ShopChatService.forReel(reelId)` (shop chat plan); catalog visibility via `CatalogService` (not raw tables).
- Produces routes (flag `reels`):
  - `GET /reels/config` (public) → `ReelsConfig`
  - `POST /seller/reels` → `201 ReelSellerView`. Errors: `403 shop_not_active`, `400 invalid_media` (not the seller's ready asset of the right purpose), `400 invalid_products` (not own/visible), `429 reel_daily_limit`. Idempotency-Key header honoured like other create routes.
  - `PATCH /seller/reels/:id` → `ReelSellerView`; writes a `ReelEdit { before, after }` row in the same transaction.
  - `DELETE /seller/reels/:id` → `204`; sets `deletedAt`, calls `MediaService.deleteFiles([videoMediaId, coverMediaId])`.
  - `GET /seller/reels` → `{ items: ReelSellerView[] }` newest first; `stats.follows` = `ShopFollow` count with `sourceReelId`, `stats.chats` = `ShopChatService.forReel`.
  - `ReelsService.visibleWhere(): Prisma.ReelWhereInput` = `{ deletedAt: null, moderationStatus: 'live', seller: { status: 'active' } }` — the single definition used by every buyer-facing query.

- [ ] **Step 1: Write failing e2e tests:**
  - `active shop posts a reel with 2 own products → 201, status live`
  - `draft or kyc_pending shop → 403 shop_not_active`
  - `another shop's product → 400 invalid_products`; `held product → 400 invalid_products`
  - `someone else's video asset / a product_photo asset as videoId → 400 invalid_media`
  - `11th reel in the same IST day → 429 reel_daily_limit` (10 succeed)
  - `edit caption → ReelEdit row with before/after; edit by non-owner → 404 reel_not_found`
  - `delete → gone from GET /seller/reels and storage delete called for both files`
  - `stats.follows counts follows with sourceReelId`
- [ ] **Step 2: Run** `pnpm --filter api test:e2e -- reels.e2e` → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(api): post, edit and delete reels`.

### Task 5: Feed, views, likes, taps, follow source

**Files:** Create `apps/api/src/modules/reels/reels-feed.service.ts`, `apps/api/test/reels-feed.e2e-spec.ts`; modify `reels.controller.ts`, `profiles.service.ts` (`follow(userId, handle, sourceReelId?)`), `content/social.controller.ts` (accept optional `{ sourceReelId }` body, ignored unless the reel belongs to that shop).

**Interfaces:**

- Produces routes (flag `reels`; auth optional on reads):
  - `GET /reels/feed?lat&lng&radiusKm&cursor` → `{ items: ReelView[]; next: string|null }`, page 10.
  - `GET /reels/:id` → `ReelView` (404 `reel_not_found` if not visible).
  - `POST /reels/:id/view` body `reelViewSchema` → `204` (signed-out uses `deviceId`; upsert `ReelView` row for today; `viewCount` incremented only on the first row per viewer per day).
  - `PUT /reels/:id/like`, `DELETE /reels/:id/like` → `{ likes: number; liked: boolean }` (auth; idempotent).
  - `POST /reels/:id/product-tap` body `{ productId }` → `204`.
- Feed order (one SQL query, cursor-encoded like `DiscoveryService.feed`):
  1. Reels from shops the signed-in viewer follows, created in the last 14 days, not completed by this viewer in the last 7 days, newest first.
  2. Then visible reels whose shop `approx_location` is within `radiusKm` of the origin (same origin rule as `DiscoveryService.origin`), not completed by this viewer in the last 7 days, ordered by
     `score = 0.6 * (likeCount + 2*productTapCount + 1) / (viewCount + 10) + 0.4 * exp(-age_hours / 72)`, ties by id.
  - "Completed by this viewer" uses `viewerKey` = `u:<userId>` if signed in else `d:<deviceId>` passed as `deviceId` query param on the feed too (add to `reelFeedQuerySchema`).

- [ ] **Step 1: Write failing e2e tests:**
  - `followed shop's new reel comes before a nearer unfollowed shop's reel`
  - `shop outside radius is excluded from part 2`
  - `reel completed today is not returned again; one viewed but not completed still is`
  - `held, removed, deleted reels and reels of suspended shops never appear` (feed and `GET /reels/:id`)
  - `tagged product that is paused is left out of products[]; reel still returned`
  - `products[].rating comes from live reviews only`
  - `like twice → likes 1; unlike → 0`
  - `view counted once per viewer per day`
  - `follow with sourceReelId of another shop's reel → follow saved with sourceReelId null`
  - `cursor pages don't repeat items`
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.** Counter updates for views/taps go through a BullMQ job batching increments every 30 s (don't update `reels` on every request).
- [ ] **Step 4: Run** → PASS; check `EXPLAIN` of the feed query uses `reels_moderation_status_created_at_idx` and the shop location index; record p95 with 1,000 seeded reels (< 200 ms target like the home feed).
- [ ] **Step 5: Commit** `feat(api): reels feed, likes and views`.

### Task 6: Moderation, reports, share links, privacy

**Files:** Create `apps/api/src/modules/reels/reels-admin.controller.ts`; modify `trust/reports.service.ts`, `content/web.controller.ts` (share page for `/r/:id`), `privacy/privacy.service.ts`; tests in `reels.e2e-spec.ts`, `trust.e2e-spec.ts`, `privacy.e2e-spec.ts`.

**Interfaces:**

- Produces staff routes:
  - `GET /admin/reels?status=&shop=&cursor=` → newest first, with open report count.
  - `GET /admin/reels/:id` → reel, video URL, caption, products, `ReelEdit` history, reports.
  - `POST /admin/reels/:id/moderation` body `{ status: 'live'|'held'|'removed'; reason: string(5..500) }` → audited `reel.moderation`; `held` shows `reason` to the seller as `heldReason`.
- Reports: target `reel` accepted for visible reels; when open reports on a reel from **distinct reporters** reach `REELS_AUTOHIDE_REPORTS`, set `moderationStatus = 'held'` with `heldReason = 'auto_hidden_reports'`. No `AdminAuditLog` row (it needs a real `adminId`); the open reports and `heldReason` are the record, and the console shows "Hidden automatically after N reports".
- Privacy: wipe sets `deletedAt` on the person's shop's reels (media files already removed by the existing owner-media cleanup), deletes their `ReelLike` rows and `ReelView` rows with `viewerKey = 'u:<id>'`; export lists their reels and likes.
- Share: `/r/:id` web page with Open Graph cover image and caption, "no longer available" when not visible.

- [ ] **Step 1: Write failing tests:** `third distinct reporter auto-hides; two reports from one person don't`; `staff hold → seller sees heldReason, buyers can't see it; restore to live → visible again; both audited`; `non-staff → 401/403 on admin routes`; `/r/:id` shows OG tags for a live reel and "no longer available" for a removed one; privacy wipe hides the seller's reels and removes the buyer's likes.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(api): reel moderation, reports, share links, privacy`.

### Task 7: Mobile — posting a reel

**Files:** Create `apps/mobile/src/features/reels/{api.ts,useVideoUpload.ts,PostReelScreen.tsx}` (+ tests), route `apps/mobile/app/reel-new.tsx`; modify `(tabs)/create.tsx` ("Post a reel" for active shops when flag on), `app.config.ts` (plugins for `react-native-compressor`, `expo-video`), `package.json`, locales.

**Interfaces:**

- Consumes: `GET /reels/config`, `POST /seller/reels`, media upload tickets (`createUpload` with purposes `reel_video`/`reel_cover`).
- Produces: `useVideoUpload(config: ReelsConfig): { pick(source: 'camera'|'library'): Promise<void>; state: 'idle'|'checking'|'compressing'|'uploading'|'ready'|'error'; progress: number; error: 'too_long'|'too_short'|'too_large'|'failed'|null; videoId: string|null; coverId: string|null; retry(): void }`.

- [ ] **Step 1: Write failing Jest tests** (mock the native modules): picked clip of `config.maxSeconds + 1` s → `error 'too_long'` without uploading; of 4 s → `'too_short'`; normal clip → calls compressor with `{ maxSize: 1280, bitrate: 2_000_000 }` then uploads video and cover, ends `ready`; upload failure → `error 'failed'`, `retry()` re-uploads without re-picking. `PostReelScreen` disables Post until ready and ≥ 0 products chosen; product picker caps at 5; caption counter at 300.
- [ ] **Step 2: Run** `pnpm --filter mobile test -- reels` → FAIL.
- [ ] **Step 3: Implement.** Camera recording uses `videoMaxDuration: config.maxSeconds`; library clips longer than the limit are rejected with the `reels.tooLong` message (no trim UI in this release). Cover from `expo-video-thumbnails` at 0.5 s, seller can pick another frame from 3 offered. Keep the compressed file and upload ticket in the screen's state so a failed or interrupted upload retries without recompressing; if the app is killed, the seller starts again (no background upload service in this release).
- [ ] **Step 4: Run** tests → PASS; `npx expo prebuild --clean` and a dev build on Android succeed; manual post on a real low-end Android device.
- [ ] **Step 5: Commit** `feat(mobile): post a reel`.

### Task 8: Mobile — Reels tab feed

**Files:** Create `apps/mobile/src/features/reels/{ReelsFeed.tsx,ReelCard.tsx,ProductStrip.tsx}` (+ tests), routes `apps/mobile/app/(tabs)/reels.tsx`, `apps/mobile/app/reel/[id].tsx`; modify `(tabs)/_layout.tsx` (add `reels` between `discover` and `create`, hidden when flag off), locales.

**Interfaces:**

- Consumes: Task 5/6 routes; `<AskSellerButton shopHandle context={{type:'reel', id}} />` from the shop chat plan; existing follow, share and report components/hooks.

- [ ] **Step 1: Write failing Jest tests:** only the focused item's player plays, at most 2 player instances mounted while scrolling 10 items; a player error advances to the next item; double-tap likes once; empty feed shows `reels.emptyNearby`; offline shows the offline state; removed reel route shows `reels.unavailable`; product strip hides when `products` is empty and shows "★ 4.6 · 38" from `rating`; signed-out like opens sign-in.
- [ ] **Step 2: Run** → FAIL.
- [ ] **Step 3: Implement** with `FlatList` paging (`pagingEnabled`, `windowSize 3`), `expo-video` players recycled, view report on leave (`watchedMs`, `completed`), product taps posted before navigating, `deviceId` from secure storage for signed-out viewers.
- [ ] **Step 4: Run** tests → PASS; manual check Tamil, dark, 200% text, TalkBack labels on all overlay buttons, 4G throttle on a low-end Android.
- [ ] **Step 5: Commit** `feat(mobile): reels feed`.

### Task 9: Mobile — seller's reels and stats

**Files:** Create `apps/mobile/src/features/reels/MyReels.tsx` (+ test), route `apps/mobile/app/my-reels.tsx`; link from the seller area; locales.

- [ ] **Step 1: Write failing test:** list shows status chips (live/held with reason/processing), stats numbers, edit opens caption/products form, delete asks to confirm then removes the row.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(mobile): my reels and stats`.

### Task 10: Admin console — reels

**Files:** Create `apps/admin/src/app/(console)/reels/page.tsx`, `apps/admin/src/app/(console)/reels/[id]/page.tsx` (+ tests); add nav entry; reports list links `reel` targets to `/reels/[id]`.

- [ ] **Step 1: Write failing Vitest tests:** list renders newest first with open report counts and a status filter; detail plays video, shows edit history, and Hold/Remove/Restore require a reason of ≥ 5 characters.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat(admin): recent reels and reel moderation`.

### Task 11: Whole-feature check

- [ ] **Step 1: Run** `pnpm turbo run lint test` and `pnpm --filter api test:e2e` → all PASS.
- [ ] **Step 2:** On staging (R2 + `img-staging.varorapp.com`): post a 90 s reel from a real Android phone, watch it on another phone over 4G, seek, like, follow, Ask the seller, tap a product and add to bag; report it from 3 accounts and see it auto-hide; restore from the console.
- [ ] **Step 3:** Open PR `feat: seller reels` (body ends with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`), listing the manual checks done.
