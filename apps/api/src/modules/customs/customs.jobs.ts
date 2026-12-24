import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { CustomisationsService } from './customisations.service.js';
import { CustomsService } from './customs.service.js';

const SCHEDULES = [{ name: 'expire', pattern: '*/5 * * * *' }] as const;

/** Custom requests close 48 hours after they're made (prompt 26). */
@Injectable()
export class CustomsJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CustomsJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly customs: CustomsService,
    private readonly customisations: CustomisationsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.customs, {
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
      QUEUES.customs,
      async (job) => {
        if (job.name !== 'expire') return;
        await this.customs.expire();
        await this.customisations.expire();
      },
      { connection: bullConnection() },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Custom-request job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
