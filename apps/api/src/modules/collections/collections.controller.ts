import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type CollectionSellerView,
  type CollectionsQuery,
  collectionsQuerySchema,
  type CollectionView,
  type CreateCollection,
  createCollectionSchema,
  type UpdateCollection,
  updateCollectionSchema,
} from '@xatu/shared';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { FlagsService } from '../flags/flags.service.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { TokenService } from '../identity/token.service.js';
import { CollectionsService } from './collections.service.js';

/** Photos with product dots, behind the `collections` flag. */
@ApiTags('collections')
@Controller()
export class CollectionsController {
  constructor(
    private readonly collections: CollectionsService,
    private readonly flags: FlagsService,
    private readonly tokens: TokenService,
  ) {}

  @Get('collections')
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'collections:list', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: 'Photos with several products marked in them (20 at most)' })
  async list(
    @Query(new ZodValidationPipe(collectionsQuerySchema)) q: CollectionsQuery,
    @Headers('authorization') authorization?: string,
  ): Promise<{ items: CollectionView[] }> {
    await this.requireOn(authorization);
    return this.collections.list(q);
  }

  @Get('collections/:id')
  @UseGuards(RateLimitGuard)
  @RateLimit({ name: 'collections:one', limit: 600, windowSeconds: 60 })
  async one(
    @Param('id', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization?: string,
  ): Promise<CollectionView> {
    await this.requireOn(authorization);
    return this.collections.one(id);
  }

  @Get('seller/collections')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'collections:mine', limit: 120, windowSeconds: 60, perUser: true })
  @ApiBearerAuth()
  async mine(@CurrentUser() user: AuthUser): Promise<{ items: CollectionSellerView[] }> {
    await this.flags.require('collections', user.id);
    return this.collections.listOwn(user.id);
  }

  @Post('seller/collections')
  @UseGuards(AuthGuard, RateLimitGuard)
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('collections:post')
  @RateLimit({ name: 'collections:post', limit: 30, windowSeconds: 3600, perUser: true })
  @ApiBearerAuth()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Post a photo with my own products marked in it (staff approve it)' })
  async create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createCollectionSchema)) body: CreateCollection,
  ): Promise<CollectionSellerView> {
    await this.flags.require('collections', user.id);
    return this.collections.create(user.id, body);
  }

  @Put('seller/collections/:id')
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'collections:edit', limit: 60, windowSeconds: 3600, perUser: true })
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Change the text, products or dots (staff approve it again)' })
  async update(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(updateCollectionSchema)) body: UpdateCollection,
  ): Promise<CollectionSellerView> {
    await this.flags.require('collections', user.id);
    return this.collections.update(user.id, id, body);
  }

  @Delete('seller/collections/:id')
  @HttpCode(204)
  @UseGuards(AuthGuard, RateLimitGuard)
  @RateLimit({ name: 'collections:delete', limit: 60, windowSeconds: 3600, perUser: true })
  @ApiBearerAuth()
  async remove(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.flags.require('collections', user.id);
    await this.collections.remove(user.id, id);
  }

  /** A signed-in caller is checked as that person, so a partial rollout matches /me/flags. */
  private async requireOn(authorization?: string): Promise<void> {
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
    const claims = token ? await this.tokens.verifyAccessToken(token) : null;
    await this.flags.require('collections', claims?.sub);
  }
}
