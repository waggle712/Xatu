import { Module } from '@nestjs/common';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { AdminModule } from '../admin/admin.module.js';
import { OrgService } from './org.service.js';
import { PeopleController } from './people.controller.js';
import { PeopleService } from './people.service.js';

/**
 * The company's own team: employees, departments, designations, who reports to whom, and what
 * each person may do. Owns those tables; signing in and the audit log stay with the admin module.
 */
@Module({
  imports: [AdminModule],
  controllers: [PeopleController],
  providers: [PeopleService, OrgService, RateLimitGuard, IdempotencyInterceptor],
  exports: [PeopleService],
})
export class PeopleModule {}
