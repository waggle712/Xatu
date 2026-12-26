import { isDeepStrictEqual } from 'node:util';
import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import {
  type deploymentInputSchema,
  type DeploymentsView,
  type Environment,
  ENVIRONMENTS,
  holds,
  type ReleaseDetail,
  type releaseFinishSchema,
  type releaseInputSchema,
  type ReleaseRow,
  type ReleaseStatus,
  SIGNOFFS,
  type SignoffKind,
  type signSchema,
  standing,
  whyNotSign,
} from '@xatu/shared';
import type { z } from 'zod';
import { env } from '../../config/env.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { NoticesService } from '../people/notices.service.js';
import { TasksService } from '../people/tasks.service.js';
import {
  bugInclude,
  bugRow,
  conflict,
  deploymentInclude,
  deploymentView,
  event,
  eventView,
  linkView,
  lock,
  missing,
  notAllowed,
  releaseInclude,
  releaseRow,
  signaturesOf,
  type Tx,
  unique,
} from './shared.js';

export const HERE: Environment =
  ENVIRONMENTS.find((e) => e === env.SENTRY_ENVIRONMENT) ?? 'development';
const STARTED = new Date();
/** A bug that may go out with a release. */
const CHECKED = ['verified', 'closed', 'not_a_bug'];

/** What people sign, as it comes in from the form. */
const contents = (
  r: Omit<z.output<typeof releaseInputSchema>, 'reason' | 'kind' | 'apps'> & {
    kind: string;
    apps: string[];
  },
) => ({
  version: r.version,
  kind: r.kind,
  apps: r.apps,
  commit: r.commit,
  features: r.features,
  fixes: r.fixes,
  knownIssues: r.knownIssues,
  rollback: r.rollback,
});

/**
 * Releases with their three signatures, and what was put on which server. A production deployment
 * can only be recorded for a release that all three signed, for exactly that commit.
 */
