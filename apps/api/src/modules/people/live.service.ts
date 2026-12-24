import {
  Inject,
  Injectable,
  Logger,
  type MessageEvent,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { filter, interval, map, merge, type Observable, Subject, takeUntil, timer } from 'rxjs';
import { REDIS } from '../../redis/redis.module.js';

const CHANNEL = 'people:changed';
const BEAT_MS = 25_000;
/** The console connects again after this, and its session is checked again then. */
const LIFE_MS = 10 * 60_000;

/**
 * Tells open consoles that something changed, never what: they then ask the normal routes, which
 * check the permission. Over Redis, so it works with more than one API server.
 */
@Injectable()
export class LiveService implements OnModuleDestroy {
  private readonly logger = new Logger(LiveService.name);
  private readonly changes = new Subject<string[] | null>();
  private readonly end = new Subject<void>();
  private listener?: Redis;

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  private listen(): void {
    if (this.listener) return;
    this.listener = this.redis.duplicate();
    this.listener.on('error', (e: Error) => this.logger.warn(`Live updates: ${e.message}`));
    this.listener.on('message', (_c: string, text: string) =>
      this.changes.next(JSON.parse(text) as string[] | null),
    );
    this.listener
      .subscribe(CHANNEL)
      .catch((e: Error) => this.logger.warn(`Live updates are off: ${e.message}`));
  }

  /** `null` is everyone. Extra only: a failure here never fails the change itself. */
  async ping(userIds: string[] | null): Promise<void> {
    if (userIds?.length === 0) return;
    await this.redis
      .publish(CHANNEL, JSON.stringify(userIds))
      .catch((e: Error) => this.logger.warn(`Live update not sent: ${e.message}`));
  }

  stream(userId: string): Observable<MessageEvent> {
    this.listen();
    return merge(
      this.changes.pipe(
        filter((ids) => ids === null || ids.includes(userId)),
        map(() => ({ data: 'changed' })),
      ),
      // The first beat at once, so the browser knows it is connected.
      merge(timer(0), interval(BEAT_MS)).pipe(map(() => ({ type: 'beat', data: '' }))),
    ).pipe(takeUntil(merge(timer(LIFE_MS), this.end)));
  }

  async onModuleDestroy(): Promise<void> {
    this.end.next();
    await this.listener?.quit().catch(() => undefined);
  }
}
