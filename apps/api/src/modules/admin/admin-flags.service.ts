import { Injectable } from '@nestjs/common';
import {
  FLAG_KEYS,
  flagDefault,
  isKillSwitch,
  type FlagAdminView,
  type FlagKey,
  type SetFlag,
} from '@xatu/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { FlagsService } from '../flags/flags.service.js';
import { AdminRowsService } from './admin-rows.service.js';
import type { StaffUser } from './staff.guard.js';
import { StaffService } from './staff.service.js';

/** Staff side of feature flags and kill switches: list and change, each change audited. */
@Injectable()
export class AdminFlagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FlagsService,
    private readonly staff: StaffService,
    private readonly people: AdminRowsService,
  ) {}

  async list(): Promise<{ items: FlagAdminView[] }> {
    const rows = new Map(
      (await this.prisma.featureFlag.findMany()).map((r) => [r.key, r] as const),
    );
    const names = await this.people.staffNames([...rows.values()].map((r) => r.updatedById));
    const items = FLAG_KEYS.map((key) => {
      const r = rows.get(key);
      return {
        key,
        killSwitch: isKillSwitch(key),
        enabled: r?.enabled ?? flagDefault(key),
        rolloutPercent: r?.rolloutPercent ?? 100,
        updatedAt: r?.updatedAt.toISOString() ?? null,
        updatedById: r?.updatedById ?? null,
        updatedByName: r?.updatedById ? (names.get(r.updatedById) ?? null) : null,
        reason: r?.reason ?? null,
      };
    });
    return { items };
  }

  async set(by: StaffUser, key: FlagKey, input: SetFlag): Promise<FlagAdminView> {
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.featureFlag.findUnique({ where: { key } });
      const data = {
        enabled: input.enabled,
        rolloutPercent: input.rolloutPercent,
        reason: input.reason,
        updatedById: by.userId,
      };
      await tx.featureFlag.upsert({ where: { key }, create: { key, ...data }, update: data });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: isKillSwitch(key) ? 'kill_switch.set' : 'flag.set',
        targetType: 'flag',
        targetId: key,
        before: before
          ? { enabled: before.enabled, rolloutPercent: before.rolloutPercent }
          : { enabled: flagDefault(key), rolloutPercent: 100 },
        after: { enabled: input.enabled, rolloutPercent: input.rolloutPercent },
        reason: input.reason,
      });
    });
    this.flags.invalidate();
    return (await this.list()).items.find((f) => f.key === key)!;
  }
}
