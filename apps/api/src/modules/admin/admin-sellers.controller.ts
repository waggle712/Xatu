import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  closeOrdersSchema,
  payoutHoldSchema,
  reinstateSellerSchema,
  STAFF_ROLES,
  suspendSellerSchema,
} from '@xatu/shared';
import type { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminSellersService } from './admin-sellers.service.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from './staff.guard.js';

const idempotencyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description: '8-128 chars; reuse it for retries',
};
const ADMINS = ['admin', 'super_admin'] as const;

/** Seller suspension and payout holds (prompt 20): admins only; everything audited. */
@ApiTags('admin: sellers')
@ApiBearerAuth()
@Controller('admin/sellers')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class AdminSellersController {
  constructor(private readonly sellers: AdminSellersService) {}

  @Get(':id/open-orders')
  @StaffRoles(...STAFF_ROLES)
  openOrders(@Param('id', ParseUUIDPipe) id: string) {
    return this.sellers.openOrders(id);
  }

  @Post(':id/suspend')
  @StaffRoles(...ADMINS)
  @Idempotent('admin:sellers:suspend')
  @RateLimit({ name: 'admin:sellers', limit: 30, windowSeconds: 60, perUser: true })
  @ApiHeader(idempotencyHeader)
  suspend(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(suspendSellerSchema)) body: z.output<typeof suspendSellerSchema>,
  ) {
    return this.sellers.suspend(staff, id, body);
  }

  @Post(':id/close-orders')
  @StaffRoles(...ADMINS)
  @Idempotent('admin:sellers:close-orders')
  @ApiHeader(idempotencyHeader)
  closeOrders(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(closeOrdersSchema)) body: z.output<typeof closeOrdersSchema>,
  ) {
    return this.sellers.closeOrders(staff, id, body);
  }

  @Post(':id/reinstate')
  @StaffRoles(...ADMINS)
  @Idempotent('admin:sellers:reinstate')
  @ApiHeader(idempotencyHeader)
  reinstate(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reinstateSellerSchema))
    body: z.output<typeof reinstateSellerSchema>,
  ) {
    return this.sellers.reinstate(staff, id, body.reason);
  }

  @Post(':id/payout-hold')
  @StaffRoles(...ADMINS)
  @Idempotent('admin:sellers:payout-hold')
  @ApiHeader(idempotencyHeader)
  payoutHold(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(payoutHoldSchema)) body: z.output<typeof payoutHoldSchema>,
  ) {
    return this.sellers.setPayoutHold(staff, id, body.held, body.reason);
  }
}
