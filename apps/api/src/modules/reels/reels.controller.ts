import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createReelCommentSchema,
  createReelSchema,
  type ReelCommentPage,
  type ReelCommentView,
  type ReelFindQuery,
  reelFindQuerySchema,
  type ReelFeedPage,
  reelFeedQuerySchema,
  type ReelLikeState,
  reelProductTapSchema,
  type ReelSellerPage,
  type ReelSellerView,
  type ReelsConfig,
  type ReelView,
  reelViewSchema,
  updateReelSchema,
} from '@xatu/shared';
import { z } from 'zod';
import { IdempotencyInterceptor, Idempotent } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { FlagsService } from '../flags/flags.service.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { TokenService } from '../identity/token.service.js';
import { ReelCommentsService } from './reel-comments.service.js';
import { ReelsFeedService } from './reels-feed.service.js';
import { ReelsService } from './reels.service.js';

const listQuery = z.object({ cursor: z.string().max(200).optional() });

/**
 * Guards are per route, not on the class: a signed-in route must run AuthGuard before
 * RateLimitGuard, or a per-user limit would count by IP (class guards run first).
 */
@ApiTags('reels')
@Controller()
export class ReelsController {
  constructor(
    private readonly reels: ReelsService,
    private readonly feedService: ReelsFeedService,
    private readonly comments: ReelCommentsService,
    private readonly flags: FlagsService,
    private readonly tokens: TokenService,
  ) {}

  /**
   * Flag-gated like the rest: with reels off the app gets 404 feature_off and hides the tab. A
   * signed-in caller is checked as that person, so a partial rollout matches /me/flags.
   */
  @Get('reels/config')
  @ApiOperation({ summary: 'Reel limits (length, size, products, posts a day)' })
  async config(@Headers('authorization') authorization?: string): Promise<ReelsConfig> {
    const userId = await this.optionalUser(authorization);
    await this.flags.require('reels', userId ?? undefined);
    return this.reels.config();
  }

  // ───────────── Buyer side (signed in or not; declared before reels/:id) ─────────────

