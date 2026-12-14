import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type FestivalDetail,
  type FestivalView,
  type MyPreorderWindow,
  openPreorderSchema,
} from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { FestivalsService } from './festivals.service.js';

const cityQuery = z.object({ city: z.string().trim().min(2).max(60).default('Trichy') });
const slugParam = z.string().regex(/^[a-z0-9-]{3,60}$/);

/** Festival Pre-order Calendar (prompt 27), the buyer's side. */
@ApiTags('festivals')
@ApiBearerAuth()
@Controller('festivals')
@UseGuards(AuthGuard)
export class FestivalsController {
  constructor(private readonly festivals: FestivalsService) {}

  @Get()
  @ApiOperation({ summary: 'Festivals in a city with pre-orders' })
  list(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(cityQuery)) q: z.output<typeof cityQuery>,
  ): Promise<FestivalView[]> {
    return this.festivals.list(user.id, q.city);
  }

  @Get(':slug')
  @ApiOperation({ summary: "A festival and the makers' pre-orders" })
  detail(
    @CurrentUser() user: AuthUser,
    @Param('slug', new ZodValidationPipe(slugParam)) slug: string,
  ): Promise<FestivalDetail> {
    return this.festivals.detail(user.id, slug);
  }
}

/** The maker's pre-order windows. */
@ApiTags('seller: pre-orders')
@ApiBearerAuth()
@Controller('seller/preorder-windows')
@UseGuards(AuthGuard, RateLimitGuard)
export class SellerPreordersController {
  constructor(private readonly festivals: FestivalsService) {}

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('preorder:open')
  @RateLimit({ name: 'preorder:open', limit: 30, windowSeconds: 86_400, perUser: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Open a festival pre-order window for one of my products' })
  open(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(openPreorderSchema)) body: z.output<typeof openPreorderSchema>,
  ): Promise<MyPreorderWindow> {
    return this.festivals.open(user.id, body);
  }

  @Get()
  mine(@CurrentUser() user: AuthUser): Promise<MyPreorderWindow[]> {
    return this.festivals.mine(user.id);
  }

  @Post(':id/close')
  @HttpCode(200)
  @ApiOperation({ summary: 'Stop taking pre-orders (paid ones stand)' })
  close(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MyPreorderWindow> {
    return this.festivals.close(user.id, id);
  }
}
