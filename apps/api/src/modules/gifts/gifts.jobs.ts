import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { GiftsService } from './gifts.service.js';

const SCHEDULES = [
  { name: 'unclaimed', pattern: '*/15 * * * *' },
  { name: 'clear-old', pattern: '30 3 * * *' },
] as const;

/** Gifts (prompt 28): unclaimed ones are refunded; old notes and numbers are cleared. */
@Injectable()
export class GiftsJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GiftsJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly gifts: GiftsService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.gifts, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    for (const s of SCHEDULES) {
      await this.queue.upsertJobScheduler(
        s.name,
        { pattern: s.pattern, tz: 'Asia/Kolkata' },
        { name: s.name },
      );
    }
    this.worker = new Worker(
      QUEUES.gifts,
      async (job) => {
        if (job.name === 'unclaimed') await this.gifts.cancelUnclaimed();
        if (job.name === 'clear-old') await this.gifts.clearOld();
      },
      { connection: bullConnection() },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Gift job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
