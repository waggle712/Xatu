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
  auditSearchSchema,
  orderStatusSchema,
  PAYMENT_STATUSES,
  productModerationSchema,
  resolveReconciliationSchema,
  sellerStatusSchema,
} from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminConsoleService } from './admin-console.service.js';
import { AdminInsightsService } from './admin-insights.service.js';
import { AlsoWith, CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from './staff.guard.js';

const q = z.string().trim().max(80).optional();
const cursor = z.string().uuid().optional();
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d)));
/** An IST calendar day as an instant: its start, or (plus one) the start of the next. */
const istDay = (d: string, plus = 0) =>
  new Date(Date.parse(`${d}T00:00:00+05:30`) + plus * 86_400_000);
const days = z.coerce
  .number()
  .int()
  .refine((d) => [7, 30, 90].includes(d))
  .default(30);
const usersQuery = z.object({
  q,
  cursor,
  show: z.enum(['customers', 'makers', 'staff', 'suspended', 'deleted']).optional(),
  sort: z.enum(['newest', 'oldest']).optional(),
});
const sellersQuery = z.object({ q, cursor, status: sellerStatusSchema.optional() });
const ordersQuery = z.object({
  q,
  cursor,
  status: orderStatusSchema.optional(),
  mode: z.enum(['pickup', 'local_delivery', 'courier']).optional(),
  payment: z.enum(PAYMENT_STATUSES).optional(),
  /** Orders with a staff refund that waits for a second person. */
  refund: z.enum(['to_approve']).optional(),
  sellerId: z.string().uuid().optional(),
  from: day.optional(),
  to: day.optional(),
});
const settlementsQuery = z.object({
  cursor,
  sellerId: z.string().uuid().optional(),
  status: z.enum(['pending_approval', 'approved', 'exported', 'paid', 'cancelled']).optional(),
});
const reconciliationQuery = z.object({ cursor, state: z.enum(['open', 'resolved']).optional() });
const reconciliationItemsQuery = z.object({ cursor, type: z.string().max(40).optional() });
const daysQuery = z.object({ days });
const searchQuery = z.object({ q: z.string().trim().min(2).max(80) });
const moderationQuery = z.object({
  moderation: z.enum(['pending', 'live', 'held', 'removed', 'all']).default('held'),
  q,
  cursor,
});

/** The admin console's lists and product moderation (prompt 20). Roles: ADMIN_ROUTE_ROLES. */
@ApiTags('admin: console')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
@RateLimit({ name: 'admin:console', limit: 300, windowSeconds: 60, perUser: true })
export class AdminConsoleController {
  constructor(
    private readonly console: AdminConsoleService,
    private readonly insights: AdminInsightsService,
  ) {}

  @Get('overview')
  @StaffRoles(...R['GET /admin/overview'])
  overview(
    @CurrentStaff() staff: StaffUser,
    @Query(new ZodValidationPipe(daysQuery)) q: z.output<typeof daysQuery>,
  ) {
    return this.insights.overview(staff.role, q.days);
  }

  @Get('counts')
  @StaffRoles(...R['GET /admin/counts'])
  counts(@CurrentStaff() staff: StaffUser) {
    return this.insights.counts(staff.role);
  }

  @Get('search')
  @StaffRoles(...R['GET /admin/search'])
  search(
    @CurrentStaff() staff: StaffUser,
    @Query(new ZodValidationPipe(searchQuery)) q: z.output<typeof searchQuery>,
  ) {
    return this.insights.search(staff.role, q.q);
  }

  @Get('staff')
  @StaffRoles(...R['GET /admin/staff'])
  staffMembers() {
    return this.insights.staff();
  }

  @Get('users')
  @StaffRoles(...R['GET /admin/users'])
  users(@Query(new ZodValidationPipe(usersQuery)) q: z.output<typeof usersQuery>) {
    return this.console.users(q);
  }

  @Get('users/:id')
  @StaffRoles(...R['GET /admin/users/:id'])
  user(@CurrentStaff() staff: StaffUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.console.user(staff, id);
  }

  @Get('sellers')
  @StaffRoles(...R['GET /admin/sellers'])
  sellers(
    @CurrentStaff() staff: StaffUser,
    @Query(new ZodValidationPipe(sellersQuery)) q: z.output<typeof sellersQuery>,
  ) {
    return this.console.sellers(staff, q.status, q.q, q.cursor);
  }

