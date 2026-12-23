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
  type AdminDisputeView,
  decideDisputeSchema,
  DISPUTE_STATUSES,
  type DisputeStatus,
  type DisputeView,
  openDisputeSchema,
  respondDisputeSchema,
  STAFF_ROLES,
} from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from '../admin/staff.guard.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { DisputesService } from './disputes.service.js';

const idempotencyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description: '8-128 chars; reuse it for retries',
};

/** Who may decide a dispute (support can read cases but not decide them). */
export const DISPUTE_DECIDERS = ['ops', 'finance', 'admin', 'super_admin'] as const;

/** Buyer and maker side of a dispute on one order. */
@ApiTags('disputes')
@ApiBearerAuth()
@Controller()
@UseGuards(AuthGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class DisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Post('orders/:id/dispute')
  @Idempotent('disputes:open')
  @RateLimit({ name: 'disputes:open', limit: 10, windowSeconds: 3600, perUser: true })
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Report a problem with a completed order (within 48 hours)' })
  open(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(openDisputeSchema)) body: z.output<typeof openDisputeSchema>,
  ): Promise<DisputeView> {
    return this.disputes.open(user.id, id, body);
  }

  @Get('orders/:id/dispute')
  @ApiOperation({ summary: 'The case on an order, for its buyer or its maker' })
  get(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string): Promise<DisputeView> {
    return this.disputes.getForOrder(user.id, id);
  }

  @Post('orders/:id/dispute/withdraw')
  @HttpCode(200)
  @Idempotent('disputes:withdraw')
  @ApiHeader(idempotencyHeader)
  withdraw(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<DisputeView> {
    return this.disputes.withdraw(user.id, id);
  }

  @Post('orders/:id/dispute/respond')
  @HttpCode(200)
  @Idempotent('disputes:respond')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: "The maker's side, once, within 48 hours" })
  respond(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(respondDisputeSchema)) body: z.output<typeof respondDisputeSchema>,
  ): Promise<DisputeView> {
    return this.disputes.respond(user.id, id, body);
  }

  @Get('seller/disputes')
  sellerList(@CurrentUser() user: AuthUser): Promise<{ items: DisputeView[] }> {
    return this.disputes.sellerList(user.id);
  }
}

/** Ops side (the admin console in prompt 20 is the screen for these). */
@ApiTags('admin: disputes')
@ApiBearerAuth()
@Controller('admin/disputes')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class AdminDisputesController {
  constructor(private readonly disputes: DisputesService) {}

  @Get()
  @StaffRoles(...STAFF_ROLES)
  list(
    @CurrentStaff() staff: StaffUser,
    @Query('status', new ZodValidationPipe(z.enum(DISPUTE_STATUSES).optional()))
    status: DisputeStatus | undefined,
  ): Promise<{ items: AdminDisputeView[] }> {
    return this.disputes.staffList(staff, status);
  }

  @Get(':id')
  @StaffRoles(...STAFF_ROLES)
  get(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<AdminDisputeView> {
    return this.disputes.staffGet(staff, id);
  }

  @Post(':id/decide')
  @HttpCode(200)
  @StaffRoles(...DISPUTE_DECIDERS)
  @Idempotent('admin:disputes:decide')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Refund (within your refund limit) or no refund; audited' })
  decide(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideDisputeSchema)) body: z.output<typeof decideDisputeSchema>,
  ): Promise<DisputeView> {
    return this.disputes.decide(staff, id, body);
  }
}
