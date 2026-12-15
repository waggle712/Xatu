import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { CustomMetrics } from '@xatu/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CustomsService } from '../customs/customs.service.js';
import { StaffGuard, StaffRoles } from './staff.guard.js';

const metricsQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });

/** Request a Custom (prompt 26): how many get 2+ quotes, and how many quotes become orders. */
@ApiTags('admin: custom requests')
@ApiBearerAuth()
@Controller('admin/custom-requests')
@UseGuards(StaffGuard)
export class AdminCustomsController {
  constructor(private readonly customs: CustomsService) {}

  @Get('metrics')
  @StaffRoles('ops', 'support', 'finance', 'admin', 'super_admin')
  metrics(
    @Query(new ZodValidationPipe(metricsQuery)) q: z.output<typeof metricsQuery>,
  ): Promise<CustomMetrics> {
    return this.customs.metrics(q.days);
  }
}
