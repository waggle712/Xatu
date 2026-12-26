import { Injectable } from '@nestjs/common';
import {
  holds,
  INCIDENT_STATUSES,
  type incidentChangeSchema,
  type IncidentDetail,
  type incidentInputSchema,
  type IncidentRow,
  type IncidentStatus,
} from '@xatu/shared';
import type { z } from 'zod';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { NoticesService } from '../people/notices.service.js';
import {
  checkPeople,
  conflict,
  deploymentInclude,
  deploymentView,
  event,
  eventView,
  incidentInclude,
  incidentRow,
  lock,
  missing,
  userOf,
} from './shared.js';

/** When something breaks for customers: who leads, what happened, what we learned. */
@Injectable()
export class IncidentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notices: NoticesService,
    private readonly staff: StaffService,
    private readonly rows: AdminRowsService,
  ) {}

  async list(): Promise<IncidentRow[]> {
    const found = await this.prisma.engIncident.findMany({
      include: incidentInclude,
      orderBy: { startedAt: 'desc' },
      take: 200,
    });
    return found.map(incidentRow);
  }

  async one(by: Person, id: string): Promise<IncidentDetail> {
    const i = await this.prisma.engIncident.findUnique({
      where: { id },
      include: { ...incidentInclude, deployment: { include: deploymentInclude } },
    });
    if (!i) throw missing('incident');
    const events = await this.prisma.engEvent.findMany({
      where: { targetId: id },
      orderBy: { id: 'desc' },
      take: 200,
    });
    const names = await this.rows.staffNames([
      ...events.map((e) => e.byId),
      i.deployment?.byId ?? null,
    ]);
    return {
      ...incidentRow(i),
      impact: i.impact,
      cause: i.cause,
      resolution: i.resolution,
      postmortem: i.postmortem,
      deployment: i.deployment && deploymentView(i.deployment, names),
      events: events.map((e) => eventView(e, names)),
      mayManage: holds(by, 'eng.incidents.manage'),
    };
  }

  /** Anyone who sees engineering may raise the alarm. */
  create(by: Person, input: z.output<typeof incidentInputSchema>) {
    const startedAt = new Date(input.startedAt);
    if (startedAt.getTime() > Date.now() + 60_000)
      throw conflict('in_future', 'The start can’t be in the future.');
    return this.notices.change(by.userId, async (tx, tell) => {
      const [seq] = await tx.$queryRaw<
        { n: bigint }[]
      >`SELECT nextval('eng_incident_code_seq') AS n`;
      const i = await tx.engIncident.create({
        data: {
          ...input,
          startedAt,
          code: `VAR-INC-${String(seq!.n).padStart(4, '0')}`,
          createdById: by.userId,
        },
      });
      await event(tx, by.userId, i.id, 'created', { to: 'detected' });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_incident.opened',
        targetType: 'eng_incident',
        targetId: i.id,
        before: null,
        after: { code: i.code, severity: i.severity, service: i.service },
        reason: input.impact,
      });
      tell(
        [
          ...(await this.notices.deciders(tx, 'eng.incidents.manage', null)),
          ...(await this.notices.deciders(tx, 'eng.release.approve', null)),
        ],
        {
          kind: 'engineering',
          title: `${i.severity.toUpperCase()} incident: ${i.title}`,
          body: i.impact,
          href: `/engineering/incidents/${i.id}`,
        },
      );
      return { id: i.id, code: i.code };
    });
  }

  change(by: Person, id: string, input: z.output<typeof incidentChangeSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      await lock(tx, id);
      const before = await tx.engIncident.findUnique({ where: { id } });
      if (!before) throw missing('incident');
      const at = (s: string) => INCIDENT_STATUSES.indexOf(s as IncidentStatus);
      if (at(input.status) < at(before.status) - 1)
        throw conflict('too_far_back', 'An incident goes back one step at a time.');
      await checkPeople(tx, [input.ownerId]);
      if (
        input.deploymentId &&
        !(await tx.engDeployment.count({ where: { id: input.deploymentId } }))
      )
        throw missing('deployment');
      const { note, ...data } = input;
      const over = at(input.status) >= at('resolved');
      const after = await tx.engIncident.update({
        where: { id },
        data: { ...data, resolvedAt: over ? (before.resolvedAt ?? new Date()) : null },
      });
      await event(tx, by.userId, id, after.status === before.status ? 'changed' : 'moved', {
        from: before.status,
        to: after.status,
        text: note,
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_incident.changed',
        targetType: 'eng_incident',
        targetId: id,
        before: { status: before.status, severity: before.severity, ownerId: before.ownerId },
        after: { status: after.status, severity: after.severity, ownerId: after.ownerId },
        reason: note,
      });
      if (after.ownerId !== before.ownerId)
        tell(await userOf(tx, after.ownerId), {
          kind: 'engineering',
          title: `You lead ${after.code}: ${after.title}`,
          body: note,
          href: `/engineering/incidents/${id}`,
        });
      return { status: after.status };
    });
  }
}
