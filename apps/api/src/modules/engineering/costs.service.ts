import { Injectable } from '@nestjs/common';
import {
  type budgetInputSchema,
  type CostCategory,
  type CostEvery,
  type costInputSchema,
  type CostsView,
  type CostView,
  CURRENCIES,
  type Currency,
  perMonth,
} from '@xatu/shared';
import type { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { FilesService } from '../people/files.service.js';
import { NoticesService } from '../people/notices.service.js';
import { istDay } from './assets.service.js';
import { conflict, dayDate, isoDay, lock, missing, named, type Tx } from './shared.js';

const MONTHS = 12;
const RENEWAL_DAYS = 60;
const first = (month: string) => dayDate(`${month}-01`);
const monthOf = (d: Date) => isoDay(d).slice(0, 7);
/** `2026-12`, 11 → `2026-01` */
export const monthsBefore = (month: string, n: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7);
};

interface Entry {
  kind: string;
  label: string;
  currency: string;
  every: string;
  amountMinor: bigint;
}
/** What a month should cost: the newest estimate of each thing. Expects the oldest first. */
export function expected(entries: readonly Entry[], currency: Currency): number {
  const newest = new Map<string, Entry>();
  for (const e of entries)
    if (e.kind === 'estimate' && e.currency === currency) newest.set(e.label.toLowerCase(), e);
  return [...newest.values()].reduce(
    (sum, e) => sum + perMonth({ every: e.every as CostEvery, amountMinor: Number(e.amountMinor) }),
    0,
  );
}

