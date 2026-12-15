import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { GiftMetrics } from '@xatu/shared';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { GiftsService } from '../gifts/gifts.service.js';
import { StaffGuard, StaffRoles } from './staff.guard.js';

const metricsQuery = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) });

/** Gift in Trichy (prompt 28): gift orders, claims, and recipients who later sign up. */
@ApiTags('admin: gifts')
@ApiBearerAuth()
@Controller('admin/gifts')
@UseGuards(StaffGuard)
export class AdminGiftsController {
  constructor(private readonly gifts: GiftsService) {}

  @Get('metrics')
  @StaffRoles('ops', 'support', 'finance', 'admin', 'super_admin')
  metrics(
    @Query(new ZodValidationPipe(metricsQuery)) q: z.output<typeof metricsQuery>,
  ): Promise<GiftMetrics> {
    return this.gifts.metrics(q.days);
  }
}