@Injectable()
export class ReleasesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ReleasesService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly notices: NoticesService,
    private readonly staff: StaffService,
    private readonly rows: AdminRowsService,
    private readonly tasks: TasksService,
  ) {}

  /** The server writes down itself that it runs a new commit: nobody has to remember it. */
  async onApplicationBootstrap(): Promise<void> {
    if (!env.GIT_SHA) return;
    try {
      await this.recordSelf(env.GIT_SHA, HERE);
    } catch (e) {
      // A record is never a reason not to start.
      this.logger.error(`This deployment was not recorded: ${(e as Error).message}`);
    }
  }
  recordSelf(commit: string, environment: Environment): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      // The API and its worker start together; only one of them writes.
      await lock(tx, 'deployment');
      const last = await tx.engDeployment.findFirst({
        where: { app: 'api', environment, source: 'server' },
        orderBy: { id: 'desc' },
      });
      if (last?.commit === commit) return false;
      const release = await tx.engRelease.findFirst({
        where: { commit, status: { in: ['approved', 'released'] } },
      });
      await tx.engDeployment.create({
        data: {
          app: 'api',
          environment,
          commit,
          status: 'succeeded',
          healthy: true,
          source: 'server',
          version: release?.version ?? null,
          releaseId: release?.id ?? null,
        },
      });
      return true;
    });
  }

  // ───────────── Releases ─────────────

  async list(): Promise<ReleaseRow[]> {
    const found = await this.prisma.engRelease.findMany({
      include: releaseInclude,
      orderBy: { id: 'desc' },
      take: 100,
    });
    return found.map(releaseRow);
  }

  async one(by: Person, id: string): Promise<ReleaseDetail> {
    const r = await this.prisma.engRelease.findUnique({
      where: { id },
      include: {
        ...releaseInclude,
        links: { orderBy: { id: 'asc' } },
        bugs: {
          include: {
            ...bugInclude,
            links: { orderBy: { id: 'asc' } },
            task: { include: { assignee: { select: { name: true } } } },
          },
          orderBy: [{ severity: 'asc' }, { id: 'asc' }],
        },
        deployments: { include: deploymentInclude, orderBy: { id: 'desc' }, take: 20 },
      },
    });
    if (!r) throw missing('release');
    const [events, matching] = await Promise.all([
      this.prisma.engEvent.findMany({
        where: { targetId: id },
        orderBy: { id: 'desc' },
        take: 200,
      }),
      this.prisma.task.findMany({
        where: {
          engLinks: { some: { OR: r.links.map((l) => ({ kind: l.kind, ref: l.ref })) } },
        },
        include: { assignee: { select: { name: true } } },
        orderBy: { id: 'asc' },
        take: 50,
      }),
    ]);
    // The same commit does not make a task public: only those the reader may open are named.
    const tasks: typeof matching = [];
    for (const t of matching) if (await this.tasks.visible(by, t.id)) tasks.push(t);
    const names = await this.rows.staffNames([
      r.createdById,
      ...events.map((e) => e.byId),
      ...r.signatures.map((s) => s.byId),
      ...r.deployments.map((d) => d.byId),
      ...[...r.links, ...r.bugs.flatMap((b) => b.links)].map((l) => l.byId),
    ]);
    const mayManage = holds(by, 'eng.releases.manage');
    const signatures = signaturesOf(r);
    const now = new Set(Object.values(standing(signatures, r)).map((s) => s.id));
    const state = {
      status: r.status as ReleaseStatus,
      commit: r.commit,
      revision: r.revision,
      signatures,
    };
    return {
      ...releaseRow(r),
      revision: r.revision,
      features: r.features,
      fixes: r.fixes,
      knownIssues: r.knownIssues,
      rollback: r.rollback,
      createdBy: names.get(r.createdById) ?? null,
      signatures: signatures
        .map((s) => ({
          id: s.id,
          kind: s.kind,
          commit: s.commit,
          approve: s.approve,
          by: names.get(s.byId) ?? null,
          note: s.note,
          at: s.createdAt.toISOString(),
          counts: now.has(s.id),
        }))
        .reverse(),
      whyNot: Object.fromEntries(
        SIGNOFFS.map((k) => [k, whyNotSign(by, k, state)]),
      ) as ReleaseDetail['whyNot'],
      bugsFixed: r.bugs.map((b) => ({
        ...bugRow(b),
        task: b.task && {
          code: b.task.code,
          title: b.task.title,
          assignee: b.task.assignee?.name ?? null,
        },
        links: b.links.map((l) => linkView(l, names, false)),
      })),
      tasks: tasks.map((t) => ({
        id: t.id,
        code: t.code,
        title: t.title,
        assignee: t.assignee?.name ?? null,
      })),
      links: r.links.map((l) => linkView(l, names, mayManage || l.byId === by.userId)),
      deployments: r.deployments.map((d) => deploymentView(d, names)),
      events: events.map((e) => eventView(e, names)),
      mayManage,
    };
  }

  create(by: Person, input: z.output<typeof releaseInputSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const { reason, ...data } = input;
      const status = data.commit ? 'candidate' : 'draft';
      const r = await unique(
        tx.engRelease.create({ data: { ...data, status, createdById: by.userId } }),
        'There is already a release with this version.',
      );
      await event(tx, by.userId, r.id, 'created', { to: status, text: reason });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_release.created',
        targetType: 'eng_release',
        targetId: r.id,
        before: null,
        after: { version: r.version, status, commit: r.commit },
        reason,
      });
      if (data.commit) await this.askToCheck(tx, tell, r);
      return { id: r.id };
    });
  }

  private async askToCheck(
    tx: Tx,
    tell: Parameters<Parameters<NoticesService['change']>[1]>[1],
    r: { id: string; version: string },
  ) {
    for (const [kind, say] of [
      ['eng.qa.sign', 'is ready to test'],
      ['eng.tech.sign', 'is ready for the code check'],
    ] as const)
      tell(await this.notices.deciders(tx, kind, null), {
        kind: 'engineering',
        title: `Release ${r.version} ${say}`,
        href: `/engineering/releases/${r.id}`,
      });
  }

  private async open(tx: Tx, id: string) {
    await lock(tx, id);
    const r = await tx.engRelease.findUnique({ where: { id }, include: releaseInclude });
    if (!r) throw missing('release');
    return { ...r, status: r.status as ReleaseStatus };
  }

  /** Another commit or text is something else to check: old signatures stay, but no longer count. */
  update(by: Person, id: string, input: z.output<typeof releaseInputSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const before = await this.open(tx, id);
      if (!['draft', 'candidate', 'approved'].includes(before.status))
        throw conflict('release_done', 'This release is finished. Prepare a new one.');
      const { reason, ...data } = input;
      const changed = data.commit !== before.commit;
      const status = !data.commit ? 'draft' : changed ? 'candidate' : before.status;
      // What was signed is what goes out: its version and contents stay as they were read.
      if (before.status === 'approved' && !changed)
        throw conflict('release_signed', 'All three signed it. Change it only with a new commit.');
      const same = isDeepStrictEqual(data, contents(before));
      const again =
        !same && Object.keys(standing(signaturesOf(before), before)).length > 0 && !!data.commit;
      const after = await unique(
        tx.engRelease.update({
          where: { id },
          data: { ...data, status, ...(same ? {} : { revision: { increment: 1 } }) },
        }),
        'There is already a release with this version.',
      );
      await event(tx, by.userId, id, status === before.status ? 'changed' : 'moved', {
        from: before.status,
        to: status,
        text: reason,
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_release.changed',
        targetType: 'eng_release',
        targetId: id,
        before: { version: before.version, status: before.status, commit: before.commit },
        after: { version: after.version, status, commit: after.commit },
        reason,
      });
      if ((changed && data.commit) || again) await this.askToCheck(tx, tell, after);
      return { id };
    });
  }

  sign(by: Person, id: string, input: z.output<typeof signSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const r = await this.open(tx, id);
      const state = {
        status: r.status,
        commit: r.commit,
        revision: r.revision,
        signatures: signaturesOf(r),
      };
      if (r.commit !== input.commit || r.revision !== input.revision)
        throw conflict('changed', 'Someone changed the release. Load the page again and read it.');
      const why = whyNotSign(by, input.kind, state);
      if (why) throw notAllowed(why);
      // Again at the last signature: a bug may have been added after QA signed.
      if (input.kind !== 'tech' && input.approve) {
        const open = await tx.engBug.findMany({
          where: { releaseId: id, status: { notIn: CHECKED } },
          select: { code: true },
          take: 5,
        });
        if (open.length > 0)
          throw conflict(
            'bugs_unchecked',
            `First check these bugs or take them out: ${open.map((b) => b.code).join(', ')}.`,
          );
      }
      const s = await tx.engSignature.create({
        data: {
          releaseId: id,
          kind: input.kind,
          commit: input.commit,
          revision: input.revision,
          approve: input.approve,
          note: input.note,
          byId: by.userId,
        },
      });
      const now = standing([...state.signatures, { ...s, kind: input.kind }], r);
      const all = SIGNOFFS.every((k: SignoffKind) => now[k]?.approve);
      await event(tx, by.userId, id, 'signed', {
        from: input.kind,
        to: input.approve ? 'yes' : 'no',
        text: input.note,
      });
      if (all) {
        await tx.engRelease.update({ where: { id }, data: { status: 'approved' } });
        await event(tx, by.userId, id, 'moved', { from: r.status, to: 'approved' });
      }
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: `eng_release.signed_${input.kind}`,
        targetType: 'eng_release',
        targetId: id,
        before: null,
        after: { version: r.version, commit: input.commit, approve: input.approve },
        reason: input.note,
      });
      const href = `/engineering/releases/${id}`;
      if (!input.approve || all)
        tell(r.createdById, {
          kind: 'engineering',
          title: `Release ${r.version} ${all ? 'is approved' : 'was not approved'}`,
          body: input.note,
          href,
        });
      else if (now.qa?.approve && now.tech?.approve)
        tell(await this.notices.deciders(tx, 'eng.release.approve', null), {
          kind: 'engineering',
          title: `Release ${r.version} waits for your approval`,
          href,
        });
      return { approved: all };
    });
  }

  finish(by: Person, id: string, input: z.output<typeof releaseFinishSchema>) {
    return this.notices.change(by.userId, async (tx) => {
      const r = await this.open(tx, id);
      const from: Record<typeof input.to, ReleaseStatus[]> = {
        released: ['approved'],
        rolled_back: ['released'],
        withdrawn: ['draft', 'candidate', 'approved'],
      };
      if (!from[input.to].includes(r.status))
        throw conflict(
          'not_possible',
          input.to === 'released'
            ? 'QA, the Tech Lead and the technical head approve it first.'
            : 'This is not possible now. Load the page again.',
        );
      if (input.to === 'released') {
        const live = await tx.engDeployment.findMany({
          where: { environment: 'production', status: 'succeeded', commit: r.commit! },
          select: { app: true },
        });
        const waiting = r.apps.filter((a) => !live.some((d) => d.app === a));
        if (waiting.length > 0)
          throw conflict(
            'not_deployed',
            `Record the production deployment first: ${waiting.join(', ')}.`,
          );
      }
      await tx.engRelease.update({
        where: { id },
        data: { status: input.to, ...(input.to === 'released' ? { releasedAt: new Date() } : {}) },
      });
      await event(tx, by.userId, id, 'moved', { from: r.status, to: input.to, text: input.reason });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: `eng_release.${input.to}`,
        targetType: 'eng_release',
        targetId: id,
        before: { status: r.status },
        after: { status: input.to, version: r.version, commit: r.commit },
        reason: input.reason,
      });
      return { status: input.to };
    });
  }

  // ───────────── Deployments ─────────────

  async deployments(): Promise<DeploymentsView> {
    const found = await this.prisma.engDeployment.findMany({
      include: deploymentInclude,
      orderBy: { id: 'desc' },
      take: 100,
    });
    const names = await this.rows.staffNames(found.map((d) => d.byId));
    return {
      running: env.GIT_SHA
        ? { commit: env.GIT_SHA, environment: HERE, since: STARTED.toISOString() }
        : null,
      items: found.map((d) => deploymentView(d, names)),
    };
  }

  record(by: Person, input: z.output<typeof deploymentInputSchema>) {
    return this.notices.change(by.userId, async (tx) => {
      const r = input.releaseId ? await this.open(tx, input.releaseId) : null;
      if (r && r.commit !== input.commit)
        throw conflict('other_commit', 'This release has another commit.');
      if (r && !r.apps.includes(input.app))
        throw conflict('other_app', 'This release is not for that part.');
      if (
        input.environment === 'production' &&
        !(r && ['approved', 'released', 'rolled_back'].includes(r.status))
      )
        throw conflict(
          'not_approved',
          'Production needs a release that QA, the Tech Lead and the technical head approved.',
        );
      const d = await tx.engDeployment.create({
        data: {
          ...input,
          version: input.version ?? r?.version ?? null,
          source: 'person',
          byId: by.userId,
        },
      });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_deployment.recorded',
        targetType: 'eng_deployment',
        targetId: d.id,
        before: null,
        after: {
          app: d.app,
          environment: d.environment,
          commit: d.commit,
          status: d.status,
          release: r?.version ?? null,
        },
        reason: input.note,
      });
      return { id: d.id };
    });
  }
}
