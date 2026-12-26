import { HttpStatus } from '@nestjs/common';
import type {
  BugRow,
  DeploymentView,
  EngEventView,
  EngLinkView,
  IncidentRow,
  LinkKind,
  ReleaseRow,
} from '@xatu/shared';
import { standing } from '@xatu/shared';
import { AppError } from '../../common/errors.js';
import { env } from '../../config/env.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { NoticesService, Tell } from '../people/notices.service.js';
import { CURRENT, missing, named, type Tx } from '../people/shared.js';

export { conflict, dayDate, isoDay, isoDayOr, missing, named, unique } from '../people/shared.js';
export type { Tx } from '../people/shared.js';

export const notAllowed = (message: string) =>
  new AppError('not_allowed', message, HttpStatus.FORBIDDEN);

export const event = (
  tx: Tx,
  byId: string,
  targetId: string,
  kind: EngEventView['kind'],
  what: { from?: string | null; to?: string | null; text?: string | null } = {},
) => tx.engEvent.create({ data: { targetId, kind, byId, ...what } });

/** People who left can't be given work. */
export async function checkPeople(tx: Tx, ids: (string | null)[]): Promise<void> {
  const wanted = [...new Set(ids.filter((i) => i !== null))];
  if (wanted.length === 0) return;
  const found = await tx.employee.count({ where: { id: { in: wanted }, ...CURRENT } });
  if (found !== wanted.length) throw missing('person');
}
/** The sign-in of an employee, for notices. */
export const userOf = async (tx: Tx, employeeId: string | null) =>
  employeeId
    ? (await tx.employee.findUnique({ where: { id: employeeId }, select: { userId: true } }))
        ?.userId
    : null;

/** One change at a time to one bug, release or incident. */
export const lock = (tx: Tx, id: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`eng:${id}`}))`;

/** A release has something new to read: QA and the Tech Lead look first. */
export async function askToCheck(
  tx: Tx,
  notices: NoticesService,
  tell: Tell,
  r: { id: string; version: string },
): Promise<void> {
  for (const [permission, say] of [
    ['eng.qa.sign', 'is ready to test'],
    ['eng.tech.sign', 'is ready for the code check'],
  ] as const)
    tell(await notices.deciders(tx, permission, null), {
      kind: 'engineering',
      title: `Release ${r.version} ${say}`,
      href: `/engineering/releases/${r.id}`,
    });
}

// ───────────── Rows → views ─────────────

type Names = Map<string, string>;
const github = `https://github.com/${env.GITHUB_REPO}`;
export function linkUrl(kind: LinkKind, ref: string): string | null {
  if (kind === 'branch')
    return `${github}/tree/${ref.split('/').map(encodeURIComponent).join('/')}`;
  if (kind === 'pull_request') return `${github}/pull/${ref}`;
  if (kind === 'commit') return `${github}/commit/${ref}`;
  if (kind === 'run') return `${github}/actions/runs/${ref}`;
  return null;
}
export const linkView = (
  l: Prisma.EngLinkGetPayload<object>,
  names: Names,
  mayRemove: boolean,
): EngLinkView => ({
  id: l.id,
  kind: l.kind as LinkKind,
  ref: l.ref,
  url: linkUrl(l.kind as LinkKind, l.ref),
  by: names.get(l.byId) ?? null,
  mayRemove,
});
export const eventView = (e: Prisma.EngEventGetPayload<object>, names: Names): EngEventView => ({
  id: e.id,
  kind: e.kind as EngEventView['kind'],
  from: e.from,
  to: e.to,
  text: e.text,
  by: names.get(e.byId) ?? null,
  at: e.createdAt.toISOString(),
});

export const bugInclude = { assignee: named, qa: named } satisfies Prisma.EngBugInclude;
export const bugRow = (b: Prisma.EngBugGetPayload<{ include: typeof bugInclude }>): BugRow => ({
  id: b.id,
  code: b.code,
  title: b.title,
  severity: b.severity as BugRow['severity'],
  status: b.status as BugRow['status'],
  environment: b.environment as BugRow['environment'],
  place: b.place as BugRow['place'],
  assignee: b.assignee,
  qa: b.qa,
  createdAt: b.createdAt.toISOString(),
  updatedAt: b.updatedAt.toISOString(),
});

export const deploymentInclude = {
  release: { select: { id: true, version: true } },
} satisfies Prisma.EngDeploymentInclude;
export type DeploymentRow = Prisma.EngDeploymentGetPayload<{ include: typeof deploymentInclude }>;
export const deploymentView = (d: DeploymentRow, names: Names): DeploymentView => ({
  id: d.id,
  app: d.app as DeploymentView['app'],
  environment: d.environment as DeploymentView['environment'],
  version: d.version,
  commit: d.commit,
  commitUrl: `${github}/commit/${d.commit}`,
  branch: d.branch,
  status: d.status as DeploymentView['status'],
  healthy: d.healthy,
  source: d.source as DeploymentView['source'],
  by: d.byId ? (names.get(d.byId) ?? null) : null,
  release: d.release,
  url: d.url,
  note: d.note,
  at: d.createdAt.toISOString(),
});

export const releaseInclude = {
  signatures: { orderBy: { id: 'asc' } },
  _count: { select: { bugs: true } },
} satisfies Prisma.EngReleaseInclude;
type ReleaseWith = Prisma.EngReleaseGetPayload<{ include: typeof releaseInclude }>;
export const signaturesOf = (r: Pick<ReleaseWith, 'signatures'>) =>
  r.signatures.map((s) => ({ ...s, kind: s.kind as keyof ReleaseRow['signed'] }));
export const releaseRow = (r: ReleaseWith): ReleaseRow => ({
  id: r.id,
  version: r.version,
  kind: r.kind as ReleaseRow['kind'],
  apps: r.apps as ReleaseRow['apps'],
  status: r.status as ReleaseRow['status'],
  commit: r.commit,
  commitUrl: r.commit && `${github}/commit/${r.commit}`,
  signed: Object.fromEntries(
    Object.entries(standing(signaturesOf(r), r)).map(([k, s]) => [k, s.approve]),
  ),
  bugs: r._count.bugs,
  createdAt: r.createdAt.toISOString(),
  releasedAt: r.releasedAt?.toISOString() ?? null,
});

export const incidentInclude = { owner: named } satisfies Prisma.EngIncidentInclude;
export const incidentRow = (
  i: Prisma.EngIncidentGetPayload<{ include: typeof incidentInclude }>,
): IncidentRow => ({
  id: i.id,
  code: i.code,
  title: i.title,
  severity: i.severity as IncidentRow['severity'],
  status: i.status as IncidentRow['status'],
  service: i.service as IncidentRow['service'],
  environment: i.environment as IncidentRow['environment'],
  owner: i.owner,
  startedAt: i.startedAt.toISOString(),
  resolvedAt: i.resolvedAt?.toISOString() ?? null,
});
