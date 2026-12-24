import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { EngagementService } from './engagement.service.js';

const SCHEDULES = [
  // Every hour on the hour: low-stock nudges and "post today's batch" reminders.
  { name: 'hourly', pattern: '0 * * * *' },
  // 20:00 IST daily: makers' day summary.
  { name: 'seller-summary', pattern: '0 20 * * *' },
  // Friday 18:00 IST: the opt-in "New near you this week" digest.
  { name: 'weekly-digest', pattern: '0 18 * * 5' },
] as const;

/** Scheduled engagement jobs (prompt 25). All times IST; every job checks its own flag. */
@Injectable()
export class EngagementJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EngagementJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly engagement: EngagementService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.engagement, {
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
      QUEUES.engagement,
      async (job) => {
        switch (job.name) {
          case 'hourly':
            await this.engagement.lowStockNudges();
            await this.engagement.batchReminders();
            return;
          case 'seller-summary':
            await this.engagement.sellerDailySummaries();
            return;
          case 'weekly-digest':
            await this.engagement.weeklyDigest();
            return;
        }
      },
      { connection: bullConnection() },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Engagement job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
