import type { INestApplication } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { OUTBOX_LOCK_KEY } from '../../src/outbox/outbox.relay.js';
import { REDIS } from '../../src/redis/redis.module.js';

/**
 * Runs `fn` while the background relay, which drains every 2 s, is kept out, so what is checked or
 * done in between can't change under the test.
 */
export async function relayPaused(app: INestApplication, fn: () => Promise<void>): Promise<void> {
  const redis = app.get<Redis>(REDIS);
  while ((await redis.set(OUTBOX_LOCK_KEY, 'test', 'PX', 60_000, 'NX')) !== 'OK')
    await new Promise((r) => setTimeout(r, 20));
  try {
    await fn();
  } finally {
    await redis.del(OUTBOX_LOCK_KEY);
  }
}
