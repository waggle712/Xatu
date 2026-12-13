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
import { ADMIN_ROUTE_ROLES as R, auditSearchSchema, productModerationSchema } from '@xatu/shared';
import { z } from 'zod';
import { Idempotent, IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimit, RateLimitGuard } from '../../common/rate-limit.js';
import { ZodValidationPipe } from '../../common/zod-validation.pipe.js';
import { AdminConsoleService } from './admin-console.service.js';
import { CurrentStaff, StaffGuard, StaffRoles, type StaffUser } from './staff.guard.js';

const listQuery = z.object({
  q: z.string().trim().max(80).optional(),
  status: z.string().trim().max(40).optional(),
  cursor: z.string().uuid().optional(),
});
type ListQuery = z.output<typeof listQuery>;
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
  users(@Query(new ZodValidationPipe(listQuery)) q: ListQuery) {
    return this.console.users(q.q, q.cursor);
  }

  @Get('sellers')
  @StaffRoles(...R['GET /admin/sellers'])
  sellers(@Query(new ZodValidationPipe(listQuery)) q: ListQuery) {
    return this.console.sellers(q.status, q.q, q.cursor);
  }

  @Get('orders')
  @StaffRoles(...R['GET /admin/orders'])
  orders(@Query(new ZodValidationPipe(listQuery)) q: ListQuery) {
    return this.console.orders(q.status, q.q, q.cursor);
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
  settlements(@Query(new ZodValidationPipe(listQuery)) q: ListQuery) {
    return this.console.settlements(q.status, q.cursor);
  }

  @Get('reconciliation')
  @StaffRoles(...R['GET /admin/reconciliation'])
  reconciliation(@Query(new ZodValidationPipe(listQuery)) q: ListQuery) {
    return this.console.reconciliation(q.cursor);
  }

  @Get('audit')
  @StaffRoles(...R['GET /admin/audit'])
  audit(@Query(new ZodValidationPipe(auditSearchSchema)) q: z.output<typeof auditSearchSchema>) {
    return this.console.audit(q);
  }
}
