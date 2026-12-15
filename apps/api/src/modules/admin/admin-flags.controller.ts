import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { flagKeySchema, isKillSwitch, setFlagSchema, type FlagKey } from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminFlagsService } from './admin-flags.service.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from './staff.guard.js';

/**
 * Feature flags and kill switches. Admins change features; ops may also flip a kill switch,
 * because stopping checkout or push campaigns during an incident can't wait for an admin.
 */
@ApiTags('admin: flags')
@ApiBearerAuth()
@Controller('admin/flags')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class AdminFlagsController {
  constructor(private readonly flags: AdminFlagsService) {}

  @Get()
  @StaffRoles('ops', 'support', 'finance', 'admin', 'super_admin')
  list() {
    return this.flags.list();
  }

  @Post(':key')
  @HttpCode(200)
  @Idempotent('admin:flags:set')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @StaffRoles('ops', 'admin', 'super_admin')
  @RateLimit({ name: 'admin:flags', limit: 30, windowSeconds: 60, perUser: true })
  set(
    @CurrentStaff() staff: StaffUser,
    @Param('key', new ZodValidationPipe(flagKeySchema)) key: FlagKey,
    @Body(new ZodValidationPipe(setFlagSchema)) body: z.output<typeof setFlagSchema>,
  ) {
    if (staff.role === 'ops' && !isKillSwitch(key)) {
      throw new AppError('forbidden', 'Only admins can change features.', HttpStatus.FORBIDDEN);
    }
    return this.flags.set(staff, key, body);
  }
}
