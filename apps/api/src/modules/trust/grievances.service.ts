import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';
import {
  type AdminGrievanceView,
  type createGrievanceSchema,
  GRIEVANCE_ACK_HOURS,
  GRIEVANCE_RESOLVE_DAYS,
  type GrievanceOfficer,
  type GrievanceView,
} from '@xatu/shared';
import type { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import type { Grievance } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { StaffUser } from '../admin/staff.guard.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import { StaffService } from '../admin/staff.service.js';
import { OrdersService } from '../orders/orders.service.js';

type CreateGrievance = z.output<typeof createGrievanceSchema>;
const HOUR = 3600_000;
const TICKET_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Grievances to the grievance officer (Consumer Protection (E-Commerce) Rules 2020, prompt 19):
 * every one gets a ticket, an acknowledgement deadline (48 hours) and a resolution deadline
 * (one month). A daily check alerts the team about anything past either deadline. The text is
 * the user's own words: stored for the officer, treated as data, never sent to analytics.
 */
@Injectable()
export class GrievancesService {
  private readonly logger = new Logger(GrievancesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly orders: OrdersService,
    private readonly staff: StaffService,
    private readonly rows: AdminRowsService,
  ) {}

  /** The officer's details from config; `configured` is false until the owner fills them in. */
  officer(): GrievanceOfficer {
    const o = {
      name: env.GRIEVANCE_OFFICER_NAME.trim(),
      designation: env.GRIEVANCE_OFFICER_DESIGNATION.trim() || 'Grievance Officer',
      email: env.GRIEVANCE_OFFICER_EMAIL.trim(),
      phone: env.GRIEVANCE_OFFICER_PHONE.trim(),
      address: env.GRIEVANCE_OFFICER_ADDRESS.trim(),
    };
    return { ...o, configured: !!(o.name && o.email && o.phone && o.address) };
  }

  async create(userId: string, input: CreateGrievance): Promise<GrievanceView> {
    if (input.orderId) {
      const p = await this.orders.participants(input.orderId);
      if (!p || (p.buyerId !== userId && p.sellerUserId !== userId)) {
        throw new AppError('order_not_found', 'This order is not available.', HttpStatus.NOT_FOUND);
      }
    }
    const now = Date.now();
    for (let attempt = 0; ; attempt++) {
      try {
        const row = await this.prisma.$transaction(async (tx) => {
          const g = await tx.grievance.create({
            data: {
              ticket: ticket(new Date(now)),
              userId,
              category: input.category,
              description: input.description,
              orderId: input.orderId ?? null,
              acknowledgeBy: new Date(now + GRIEVANCE_ACK_HOURS * HOUR),
              resolveBy: new Date(now + GRIEVANCE_RESOLVE_DAYS * 24 * HOUR),
            },
          });
          await tx.outboxEvent.create({
            data: {
              topic: 'grievance.created',
              aggregateId: g.id,
              payload: { grievanceId: g.id, category: g.category },
            },
          });
          return g;
        });
        return toView(row);
      } catch (err) {
        // A ticket collision (1 in a billion a day) just picks another.
        if (attempt < 3 && (err as { code?: string }).code === 'P2002') continue;
        throw err;
      }
    }
  }

  async mine(userId: string): Promise<{ items: GrievanceView[] }> {
    const rows = await this.prisma.grievance.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return { items: rows.map(toView) };
  }

  // ───────────────────────────── Officer (staff) ─────────────────────────────

  async queue(
    by: StaffUser,
    status?: Grievance['status'],
  ): Promise<{ items: AdminGrievanceView[] }> {
    const rows = await this.prisma.grievance.findMany({
      where: status ? { status } : { status: { in: ['open', 'acknowledged'] } },
      // Waiting ones oldest first; resolved ones newest first, or the first 100 never change.
      orderBy: { createdAt: status === 'resolved' ? 'desc' : 'asc' },
      take: 100,
    });
    const [people, names, orders] = await Promise.all([
      this.rows.people(
        by.role,
        rows.map((g) => g.userId),
      ),
      this.rows.staffNames(rows.map((g) => g.handledById)),
      this.prisma.order.findMany({
        where: { id: { in: rows.flatMap((g) => (g.orderId ? [g.orderId] : [])) } },
        select: { id: true, code: true },
      }),
    ]);
    const order = new Map(orders.map((o) => [o.id, o]));
    return {
      items: rows.map((g) => ({
        ...toView(g),
        person: people.get(g.userId) ?? { id: g.userId, name: null, phone: null },
        order: g.orderId ? (order.get(g.orderId) ?? null) : null,
        handledByName: g.handledById ? (names.get(g.handledById) ?? null) : null,
      })),
    };
  }

  async acknowledge(staff: StaffUser, id: string, note: string): Promise<GrievanceView> {
    return this.move(staff, id, 'open', 'grievance.acknowledge', note, {
      status: 'acknowledged',
      acknowledgedAt: new Date(),
    });
  }

  async resolve(staff: StaffUser, id: string, resolution: string): Promise<GrievanceView> {
    const g = await this.prisma.grievance.findUnique({ where: { id } });
    // Resolving an unacknowledged one acknowledges it at the same time.
    const from = g?.status === 'open' ? 'open' : 'acknowledged';
    return this.move(staff, id, from, 'grievance.resolve', resolution, {
      status: 'resolved',
      resolvedAt: new Date(),
      resolution,
      ...(from === 'open' ? { acknowledgedAt: new Date() } : {}),
    });
  }

  /** Daily: anything past its acknowledgement or resolution deadline is reported to the team. */
  async checkDeadlines(now = new Date()): Promise<{ unacknowledged: number; unresolved: number }> {
    const [unacknowledged, unresolved] = await Promise.all([
      this.prisma.grievance.count({ where: { status: 'open', acknowledgeBy: { lt: now } } }),
      this.prisma.grievance.count({
        where: { status: { in: ['open', 'acknowledged'] }, resolveBy: { lt: now } },
      }),
    ]);
    if (unacknowledged + unresolved > 0) {
      const msg = `Grievances past deadline: ${unacknowledged} not acknowledged in ${GRIEVANCE_ACK_HOURS}h, ${unresolved} not resolved in ${GRIEVANCE_RESOLVE_DAYS} days`;
      this.logger.warn(msg);
      Sentry.captureMessage(msg, 'warning');
    }
    return { unacknowledged, unresolved };
  }

  private async move(
    staff: StaffUser,
    id: string,
    from: Grievance['status'],
    action: string,
    reason: string,
    data: Partial<Pick<Grievance, 'status' | 'acknowledgedAt' | 'resolvedAt' | 'resolution'>>,
  ): Promise<GrievanceView> {
    return this.prisma.$transaction(async (tx) => {
      const before = await tx.grievance.findUnique({ where: { id } });
      if (!before) {
        throw new AppError(
          'grievance_not_found',
          'This grievance is not available.',
          HttpStatus.NOT_FOUND,
        );
      }
      const { count } = await tx.grievance.updateMany({
        where: { id, status: from },
        data: { ...data, handledById: staff.userId },
      });
      if (count !== 1) {
        throw new AppError(
          'grievance_status_changed',
          'This grievance was already handled that way.',
          HttpStatus.CONFLICT,
        );
      }
      const after = await tx.grievance.findUniqueOrThrow({ where: { id } });
      await this.staff.audit(tx, {
        adminId: staff.userId,
        action,
        targetType: 'grievance',
        targetId: id,
        before: { status: before.status },
        after: { status: after.status },
        reason,
      });
      return toView(after);
    });
  }
}

/** GRV-20261206-7KQ2M: the IST day it came in plus 5 unambiguous characters. */
function ticket(at: Date): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' })
    .format(at)
    .replaceAll('-', '');
  let s = '';
  for (let i = 0; i < 5; i++) s += TICKET_ALPHABET[randomInt(TICKET_ALPHABET.length)];
  return `GRV-${day}-${s}`;
}

function toView(g: Grievance): GrievanceView {
  return {
    id: g.id,
    ticket: g.ticket,
    category: g.category,
    description: g.description,
    status: g.status,
    acknowledgeBy: g.acknowledgeBy.toISOString(),
    resolveBy: g.resolveBy.toISOString(),
    acknowledgedAt: g.acknowledgedAt?.toISOString() ?? null,
    resolvedAt: g.resolvedAt?.toISOString() ?? null,
    resolution: g.resolution,
    createdAt: g.createdAt.toISOString(),
  };
}
