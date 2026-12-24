import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { FilesService } from './files.service.js';
import { TasksService } from './tasks.service.js';

/** The repeating tasks of the day (also after a late start), and uploads nobody used. */
const SCHEDULES = [
  { name: 'repeat-tasks', pattern: '5 * * * *' },
  { name: 'sweep-files', pattern: '40 3 * * *' },
] as const;

@Injectable()
export class PeopleJobs implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PeopleJobs.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly tasks: TasksService,
    private readonly files: FilesService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.people, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    for (const s of SCHEDULES)
      await this.queue.upsertJobScheduler(
        s.name,
        { pattern: s.pattern, tz: 'Asia/Kolkata' },
        { name: s.name },
      );
    this.worker = new Worker(
      QUEUES.people,
      async (job) => {
        if (job.name === 'repeat-tasks') await this.tasks.runRepeats();
        if (job.name === 'sweep-files') await this.files.sweep();
      },
      { connection: bullConnection() },
    );
    this.worker.on('failed', (job, err) => {
      this.logger.error(`People job ${job?.name} failed: ${err.message}`);
      Sentry.captureException(err);
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }
}
