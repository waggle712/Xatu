import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { MediaService } from '../media/media.service.js';
import { ReelsService } from './reels.service.js';

/** IST cron schedules (Rulings 24, 26). */
const SCHEDULES = [
  // Unposted reel uploads older than 24 hours: rejected and their files deleted.
  { name: 'sweep-uploads', pattern: '20 * * * *' },
  // Watch rows older than 8 IST days.
  { name: 'prune-views', pattern: '10 4 * * *' },
] as const;

/**
 * Reel housekeeping. Not scheduled in tests (they run with workers on); the e2e tests call
 * MediaService.sweepUnattachedReelMedia() and ReelsService.pruneViews() directly.
 */
@Injectable()
export class ReelsJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReelsJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly media: MediaService,
    private readonly reels: ReelsService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS || env.NODE_ENV === 'test') return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.reelJobs, {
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
    this.worker = new Worker(QUEUES.reelJobs, (job) => this.run(job.name), {
      connection: bullConnection(),
    });
    this.worker.on('failed', (job, err) => {
      this.logger.error(`Reel job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }

  private async run(name: string): Promise<void> {
    if (name === 'sweep-uploads') {
      const n = await this.media.sweepUnattachedReelMedia();
      if (n) this.logger.log(`Swept ${n} unposted reel uploads`);
    } else if (name === 'prune-views') {
      const n = await this.reels.pruneViews();
      if (n) this.logger.log(`Pruned ${n} reel watch rows`);
    }
  }
}
