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
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import {
  ADMIN_ROUTE_ROLES as R,
  type AdminReelDetail,
  type AdminReelPage,
  adminReelsQuerySchema,
  type ReelModeration,
  reelModerationSchema,
} from '@xatu/shared';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from '../admin/staff.guard.js';
import { ReelsAdminService } from './reels-admin.service.js';

/** Staff routes for reels (roles: ADMIN_ROUTE_ROLES). Not behind the reels flag: staff can always act. */
@ApiTags('admin: reels')
@ApiBearerAuth()
@Controller('admin/reels')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
@RateLimit({ name: 'admin:reels', limit: 300, windowSeconds: 60, perUser: true })
export class ReelsAdminController {
  constructor(private readonly admin: ReelsAdminService) {}

  @Get()
  @StaffRoles(...R['GET /admin/reels'])
  list(
    @Query(new ZodValidationPipe(adminReelsQuerySchema))
    q: ReturnType<typeof adminReelsQuerySchema.parse>,
  ): Promise<AdminReelPage> {
    return this.admin.list(q);
  }

  @Get(':id')
  @StaffRoles(...R['GET /admin/reels/:id'])
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<AdminReelDetail> {
    return this.admin.detail(id);
  }

  @Post(':id/moderation')
  @HttpCode(201)
  @StaffRoles(...R['POST /admin/reels/:id/moderation'])
  @Idempotent('admin:reels:moderation')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  moderate(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reelModerationSchema)) body: ReelModeration,
  ) {
    return this.admin.moderate(staff, id, body.status, body.reason);
  }
}
