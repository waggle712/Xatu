import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { OrdersService } from './orders.service.js';

/**
 * Every minute: reminds makers who haven't replied to a paid order, and cancels (with an
 * automatic refund) orders past their reply deadline. Safe to run on several workers at once.
 */
@Injectable()
export class OrderDeadlines implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrderDeadlines.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly orders: OrdersService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.orderDeadlines, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    await this.queue.upsertJobScheduler('order-deadlines', { every: 60_000 }, { name: 'run' });
    this.worker = new Worker(QUEUES.orderDeadlines, () => this.runOnce(), {
      connection: bullConnection(),
    });
    this.worker.on('failed', (_job, err) => Sentry.captureException(err));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }

  /** Exposed for tests. */
  async runOnce(now = new Date()): Promise<{ reminded: number; cancelled: number }> {
    const r = await this.orders.respondDeadlines(now);
    if (r.cancelled > 0)
      this.logger.warn(`Auto-cancelled ${r.cancelled} order(s): no reply in time`);
    return r;
  }
}
