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
  createRefundSchema,
  decideRefundSchema,
  REFUND_APPROVERS,
  type RefundView,
  STAFF_ROLES,
  type WaitingRefund,
} from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { RefundsService } from '../payments/refunds.service.js';
import { AdminRefundsService } from './admin-refunds.service.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from './staff.guard.js';

const idempotencyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description: '8-128 chars; reuse it for retries',
};

/** Staff refunds (prompt 18). The admin console (prompt 20) is the screen for these. */
@ApiTags('admin: refunds')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class AdminRefundsController {
  constructor(
    private readonly refunds: AdminRefundsService,
    private readonly sender: RefundsService,
  ) {}

  @Get('orders/:id/refunds')
  @StaffRoles(...STAFF_ROLES)
  list(@Param('id', ParseUUIDPipe) id: string): Promise<{ items: RefundView[] }> {
    return this.refunds.list(id);
  }

  @Get('refunds/waiting')
  @StaffRoles(...STAFF_ROLES)
  @ApiOperation({ summary: "Refunds Razorpay refused: the buyer's money hasn't gone back yet" })
  async waiting(): Promise<{ items: WaitingRefund[] }> {
    return { items: await this.sender.waiting() };
  }

  @Post('orders/:id/refunds')
  @StaffRoles(...STAFF_ROLES)
  @Idempotent('admin:refunds:create')
  @RateLimit({ name: 'admin:refunds', limit: 60, windowSeconds: 60, perUser: true })
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Refund all or part of a handed-over order (limits per role)' })
  create(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(createRefundSchema)) body: z.output<typeof createRefundSchema>,
  ): Promise<RefundView> {
    return this.refunds.create(staff, id, body.amountPaise, body.reason);
  }

  @Post('refunds/:id/approve')
  @HttpCode(200)
  @StaffRoles(...REFUND_APPROVERS)
  @Idempotent('admin:refunds:approve')
  @ApiHeader(idempotencyHeader)
  approve(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideRefundSchema)) body: z.output<typeof decideRefundSchema>,
  ): Promise<RefundView> {
    return this.refunds.approve(staff, id, body.reason);
  }

  @Post('refunds/:id/retry')
  @HttpCode(200)
  @StaffRoles(...REFUND_APPROVERS)
  @Idempotent('admin:refunds:retry')
  @RateLimit({ name: 'admin:refunds', limit: 60, windowSeconds: 60, perUser: true })
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Try a refund again that Razorpay refused or failed' })
  retry(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideRefundSchema)) body: z.output<typeof decideRefundSchema>,
  ): Promise<RefundView> {
    return this.refunds.retry(staff, id, body.reason);
  }

  @Post('refunds/:id/reject')
  @HttpCode(200)
  @StaffRoles(...REFUND_APPROVERS)
  @Idempotent('admin:refunds:reject')
  @ApiHeader(idempotencyHeader)
  reject(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideRefundSchema)) body: z.output<typeof decideRefundSchema>,
  ): Promise<RefundView> {
    return this.refunds.reject(staff, id, body.reason);
  }
}