  @Get('reels/feed')
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'reels:feed', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'Reels: followed shops first (14 days), then nearby; 10 a page' })
  async feed(
    @Query(new ZodValidationPipe(reelFeedQuerySchema)) q: z.output<typeof reelFeedQuerySchema>,
    @Headers('authorization') authorization?: string,
  ): Promise<ReelFeedPage> {
    const userId = await this.optionalUser(authorization);
    await this.flags.require('reels', userId ?? undefined);
    return this.feedService.feed(q, { userId, deviceId: q.deviceId });
  }

  @Get('reels/find')
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'reels:find', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'Reels by words, by a product shown in them, or by shop (20 at most)' })
  async find(
    @Query(new ZodValidationPipe(reelFindQuerySchema)) q: ReelFindQuery,
    @Headers('authorization') authorization?: string,
  ): Promise<{ items: ReelView[] }> {
    const userId = await this.optionalUser(authorization);
    await this.flags.require('reels', userId ?? undefined);
    return { items: await this.feedService.find(q, userId) };
  }

  @Get('reels/:id/comments')
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'reels:comments', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'Comments under a reel, newest first, 20 a page' })
  async listComments(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(listQuery)) q: z.output<typeof listQuery>,
    @Headers('authorization') authorization?: string,
  ): Promise<ReelCommentPage> {
    const userId = await this.optionalUser(authorization);
    await this.requireComments(userId);
    return this.comments.list(id, userId, q.cursor);
  }

  @Post('reels/:id/comments')
  @UseGuards(AuthGuard, RateLimitGuard)
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('reels:comment')
  @RateLimit({ name: 'reels:comment', limit: 20, windowSeconds: 600, perUser: true })
  @ApiBearerAuth()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Write a comment (contact details are masked)' })
  async comment(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createReelCommentSchema))
    body: z.output<typeof createReelCommentSchema>,
  ): Promise<ReelCommentView> {
    await this.requireComments(user.id);
    return this.comments.create(user.id, id, body.body);
  }

  @Delete('reels/comments/:commentId')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'reels:comment-delete', limit: 60, windowSeconds: 600, perUser: true })
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete my comment, or any comment under my own reel' })
  async removeComment(
    @CurrentUser() user: AuthUser,
    @Param('commentId', ParseUUIDPipe) commentId: string,
  ): Promise<void> {
    // Not behind the comments flag: people can always take their own words down.
    await this.comments.remove(user.id, commentId);
  }

  @Get('reels/:id')
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'reels:one', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'One reel (404 reel_not_found when buyers cannot see it)' })
  async one(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ): Promise<ReelView> {
    const userId = await this.optionalUser(authorization);
    await this.flags.require('reels', userId ?? undefined);
    return this.feedService.one(id, userId);
  }

  @Post('reels/:id/view')
  @HttpCode(204)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'reels:view', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'I watched this reel (signed out: send deviceId)' })
  async view(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reelViewSchema)) body: z.output<typeof reelViewSchema>,
    @Headers('authorization') authorization?: string,
  ): Promise<void> {
    const userId = await this.optionalUser(authorization);
    await this.flags.require('reels', userId ?? undefined);
    await this.feedService.view(id, { userId, deviceId: body.deviceId }, body);
  }

  @Post('reels/:id/product-tap')
  @HttpCode(204)
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'reels:tap', limit: 300, windowSeconds: 60 })
  @ApiOperation({ summary: 'A product in this reel was tapped' })
  async productTap(
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reelProductTapSchema)) body: z.output<typeof reelProductTapSchema>,
    @Headers('authorization') authorization?: string,
  ): Promise<void> {
    const userId = await this.optionalUser(authorization);
    await this.flags.require('reels', userId ?? undefined);
    await this.feedService.productTap(id, body.productId, { userId, deviceId: body.deviceId });
  }

  @Put('reels/:id/like')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'reels:like', limit: 300, windowSeconds: 60 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Like a reel (safe to repeat)' })
  async like(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ReelLikeState> {
    await this.flags.require('reels', user.id);
    return this.feedService.like(user.id, id);
  }

  @Delete('reels/:id/like')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'reels:like', limit: 300, windowSeconds: 60 })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Unlike a reel (safe to repeat)' })
  async unlike(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ReelLikeState> {
    await this.flags.require('reels', user.id);
    return this.feedService.unlike(user.id, id);
  }

  // ───────────────────────────── Seller side ─────────────────────────────

  @Post('seller/reels')
  @UseGuards(AuthGuard, RateLimitGuard)
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('reels:post')
  @RateLimit({ name: 'reels:post', limit: 30, windowSeconds: 3600, perUser: true })
  @ApiBearerAuth()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Post a reel (video and cover are ready uploads)' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createReelSchema)) body: z.output<typeof createReelSchema>,
  ): Promise<ReelSellerView> {
    await this.flags.require('reels', user.id);
    return this.reels.create(user.id, body);
  }

  @Get('seller/reels')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'reels:mine', limit: 120, windowSeconds: 60, perUser: true })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'My shop reels, newest first, with stats' })
  async list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(listQuery)) q: z.output<typeof listQuery>,
  ): Promise<ReelSellerPage> {
    await this.flags.require('reels', user.id);
    return this.reels.listOwn(user.id, q.cursor);
  }

  @Patch('seller/reels/:id')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'reels:edit', limit: 60, windowSeconds: 3600, perUser: true })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change the caption or tagged products of my reel' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateReelSchema)) body: z.output<typeof updateReelSchema>,
  ): Promise<ReelSellerView> {
    await this.flags.require('reels', user.id);
    return this.reels.update(user.id, id, body);
  }

  @Delete('seller/reels/:id')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'reels:delete', limit: 60, windowSeconds: 3600, perUser: true })
  @HttpCode(204)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Delete my reel and its video files' })
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.flags.require('reels', user.id);
    await this.reels.remove(user.id, id);
  }

  private async requireComments(userId: string | null): Promise<void> {
    await this.flags.require('reels', userId ?? undefined);
    await this.flags.require('reel_comments', userId ?? undefined);
  }

  /** Public routes: a valid token makes the caller that user; anything else is signed out. */
  private async optionalUser(authorization?: string): Promise<string | null> {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
    const claims = token ? await this.tokens.verifyAccessToken(token) : null;
    return claims?.sub ?? null;
  }
}
