import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AcceptQuoteResult,
  createCustomRequestSchema,
  type CustomRequestView,
  type MakerRequestView,
  reportCustomRequestSchema,
  sendQuoteSchema,
} from '@xatu/shared';
import type { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { CustomsService } from './customs.service.js';

/** Request a Custom (prompt 26), the buyer's side. */
@ApiTags('custom-requests')
@ApiBearerAuth()
@Controller('custom-requests')
@UseGuards(AuthGuard, RateLimitGuard)
export class CustomRequestsController {
  constructor(private readonly customs: CustomsService) {}

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('custom:create')
  @RateLimit({ name: 'custom:create', limit: 10, windowSeconds: 86_400, perUser: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Ask nearby makers for something made (up to 3 open)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createCustomRequestSchema))
    body: z.output<typeof createCustomRequestSchema>,
  ): Promise<CustomRequestView> {
    return this.customs.create(user.id, body);
  }

  @Get()
  @ApiOperation({ summary: 'My requests and their quotes' })
  mine(@CurrentUser() user: AuthUser): Promise<CustomRequestView[]> {
    return this.customs.mine(user.id);
  }

  @Get(':id')
  one(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomRequestView> {
    return this.customs.one(user.id, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<CustomRequestView> {
    return this.customs.cancel(user.id, id);
  }

  @Post(':id/quotes/:quoteId/accept')
  @HttpCode(200)
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('custom:accept')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Choose a quote: the item goes in the bag for checkout' })
  accept(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('quoteId', ParseUUIDPipe) quoteId: string,
  ): Promise<AcceptQuoteResult> {
    return this.customs.accept(user.id, id, quoteId);
  }
}

/** Request a Custom, the maker's side: nearby requests, quotes and reports. */
@ApiTags('custom-requests')
@ApiBearerAuth()
@Controller('seller/custom-requests')
@UseGuards(AuthGuard, RateLimitGuard)
export class SellerCustomRequestsController {
  constructor(private readonly customs: CustomsService) {}

  @Get()
  @ApiOperation({ summary: 'Open requests near my shop, in my category' })
  nearby(@CurrentUser() user: AuthUser): Promise<MakerRequestView[]> {
    return this.customs.nearby(user.id);
  }

  @Get(':id')
  one(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<MakerRequestView> {
    return this.customs.nearbyOne(user.id, id);
  }

  @Post(':id/quotes')
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('custom:quote')
  @RateLimit({ name: 'custom:quote', limit: 60, windowSeconds: 3600, perUser: true })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiOperation({ summary: 'Send a quote: price, ready-by date and a note' })
  quote(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(sendQuoteSchema)) body: z.output<typeof sendQuoteSchema>,
  ): Promise<MakerRequestView> {
    return this.customs.quote(user.id, id, body);
  }

  @Post(':id/report')
  @HttpCode(204)
  @RateLimit({ name: 'custom:report', limit: 30, windowSeconds: 3600, perUser: true })
  @ApiOperation({ summary: 'Report an abusive or not-allowed request' })
  report(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reportCustomRequestSchema))
    body: z.output<typeof reportCustomRequestSchema>,
  ): Promise<void> {
    return this.customs.report(user.id, id, body);
  }
}
