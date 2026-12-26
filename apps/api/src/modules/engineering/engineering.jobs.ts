import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { AssetsService } from './assets.service.js';

/** Every morning: our web addresses are looked at, and renewals are announced. */
@Injectable()
export class EngineeringJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EngineeringJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly assets: AssetsService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.engineering, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    await this.queue.upsertJobScheduler(
      'daily',
      { pattern: '10 9 * * *', tz: 'Asia/Kolkata' },
      { name: 'daily' },
    );
    this.worker = new Worker(QUEUES.engineering, () => this.assets.daily(), {
      connection: bullConnection(),
    });
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Engineering job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
