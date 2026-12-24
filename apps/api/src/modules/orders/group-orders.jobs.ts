import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { GroupOrdersService } from './group-orders.service.js';

const SCHEDULES = [{ name: 'close-due', pattern: '*/5 * * * *' }] as const;

/** Order Together (prompt 29): due groups close every 5 minutes. */
@Injectable()
export class GroupOrdersJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GroupOrdersJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly groups: GroupOrdersService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.groupOrders, {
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
      QUEUES.groupOrders,
      async (job) => {
        if (job.name === 'close-due') await this.groups.closeDue();
      },
      { connection: bullConnection() },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Group order job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
