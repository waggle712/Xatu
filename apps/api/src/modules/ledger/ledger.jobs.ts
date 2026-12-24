import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { LedgerService } from './ledger.service.js';
import { ReconciliationService } from './reconciliation.service.js';
import { SettlementsService } from './settlements.service.js';

/**
 * Every job here is safe to repeat, so a failed one (Razorpay or the database down) is tried again
 * after 5, 10, 20 … minutes, still the same night. Without this a day's Razorpay report was lost.
 */
const RETRY = { attempts: 6, backoff: { type: 'exponential', delay: 5 * 60_000 } } as const;

/** Nightly money jobs, on India time (the database is UTC). */
@Injectable()
export class LedgerJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LedgerJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly settlements: SettlementsService,
    private readonly reconciliation: ReconciliationService,
    private readonly ledger: LedgerService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.ledgerNightly, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    await this.queue.upsertJobScheduler(
      'settlements',
      { pattern: '0 1 * * *', tz: 'Asia/Kolkata' },
      { name: 'settlements', opts: RETRY },
    );
    await this.queue.upsertJobScheduler(
      'reconciliation',
      { pattern: '0 2 * * *', tz: 'Asia/Kolkata' },
      { name: 'reconciliation', opts: RETRY },
    );
    // Runs even without Razorpay keys: every captured payment, placed order and refund is posted.
    await this.queue.upsertJobScheduler(
      'completeness',
      { pattern: '30 2 * * *', tz: 'Asia/Kolkata' },
      { name: 'completeness', opts: RETRY },
    );
    this.worker = new Worker(
      QUEUES.ledgerNightly,
      async (job) => {
        if (job.name === 'settlements') return this.settlements.createBatches(new Date());
        if (job.name === 'completeness') return this.ledger.backfill();
        // Yesterday's report (Razorpay settles about T+2; the T+3 check catches what's missing).
        if (job.name === 'reconciliation' && env.RAZORPAY_KEY_ID) {
          return this.reconciliation.reconcile(new Date(Date.now() - 86_400_000));
        }
        return undefined;
      },
      { connection: bullConnection() },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Nightly ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
