import {
  Body,
  Controller,
  Get,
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
  productModerationSchema,
  sellerStatusSchema,
} from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminConsoleService } from './admin-console.service.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from './staff.guard.js';

const q = z.string().trim().max(80).optional();
const cursor = z.string().uuid().optional();
const usersQuery = z.object({ q, cursor });
const sellersQuery = z.object({ q, cursor, status: sellerStatusSchema.optional() });
const ordersQuery = z.object({ q, cursor, status: orderStatusSchema.optional() });
const settlementsQuery = z.object({
  cursor,
  status: z.enum(['pending_approval', 'approved', 'exported', 'paid', 'cancelled']).optional(),
});
const cursorQuery = z.object({ cursor });
const moderationQuery = z.object({
  moderation: z.enum(['pending', 'live', 'held', 'removed']).default('held'),
  cursor: z.string().uuid().optional(),
});

/** The admin console's lists and product moderation (prompt 20). Roles: ADMIN_ROUTE_ROLES. */
@ApiTags('admin: console')
@ApiBearerAuth()
@Controller('admin')
@UseGuards(StaffGuard, RateLimitGuard)
@UseInterceptors(IdempotencyInterceptor)
@RateLimit({ name: 'admin:console', limit: 300, windowSeconds: 60, perUser: true })
export class AdminConsoleController {
  constructor(private readonly console: AdminConsoleService) {}

  @Get('users')
  @StaffRoles(...R['GET /admin/users'])
  users(@Query(new ZodValidationPipe(usersQuery)) q: z.output<typeof usersQuery>) {
    return this.console.users(q.q, q.cursor);
  }

  @Get('sellers')
  @StaffRoles(...R['GET /admin/sellers'])
  sellers(@Query(new ZodValidationPipe(sellersQuery)) q: z.output<typeof sellersQuery>) {
    return this.console.sellers(q.status, q.q, q.cursor);
  }

  @Get('orders')
  @StaffRoles(...R['GET /admin/orders'])
  orders(@Query(new ZodValidationPipe(ordersQuery)) q: z.output<typeof ordersQuery>) {
    return this.console.orders(q.status, q.q, q.cursor);
  }

  @Get('orders/:id')
  @StaffRoles(...R['GET /admin/orders/:id'])
  order(@Param('id', ParseUUIDPipe) id: string) {
    return this.console.order(id);
  }

  @Get('products')
  @StaffRoles(...R['GET /admin/products'])
  products(@Query(new ZodValidationPipe(moderationQuery)) q: z.output<typeof moderationQuery>) {
    return this.console.products(q.moderation, q.cursor);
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
  settlements(
    @Query(new ZodValidationPipe(settlementsQuery)) q: z.output<typeof settlementsQuery>,
  ) {
    return this.console.settlements(q.status, q.cursor);
  }

  @Get('reconciliation')
  @StaffRoles(...R['GET /admin/reconciliation'])
  reconciliation(@Query(new ZodValidationPipe(cursorQuery)) q: z.output<typeof cursorQuery>) {
    return this.console.reconciliation(q.cursor);
  }

  @Get('audit')
  @StaffRoles(...R['GET /admin/audit'])
  audit(@Query(new ZodValidationPipe(auditSearchSchema)) q: z.output<typeof auditSearchSchema>) {
    return this.console.audit(q);
  }
}
