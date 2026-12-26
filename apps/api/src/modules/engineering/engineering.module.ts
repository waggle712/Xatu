import { Module } from '@nestjs/common';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { AdminModule } from '../admin/admin.module.js';
import { PeopleModule } from '../people/people.module.js';
import { AssetsService } from './assets.service.js';
import { BugsService } from './bugs.service.js';
import { CodeService } from './code.service.js';
import { CostsService } from './costs.service.js';
import { EngineeringController } from './engineering.controller.js';
import { EngineeringJobs } from './engineering.jobs.js';
import { IncidentsService } from './incidents.service.js';
import { OverviewService } from './overview.service.js';
import { ReleasesService } from './releases.service.js';

/**
 * How the product is built and run: bugs, releases, deployments, incidents, servers and costs.
 * Reads GitHub, changes nothing outside our own database.
 */
@Module({
  imports: [AdminModule, PeopleModule],
  controllers: [EngineeringController],
  providers: [
    AssetsService,
    BugsService,
    CodeService,
    CostsService,
    EngineeringJobs,
    IncidentsService,
    OverviewService,
    ReleasesService,
    RateLimitGuard,
    IdempotencyInterceptor,
  ],
})
export class EngineeringModule {}
