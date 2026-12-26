import { Module } from '@nestjs/common';
import { IdempotencyInterceptor } from '../../common/idempotency.js';
import { RateLimitGuard } from '../../common/rate-limit.js';
import { AdminModule } from '../admin/admin.module.js';
import { MediaModule } from '../media/media.module.js';
import { CommsService } from './comms.service.js';
import { FilesService } from './files.service.js';
import { HiringService } from './hiring.service.js';
import { HomeService } from './home.service.js';
import { HrController } from './hr.controller.js';
import { LiveService } from './live.service.js';
import { NoticesService } from './notices.service.js';
import { OrgService } from './org.service.js';
import { PeopleController } from './people.controller.js';
import { PeopleJobs } from './people.jobs.js';
import { PeopleService } from './people.service.js';
import { PointsService } from './points.service.js';
import { ReportsService } from './reports.service.js';
import { ReviewsService } from './reviews.service.js';
import { ScopeService } from './scope.service.js';
import { SettingsService } from './settings.service.js';
import { TasksService } from './tasks.service.js';
import { TimeService } from './time.service.js';
import { WorkController } from './work.controller.js';

/**
 * The company's own team: who works here, what each may do, and their daily work (tasks, points,
 * time, HR and reviews). Owns those tables; signing in and the audit log stay with the admin
 * module.
 */
@Module({
  imports: [AdminModule, MediaModule],
  controllers: [PeopleController, WorkController, HrController],
  providers: [
    CommsService,
    FilesService,
    HiringService,
    HomeService,
    LiveService,
    NoticesService,
    OrgService,
    PeopleJobs,
    PeopleService,
    PointsService,
    ReportsService,
    ReviewsService,
    ScopeService,
    SettingsService,
    TasksService,
    TimeService,
    RateLimitGuard,
    IdempotencyInterceptor,
  ],
  exports: [FilesService, NoticesService, TasksService],
})
export class PeopleModule {}
