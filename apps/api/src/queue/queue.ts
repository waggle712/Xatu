import type { Queue } from 'bullmq';
import { Redis } from 'ioredis';
import { env } from '../config/env.js';

/** BullMQ needs its own Redis connections with retries disabled per request. */
export function bullConnection(): Redis {
  return new Redis(env.REDIS_URL, { maxRetriesPerRequest: null, enableReadyCheck: false });
}

/**
 * Every queue's default: BullMQ keeps finished jobs for ever unless told otherwise. Redis holds
 * the rate limits too and refuses writes when it is full, so an ever-growing list ends in nobody
 * being able to sign in.
 */
export const FINISHED_JOBS = {
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 1000 },
} as const;

/** For a queue without a worker (a dead-letter list): adds one and drops the oldest over `max`. */
export async function addCapped(
  queue: Queue,
  name: string,
  data: object,
  max: number = FINISHED_JOBS.removeOnFail.count,
): Promise<void> {
  await queue.add(name, data);
  const over = (await queue.getWaitingCount()) - max;
  if (over > 0) await queue.clean(0, over, 'wait');
}

export const QUEUES = {
  media: 'media',
  mediaDeadLetter: 'media-dead-letter',
  outboxRelay: 'outbox-relay',
  razorpayWebhooks: 'razorpay-webhooks',
  paymentsPoller: 'payments-poller',
  ledgerNightly: 'ledger-nightly',
  orderDeadlines: 'order-deadlines',
  notifications: 'notifications',
  trust: 'trust',
  privacy: 'privacy',
  fresh: 'fresh',
  engagement: 'engagement',
  customs: 'customs',
  festivals: 'festivals',
  gifts: 'gifts',
  groupOrders: 'group-orders',
  reelCounters: 'reel-counters',
  reelJobs: 'reel-jobs',
  otpJobs: 'otp-jobs',
  people: 'people',
  engineering: 'engineering',
} as const;
