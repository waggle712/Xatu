import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExcludeEndpoint,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  type AdminGrievanceView,
  type AdminKycItem,
  type AdminReportItem,
  acknowledgeGrievanceSchema,
  type ConversationView,
  createGrievanceSchema,
  createReviewSchema,
  type GrievanceOfficer,
  type GrievanceView,
  kycDecisionSchema,
  kycStatusSchema,
  type KycStatus,
  type KycView,
  type RatingSummary,
  replyReviewSchema,
  resolveGrievanceSchema,
  resolveReportSchema,
  type ReviewView,
  type ShopMessageView,
} from '@xatu/shared';
import type { Response } from 'express';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from '../admin/staff.guard.js';
import { grievanceOfficerHtml, previewCsp } from '../content/web-preview.js';
import type { AuthUser } from '../identity/auth-user.js';
import { AuthGuard, CurrentUser } from '../identity/auth.guard.js';
import { GrievancesService } from './grievances.service.js';
import { KycReviewService } from './kyc-review.service.js';
import { ReportsService } from './reports.service.js';
import { ReviewsService } from './reviews.service.js';

const idempotencyHeader = {
  name: 'Idempotency-Key',
  required: true,
  description: '8-128 chars; reuse it for retries',
};
const cursorSchema = z.string().datetime().optional();
type ReviewPage = { summary: RatingSummary; items: ReviewView[]; nextCursor: string | null };

/** Reviews: public lists, the buyer writes, the maker replies once. */
@ApiTags('reviews')
@Controller()
@UseGuards(RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Get('products/:id/reviews')
  forProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('before', new ZodValidationPipe(cursorSchema)) before?: string,
  ): Promise<ReviewPage> {
    return this.reviews.forProduct(id, before);
  }

  @Get('shops/:handle/reviews')
  forShop(
    @Param('handle') handle: string,
    @Query('before', new ZodValidationPipe(cursorSchema)) before?: string,
  ): Promise<ReviewPage> {
    return this.reviews.forShop(handle.toLowerCase(), before);
  }

  @Post('reviews')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Idempotent('reviews:create')
  @RateLimit({ name: 'reviews:create', limit: 30, windowSeconds: 3600, perUser: true })
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Review an item of a completed order (once, within 30 days)' })
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createReviewSchema)) body: z.output<typeof createReviewSchema>,
  ): Promise<ReviewView> {
    return this.reviews.create(user.id, body);
  }

  @Get('me/reviews')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'My reviews on the given order items' })
  mine(
    @CurrentUser() user: AuthUser,
    @Query(
      'items',
      new ZodValidationPipe(
        z
          .string()
          .transform((s) => s.split(','))
          .pipe(z.array(z.string().uuid()).max(50)),
      ),
    )
    items: string[],
  ): Promise<{ items: ReviewView[] }> {
    return this.reviews.mineForItems(user.id, items).then((r) => ({ items: r }));
  }

  @Post('reviews/:id/reply')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Idempotent('reviews:reply')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: "The maker's one reply" })
  reply(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(replyReviewSchema)) body: z.output<typeof replyReviewSchema>,
  ): Promise<ReviewView> {
    return this.reviews.reply(user.id, id, body.body);
  }
}

