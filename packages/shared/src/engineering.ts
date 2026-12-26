import { z } from 'zod';
import { staffReasonSchema } from './admin.ts';
import { type Access, type EmployeeCard, holds, type NamedRef, type Permission } from './people.ts';
import type { FileRef } from './people-work.ts';

// ───────────────────────────── Engineering (staff console) ─────────────────────────────
//
// How a change gets from a task to people's phones, and what it all runs on. Everything here is
// either read from GitHub and the running server, or written by a person who is named beside it.

const uuid = z.string().uuid();
const words = (max: number) => z.string().trim().min(3, 'Write a little more').max(max);
const maybe = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d)), 'Enter a real date');
/** Addresses people open from the console: never a script, never a password inside. */
const link = z
  .string()
  .trim()
  .max(500)
  .regex(
    /^https:\/\/[^\s/@\\]+(\/[^\s\\]*)?$/i,
    'Enter an address that starts with https://, without a password in it',
  )
  .nullable();
export const commitSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[0-9a-f]{40}$/, 'Paste the full commit, 40 letters and digits');

/** What looks like a key or password. These notes are read by many people. */
const SECRET =
  /AKIA[0-9A-Z]{16}|rzp_(live|test)_[0-9A-Za-z]{14}|PRIVATE KEY-----|gh[pousr]_[0-9A-Za-z]{30}|github_pat_|AIza[0-9A-Za-z_-]{35}|:\/\/[^:/@\s]+:[^@\s]{6,}@/;
const noSecrets = <T extends z.ZodType>(schema: T) =>
  schema.superRefine((v, ctx) => {
    for (const [k, x] of Object.entries(v as Record<string, unknown>))
      if (typeof x === 'string' && SECRET.test(x))
        ctx.addIssue({
          code: 'custom',
          path: [k],
          message: 'This looks like a key or password. Write where it is kept, not the value.',
        });
  });

export const ENVIRONMENTS = ['development', 'staging', 'production'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];
export const ENG_APPS = ['api', 'console', 'mobile'] as const;
export type EngApp = (typeof ENG_APPS)[number];

// ───────────── Bugs ─────────────

export const BUG_SEVERITIES = ['p0', 'p1', 'p2', 'p3'] as const;
export type BugSeverity = (typeof BUG_SEVERITIES)[number];
export const BUG_STATUSES = [
  'reported',
  'triaged',
  'assigned',
  'in_progress',
  'fixed',
  'ready_for_qa',
  'testing',
  'rejected',
  'verified',
  'closed',
  'not_a_bug',
] as const;
export type BugStatus = (typeof BUG_STATUSES)[number];
/** Nothing more to do. `verified` still counts as open until someone closes it. */
export const BUG_DONE = ['closed', 'not_a_bug'] as const satisfies readonly BugStatus[];

/**
 * Who may move a bug where:
 * - `fixer`: the person it is given to
 * - `qa`: its tester, or anyone who may sign as QA; never the person who fixed it
 * - `lead`: who sorts bugs. They may also do what the fixer does.
 */
type BugMover = 'fixer' | 'qa' | 'lead';
export const BUG_MOVES: Record<BugStatus, Partial<Record<BugStatus, BugMover>>> = {
  reported: { triaged: 'lead', not_a_bug: 'lead' },
  triaged: { assigned: 'lead', not_a_bug: 'lead' },
  assigned: { in_progress: 'fixer', not_a_bug: 'lead' },
  in_progress: { fixed: 'fixer', assigned: 'lead' },
  fixed: { ready_for_qa: 'fixer', in_progress: 'fixer' },
  ready_for_qa: { testing: 'qa', in_progress: 'fixer' },
  testing: { verified: 'qa', rejected: 'qa' },
  rejected: { in_progress: 'fixer' },
  verified: { closed: 'lead', rejected: 'qa' },
  closed: { triaged: 'lead' },
  not_a_bug: { triaged: 'lead' },
};
interface BugPeople {
  status: BugStatus;
  assigneeId: string | null;
  qaId: string | null;
}
/** The next states this person may choose. The server asks the same function. */
export function bugMoves(a: Access, bug: BugPeople): BugStatus[] {
  const lead = holds(a, 'eng.bugs.manage');
  const fixer = !!a.employeeId && a.employeeId === bug.assigneeId;
  const qa = !fixer && ((!!a.employeeId && a.employeeId === bug.qaId) || holds(a, 'eng.qa.sign'));
  const may = { lead, qa, fixer: fixer || lead };
  return (Object.entries(BUG_MOVES[bug.status]) as [BugStatus, BugMover][])
    .filter(([to, who]) => may[who] && (to !== 'assigned' || !!bug.assigneeId))
    .map(([to]) => to);
}

