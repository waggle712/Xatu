import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../../queue/queue.js';
import { OtpService } from './otp.service.js';

/** IST cron schedule. */
const SCHEDULES = [
  // Login-code challenges older than 24 hours (they hold phone numbers).
  { name: 'prune-otp-challenges', pattern: '40 3 * * *' },
] as const;

/** Login-code housekeeping. Not scheduled in tests; they call OtpService.pruneExpired() directly. */
@Injectable()
export class OtpJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OtpJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(private readonly otp: OtpService) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS || env.NODE_ENV === 'test') return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.otpJobs, {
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
    this.worker = new Worker(QUEUES.otpJobs, (job) => this.run(job.name), {
      connection: bullConnection(),
    });
    this.worker.on('failed', (job, err) => {
      this.logger.error(`OTP job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }

  private async run(name: string): Promise<void> {
    if (name === 'prune-otp-challenges') {
      const n = await this.otp.pruneExpired();
      if (n) this.logger.log(`Pruned ${n} login-code challenges`);
    }
  }
}
