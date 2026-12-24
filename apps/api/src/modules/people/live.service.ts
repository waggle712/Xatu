import {
  Inject,
  Injectable,
  Logger,
  type MessageEvent,
  type OnModuleDestroy,
} from '@nestjs/common';
import type { Redis } from 'ioredis';
import { interval, map, merge, type Observable, Subject, takeUntil, timer } from 'rxjs';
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
  private readonly changes = new Subject<void>();
  private readonly end = new Subject<void>();
  private listener?: Redis;

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  private listen(): void {
    if (this.listener) return;
    this.listener = this.redis.duplicate();
    this.listener.on('error', (e: Error) => this.logger.warn(`Live updates: ${e.message}`));
    this.listener.on('message', () => this.changes.next());
    this.listener
      .subscribe(CHANNEL)
      .catch((e: Error) => this.logger.warn(`Live updates are off: ${e.message}`));
  }

  /** Extra only: a failure here never fails the change itself. */
  async ping(): Promise<void> {
    await this.redis
      .publish(CHANNEL, '')
      .catch((e: Error) => this.logger.warn(`Live update not sent: ${e.message}`));
  }

  stream(): Observable<MessageEvent> {
    this.listen();
    return merge(
      this.changes.pipe(map(() => ({ data: 'changed' }))),
      // The first beat at once, so the browser knows it is connected.
      merge(timer(0), interval(BEAT_MS)).pipe(map(() => ({ type: 'beat', data: '' }))),
    ).pipe(takeUntil(merge(timer(LIFE_MS), this.end)));
  }

  async onModuleDestroy(): Promise<void> {
    this.end.next();
    await this.listener?.quit().catch(() => undefined);
  }
}
