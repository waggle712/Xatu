import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { KycService } from '../profiles/kyc.service.js';
import { DisputesService } from './disputes.service.js';
import { GrievancesService } from './grievances.service.js';

/**
 * Trust deadlines (India time): disputes the maker didn't answer go to ops (every 10 minutes),
 * KYC with an expired FSSAI licence expires (nightly; badge and payouts stop), and grievances
 * past their 48-hour / one-month deadlines are reported (daily, 09:30).
 */
@Injectable()
export class TrustJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TrustJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly disputes: DisputesService,
    private readonly kyc: KycService,
    private readonly grievances: GrievancesService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.trust, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    await this.queue.upsertJobScheduler(
      'dispute-deadlines',
      { every: 10 * 60_000 },
      { name: 'dispute-deadlines' },
    );
    await this.queue.upsertJobScheduler(
      'kyc-expiry',
      { pattern: '15 0 * * *', tz: 'Asia/Kolkata' },
      { name: 'kyc-expiry' },
    );
    await this.queue.upsertJobScheduler(
      'grievance-deadlines',
      { pattern: '30 9 * * *', tz: 'Asia/Kolkata' },
      { name: 'grievance-deadlines' },
    );
    this.worker = new Worker(
      QUEUES.trust,
      async (job) => {
        if (job.name === 'dispute-deadlines') return this.disputes.moveOverdue();
        if (job.name === 'kyc-expiry') return this.kyc.expireDue();
        if (job.name === 'grievance-deadlines') return this.grievances.checkDeadlines();
        return undefined;
      },
      { connection: bullConnection() },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Trust job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