export const BUG_PLACES = ['android', 'iphone', 'console', 'api'] as const;
export const bugInputSchema = noSecrets(
  z.object({
    title: words(160),
    steps: words(4000),
    expected: words(2000),
    actual: words(2000),
    severity: z.enum(BUG_SEVERITIES),
    environment: z.enum(ENVIRONMENTS),
    place: z.enum(BUG_PLACES),
    /** App version and phone, in their own words. */
    device: maybe(160),
    fileIds: z.array(uuid).max(5).default([]),
  }),
);
export const bugChangeSchema = z
  .object({
    severity: z.enum(BUG_SEVERITIES),
    assigneeId: uuid.nullable(),
    qaId: uuid.nullable(),
    taskId: uuid.nullable(),
    releaseId: uuid.nullable(),
    reason: staffReasonSchema,
  })
  .refine((v) => !v.assigneeId || v.assigneeId !== v.qaId, {
    path: ['qaId'],
    message: 'Someone else has to check the fix',
  });
export const bugMoveSchema = noSecrets(
  z
    .object({ to: z.enum(BUG_STATUSES), note: maybe(2000) })
    .refine((v) => !['verified', 'rejected', 'not_a_bug'].includes(v.to) || v.note, {
      path: ['note'],
      message: 'Write what you saw',
    }),
);
export const engCommentSchema = noSecrets(z.object({ text: words(2000) }));
export const bugSearchSchema = z.object({
  show: z.enum(['open', 'mine', 'qa', 'done']).default('open'),
  severity: z.enum(BUG_SEVERITIES).optional(),
  q: z.string().trim().max(80).optional(),
  cursor: uuid.optional(),
});

// ───────────── Links to GitHub ─────────────

export const LINK_KINDS = ['branch', 'pull_request', 'commit', 'run', 'build'] as const;
export type LinkKind = (typeof LINK_KINDS)[number];
/** What a link has to look like, so it can be opened and compared with GitHub. */
export const LINK_SHAPES: Record<LinkKind, { test: RegExp; say: string }> = {
  branch: { test: /^(?!.*\.\.)[A-Za-z0-9][\w./-]{1,120}$/, say: 'Enter the branch name' },
  pull_request: { test: /^[1-9]\d{0,6}$/, say: 'Enter the pull request number' },
  commit: { test: /^[0-9a-f]{40}$/, say: 'Paste the full commit, 40 letters and digits' },
  run: { test: /^[1-9]\d{5,14}$/, say: 'Enter the number at the end of the run’s address' },
  build: { test: /^[\w-]{6,60}$/, say: 'Enter the build’s id' },
};
export const engLinkSchema = z
  .object({
    /** What it belongs to: exactly one. */
    bugId: uuid.nullable().default(null),
    releaseId: uuid.nullable().default(null),
    taskId: uuid.nullable().default(null),
    kind: z.enum(LINK_KINDS),
    ref: z.string().trim().max(130),
  })
  .superRefine((v, ctx) => {
    if ([v.bugId, v.releaseId, v.taskId].filter(Boolean).length !== 1)
      ctx.addIssue({ code: 'custom', path: ['bugId'], message: 'Choose one bug, task or release' });
    if (!LINK_SHAPES[v.kind].test.test(v.ref))
      ctx.addIssue({ code: 'custom', path: ['ref'], message: LINK_SHAPES[v.kind].say });
  });

// ───────────── Releases ─────────────

