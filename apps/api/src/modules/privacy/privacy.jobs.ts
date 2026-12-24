import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { PrivacyService } from './privacy.service.js';

/** Daily at 03:00 IST: wipes accounts whose 30-day cooling-off has ended. */
@Injectable()
export class PrivacyJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrivacyJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly privacy: PrivacyService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.privacy, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    await this.queue.upsertJobScheduler(
      'account-wipes',
      { pattern: '0 3 * * *', tz: 'Asia/Kolkata' },
      { name: 'account-wipes' },
    );
    this.worker = new Worker(QUEUES.privacy, () => this.privacy.runDue(), {
      connection: bullConnection(),
    });
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Privacy job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
