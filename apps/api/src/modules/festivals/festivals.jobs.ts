import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { FestivalsService } from './festivals.service.js';

const SCHEDULES = [
  { name: 'close-due', pattern: '5 * * * *' },
  { name: 'reminders', pattern: '0 9 * * *' },
] as const;

/** Festival pre-orders (prompt 27): close windows on their day; reminders at 09:00 IST. */
@Injectable()
export class FestivalsJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FestivalsJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly festivals: FestivalsService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.festivals, {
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
      QUEUES.festivals,
      async (job) => {
        if (job.name === 'close-due') await this.festivals.closeDue();
        if (job.name === 'reminders') await this.festivals.reminders();
      },
      { connection: bullConnection() },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Festival job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