export const RELEASE_KINDS = ['major', 'minor', 'patch', 'hotfix'] as const;
export const RELEASE_STATUSES = [
  'draft',
  'candidate',
  'approved',
  'released',
  'rolled_back',
  'withdrawn',
] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];
export const SIGNOFFS = ['qa', 'tech', 'cto'] as const;
export type SignoffKind = (typeof SIGNOFFS)[number];
export const SIGNOFF_PERMISSION: Record<SignoffKind, Permission> = {
  qa: 'eng.qa.sign',
  tech: 'eng.tech.sign',
  cto: 'eng.release.approve',
};
export const releaseInputSchema = noSecrets(
  z.object({
    version: z
      .string()
      .trim()
      .regex(/^\d{1,3}\.\d{1,3}\.\d{1,3}$/, 'Like 1.2.0'),
    kind: z.enum(RELEASE_KINDS),
    apps: z.array(z.enum(ENG_APPS)).min(1, 'Choose what is released').max(3),
    /** Null while it is a draft: signatures belong to one exact commit. */
    commit: commitSchema.nullable(),
    features: maybe(5000),
    fixes: maybe(5000),
    knownIssues: maybe(5000),
    /** How to go back. */
    rollback: maybe(2000),
    reason: staffReasonSchema,
  }),
);
export const signSchema = noSecrets(
  z.object({
    kind: z.enum(SIGNOFFS),
    /** The commit on the signer's screen, so nobody signs something that changed meanwhile. */
    commit: commitSchema,
    /** And its text and bugs: goes up with every change. */
    revision: z.int().positive(),
    approve: z.boolean(),
    note: words(2000),
  }),
);
export const releaseFinishSchema = z.object({
  to: z.enum(['released', 'rolled_back', 'withdrawn']),
  reason: staffReasonSchema,
});

export interface Signature {
  kind: SignoffKind;
  commit: string;
  revision: number;
  approve: boolean;
  byId: string;
}
/** The signatures that count: for this commit, text and bugs, the newest of each kind. */
export function standing<T extends Signature>(
  all: readonly T[],
  release: { commit: string | null; revision: number },
) {
  const out: Partial<Record<SignoffKind, T>> = {};
  for (const s of all)
    if (s.commit === release.commit && s.revision === release.revision) out[s.kind] = s;
  return out;
}
/** Why this person can't sign now, or null. Every signature needs a different person. */
export function whyNotSign(
  a: Access & { userId: string },
  kind: SignoffKind,
  release: {
    status: ReleaseStatus;
    commit: string | null;
    revision: number;
    signatures: readonly Signature[];
  },
): string | null {
  if (!holds(a, SIGNOFF_PERMISSION[kind])) return "You don't have the permission for this.";
  if (release.status !== 'candidate' || !release.commit)
    return 'Only a release that is ready to check can be signed.';
  const now = standing(release.signatures, release);
  if (Object.values(now).some((s) => s.byId === a.userId && s.kind !== kind))
    return 'You already signed this release in another role. Someone else has to sign here.';
  if (kind === 'cto' && !(now.qa?.approve && now.tech?.approve))
    return 'QA and the Tech Lead sign first.';
  return null;
}

// ───────────── Deployments ─────────────

export const DEPLOY_STATUSES = ['running', 'succeeded', 'failed'] as const;
export type DeployStatus = (typeof DEPLOY_STATUSES)[number];
export const deploymentInputSchema = noSecrets(
  z.object({
    app: z.enum(ENG_APPS),
    environment: z.enum(['staging', 'production']),
    version: maybe(40),
    commit: commitSchema,
    branch: maybe(120),
    status: z.enum(['succeeded', 'failed']),
    /** Someone opened it afterwards and it worked. Null: nobody looked. */
    healthy: z.boolean().nullable(),
    releaseId: uuid.nullable(),
    url: link,
    note: words(1000),
  }),
);

// ───────────── Incidents ─────────────