  @Get('sellers/:id')
  @StaffRoles(...R['GET /admin/sellers/:id'])
  seller(@CurrentStaff() staff: StaffUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.console.seller(staff, id);
  }

  @Get('orders')
  @StaffRoles(...R['GET /admin/orders'])
  orders(
    @CurrentStaff() staff: StaffUser,
    @Query(new ZodValidationPipe(ordersQuery)) q: z.output<typeof ordersQuery>,
  ) {
    return this.console.orders(staff, {
      ...q,
      from: q.from ? istDay(q.from) : undefined,
      to: q.to ? istDay(q.to, 1) : undefined,
    });
  }

  @Get('orders/:id')
  @StaffRoles(...R['GET /admin/orders/:id'])
  order(@CurrentStaff() staff: StaffUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.console.order(staff, id);
  }

  @Get('products')
  @StaffRoles(...R['GET /admin/products'])
  products(@Query(new ZodValidationPipe(moderationQuery)) q: z.output<typeof moderationQuery>) {
    return this.console.products(q);
  }

  @Get('products/:id')
  @StaffRoles(...R['GET /admin/products/:id'])
  product(@CurrentStaff() staff: StaffUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.console.product(staff, id);
  }

  @Post('products/:id/moderate')
  @StaffRoles(...R['POST /admin/products/:id/moderate'])
  @Idempotent('admin:products:moderate')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  moderate(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(productModerationSchema))
    body: z.output<typeof productModerationSchema>,
  ) {
    return this.console.moderateProduct(staff, id, body.status, body.reason);
  }

  @Get('settlements')
  @StaffRoles(...R['GET /admin/settlements'])
  @AlsoWith('finance.settlements.view')
  settlements(
    @Query(new ZodValidationPipe(settlementsQuery)) q: z.output<typeof settlementsQuery>,
  ) {
    return this.console.settlements(q.status, q.cursor, q.sellerId);
  }

  @Get('settlements/:id')
  @StaffRoles(...R['GET /admin/settlements/:id'])
  @AlsoWith('finance.settlements.view')
  settlement(@Param('id', ParseUUIDPipe) id: string) {
    return this.console.settlement(id);
  }

  @Get('commission/makers')
  @StaffRoles(...R['GET /admin/commission/makers'])
  commissionByMaker(@Query(new ZodValidationPipe(daysQuery)) q: z.output<typeof daysQuery>) {
    return this.insights.commissionByMaker(q.days);
  }

  @Get('reconciliation/summary')
  @StaffRoles(...R['GET /admin/reconciliation/summary'])
  @AlsoWith('finance.reconciliation.view')
  reconciliationSummary() {
    return this.insights.reconciliationSummary();
  }

  @Get('reconciliation/items')
  @StaffRoles(...R['GET /admin/reconciliation/items'])
  @AlsoWith('finance.reconciliation.view')
  reconciliationItems(
    @Query(new ZodValidationPipe(reconciliationItemsQuery))
    q: z.output<typeof reconciliationItemsQuery>,
  ) {
    return this.insights.reconciliationItems(q.type, q.cursor);
  }

  @Get('reconciliation')
  @StaffRoles(...R['GET /admin/reconciliation'])
  @AlsoWith('finance.reconciliation.view')
  reconciliation(
    @Query(new ZodValidationPipe(reconciliationQuery)) q: z.output<typeof reconciliationQuery>,
  ) {
    return this.console.reconciliation(q.cursor, q.state === 'resolved');
  }

  @Post('reconciliation/:id/resolve')
  @HttpCode(200)
  @StaffRoles(...R['POST /admin/reconciliation/:id/resolve'])
  @Idempotent('admin:reconciliation:resolve')
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  resolveReconciliation(
    @CurrentStaff() staff: StaffUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodValidationPipe(resolveReconciliationSchema))
    body: z.output<typeof resolveReconciliationSchema>,
  ) {
    return this.console.resolveReconciliation(staff, id, body.reason);
  }

  @Get('audit')
  @StaffRoles(...R['GET /admin/audit'])
  audit(@Query(new ZodValidationPipe(auditSearchSchema)) q: z.output<typeof auditSearchSchema>) {
    return this.console.audit(q);
  }
}
