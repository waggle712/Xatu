import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { FreshService } from './fresh.service.js';

/** Every minute: batches go live, sell out and close (Fresh Today). */
@Injectable()
export class FreshJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FreshJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly fresh: FreshService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.fresh, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    await this.queue.upsertJobScheduler('fresh-tick', { every: 60_000 }, { name: 'fresh-tick' });
    this.worker = new Worker(QUEUES.fresh, () => this.fresh.tick(), {
      connection: bullConnection(),
    });
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Fresh job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
