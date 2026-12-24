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
} as const;
