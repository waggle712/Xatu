import { Injectable } from '@nestjs/common';
import {
  type AdminAuditRow,
  BUG_DONE,
  type EngOverview,
  type EngTeamView,
  holds,
  type Permission,
} from '@xatu/shared';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AdminRowsService } from '../admin/admin-rows.service.js';
import type { Person } from '../admin/staff.guard.js';
import { FilesService } from '../people/files.service.js';
import { cardInclude, CURRENT } from '../people/shared.js';
import { AssetsService } from './assets.service.js';
import { CodeService, failing } from './code.service.js';
import { CostsService } from './costs.service.js';
import {
  deploymentInclude,
  deploymentView,
  incidentInclude,
  incidentRow,
  releaseInclude,
  releaseRow,
} from './shared.js';

const NOT_DONE = { status: { notIn: [...BUG_DONE] } };
const TASK_DONE = ['completed', 'cancelled', 'draft'] as const;
const PAGE = 50;

/** The first page, the team and the log: other pages' records, put side by side. */
@Injectable()
export class OverviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rows: AdminRowsService,
    private readonly files: FilesService,
    private readonly code: CodeService,
    private readonly costs: CostsService,
    private readonly assets: AssetsService,
  ) {}

  async view(by: Person): Promise<EngOverview> {
    const count = (where: object) => this.prisma.engBug.count({ where: { ...NOT_DONE, ...where } });
    const latest = (environment: string) =>
      this.prisma.engDeployment.findFirst({
        where: { environment },
        include: deploymentInclude,
        orderBy: { id: 'desc' },
      });
    const [code, open, critical, waitingForQa, mine, staging, production, release, incidents] =
      await Promise.all([
        this.code.view(),
        count({}),
        count({ severity: 'p0' }),
        this.prisma.engBug.count({ where: { status: { in: ['ready_for_qa', 'testing'] } } }),
        by.employeeId ? count({ assigneeId: by.employeeId }) : 0,
        latest('staging'),
        latest('production'),
        this.prisma.engRelease.findFirst({
          where: { status: { in: ['draft', 'candidate', 'approved'] } },
          include: releaseInclude,
          orderBy: { id: 'desc' },
        }),
        this.prisma.engIncident.findMany({
          where: { status: { notIn: ['resolved', 'postmortem'] } },
          include: incidentInclude,
          orderBy: [{ severity: 'asc' }, { startedAt: 'desc' }],
          take: 10,
        }),
      ]);
    const [assets, costs, renewals, team, names] = await Promise.all([
      this.assets.list(),
      holds(by, 'eng.costs.view') ? this.costs.view() : null,
      this.costs.renewals(),
      this.people(),
      this.rows.staffNames([staging?.byId ?? null, production?.byId ?? null]),
    ]);
    const known = code.fetchedAt !== null;
    const looked = assets.filter((a) => a.mayCheck && a.status === 'active');
    return {
      code: {
        problem: code.problem,
        fetchedAt: code.fetchedAt,
        branches: known ? code.branches.length : null,
        openPulls: known ? code.pulls.filter((p) => p.state === 'open').length : null,
        failedChecks: known ? failing(code.runs) : null,
        mainProtected:
          code.branches.find((b) => b.name === code.repository?.defaultBranch)?.protected ?? null,
        recent: code.commits.slice(0, 6),
        pulls: code.pulls.slice(0, 6),
        runs: code.runs.slice(0, 6),
      },
      bugs: { open, critical, waitingForQa, mine },
      staging: staging && deploymentView(staging, names),
      production: production && deploymentView(production, names),
      release: release && releaseRow(release),
      incidents: incidents.map(incidentRow),
      checks: {
        ok: looked.filter((a) => a.check?.ok).length,
        bad: looked
          .filter((a) => a.check && !a.check.ok)
          .map((a) => ({ id: a.id, name: a.name, note: a.check!.note })),
        never: looked.filter((a) => !a.check).length,
      },
      costs: costs?.totals ?? null,
      renewals,
      workload: team
        .filter((p) => p.bugs + p.tasks > 0)
        .sort((a, b) => b.bugs + b.tasks - (a.bugs + a.tasks))
        .slice(0, 8)
        .map((p) => ({ person: { id: p.row.id, name: p.row.name }, bugs: p.bugs, tasks: p.tasks })),
    };
  }

  /** Whoever may do something here, and whoever has a bug to fix or check. */
  private async people() {
    const found = await this.prisma.employee.findMany({
      where: {
        ...CURRENT,
        OR: [
          { permissions: { some: { permission: { startsWith: 'eng.' } } } },
          { bugsToFix: { some: NOT_DONE } },
          { bugsToCheck: { some: NOT_DONE } },
          { user: { staffMember: { role: 'super_admin', active: true } } },
        ],
      },
      include: {
        ...cardInclude,
        permissions: { where: { permission: { startsWith: 'eng.' } } },
        _count: {
          select: {
            bugsToFix: { where: NOT_DONE },
            bugsToCheck: { where: NOT_DONE },
            tasks: { where: { status: { notIn: [...TASK_DONE] } } },
          },
        },
      },
      orderBy: { name: 'asc' },
      take: 100,
    });
    return found.map((row) => ({
      row,
      bugs: row._count.bugsToFix,
      checking: row._count.bugsToCheck,
      tasks: row._count.tasks,
    }));
  }

  async team(): Promise<EngTeamView> {
    const people = await this.people();
    const cards = await this.files.cards(people.map((p) => p.row));
    return {
      people: people.map((p, i) => ({
        card: cards[i]!,
        permissions: [...new Set(p.row.permissions.map((g) => g.permission as Permission))],
        bugs: p.bugs,
        checking: p.checking,
        tasks: p.tasks,
      })),
    };
  }

  /** What people changed here. Costs only for those who may see costs. */
  async log(
    by: Person,
    cursor?: string,
  ): Promise<{ items: AdminAuditRow[]; nextCursor: string | null }> {
    const hidden = holds(by, 'eng.costs.view') ? [] : ['eng_cost', 'eng_budget'];
    const found = await this.prisma.adminAuditLog.findMany({
      where: { targetType: { startsWith: 'eng_', notIn: hidden } },
      orderBy: { id: 'desc' },
      take: PAGE + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    const items = found.slice(0, PAGE);
    return {
      items: await this.rows.audit(items),
      nextCursor: found.length > PAGE ? items.at(-1)!.id : null,
    };
  }
}
