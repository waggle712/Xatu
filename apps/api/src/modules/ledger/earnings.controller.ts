import { Controller, Get, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { SellerEarnings } from '@xatu/shared';
import { RateLimitGuard } from '../../common/rate-limit.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { EarningsService } from './earnings.service.js';

@ApiTags('seller earnings')
@ApiBearerAuth()
@Controller('seller/earnings')
@UseGuards(AuthGuard, RateLimitGuard)
export class EarningsController {
  constructor(private readonly earnings: EarningsService) {}

  @Get()
  @ApiOperation({ summary: 'What my shop earned: waiting, on the way and paid, after deductions' })
  mine(@CurrentUser() user: AuthUser): Promise<SellerEarnings> {
    return this.earnings.forOwner(user.id);
  }
}