/** The grievance officer (public) and the grievance form (signed in). */
@ApiTags('grievances')
@Controller()
@UseGuards(RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class GrievancesController {
  constructor(private readonly grievances: GrievancesService) {}

  @Get('grievance-officer')
  officer(): GrievanceOfficer {
    return this.grievances.officer();
  }

  /** The same, as a small script-free web page (linked from the store listing and footer). */
  @Get('grievance-officer.html')
  @ApiExcludeEndpoint()
  @RateLimit({ name: 'web:grievance', limit: 120, windowSeconds: 60 })
  officerPage(@Res() res: Response): void {
    res
      .type('text/html')
      .set('Content-Security-Policy', previewCsp([]))
      .set('Cache-Control', 'public, max-age=300')
      .send(grievanceOfficerHtml(this.grievances.officer()));
  }

  @Post('grievances')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Idempotent('grievances:create')
  @RateLimit({ name: 'grievances:create', limit: 10, windowSeconds: 86_400, perUser: true })
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Raise a grievance: acknowledged in 48 hours, resolved in a month' })
  create(
    @CurrentUser() user: AuthUser,
    @Body(new ZodValidationPipe(createGrievanceSchema))
    body: z.output<typeof createGrievanceSchema>,
  ): Promise<GrievanceView> {
    return this.grievances.create(user.id, body);
  }

  @Get('me/grievances')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  mine(@CurrentUser() user: AuthUser): Promise<{ items: GrievanceView[] }> {
    return this.grievances.mine(user.id);
  }
}

/** Staff queues for KYC, reports and grievances (the admin console in prompt 20 shows these). */
@ApiTags('admin: trust')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
export class AdminTrustController {
  constructor(
    private readonly kyc: KycReviewService,
    private readonly reports: ReportsService,
    private readonly grievances: GrievancesService,
  ) {}

  @Get('kyc')
  @StaffRoles('ops', 'admin', 'super_admin')
  kycQueue(
    @CurrentStaff() staff: StaffUser,
    @Query('status', new ZodValidationPipe(kycStatusSchema.optional())) status?: KycStatus,
  ): Promise<{ items: AdminKycItem[] }> {
    return this.kyc.queue(staff, status);
  }

  @Post('kyc/:sellerId/decide')
  @HttpCode(200)
  @StaffRoles('ops', 'admin', 'super_admin')
  @Idempotent('admin:kyc:decide')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Approve (Verified badge, payouts) or reject a seller KYC; audited' })
  kycDecide(
    @CurrentStaff() staff: StaffUser,
    @Param('sellerId', ParseUUIDPipe) sellerId: string,
    @Body(new ZodValidationPipe(kycDecisionSchema)) body: z.output<typeof kycDecisionSchema>,
  ): Promise<KycView> {
    return this.kyc.decide(staff, sellerId, body);
  }

  @Get('reports')
  @StaffRoles('support', 'ops', 'admin', 'super_admin')
  reportQueue(
    @CurrentStaff() staff: StaffUser,
    @Query(
      'status',
      new ZodValidationPipe(z.enum(['open', 'reviewing', 'actioned', 'dismissed']).optional()),
    )
    status?: AdminReportItem['status'],
  ): Promise<{ items: AdminReportItem[] }> {
    return this.reports.queue(staff, status);
  }

  @Get('reports/:id/conversation')
  @StaffRoles('support', 'ops', 'admin', 'super_admin')
  reportedConversation(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<{ conversation: ConversationView; messages: ShopMessageView[] }> {
    return this.reports.conversationForStaff(staff, id);
  }

  @Post('reports/:id/resolve')
  @HttpCode(204)
  @StaffRoles('support', 'ops', 'admin', 'super_admin')
  @Idempotent('admin:reports:resolve')
  @ApiHeader(idempotencyHeader)
  @ApiOperation({ summary: 'Action (optionally hide the listing or review) or dismiss; audited' })
  async reportResolve(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resolveReportSchema)) body: z.output<typeof resolveReportSchema>,
  ): Promise<void> {
    await this.reports.resolve(staff, id, body);
  }

  @Get('grievances')
  @StaffRoles('support', 'ops', 'admin', 'super_admin')
  grievanceQueue(
    @CurrentStaff() staff: StaffUser,
    @Query('status', new ZodValidationPipe(z.enum(['open', 'acknowledged', 'resolved']).optional()))
    status?: 'open' | 'acknowledged' | 'resolved',
  ): Promise<{ items: AdminGrievanceView[] }> {
    return this.grievances.queue(staff, status);
  }

  @Post('grievances/:id/acknowledge')
  @HttpCode(200)
  @StaffRoles('support', 'ops', 'admin', 'super_admin')
  @Idempotent('admin:grievances:ack')
  @ApiHeader(idempotencyHeader)
  grievanceAck(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(acknowledgeGrievanceSchema))
    body: z.output<typeof acknowledgeGrievanceSchema>,
  ): Promise<GrievanceView> {
    return this.grievances.acknowledge(staff, id, body.note);
  }

  @Post('grievances/:id/resolve')
  @HttpCode(200)
  @StaffRoles('support', 'ops', 'admin', 'super_admin')
  @Idempotent('admin:grievances:resolve')
  @ApiHeader(idempotencyHeader)
  grievanceResolve(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resolveGrievanceSchema))
    body: z.output<typeof resolveGrievanceSchema>,
  ): Promise<GrievanceView> {
    return this.grievances.resolve(staff, id, body.resolution);
  }
}