/** Bills and estimates as people entered them. Nothing is guessed and no currency is converted. */
@Injectable()
export class CostsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notices: NoticesService,
    private readonly staff: StaffService,
    private readonly files: FilesService,
    private readonly rows: AdminRowsService,
  ) {}

  async renewals(now = new Date()): Promise<CostsView['renewals']> {
    const found = await this.prisma.engAsset.findMany({
      where: {
        removedAt: null,
        status: { not: 'off' },
        renewsOn: { lte: new Date(now.getTime() + RENEWAL_DAYS * 86_400_000) },
      },
      orderBy: { renewsOn: 'asc' },
      take: 20,
    });
    return found.map((a) => ({
      id: a.id,
      name: a.name,
      renewsOn: isoDay(a.renewsOn!),
      autoRenew: a.autoRenew,
    }));
  }

  async view(month = istDay(new Date()).slice(0, 7)): Promise<CostsView> {
    const from = first(monthsBefore(month, MONTHS - 1));
    const [items, budgets, bills, estimates, withoutCost, renewals] = await Promise.all([
      this.prisma.engCost.findMany({
        where: { month: first(month) },
        include: { asset: named, file: { select: { id: true, name: true, bytes: true } } },
        orderBy: { id: 'desc' },
        take: 300,
      }),
      this.prisma.engBudget.findMany(),
      this.prisma.engCost.findMany({
        where: { kind: 'actual', voidedAt: null, month: { gte: from, lte: first(month) } },
      }),
      this.prisma.engCost.findMany({
        where: { kind: 'estimate', voidedAt: null, month: { lte: first(month) } },
        orderBy: [{ month: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.engAsset.findMany({
        where: { removedAt: null, status: 'active', costs: { none: { voidedAt: null } } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
      this.renewals(),
    ]);
    const names = await this.rows.staffNames(items.flatMap((c) => [c.byId, c.voidedById]));
    const now = bills.filter((b) => monthOf(b.month) === month);
    const sum = (list: typeof bills) => list.reduce((n, b) => n + Number(b.amountMinor), 0);
    const inUse = CURRENCIES.filter((c) =>
      [...bills, ...estimates, ...budgets].some((x) => x.currency === c),
    );
    /** Adds up the bills that share a key and a currency. */
    const groups = (list: typeof bills, key: (b: (typeof bills)[number]) => string) => {
      const out = new Map<string, { key: string; currency: Currency; actualMinor: number }>();
      for (const b of list) {
        const id = `${key(b)}|${b.currency}`;
        const g = out.get(id) ?? { key: key(b), currency: b.currency as Currency, actualMinor: 0 };
        out.set(id, { ...g, actualMinor: g.actualMinor + Number(b.amountMinor) });
      }
      return [...out.values()];
    };
    return {
      month,
      totals: inUse.map((currency) => ({
        currency,
        actualMinor: sum(now.filter((b) => b.currency === currency)),
        estimateMinor: expected(estimates, currency),
        budgetMinor: numberOr(budgets.find((b) => b.currency === currency)?.monthlyMinor),
      })),
      byCategory: groups(now, (b) => b.category)
        .map(({ key, ...g }) => ({ category: key as CostCategory, ...g }))
        .sort((a, b) => b.actualMinor - a.actualMinor),
      history: groups(bills, (b) => monthOf(b.month))
        .map(({ key, ...g }) => ({ month: key, ...g }))
        .sort((a, b) => a.month.localeCompare(b.month)),
      items: items.map((c) => ({
        id: c.id,
        kind: c.kind as CostView['kind'],
        category: c.category as CostCategory,
        label: c.label,
        asset: c.asset,
        every: c.every as CostEvery,
        amountMinor: Number(c.amountMinor),
        currency: c.currency as Currency,
        month: monthOf(c.month),
        source: c.source,
        file: c.file,
        by: names.get(c.byId) ?? null,
        at: c.createdAt.toISOString(),
        voided: c.voidedAt && {
          by: names.get(c.voidedById!) ?? null,
          reason: c.voidReason!,
          at: c.voidedAt.toISOString(),
        },
      })),
      withoutCost,
      renewals,
    };
  }

  add(by: Person, input: z.output<typeof costInputSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      await lock(tx, 'costs');
      if (
        input.assetId &&
        !(await tx.engAsset.count({ where: { id: input.assetId, removedAt: null } }))
      )
        throw missing('entry');
      if (input.fileId) await this.files.takeTx(tx, by.userId, [input.fileId]);
      const before = await this.billed(tx, input.month, input.currency);
      const c = await tx.engCost.create({
        data: {
          ...input,
          amountMinor: BigInt(input.amountMinor),
          month: first(input.month),
          byId: by.userId,
        },
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_cost.added',
        targetType: 'eng_cost',
        targetId: c.id,
        before: null,
        after: { ...input },
        reason: input.source,
      });
      const budget = await tx.engBudget.findUnique({ where: { currency: input.currency } });
      const limit = budget?.monthlyMinor;
      const over =
        input.kind === 'actual' &&
        limit !== undefined &&
        before <= limit &&
        before + c.amountMinor > limit;
      if (over)
        tell(await this.notices.deciders(tx, 'eng.costs.manage', null), {
          kind: 'engineering',
          title: `The bills for ${input.month} are over the budget`,
          href: `/engineering/costs?month=${input.month}`,
        });
      return { id: c.id, overBudget: over };
    });
  }

  private async billed(tx: Tx, month: string, currency: string): Promise<bigint> {
    const { _sum } = await tx.engCost.aggregate({
      where: { kind: 'actual', voidedAt: null, currency, month: first(month) },
      _sum: { amountMinor: true },
    });
    return _sum.amountMinor ?? 0n;
  }

  /** Crossed out and still readable. */
  void(by: Person, id: string, reason: string) {
    return this.notices.change(by.userId, async (tx) => {
      const { count } = await tx.engCost.updateMany({
        where: { id, voidedAt: null },
        data: { voidedAt: new Date(), voidedById: by.userId, voidReason: reason },
      });
      if (count === 0) {
        if (await tx.engCost.count({ where: { id } }))
          throw conflict('already_void', 'This entry is already crossed out.');
        throw missing('cost');
      }
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_cost.crossed_out',
        targetType: 'eng_cost',
        targetId: id,
        before: null,
        after: null,
        reason,
      });
      return { id };
    });
  }

  budget(by: Person, input: z.output<typeof budgetInputSchema>) {
    return this.notices.change(by.userId, async (tx) => {
      await lock(tx, 'costs');
      const where = { currency: input.currency };
      const before = await tx.engBudget.findUnique({ where });
      if (input.monthlyMinor === null) await tx.engBudget.deleteMany({ where });
      else {
        const monthlyMinor = BigInt(input.monthlyMinor);
        await tx.engBudget.upsert({
          where,
          create: { ...where, monthlyMinor },
          update: { monthlyMinor },
        });
      }
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_budget.changed',
        targetType: 'eng_budget',
        targetId: input.currency,
        before: { monthlyMinor: numberOr(before?.monthlyMinor) },
        after: { monthlyMinor: input.monthlyMinor },
        reason: input.reason,
      });
      return { currency: input.currency };
    });
  }
}

const numberOr = (n: bigint | undefined) => (n === undefined ? null : Number(n));
