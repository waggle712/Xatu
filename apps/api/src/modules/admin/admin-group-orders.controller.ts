import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { GroupMetrics } from '@xatu/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { GroupOrdersService } from '../orders/group-orders.service.js';
import { StaffGuard, StaffRoles } from './staff.guard.js';

const metricsQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });

/** Order Together (prompt 29): groups started, closed, and paid members per group. */
@ApiTags('admin: group orders')
@ApiBearerAuth()
@Controller('admin/group-orders')
@UseGuards(StaffGuard)
export class AdminGroupOrdersController {
  constructor(private readonly groups: GroupOrdersService) {}

  @Get('metrics')
  @StaffRoles('ops', 'support', 'finance', 'admin', 'super_admin')
  metrics(
    @Query(new ZodValidationPipe(metricsQuery)) q: z.output<typeof metricsQuery>,
  ): Promise<GroupMetrics> {
    return this.groups.metrics(q.days);
  }
}