export const INCIDENT_SEVERITIES = ['sev1', 'sev2', 'sev3', 'sev4'] as const;
export type IncidentSeverity = (typeof INCIDENT_SEVERITIES)[number];
export const INCIDENT_STATUSES = [
  'detected',
  'acknowledged',
  'investigating',
  'mitigating',
  'resolved',
  'postmortem',
] as const;
export type IncidentStatus = (typeof INCIDENT_STATUSES)[number];
export const INCIDENT_SERVICES = [
  'app',
  'api',
  'database',
  'payments',
  'sign_in',
  'deployment',
  'infrastructure',
] as const;
export const incidentInputSchema = noSecrets(
  z.object({
    title: words(160),
    severity: z.enum(INCIDENT_SEVERITIES),
    service: z.enum(INCIDENT_SERVICES),
    environment: z.enum(ENVIRONMENTS),
    impact: words(2000),
    startedAt: z.string().datetime({ offset: true }),
  }),
);
/** Forward, or back one step; it can only end with the cause and what was done. */
export const incidentChangeSchema = noSecrets(
  z
    .object({
      status: z.enum(INCIDENT_STATUSES),
      severity: z.enum(INCIDENT_SEVERITIES),
      ownerId: uuid.nullable(),
      deploymentId: uuid.nullable(),
      cause: maybe(4000),
      resolution: maybe(4000),
      postmortem: maybe(8000),
      note: words(2000),
    })
    .superRefine((v, ctx) => {
      const need = (path: 'cause' | 'resolution' | 'postmortem', message: string) =>
        v[path] ?? ctx.addIssue({ code: 'custom', path: [path], message });
      if (v.status === 'resolved' || v.status === 'postmortem')
        need('resolution', 'Write what fixed it');
      if (v.status === 'postmortem') {
        need('cause', 'Write what caused it');
        need('postmortem', 'Write what we learned');
      }
    }),
);

// ───────────── Servers, domains and services ─────────────

export const ASSET_KINDS = [
  'server',
  'database',
  'storage',
  'domain',
  'subdomain',
  'service',
  'repository',
] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];
export const ASSET_STATUSES = ['active', 'planned', 'off', 'unknown'] as const;
export type AssetStatus = (typeof ASSET_STATUSES)[number];
export const assetInputSchema = noSecrets(
  z.object({
    kind: z.enum(ASSET_KINDS),
    name: words(120),
    provider: maybe(80),
    purpose: maybe(300),
    environment: z.enum([...ENVIRONMENTS, 'shared']),
    status: z.enum(ASSET_STATUSES),
    /** The day a person last saw this at the provider. Null: nobody checked. */
    verifiedOn: day.nullable(),
    ownerId: uuid.nullable(),
    renewsOn: day.nullable(),
    autoRenew: z.boolean().nullable(),
    /** The provider's page or our document about it. */
    url: link,
    /** Where its key is kept, by name. Never the key. */
    secretRef: maybe(160),
    details: maybe(3000),
    reason: staffReasonSchema,
  }),
);

// ───────────── Costs ─────────────

export const COST_KINDS = ['actual', 'estimate'] as const;
export const COST_EVERY = ['monthly', 'yearly', 'usage', 'once'] as const;
export type CostEvery = (typeof COST_EVERY)[number];
export const COST_CATEGORIES = [
  'hosting',
  'database',
  'storage',
  'domains',
  'messages',
  'payments',
  'builds',
  'monitoring',
  'tools',
  'other',
] as const;
export type CostCategory = (typeof COST_CATEGORIES)[number];
export const CURRENCIES = ['INR', 'USD'] as const;
export type Currency = (typeof CURRENCIES)[number];
const month = z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Choose the month');
const minor = z.number().int('Use at most two decimals').min(0).max(100_000_000_00);
export const costInputSchema = noSecrets(
  z
    .object({
      kind: z.enum(COST_KINDS),
      category: z.enum(COST_CATEGORIES),
      label: words(120),
      assetId: uuid.nullable(),
      every: z.enum(COST_EVERY),
      /** Paise or cents. Zero is fine: a free plan. */
      amountMinor: minor,
      currency: z.enum(CURRENCIES),
      month,
      /** The bill number, or where an estimate comes from. */
      source: words(300),
      fileId: uuid.nullable(),
    })
    .refine((v) => v.kind === 'estimate' || v.source.length >= 3, { path: ['source'] }),
);
export const costsQuerySchema = z.object({ month: month.optional() });
export const costVoidSchema = z.object({ reason: staffReasonSchema });
export const budgetInputSchema = z.object({
  currency: z.enum(CURRENCIES),
  monthlyMinor: minor.nullable(),
  reason: staffReasonSchema,
});
/** What one entry means for one month. A yearly bill is spread; a single one is not a habit. */
export const perMonth = (c: { every: CostEvery; amountMinor: number }) =>
  c.every === 'yearly' ? Math.round(c.amountMinor / 12) : c.every === 'once' ? 0 : c.amountMinor;

