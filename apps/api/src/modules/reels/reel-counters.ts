import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
} from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import { Queue, Worker } from 'bullmq';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { bullConnection, FINISHED_JOBS, QUEUES } from '../../queue/queue.js';
import { REDIS } from '../../redis/redis.module.js';

/** Pending increments, one hash field per reel and counter: `v:<reelId>` views, `t:<reelId>` taps. */
const KEY = 'reels:counters';
const FLUSH_EVERY_MS = 30_000;
const IST_OFFSET_MS = 5.5 * 3600_000;
const DAY_MS = 86_400_000;
/** Reads and empties the hash in one step, so two flushers never apply the same counts. */
const TAKE = `local v = redis.call('HGETALL', KEYS[1]) redis.call('DEL', KEYS[1]) return v`;

export type ReelCounter = 'views' | 'taps';

/**
 * View and product-tap counts are added up in Redis and written to `reels` every 30 s in one
 * UPDATE, so a busy reel isn't a hot row. Counts not yet flushed are not shown anywhere.
 */
@Injectable()
export class ReelCounters implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ReelCounters.name);
  private queue?: Queue;
  private worker?: Worker;
  private connection?: Redis;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!env.RUN_WORKERS) return;
    this.connection = bullConnection();
    this.queue = new Queue(QUEUES.reelCounters, {
      connection: this.connection,
      defaultJobOptions: FINISHED_JOBS,
    });
    await this.queue.upsertJobScheduler(
      'reel-counters',
      { every: FLUSH_EVERY_MS },
      { name: 'flush' },
    );
    this.worker = new Worker(QUEUES.reelCounters, () => this.flush(), {
      connection: bullConnection(),
    });
    this.worker.on('failed', (_job, err) => Sentry.captureException(err));
  }

  async onModuleDestroy(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
    await this.connection?.quit().catch(() => undefined);
  }

  async add(counter: ReelCounter, reelId: string): Promise<void> {
    await this.redis.hincrby(KEY, `${counter === 'views' ? 'v' : 't'}:${reelId}`, 1);
  }

  /**
   * Adds 1 only the first time this viewer key does it to this reel today (IST). The marker is a
   * Redis key that expires at the next IST midnight.
   */
  async addOncePerDay(counter: ReelCounter, reelId: string, viewerKey: string): Promise<void> {
    const now = Date.now();
    const istNow = now + IST_OFFSET_MS;
    const day = new Date(istNow).toISOString().slice(0, 10);
    const secondsLeft = Math.max(1, Math.ceil((DAY_MS - (istNow % DAY_MS)) / 1000));
    const marker = `reels:once:${counter}:${day}:${reelId}:${viewerKey}`;
    if ((await this.redis.set(marker, '1', 'EX', secondsLeft, 'NX')) === 'OK') {
      await this.add(counter, reelId);
    }
  }

  /** Writes every pending count to `reels`. Run by the 30 s job; exposed for tests. */
  async flush(): Promise<{ reels: number }> {
    const flat = (await this.redis.eval(TAKE, 1, KEY)) as string[];
    if (flat.length === 0) return { reels: 0 };
    const byReel = new Map<string, { v: number; t: number }>();
    for (let i = 0; i < flat.length; i += 2) {
      const [kind, reelId] = flat[i]!.split(':') as ['v' | 't', string];
      const entry = byReel.get(reelId) ?? { v: 0, t: 0 };
      entry[kind] += Number(flat[i + 1]);
      byReel.set(reelId, entry);
    }
    const ids = [...byReel.keys()];
    const views = ids.map((id) => byReel.get(id)!.v);
    const taps = ids.map((id) => byReel.get(id)!.t);
    try {
      await this.prisma.$executeRaw`
        UPDATE reels r
        SET view_count = r.view_count + c.v, product_tap_count = r.product_tap_count + c.t
        FROM unnest(${ids}::uuid[], ${views}::int[], ${taps}::int[]) AS c(id, v, t)
        WHERE r.id = c.id`;
    } catch (e) {
      // Put the counts back for the next run rather than lose them.
      const back = this.redis.multi();
      for (let i = 0; i < flat.length; i += 2) back.hincrby(KEY, flat[i]!, Number(flat[i + 1]));
      await back.exec();
      this.logger.error('Reel counter flush failed; counts kept for the next run');
      throw e;
    }
    return { reels: ids.length };
  }
}
