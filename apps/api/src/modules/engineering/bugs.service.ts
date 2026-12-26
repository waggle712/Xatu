import { Injectable } from '@nestjs/common';
import {
  BUG_DONE,
  type bugChangeSchema,
  type BugDetail,
  type bugInputSchema,
  bugMoves,
  type bugMoveSchema,
  type bugSearchSchema,
  type BugStatus,
  type BugsView,
  type engLinkSchema,
  holds,
  standing,
  type TaskLinksView,
} from '@xatu/shared';
import type { z } from 'zod';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { StaffService } from '../admin/staff.service.js';
import { FilesService } from '../people/files.service.js';
import { NoticesService, type Tell } from '../people/notices.service.js';
import { TasksService } from '../people/tasks.service.js';
import {
  askToCheck,
  bugInclude,
  bugRow,
  checkPeople,
  conflict,
  deploymentInclude,
  deploymentView,
  event,
  eventView,
  linkView,
  lock,
  missing,
  notAllowed,
  signaturesOf,
  type Tx,
  unique,
  userOf,
} from './shared.js';

const PAGE = 30;
const OPEN = { status: { notIn: [...BUG_DONE] } } satisfies Prisma.EngBugWhereInput;
const WAITS_FOR_QA = {
  status: { in: ['ready_for_qa', 'testing'] },
} satisfies Prisma.EngBugWhereInput;

