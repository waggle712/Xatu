import { Body, Controller, Get, Post, UseGuards, UseInterceptors } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { type FestivalMetrics, type FestivalView, festivalCampaignSchema } from '@xatu/shared';
import type { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { FestivalsService } from '../festivals/festivals.service.js';
import { StaffService } from './staff.service.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from './staff.guard.js';

/** Festival Pre-order Calendar (prompt 27): admins set up festivals; everyone sees metrics. */
@ApiTags('admin: festivals')
@ApiBearerAuth()
@Controller('admin/festivals')
@UseGuards(StaffGuard, RateLimitGuard)
export class AdminFestivalsController {
  constructor(
    private readonly festivals: FestivalsService,
    private readonly staff: StaffService,
  ) {}

  @Get()
  @StaffRoles('ops', 'support', 'finance', 'admin', 'super_admin')
  list(): Promise<FestivalView[]> {
    return this.festivals.allCampaigns();
  }

  @Get('metrics')
  @StaffRoles('ops', 'support', 'finance', 'admin', 'super_admin')
  metrics(): Promise<FestivalMetrics> {
    return this.festivals.metrics();
  }

  @Post()
  @UseInterceptors(IdempotencyInterceptor)
  @Idempotent('admin:festivals:create')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @StaffRoles('admin', 'super_admin')
  @RateLimit({ name: 'admin:festivals', limit: 30, windowSeconds: 60, perUser: true })
  create(
    @CurrentStaff() by: StaffUser,
    @Body(new ZodValidationPipe(festivalCampaignSchema))
    body: z.output<typeof festivalCampaignSchema>,
  ): Promise<FestivalView> {
    return this.festivals.createCampaign(body, (tx, id) =>
      this.staff.audit(tx, {
        adminId: by.userId,
        action: 'festival.created',
        targetType: 'festival',
        targetId: id,
        before: null,
        after: { slug: body.slug, city: body.city, startsOn: body.startsOn, endsOn: body.endsOn },
        reason: body.reason,
      }),
    );
  }
}
