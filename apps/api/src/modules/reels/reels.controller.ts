import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  createReelSchema,
  type ReelSellerPage,
  type ReelSellerView,
  type ReelsConfig,
  updateReelSchema,
} from '@xatu/shared';
import { z } from 'zod';
import { IdempotencyInterceptor, Idempotent } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { FlagsService } from '../flags/flags.service.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { ReelsService } from './reels.service.js';

const listQuery = z.object({ cursor: z.string().max(200).optional() });

@ApiTags('reels')
@Controller()
@UseGuards(RateLimitGuard)
export class ReelsController {
  constructor(
    private readonly reels: ReelsService,
    private readonly flags: FlagsService,
  ) {}

  /** Flag-gated like the rest: with reels off the app gets 404 feature_off and hides the tab. */
  @Get('reels/config')
  @ApiOperation({ summary: 'Reel limits (length, size, products, posts a day)' })
  async config(): Promise<ReelsConfig> {
    await this.flags.require('reels');
    return this.reels.config();
  }

  @Post('seller/reels')
  @UseGuards(AuthGuard)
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
  @UseGuards(AuthGuard)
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
  @UseGuards(AuthGuard)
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
  @UseGuards(AuthGuard)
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
}
