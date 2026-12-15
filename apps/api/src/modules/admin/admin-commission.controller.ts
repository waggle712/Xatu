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
import { decideCommissionSchema, proposeCommissionSchema } from '@xatu/shared';
import type { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminCommissionService } from './admin-commission.service.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from './staff.guard.js';

const idempotencyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description: '8-128 chars; reuse it for retries',
};

/** Commission rule changes (prompt 20): admins propose, a second admin approves. */
@ApiTags('admin: commission')
@ApiBearerAuth()
@Controller('admin/commission')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class AdminCommissionController {
  constructor(private readonly commission: AdminCommissionService) {}

  @Get()
  @StaffRoles('finance', 'admin', 'super_admin')
  list() {
    return this.commission.list();
  }

  @Post('proposals')
  @StaffRoles('admin', 'super_admin')
  @Idempotent('admin:commission:propose')
  @RateLimit({ name: 'admin:commission', limit: 20, windowSeconds: 60, perUser: true })
  @ApiHeader(idempotencyHeader)
  propose(
    @CurrentStaff() staff: StaffUser,
    @Body(new ZodValidationPipe(proposeCommissionSchema))
    body: z.output<typeof proposeCommissionSchema>,
  ) {
    return this.commission.propose(staff, body);
  }

  @Post('proposals/:id/approve')
  @StaffRoles('admin', 'super_admin')
  @Idempotent('admin:commission:approve')
  @ApiHeader(idempotencyHeader)
  approve(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideCommissionSchema))
    body: z.output<typeof decideCommissionSchema>,
  ) {
    return this.commission.decide(staff, id, 'approve', body.reason);
  }

  @Post('proposals/:id/reject')
  @StaffRoles('admin', 'super_admin')
  @Idempotent('admin:commission:reject')
  @ApiHeader(idempotencyHeader)
  reject(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(decideCommissionSchema))
    body: z.output<typeof decideCommissionSchema>,
  ) {
    return this.commission.decide(staff, id, 'reject', body.reason);
  }
}
