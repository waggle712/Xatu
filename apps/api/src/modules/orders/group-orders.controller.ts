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
import { createGroupOrderSchema, rejectOrderSchema } from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { GroupOrdersService } from './group-orders.service.js';

const idempotencyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description: '8-128 chars; reuse it for retries',
};
const tokenSchema = z.string().max(80);
const slotsQuery = z.strictObject({
  shop: z.string().min(3).max(40),
  closesAt: z.iso.datetime({ offset: true }),
});

/** Order Together (prompt 29): start, share, join and cancel a group order. */
@ApiTags('group orders')
@ApiBearerAuth()
@Controller('group-orders')
@UseGuards(AuthGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class GroupOrdersController {
  constructor(private readonly groups: GroupOrdersService) {}

  @Get('slots')
  @ApiOperation({ summary: 'Pickup times a group closing then can offer' })
  slots(
    @CurrentUser() user: AuthUser,
    @Query(new ZodValidationPipe(slotsQuery)) q: z.output<typeof slotsQuery>,
  ) {
    return this.groups.slots(user.id, q.shop, q.closesAt);
  }

  @Post()
  @Idempotent('group-orders:create')
  @ApiHeader(idempotencyHeader)
  @RateLimit({ name: 'group-orders:create', limit: 10, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Start a group order at one maker (pickup, one time)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createGroupOrderSchema))
    body: z.output<typeof createGroupOrderSchema>,
  ) {
    return this.groups.create(user.id, body);
  }

  @Get(':token')
  @ApiOperation({ summary: 'A group order by its share token' })
  get(
    @CurrentUser() user: AuthUser,
    @Param('token', new ZodValidationPipe(tokenSchema)) token: string,
  ) {
    return this.groups.get(user.id, token);
  }

  @Post(':token/join')
  @HttpCode(200)
  @RateLimit({ name: 'group-orders:join', limit: 30, windowSeconds: 3600 })
  @ApiOperation({ summary: 'Join a group order (free; safe to repeat)' })
  join(
    @CurrentUser() user: AuthUser,
    @Param('token', new ZodValidationPipe(tokenSchema)) token: string,
  ) {
    return this.groups.join(user.id, token);
  }

  @Post(':token/cancel')
  @HttpCode(200)
  @Idempotent('group-orders:cancel')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'The organiser cancels before the close (members refunded in full)' })
  cancel(
    @CurrentUser() user: AuthUser,
    @Param('token', new ZodValidationPipe(tokenSchema)) token: string,
  ) {
    return this.groups.cancel(user.id, token);
  }
}

/** The maker's combined order, once the group has closed. One tap acts on every member order. */
@ApiTags('seller orders')
@ApiBearerAuth()
@Controller('seller/group-orders')
@UseGuards(AuthGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class SellerGroupOrdersController {
  constructor(private readonly groups: GroupOrdersService) {}

  @Get(':id')
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.groups.sellerView(user.id, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @Idempotent('seller-group-orders:reject')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Reject the whole group (every paid member refunded in full)' })
  reject(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(rejectOrderSchema)) body: z.output<typeof rejectOrderSchema>,
  ) {
    return this.groups.sellerAct(user.id, id, 'reject', body.reason);
  }

  @Post(':id/:action')
  @HttpCode(200)
  @Idempotent('seller-group-orders:act')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Accept / start / mark ready every member order' })
  act(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('action', new ZodValidationPipe(z.enum(['accept', 'preparing', 'ready'])))
    action: 'accept' | 'preparing' | 'ready',
  ) {
    return this.groups.sellerAct(user.id, id, action);
  }
}
