import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  FLAG_KEYS,
  flagDefault,
  type FlagKey,
  type FlagsView,
  type KillSwitchKey,
} from '@xatu/shared';
import { env } from '../../config/env.js';
import { AppError } from '../../common/errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';

type Row = { key: string; enabled: boolean; rolloutPercent: number };

/** How long a flag change takes to reach every API process. */
const CACHE_MS = 15_000;

/**
 * Feature flags and kill switches (prompts 23–30). Owns feature_flags; staff change them through
 * AdminFlagsService (audited). Reads are cached for 15 s so a flag check costs no query.
 */
@Injectable()
export class FlagsService {
  private cache: { at: number; rows: Map<string, Row> } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  /** Whether `key` is on for this person (or for everyone, without a person). */
  async isOn(key: FlagKey, userId?: string | null): Promise<boolean> {
    // Without payment keys nobody could pay: the bag and checkout stay hidden, whatever staff set.
    if (key === 'online_orders' && !env.RAZORPAY_KEY_ID) return false;
    return evaluate(key, (await this.rows()).get(key), userId);
  }

  /** Throws 404 feature_off when `key` is off, so routes of an unreleased feature look absent. */
  async require(key: FlagKey, userId?: string | null): Promise<void> {
    if (!(await this.isOn(key, userId))) {
      throw new AppError('feature_off', 'This is not available yet.', HttpStatus.NOT_FOUND, {
        flag: key,
      });
    }
  }

  /** Throws 503 when a kill switch has stopped something. */
  /** Uncached: false while staff have this kill switch off. */
  async notKilled(key: KillSwitchKey): Promise<boolean> {
    const row = await this.prisma.featureFlag.findUnique({
      where: { key },
      select: { key: true, enabled: true, rolloutPercent: true },
    });
    return evaluate(key, row ?? undefined, null);
  }

  /**
   * Filling the bag, placing or paying for an order: the checkout switch is on and, on a live-mode server, there
   * are payment keys. Without them an order could only hold stock and expire unpaid.
   */
  async requireOrdering(): Promise<void> {
    if (env.NODE_ENV === 'production' && !env.RAZORPAY_KEY_ID) {
      throw new AppError(
        'payments_unavailable',
        "Online payment isn't available right now.",
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    await this.requireNotKilled('checkout');
  }

  async requireNotKilled(key: KillSwitchKey): Promise<void> {
    // Read fresh, not from the 15 s cache: a kill switch must stop every API process at once.
    const row = await this.prisma.featureFlag.findUnique({
      where: { key },
      select: { key: true, enabled: true, rolloutPercent: true },
    });
    if (!evaluate(key, row ?? undefined, null)) {
      throw new AppError(
        'temporarily_unavailable',
        'This is paused for a short while. Please try again later.',
        HttpStatus.SERVICE_UNAVAILABLE,
        { flag: key },
      );
    }
  }

  async forUser(userId?: string | null): Promise<FlagsView> {
    const out = {} as FlagsView;
    for (const key of FLAG_KEYS) out[key] = await this.isOn(key, userId);
    return out;
  }

  /** Drops the cache in this process (after a staff change, and in tests). */
  invalidate(): void {
    this.cache = null;
  }

  private async rows(): Promise<Map<string, Row>> {
    if (this.cache && Date.now() - this.cache.at < CACHE_MS) return this.cache.rows;
    const rows = await this.prisma.featureFlag.findMany({
      select: { key: true, enabled: true, rolloutPercent: true },
    });
    this.cache = { at: Date.now(), rows: new Map(rows.map((r) => [r.key, r])) };
    return this.cache.rows;
  }
}

/** THE flag rule, for cached and fresh reads alike. Partial rollouts are off without a person. */
function evaluate(key: FlagKey, row: Row | undefined, userId?: string | null): boolean {
  if (!row) return flagDefault(key);
  if (!row.enabled) return false;
  if (row.rolloutPercent >= 100) return true;
  if (!userId) return false;
  return bucket(key, userId) < row.rolloutPercent;
}

/** A stable 0–99 bucket per person and flag, so a rollout percentage keeps the same people. */
export function bucket(key: string, userId: string): number {
  return createHash('sha256').update(`${key}:${userId}`).digest().readUInt32BE(0) % 100;
}