// ───────────────────────────── Views ─────────────────────────────

export interface EngEventView {
  id: string;
  kind: 'created' | 'moved' | 'changed' | 'comment' | 'signed' | 'linked';
  from: string | null;
  to: string | null;
  text: string | null;
  by: string | null;
  at: string;
}
export interface EngLinkView {
  id: string;
  kind: LinkKind;
  ref: string;
  /** The page on GitHub; null for a build. */
  url: string | null;
  by: string | null;
  mayRemove: boolean;
}
export interface TaskLinksView {
  items: EngLinkView[];
  mayAdd: boolean;
}
export interface BugRow {
  id: string;
  code: string;
  title: string;
  severity: BugSeverity;
  status: BugStatus;
  environment: Environment;
  place: (typeof BUG_PLACES)[number];
  assignee: NamedRef | null;
  qa: NamedRef | null;
  createdAt: string;
  updatedAt: string;
}
export interface BugDetail extends BugRow {
  steps: string;
  expected: string;
  actual: string;
  device: string | null;
  reportedBy: string | null;
  verification: string | null;
  task: { id: string; code: string; title: string; assignee: string | null } | null;
  release: { id: string; version: string; status: ReleaseStatus } | null;
  files: FileRef[];
  links: EngLinkView[];
  /** The fix's commits seen on a server, newest first. */
  deployments: DeploymentView[];
  events: EngEventView[];
  moves: BugStatus[];
  mayManage: boolean;
  mayLink: boolean;
}
export interface BugsView {
  items: BugRow[];
  counts: { open: number; mine: number; qa: number; done: number };
  nextCursor: string | null;
}
export interface DeploymentView {
  id: string;
  app: EngApp;
  environment: Environment;
  version: string | null;
  commit: string;
  commitUrl: string;
  branch: string | null;
  status: DeployStatus;
  healthy: boolean | null;
  /** `server`: it said so itself when it started. `person`: entered by hand. */
  source: 'server' | 'person';
  by: string | null;
  release: { id: string; version: string } | null;
  url: string | null;
  note: string | null;
  at: string;
}
export interface DeploymentsView {
  /** This API, right now. Null on a laptop or an image without its commit. */
  running: { commit: string; environment: Environment; since: string } | null;
  items: DeploymentView[];
}
export interface ReleaseRow {
  id: string;
  version: string;
  kind: (typeof RELEASE_KINDS)[number];
  apps: EngApp[];
  status: ReleaseStatus;
  commit: string | null;
  commitUrl: string | null;
  signed: Partial<Record<SignoffKind, boolean>>;
  bugs: number;
  createdAt: string;
  releasedAt: string | null;
}
export interface ReleaseDetail extends ReleaseRow {
  /** Goes up with every change; a signature is for one of them. */
  revision: number;
  features: string | null;
  fixes: string | null;
  knownIssues: string | null;
  rollback: string | null;
  createdBy: string | null;
  signatures: {
    id: string;
    kind: SignoffKind;
    commit: string;
    approve: boolean;
    by: string | null;
    note: string;
    at: string;
    /** For the commit and the text that are in the release now. */
    counts: boolean;
  }[];
  /** Why the signed-in person can't sign; null when they can. */
  whyNot: Record<SignoffKind, string | null>;
  bugsFixed: (BugRow & {
    task: { code: string; title: string; assignee: string | null } | null;
    links: EngLinkView[];
  })[];
  /** Tasks that share a branch, pull request or commit with this release. */
  tasks: { id: string; code: string; title: string; assignee: string | null }[];
  links: EngLinkView[];
  deployments: DeploymentView[];
  events: EngEventView[];
  mayManage: boolean;
}
export interface IncidentRow {
  id: string;
  code: string;
  title: string;
  severity: IncidentSeverity;
  status: IncidentStatus;
  service: (typeof INCIDENT_SERVICES)[number];
  environment: Environment;
  owner: NamedRef | null;
  startedAt: string;
  resolvedAt: string | null;
}
export interface IncidentDetail extends IncidentRow {
  impact: string;
  cause: string | null;
  resolution: string | null;
  postmortem: string | null;
  deployment: DeploymentView | null;
  events: EngEventView[];
  mayManage: boolean;
}
export interface AssetView {
  id: string;
  kind: AssetKind;
  name: string;
  provider: string | null;
  purpose: string | null;
  environment: Environment | 'shared';
  status: AssetStatus;
  verifiedOn: string | null;
  owner: NamedRef | null;
  renewsOn: string | null;
  autoRenew: boolean | null;
  url: string | null;
  secretRef: string | null;
  details: string | null;
  /** Our own look at a web address: null when it can't be or wasn't looked at. */
  check: { at: string; ok: boolean; note: string; certificateUntil: string | null } | null;
  mayCheck: boolean;
}
export interface CostView {
  id: string;
  kind: (typeof COST_KINDS)[number];
  category: CostCategory;
  label: string;
  asset: NamedRef | null;
  every: CostEvery;
  amountMinor: number;
  currency: Currency;
  month: string;
  source: string;
  file: FileRef | null;
  by: string | null;
  at: string;
  voided: { by: string | null; reason: string; at: string } | null;
}
export interface CostsView {
  month: string;
  /** Per currency; nothing is converted, so no exchange rate is made up. */
  totals: {
    currency: Currency;
    /** Bills entered for this month. */
    actualMinor: number;
    /** What we expect a month to cost, from the newest estimates. */
    estimateMinor: number;
    budgetMinor: number | null;
  }[];
  byCategory: { category: CostCategory; currency: Currency; actualMinor: number }[];
  /** Bills in each of the last 12 months. */
  history: { month: string; currency: Currency; actualMinor: number }[];
  items: CostView[];
  /** Active servers and services without any cost entry. */
  withoutCost: NamedRef[];
  renewals: { id: string; name: string; renewsOn: string; autoRenew: boolean | null }[];
}

