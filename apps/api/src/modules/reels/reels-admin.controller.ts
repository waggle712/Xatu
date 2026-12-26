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
  type AdminReelCommentPage,
  type AdminReelDetail,
  type AdminReelPage,
  adminReelsQuerySchema,
  type ReelCommentModeration,
  reelCommentModerationSchema,
  type ReelModeration,
  reelModerationSchema,
} from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from '../admin/staff.guard.js';
import { ReelCommentsService } from './reel-comments.service.js';
import { ReelsAdminService } from './reels-admin.service.js';

const commentsQuery = z.object({ cursor: z.string().max(200).optional() });

/** Staff routes for reels (roles: ADMIN_ROUTE_ROLES). Not behind the reels flag: staff can always act. */
@ApiTags('admin: reels')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
@RateLimit({ name: 'admin:reels', limit: 300, windowSeconds: 60, perUser: true })
export class ReelsAdminController {
  constructor(
    private readonly admin: ReelsAdminService,
    private readonly comments: ReelCommentsService,
  ) {}

  @Get('reels')
  @StaffRoles(...R['GET /admin/reels'])
  list(
    @Query(new ZodValidationPipe(adminReelsQuerySchema))
    q: ReturnType<typeof adminReelsQuerySchema.parse>,
  ): Promise<AdminReelPage> {
    return this.admin.list(q);
  }

  @Get('reels/:id')
  @StaffRoles(...R['GET /admin/reels/:id'])
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<AdminReelDetail> {
    return this.admin.detail(id);
  }

  @Get('reels/:id/comments')
  @StaffRoles(...R['GET /admin/reels/:id/comments'])
  listComments(
    @Param('id', ParseUUIDPipe) id: string,
    @Query(new ZodValidationPipe(commentsQuery)) q: { cursor?: string },
  ): Promise<AdminReelCommentPage> {
    return this.comments.listForStaff(id, q.cursor);
  }

  @Post('reel-comments/:id/moderation')
  @HttpCode(201)
  @StaffRoles(...R['POST /admin/reel-comments/:id/moderation'])
  @Idempotent('admin:reel-comments:moderation')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  moderateComment(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(reelCommentModerationSchema)) body: ReelCommentModeration,
  ) {
    return this.comments.moderate(staff, id, body.status, body.reason);
  }

  @Post('reels/:id/moderation')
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
