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
  completeOrderSchema,
  rejectOrderSchema,
  sellerCancelSchema,
  type SellerOrderView,
} from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { OrdersService, SELLER_INBOX, type SellerInboxFilter } from './orders.service.js';

const idempotencyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description: '8-128 chars; reuse it for retries',
};
const filterSchema = z.enum(
  Object.keys(SELLER_INBOX) as [SellerInboxFilter, ...SellerInboxFilter[]],
);

/** The maker's order inbox and actions. Every action is a compare-and-set on the order status. */
@ApiTags('seller orders')
@ApiBearerAuth()
@Controller('seller/orders')
@UseGuards(AuthGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class SellerOrdersController {
  constructor(private readonly orders: OrdersService) {}

  @Get()
  @ApiOperation({ summary: 'Paid orders for my shop: new (to accept), active, or done' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('filter', new ZodValidationPipe(filterSchema.default('new'))) filter: SellerInboxFilter,
  ): Promise<{ items: SellerOrderView[] }> {
    return this.orders.sellerList(user.id, filter);
  }

  @Get(':id')
  get(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SellerOrderView> {
    return this.orders.sellerGet(user.id, id);
  }

  @Post(':id/accept')
  @HttpCode(200)
  @Idempotent('seller-orders:accept')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Accept a paid order (the buyer gets their pickup / handover code)' })
  accept(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.accept(user.id, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Idempotent('seller-orders:reject')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Reject a paid order before accepting: refunded automatically' })
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(rejectOrderSchema)) body: z.output<typeof rejectOrderSchema>,
  ) {
    return this.orders.reject(user.id, id, body.reason);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Idempotent('seller-orders:cancel')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: "Can't complete an accepted order after all: full automatic refund" })
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(sellerCancelSchema)) body: z.output<typeof sellerCancelSchema>,
  ) {
    return this.orders.sellerCancel(user.id, id, body.reason);
  }

  @Post(':id/preparing')
  @HttpCode(200)
  @Idempotent('seller-orders:preparing')
  @ApiHeader(idempotencyHeader)
  preparing(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.markPreparing(user.id, id);
  }

  @Post(':id/ready')
  @HttpCode(200)
  @Idempotent('seller-orders:ready')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Ready for pickup, or out for delivery' })
  ready(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.orders.markReady(user.id, id);
  }

  @Post(':id/complete')
  @HttpCode(200)
  @Idempotent('seller-orders:complete')
  @RateLimit({ name: 'seller-orders:complete', limit: 30, windowSeconds: 60, perUser: true })
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: "Hand over: type the buyer's 6-digit code (5 tries)" })
  complete(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(completeOrderSchema)) body: z.output<typeof completeOrderSchema>,
  ) {
    return this.orders.complete(user.id, id, body.code);
  }
}