export type CheckState = 'success' | 'failure' | 'pending' | 'none';
/** What GitHub says. Never filled in by us: when it can't be read, `problem` says why. */
export interface CodeView {
  connected: boolean;
  /** A read-only key is set up, so more can be asked. Its value never leaves the server. */
  withKey: boolean;
  problem: string | null;
  /** When GitHub was asked. An older answer is kept while it can't be reached. */
  fetchedAt: string | null;
  repository: {
    name: string;
    url: string;
    visibility: string;
    defaultBranch: string;
    pushedAt: string | null;
  } | null;
  branches: { name: string; commit: string; protected: boolean }[];
  pulls: {
    number: number;
    title: string;
    url: string;
    state: 'open' | 'merged' | 'closed';
    draft: boolean;
    author: string | null;
    from: string;
    into: string;
    reviewersAsked: number;
    updatedAt: string;
  }[];
  runs: {
    id: number;
    name: string;
    url: string;
    branch: string | null;
    commit: string;
    event: string;
    state: CheckState;
    startedAt: string;
    minutes: number | null;
  }[];
  commits: { sha: string; message: string; author: string | null; url: string; at: string }[];
  releases: { name: string; url: string; at: string | null }[];
}
export interface EngOverview {
  code: {
    problem: string | null;
    fetchedAt: string | null;
    branches: number | null;
    openPulls: number | null;
    failedChecks: number | null;
    mainProtected: boolean | null;
    recent: CodeView['commits'];
    pulls: CodeView['pulls'];
    runs: CodeView['runs'];
  };
  bugs: { open: number; critical: number; waitingForQa: number; mine: number };
  staging: DeploymentView | null;
  production: DeploymentView | null;
  release: ReleaseRow | null;
  incidents: IncidentRow[];
  checks: { ok: number; bad: { id: string; name: string; note: string }[]; never: number };
  /** Null for people who may not see costs. */
  costs: CostsView['totals'] | null;
  renewals: CostsView['renewals'];
  workload: { person: NamedRef; bugs: number; tasks: number }[];
}
export interface EngTeamView {
  people: {
    card: EmployeeCard;
    permissions: Permission[];
    bugs: number;
    checking: number;
    tasks: number;
  }[];
}
/** What this server has set up: only yes or no, never a value. */
export interface EngSetupView {
  environment: Environment;
  commit: string | null;
  groups: { name: string; about: string; items: { key: string; set: boolean; note: string }[] }[];
}
