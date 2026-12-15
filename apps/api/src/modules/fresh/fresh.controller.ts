import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { freshQuerySchema, postBatchSchema, type FreshRail, type MyBatch } from '@xatu/shared';
import type { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { TokenService } from '../identity/token.service.js';
import { FreshService } from './fresh.service.js';

@ApiTags('fresh')
@Controller()
@UseGuards(RateLimitGuard)
export class FreshController {
  constructor(
    private readonly fresh: FreshService,
    private readonly tokens: TokenService,
  ) {}

  @Get('fresh')
  @RateLimit({ name: 'fresh:rail', limit: 600, windowSeconds: 60 })
  @ApiOperation({ summary: "Today's batches within 5 km, by ready time (Fresh Today)" })
  async rail(
    @Query(new ZodValidationPipe(freshQuerySchema)) q: z.output<typeof freshQuerySchema>,
    @Headers('authorization') authorization?: string,
  ): Promise<FreshRail> {
    // Signed in or not; a signed-in person gets their rollout bucket.
    const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : undefined;
    const claims = token ? await this.tokens.verifyAccessToken(token) : null;
    return this.fresh.rail(q, claims?.sub ?? null);
  }

  @Post('seller/batches')
  @UseGuards(AuthGuard)
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('fresh:post')
  @RateLimit({ name: 'fresh:post', limit: 30, windowSeconds: 3600, perUser: true })
  @ApiBearerAuth()
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Post a batch: photo, how many, ready when' })
  post(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(postBatchSchema)) body: z.output<typeof postBatchSchema>,
  ): Promise<MyBatch> {
    return this.fresh.post(user.id, body);
  }

  @Get('seller/batches')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'My batches today' })
  mine(@CurrentUser() user: AuthUser): Promise<MyBatch[]> {
    return this.fresh.mine(user.id);
  }

  @Post('seller/batches/:id/close')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Stop showing a batch (stock stays as it is)' })
  close(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<MyBatch> {
    return this.fresh.close(user.id, id);
  }
}