/** Bugs from the first report to the last check, and what they are linked to on GitHub. */
@Injectable()
export class BugsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notices: NoticesService,
    private readonly files: FilesService,
    private readonly staff: StaffService,
    private readonly rows: AdminRowsService,
    private readonly tasks: TasksService,
  ) {}

  /** A task someone may not open does not exist for them here either. */
  private async seesTask(by: Person, id: string): Promise<void> {
    if (!(await this.tasks.visible(by, id))) throw missing('task');
  }

  private where(by: Person, show: z.output<typeof bugSearchSchema>['show']) {
    // Without an employee record nothing can be given to someone.
    if (show === 'mine') return { ...OPEN, assigneeId: by.employeeId ?? NOBODY };
    if (show === 'qa') return WAITS_FOR_QA;
    return show === 'done' ? { status: { in: [...BUG_DONE] } } : OPEN;
  }

  async list(by: Person, q: z.output<typeof bugSearchSchema>): Promise<BugsView> {
    const count = (show: 'open' | 'mine' | 'qa' | 'done') =>
      this.prisma.engBug.count({ where: this.where(by, show) });
    const [found, open, mine, qa, done] = await Promise.all([
      this.prisma.engBug.findMany({
        where: {
          ...this.where(by, q.show),
          ...(q.severity ? { severity: q.severity } : {}),
          ...(q.q
            ? {
                OR: [
                  { title: { contains: q.q, mode: 'insensitive' } },
                  { code: { contains: q.q, mode: 'insensitive' } },
                ],
              }
            : {}),
        },
        include: bugInclude,
        orderBy: q.show === 'done' ? { id: 'desc' } : [{ severity: 'asc' }, { id: 'desc' }],
        take: PAGE + 1,
        ...(q.cursor ? { cursor: { id: q.cursor }, skip: 1 } : {}),
      }),
      count('open'),
      count('mine'),
      count('qa'),
      count('done'),
    ]);
    const items = found.slice(0, PAGE);
    return {
      items: items.map(bugRow),
      counts: { open, mine, qa, done },
      nextCursor: found.length > PAGE ? items.at(-1)!.id : null,
    };
  }

  async one(by: Person, id: string): Promise<BugDetail> {
    const b = await this.prisma.engBug.findUnique({
      where: { id },
      include: {
        ...bugInclude,
        task: { include: { assignee: { select: { name: true } } } },
        release: { select: { id: true, version: true, status: true } },
        files: { orderBy: { id: 'asc' } },
        links: { orderBy: { id: 'asc' } },
      },
    });
    if (!b) throw missing('bug');
    const commits = b.links.filter((l) => l.kind === 'commit').map((l) => l.ref);
    const [events, deployments] = await Promise.all([
      this.prisma.engEvent.findMany({
        where: { targetId: id },
        orderBy: { id: 'desc' },
        take: 200,
      }),
      this.prisma.engDeployment.findMany({
        where: {
          OR: [{ commit: { in: commits } }, ...(b.releaseId ? [{ releaseId: b.releaseId }] : [])],
        },
        include: deploymentInclude,
        orderBy: { id: 'desc' },
        take: 10,
      }),
    ]);
    const names = await this.rows.staffNames([
      b.reportedById,
      ...events.map((e) => e.byId),
      ...b.links.map((l) => l.byId),
      ...deployments.map((d) => d.byId),
    ]);
    const mayLink = this.mayLinkBug(by, b);
    return {
      ...bugRow(b),
      steps: b.steps,
      expected: b.expected,
      actual: b.actual,
      device: b.device,
      reportedBy: names.get(b.reportedById) ?? null,
      verification: b.verification,
      task: b.task && {
        id: b.task.id,
        code: b.task.code,
        title: b.task.title,
        assignee: b.task.assignee?.name ?? null,
      },
      release: b.release as BugDetail['release'],
      files: b.files.map((f) => ({ id: f.id, name: f.name, bytes: f.bytes })),
      links: b.links.map((l) => linkView(l, names, mayLink || l.byId === by.userId)),
      deployments: deployments.map((d) => deploymentView(d, names)),
      events: events.map((e) => eventView(e, names)),
      moves: bugMoves(by, { ...b, status: b.status as BugStatus }),
      mayManage: holds(by, 'eng.bugs.manage'),
      mayLink,
    };
  }

  create(by: Person, input: z.output<typeof bugInputSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const { fileIds, ...data } = input;
      await this.files.takeTx(tx, by.userId, fileIds, true);
      const [seq] = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('eng_bug_code_seq') AS n`;
      const bug = await tx.engBug.create({
        data: {
          ...data,
          code: `VAR-BUG-${String(seq!.n).padStart(4, '0')}`,
          reportedById: by.userId,
          files: { connect: fileIds.map((id) => ({ id })) },
        },
      });
      await event(tx, by.userId, bug.id, 'created', { to: 'reported' });
      tell(await this.notices.deciders(tx, 'eng.bugs.manage', null), {
        kind: 'engineering',
        title: `${bug.severity === 'p0' ? 'Critical bug' : 'New bug'}: ${bug.title}`,
        href: `/engineering/bugs/${bug.id}`,
      });
      return { id: bug.id, code: bug.code };
    });
  }

  private async open(tx: Tx, id: string) {
    await lock(tx, id);
    const b = await tx.engBug.findUnique({ where: { id } });
    if (!b) throw missing('bug');
    return { ...b, status: b.status as BugStatus };
  }

  /** How bad it is, who fixes it and who checks it. */
  async change(by: Person, id: string, input: z.output<typeof bugChangeSchema>) {
    if (input.taskId) {
      // Whoever sees the task may show it to engineering. Others can only leave it where it is.
      const now = await this.prisma.engBug.findUnique({ where: { id }, select: { taskId: true } });
      if (now?.taskId !== input.taskId) await this.seesTask(by, input.taskId);
    }
    return this.notices.change(by.userId, async (tx, tell) => {
      const before = await this.open(tx, id);
      const { reason, ...data } = input;
      if ((BUG_DONE as readonly string[]).includes(before.status))
        throw conflict('bug_closed', 'This bug is closed. Open it again first.');
      await checkPeople(tx, [data.assigneeId, data.qaId]);
      if (data.taskId && !(await tx.task.count({ where: { id: data.taskId } })))
        throw missing('task');
      if (data.releaseId !== before.releaseId) {
        await this.changeRelease(tx, tell, by, before.releaseId, `${before.code} was taken out`);
        await this.changeRelease(tx, tell, by, data.releaseId, `${before.code} was added`);
      }
      const given = !!data.assigneeId && data.assigneeId !== before.assigneeId;
      if (!data.assigneeId && !['reported', 'triaged'].includes(before.status))
        throw conflict('needs_fixer', 'Someone is working on it. Choose who takes over.');
      // Giving it to someone sorts it at the same time.
      const status: BugStatus =
        given && ['reported', 'triaged', 'in_progress'].includes(before.status)
          ? 'assigned'
          : before.status;
      const after = await tx.engBug.update({ where: { id }, data: { ...data, status } });
      if (status !== before.status)
        await event(tx, by.userId, id, 'moved', { from: before.status, to: status, text: reason });
      else await event(tx, by.userId, id, 'changed', { text: reason });
      await this.staff.audit(tx, {
        adminId: by.userId,
        action: 'eng_bug.changed',
        targetType: 'eng_bug',
        targetId: id,
        before: pick(before),
        after: pick(after),
        reason,
      });
      const href = `/engineering/bugs/${id}`;
      if (given)
        tell(await userOf(tx, after.assigneeId), {
          kind: 'engineering',
          title: `${after.code} is yours to fix: ${after.title}`,
          href,
        });
      if (after.qaId && after.qaId !== before.qaId)
        tell(await userOf(tx, after.qaId), {
          kind: 'engineering',
          title: `You check ${after.code} when it is fixed: ${after.title}`,
          href,
        });
      return { id };
    });
  }

  /**
   * The bugs of a release are part of what people sign. An approved one stays as it was signed; in
   * an open one, signatures from before no longer count.
   */
  private async changeRelease(tx: Tx, tell: Tell, by: Person, id: string | null, text: string) {
    if (!id) return;
    await lock(tx, id);
    const r = await tx.engRelease.findUnique({ where: { id }, include: { signatures: true } });
    if (!r) throw missing('release');
    if (r.status !== 'draft' && r.status !== 'candidate')
      throw conflict('release_closed', 'This release is already approved or finished.');
    await tx.engRelease.update({ where: { id }, data: { revision: { increment: 1 } } });
    await event(tx, by.userId, id, 'changed', { text });
    if (Object.keys(standing(signaturesOf(r), r)).length > 0)
      await askToCheck(tx, this.notices, tell, r);
  }

  move(by: Person, id: string, input: z.output<typeof bugMoveSchema>) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const b = await this.open(tx, id);
      if (!bugMoves(by, b).includes(input.to))
        throw conflict('not_possible', 'This step is not open to you now. Load the page again.');
      if (input.to === 'verified' || input.to === 'rejected') {
        // Also after the bug was given to someone else: whoever fixed it doesn't check it.
        const fix = await tx.engEvent.findFirst({
          where: { targetId: id, kind: 'moved', to: 'fixed' },
          orderBy: { id: 'desc' },
        });
        if (fix?.byId === by.userId) throw notAllowed('Someone else has to check your fix.');
      }
      const after = await tx.engBug.update({
        where: { id },
        data: {
          status: input.to,
          ...(input.to === 'verified' || input.to === 'rejected'
            ? { verification: input.note }
            : {}),
        },
      });
      await event(tx, by.userId, id, 'moved', { from: b.status, to: input.to, text: input.note });
      const say = (title: string) => ({
        kind: 'engineering' as const,
        title,
        body: input.note,
        href: `/engineering/bugs/${id}`,
      });
      if (input.to === 'ready_for_qa')
        tell(
          (await userOf(tx, after.qaId)) ?? (await this.notices.deciders(tx, 'eng.qa.sign', null)),
          say(`${b.code} is ready to check: ${b.title}`),
        );
      if (input.to === 'rejected')
        tell(await userOf(tx, after.assigneeId), say(`${b.code} is not fixed yet: ${b.title}`));
      if (input.to === 'verified')
        tell(
          [
            await userOf(tx, after.assigneeId),
            ...(await this.notices.deciders(tx, 'eng.bugs.manage', null)),
          ],
          say(`${b.code} is fixed and checked: ${b.title}`),
        );
      if (input.to === 'closed' || input.to === 'not_a_bug')
        tell(
          b.reportedById,
          say(`${b.code} ${input.to === 'closed' ? 'is closed' : 'is not a bug'}: ${b.title}`),
        );
      return { status: input.to };
    });
  }

  comment(by: Person, id: string, text: string) {
    return this.notices.change(by.userId, async (tx, tell) => {
      const b = await this.open(tx, id);
      const e = await event(tx, by.userId, id, 'comment', { text });
      tell([b.reportedById, await userOf(tx, b.assigneeId), await userOf(tx, b.qaId)], {
        kind: 'engineering',
        title: `New comment on ${b.code}: ${b.title}`,
        body: text,
        href: `/engineering/bugs/${id}`,
      });
      return { id: e.id };
    });
  }

  // ───────────── Links to GitHub ─────────────

  private mayLinkBug = (by: Person, b: { assigneeId: string | null }) =>
    holds(by, 'eng.bugs.manage') || (!!by.employeeId && b.assigneeId === by.employeeId);
  private mayLinkTask = (by: Person, t: { assigneeId: string | null; createdById: string }) =>
    holds(by, 'eng.releases.manage') ||
    t.createdById === by.userId ||
    (!!by.employeeId && t.assigneeId === by.employeeId);

  async taskLinks(by: Person, id: string): Promise<TaskLinksView> {
    await this.seesTask(by, id);
    const t = await this.prisma.task.findUnique({
      where: { id },
      include: { engLinks: { orderBy: { id: 'asc' } } },
    });
    if (!t) throw missing('task');
    const names = await this.rows.staffNames(t.engLinks.map((l) => l.byId));
    const mayAdd = this.mayLinkTask(by, t);
    return {
      items: t.engLinks.map((l) => linkView(l, names, mayAdd || l.byId === by.userId)),
      mayAdd,
    };
  }

  private async mayLink(tx: Tx, by: Person, to: Target): Promise<void> {
    let may: boolean;
    if (to.bugId) {
      const b = await tx.engBug.findUnique({ where: { id: to.bugId } });
      if (!b) throw missing('bug');
      may = this.mayLinkBug(by, b);
    } else if (to.taskId) {
      const t = await tx.task.findUnique({ where: { id: to.taskId } });
      if (!t) throw missing('task');
      may = this.mayLinkTask(by, t);
    } else {
      const r = await tx.engRelease.findUnique({ where: { id: to.releaseId! } });
      if (!r) throw missing('release');
      may = holds(by, 'eng.releases.manage');
    }
    if (!may) throw notAllowed('Only the person working on it can link it.');
  }

  async link(by: Person, input: z.output<typeof engLinkSchema>) {
    if (input.taskId) await this.seesTask(by, input.taskId);
    return this.notices.change(by.userId, async (tx) => {
      await this.mayLink(tx, by, input);
      const l = await unique(
        tx.engLink.create({ data: { ...input, byId: by.userId } }),
        'This is already linked.',
      );
      const target = input.bugId ?? input.releaseId;
      if (target) await event(tx, by.userId, target, 'linked', { to: input.kind, text: input.ref });
      return { id: l.id };
    });
  }

  async unlink(by: Person, id: string) {
    const of = await this.prisma.engLink.findUnique({ where: { id } });
    if (of?.taskId && of.byId !== by.userId) await this.seesTask(by, of.taskId);
    return this.notices.change(by.userId, async (tx) => {
      const l = await tx.engLink.findUnique({ where: { id } });
      if (!l) throw missing('link');
      if (l.byId !== by.userId) await this.mayLink(tx, by, l);
      await tx.engLink.delete({ where: { id } });
      const target = l.bugId ?? l.releaseId;
      if (target) await event(tx, by.userId, target, 'linked', { from: l.kind, text: l.ref });
      return { id };
    });
  }
}

type Target = { bugId: string | null; releaseId: string | null; taskId: string | null };
const NOBODY = '00000000-0000-0000-0000-000000000000';
const pick = (b: {
  severity: string;
  status: string;
  assigneeId: string | null;
  qaId: string | null;
  taskId: string | null;
  releaseId: string | null;
}) => ({
  severity: b.severity,
  status: b.status,
  assigneeId: b.assigneeId,
  qaId: b.qaId,
  taskId: b.taskId,
  releaseId: b.releaseId,
});
