import { createHmac } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { maskContacts, POPULAR_SEARCH_MIN_PEOPLE, POPULAR_SEARCHES_MAX } from '@xatu/shared';
import type { Redis } from 'ioredis';
import { env } from '../../config/env.js';
import { REDIS } from '../../redis/redis.module.js';

const IST_OFFSET_MS = 5.5 * 3600_000;
const DAY_MS = 86_400_000;
const DAYS = 7;
/** Longer ones are sentences, not something to suggest to others. */
const MAX_TERM = 30;

const dayKey = (at: number) =>
  `search:popular:${new Date(at + IST_OFFSET_MS).toISOString().slice(0, 10)}`;

/**
 * What people search for, so the search page can suggest it. Counted per word and IST day in
 * Redis for a week, and only for searches that found something. One network address counts once
 * a week for a word (kept only as a keyed hash), and a word is suggested once
 * POPULAR_SEARCH_MIN_PEOPLE have searched for it, so one person's own search is never shown to
 * others.
 * Nothing here is needed for a search to work: a Redis error is logged and ignored.
 */
@Injectable()
export class PopularSearches {
  private readonly logger = new Logger(PopularSearches.name);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async note(term: string, viewer: string | undefined): Promise<void> {
    if (!viewer || term.length < 3 || term.length > MAX_TERM || /\d{4,}/.test(term)) return;
    if (maskContacts(term) !== term) return;
    try {
      const key = dayKey(Date.now());
      const who = createHmac('sha256', env.JWT_SECRET)
        .update(`search|${viewer}|${term}`)
        .digest('base64url');
      const seconds = (DAYS + 1) * 86_400;
      const first = await this.redis.set(`search:popular:by:${who}`, 1, 'EX', seconds, 'NX');
      if (first !== 'OK') return;
      await this.redis.multi().zincrby(key, 1, term).expire(key, seconds).exec();
    } catch (err) {
      this.logger.warn(`Search not counted: ${String(err)}`);
    }
  }

  async top(): Promise<string[]> {
    const now = Date.now();
    const totals = new Map<string, number>();
    try {
      const days = await Promise.all(
        Array.from({ length: DAYS }, (_, i) =>
          this.redis.zrevrange(dayKey(now - i * DAY_MS), 0, 49, 'WITHSCORES'),
        ),
      );
      for (const rows of days) {
        for (let i = 0; i < rows.length; i += 2) {
          totals.set(rows[i]!, (totals.get(rows[i]!) ?? 0) + Number(rows[i + 1]));
        }
      }
    } catch (err) {
      this.logger.warn(`Popular searches not read: ${String(err)}`);
      return [];
    }
    return [...totals]
      .filter(([, n]) => n >= POPULAR_SEARCH_MIN_PEOPLE)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, POPULAR_SEARCHES_MAX)
      .map(([term]) => term);
  }
}
