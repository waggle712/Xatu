import { z } from 'zod';
import { type AdminRoute, staffMay, staffReasonSchema } from './admin.ts';
import type { StaffRole } from './refunds.ts';

// ───────────────────────────── People (the company's own team) ─────────────────────────────
//
// Separate from the marketplace roles (support, ops, finance, admin): an employee signs in to
// the same console, but sees no customer, order or maker unless they also have such a role.

/**
 * What a super admin can give an employee, one by one. `scoped` ones may be limited to one
 * department. `inUse: false` is recorded and audited, but no page asks for it yet.
 */
export const PERMISSIONS = {
  'people.records.view': {
    label: 'See employee records',
    about: 'Contact details, joining date and employment type',
    scoped: true,
    inUse: true,
  },
  'people.records.manage': {
    label: 'Add and change employees',
    about: 'Create records, change details and employment status',
    scoped: false,
    inUse: true,
  },
  'people.org.manage': {
    label: 'Set up the organisation',
    about: 'Departments, designations, levels and who reports to whom',
    scoped: false,
    inUse: true,
  },
  'people.policies.manage': {
    label: 'Set people policies',
    about: 'Points for each difficulty, achievements, leave types, holidays, hours, surveys',
    scoped: false,
    inUse: true,
  },
  'people.time.manage': {
    label: 'Decide on leave and attendance',
    about: 'Leave requests, attendance and corrections',
    scoped: true,
    inUse: true,
  },
  'people.announce': {
    label: 'Publish announcements',
    about: 'To the company or one department',
    scoped: true,
    inUse: true,
  },
  'people.cases.manage': {
    label: 'Answer feedback and HR requests',
    about: 'Includes confidential ones',
    scoped: false,
    inUse: true,
  },
  'people.hiring.manage': {
    label: 'Handle joining and leaving',
    about: 'Openings, candidates, onboarding, resignations and offboarding',
    scoped: false,
    inUse: true,
  },
  'people.reviews.manage': {
    label: 'Run performance reviews',
    about: 'Start and close review rounds, and read every review',
    scoped: false,
    inUse: true,
  },
  'people.reports.view': {
    label: 'See and download reports',
    about: 'Team numbers, tasks, points, leave and attendance',
    scoped: true,
    inUse: true,
  },
  'tasks.manage': {
    label: 'Give and review tasks',
    about: 'Create, change, review and approve tasks',
    scoped: true,
    inUse: true,
  },
  'points.manage': {
    label: 'Correct points',
    about: 'Add, take back or reverse points, and give achievements',
    scoped: false,
    inUse: true,
  },
  'finance.settlements.view': {
    label: 'See settlements',
    about: 'What each maker earned and what was paid',
    scoped: false,
    inUse: true,
  },
  'finance.reconciliation.view': {
    label: 'See reconciliation',
    about: 'Payments compared with Razorpay',
    scoped: false,
    inUse: true,
  },
  'finance.reports.view': {
    label: 'See financial reports',
    about: 'Company money reports',
    scoped: false,
    inUse: false,
  },
  'finance.expenses.manage': {
    label: 'Manage expenses',
    about: 'Record and change company expenses',
    scoped: false,
    inUse: false,
  },
  'finance.transactions.review': {
    label: 'Review transactions',
    about: 'Check money going in and out',
    scoped: false,
    inUse: false,
  },
  'finance.invoices.manage': {
    label: 'Manage invoices',
    about: 'Create and track invoices',
    scoped: false,
    inUse: false,
  },
  'finance.actions.approve': {
    label: 'Approve financial actions',
    about: 'Say yes or no to money requests',
    scoped: false,
    inUse: false,
  },
  'eng.view': {
    label: 'See engineering',
    about: 'Code, releases, bugs, servers and incidents. Included in the others, except costs',
    scoped: false,
    inUse: true,
  },
  'eng.bugs.manage': {
    label: 'Sort and give out bugs',
    about: 'Severity, who fixes it, who checks it',
    scoped: false,
    inUse: true,
  },
  'eng.releases.manage': {
    label: 'Prepare releases',
    about: 'Write release records and record deployments',
    scoped: false,
    inUse: true,
  },
  'eng.qa.sign': {
    label: 'Sign a release as QA',
    about: 'Also says whether a bug is really fixed',
    scoped: false,
    inUse: true,
  },
  'eng.tech.sign': {
    label: 'Sign a release as Tech Lead',
    about: 'Says the code was reviewed',
    scoped: false,
    inUse: true,
  },
  'eng.release.approve': {
    label: 'Approve production releases',
    about: 'The last signature. For the technical head only',
    scoped: false,
    inUse: true,
  },
  'eng.incidents.manage': {
    label: 'Lead incidents',
    about: 'Open them, change their state, write what was learned',
    scoped: false,
    inUse: true,
  },
  'eng.inventory.manage': {
    label: 'Keep the infrastructure list',
    about: 'Servers, domains and services, and what this server has set up',
    scoped: false,
    inUse: true,
  },
  'eng.costs.view': {
    label: 'See engineering costs',
    about: 'Bills, estimates and the budget',
    scoped: false,
    inUse: true,
  },
  'eng.costs.manage': {
    label: 'Record engineering costs',
    about: 'Enter bills, attach invoices, set the budget',
    scoped: false,
    inUse: true,
  },
} as const satisfies Record<
  string,
  { label: string; about: string; scoped: boolean; inUse: boolean }
>;
export type Permission = keyof typeof PERMISSIONS;
export const PERMISSION_KEYS = Object.keys(PERMISSIONS) as Permission[];
export const permissionSchema = z.enum(PERMISSION_KEYS as [Permission, ...Permission[]]);

/** One permission; `departmentId` null means the whole company. */
export interface Grant {
  permission: Permission;
  departmentId: string | null;
}

/** What heading a department gives, for the people and tasks of that department. */
export const HEAD_PERMISSIONS = [
  'people.records.view',
  'people.time.manage',
  'people.announce',
  'people.reports.view',
  'tasks.manage',
] as const satisfies readonly Permission[];

/** Marketplace pages (read only) that a permission opens for someone without the staff role. */
export const PERMISSION_OPENS: Partial<Record<AdminRoute, Permission>> = {
  'GET /admin/settlements': 'finance.settlements.view',
  'GET /admin/settlements/:id': 'finance.settlements.view',
  'GET /admin/reconciliation': 'finance.reconciliation.view',
  'GET /admin/reconciliation/summary': 'finance.reconciliation.view',
  'GET /admin/reconciliation/items': 'finance.reconciliation.view',
};

/**
 * Who may call each people route:
 * - `team`: anyone in the team who can sign in (the service limits it to what is theirs)
 * - a permission: its holders
 * - `lead or <permission>`: also someone other people report to, for those people
 * - `super_admin`
 * The API's route test fails when a route is missing here.
 */
type Rule = 'team' | 'super_admin' | Permission | `lead or ${Permission}`;
export const PEOPLE_ROUTES = {
  'GET /admin/people/overview': 'people.records.view',
  'GET /admin/people/employees': 'team',
  'GET /admin/people/employees/:id': 'team',
  'GET /admin/people/org': 'team',
  'POST /admin/people/employees': 'people.records.manage',
  'POST /admin/people/employees/:id': 'people.records.manage',
  'POST /admin/people/employees/:id/status': 'people.records.manage',
  'POST /admin/people/employees/:id/manager': 'people.org.manage',
  'POST /admin/people/employees/:id/access': 'super_admin',
  'POST /admin/people/employees/:id/permissions': 'super_admin',
  'POST /admin/people/departments': 'people.org.manage',
  'POST /admin/people/departments/:id': 'people.org.manage',
  'POST /admin/people/designations': 'people.org.manage',
  'POST /admin/people/designations/:id': 'people.org.manage',
  'POST /admin/people/levels/:level': 'people.org.manage',

  'GET /admin/people/home': 'team',
  'POST /admin/people/me/photo': 'team',
  'POST /admin/people/me/birthday': 'team',
  'POST /admin/people/files': 'team',
  'GET /admin/people/files/:id': 'team',
  'GET /admin/people/stream': 'team',
  'GET /admin/people/notices': 'team',
  'POST /admin/people/notices/read': 'team',
  'POST /admin/people/notices/prefs': 'team',
  'GET /admin/people/settings': 'team',
  'POST /admin/people/settings': 'people.policies.manage',

  'GET /admin/people/tasks': 'team',
  'GET /admin/people/tasks/:id': 'team',
  'POST /admin/people/tasks': 'lead or tasks.manage',
  'POST /admin/people/tasks/:id': 'lead or tasks.manage',
  'POST /admin/people/tasks/:id/move': 'team',
  'POST /admin/people/tasks/:id/progress': 'team',
  'POST /admin/people/tasks/:id/comments': 'team',
  'GET /admin/people/repeats': 'lead or tasks.manage',
  'POST /admin/people/repeats': 'lead or tasks.manage',
  'POST /admin/people/repeats/:id/stop': 'lead or tasks.manage',
  'GET /admin/people/departments/:id': 'team',

  'GET /admin/people/points': 'team',
  'POST /admin/people/points/adjust': 'points.manage',
  'POST /admin/people/points/:id/reverse': 'points.manage',
  'GET /admin/people/leaderboard': 'team',
  'GET /admin/people/achievements': 'team',
  'POST /admin/people/achievements': 'people.policies.manage',
  'POST /admin/people/achievements/:id': 'people.policies.manage',
  'POST /admin/people/achievements/:id/give': 'points.manage',

  'GET /admin/people/attendance': 'team',
  'POST /admin/people/attendance/check': 'team',
  'GET /admin/people/attendance/today': 'lead or people.time.manage',
  'GET /admin/people/attendance/fixes': 'team',
  'POST /admin/people/attendance/fixes': 'team',
  'POST /admin/people/attendance/fixes/:id': 'lead or people.time.manage',
  'GET /admin/people/leave': 'team',
  'POST /admin/people/leave': 'team',
  'GET /admin/people/leave/team': 'lead or people.time.manage',
  'POST /admin/people/leave/:id/cancel': 'team',
  'POST /admin/people/leave/:id/decide': 'lead or people.time.manage',
  'POST /admin/people/leave-types': 'people.policies.manage',
  'POST /admin/people/leave-types/:id': 'people.policies.manage',
  'POST /admin/people/holidays': 'people.policies.manage',
  'POST /admin/people/holidays/:id/remove': 'people.policies.manage',

  'GET /admin/people/announcements': 'team',
  'POST /admin/people/announcements': 'people.announce',
  'POST /admin/people/announcements/:id/seen': 'team',
  'POST /admin/people/announcements/:id/archive': 'people.announce',
  'GET /admin/people/cases': 'team',
  'GET /admin/people/cases/:id': 'team',
  'POST /admin/people/cases': 'team',
  'POST /admin/people/cases/:id/reply': 'team',
  'POST /admin/people/cases/:id/status': 'people.cases.manage',
  'GET /admin/people/welfare': 'team',
  'POST /admin/people/recognitions': 'team',
  'POST /admin/people/recognitions/:id/hide': 'people.cases.manage',
  'POST /admin/people/surveys': 'people.policies.manage',
  'POST /admin/people/surveys/:id/answer': 'team',
  'GET /admin/people/surveys/:id/results': 'people.policies.manage',
  'POST /admin/people/surveys/:id/close': 'people.policies.manage',

  'GET /admin/people/hiring': 'people.hiring.manage',
  'POST /admin/people/openings': 'people.hiring.manage',
  'POST /admin/people/openings/:id': 'people.hiring.manage',
  'POST /admin/people/candidates': 'people.hiring.manage',
  'POST /admin/people/candidates/:id': 'people.hiring.manage',
  'POST /admin/people/candidates/:id/erase': 'people.hiring.manage',
  'POST /admin/people/checklists': 'people.hiring.manage',
  'POST /admin/people/checklists/:id/steps/:stepId': 'people.hiring.manage',
  'POST /admin/people/checklists/:id/finish': 'people.hiring.manage',
  'GET /admin/people/resignations': 'team',
  'POST /admin/people/resignations': 'team',
  'POST /admin/people/resignations/:id/withdraw': 'team',
  'POST /admin/people/resignations/:id/decide': 'people.hiring.manage',

  'GET /admin/people/reviews': 'team',
  'POST /admin/people/review-rounds': 'people.reviews.manage',
  'POST /admin/people/review-rounds/:id/close': 'people.reviews.manage',
  'POST /admin/people/reviews/:id/self': 'team',
  'POST /admin/people/reviews/:id/manager': 'team',
  'POST /admin/people/reviews/:id/acknowledge': 'team',
  'GET /admin/people/leadership': 'team',
  'POST /admin/people/milestones': 'people.org.manage',
  'POST /admin/people/milestones/:id': 'people.org.manage',
  'GET /admin/people/reports/:kind': 'people.reports.view',
  'GET /admin/people/reports/:kind/csv': 'people.reports.view',

  'GET /admin/people/eng/overview': 'eng.view',
  'GET /admin/people/eng/code': 'eng.view',
  'GET /admin/people/eng/bugs': 'eng.view',
  'GET /admin/people/eng/bugs/:id': 'eng.view',
  'POST /admin/people/eng/bugs': 'eng.view',
  'POST /admin/people/eng/bugs/:id': 'eng.bugs.manage',
  'POST /admin/people/eng/bugs/:id/move': 'eng.view',
  'POST /admin/people/eng/bugs/:id/comments': 'eng.view',
  'GET /admin/people/eng/releases': 'eng.view',
  'GET /admin/people/eng/releases/:id': 'eng.view',
  'POST /admin/people/eng/releases': 'eng.releases.manage',
  'POST /admin/people/eng/releases/:id': 'eng.releases.manage',
  'POST /admin/people/eng/releases/:id/sign': 'eng.view',
  'POST /admin/people/eng/releases/:id/finish': 'eng.releases.manage',
  'GET /admin/people/eng/tasks/:id/links': 'eng.view',
  'POST /admin/people/eng/links': 'eng.view',
  'POST /admin/people/eng/links/:id/remove': 'eng.view',
  'GET /admin/people/eng/deployments': 'eng.view',
  'POST /admin/people/eng/deployments': 'eng.releases.manage',
  'GET /admin/people/eng/incidents': 'eng.view',
  'GET /admin/people/eng/incidents/:id': 'eng.view',
  'POST /admin/people/eng/incidents': 'eng.view',
  'POST /admin/people/eng/incidents/:id': 'eng.incidents.manage',
  'GET /admin/people/eng/assets': 'eng.view',
  'POST /admin/people/eng/assets': 'eng.inventory.manage',
  'POST /admin/people/eng/assets/:id': 'eng.inventory.manage',
  'POST /admin/people/eng/assets/:id/check': 'eng.inventory.manage',
  'POST /admin/people/eng/assets/:id/remove': 'eng.inventory.manage',
  'GET /admin/people/eng/setup': 'eng.inventory.manage',
  'GET /admin/people/eng/costs': 'eng.costs.view',
  'POST /admin/people/eng/costs': 'eng.costs.manage',
  'POST /admin/people/eng/costs/:id/void': 'eng.costs.manage',
  'POST /admin/people/eng/budget': 'eng.costs.manage',
  'GET /admin/people/eng/team': 'eng.view',
  'GET /admin/people/eng/log': 'eng.view',
} as const satisfies Record<string, Rule>;
export type PeopleRoute = keyof typeof PEOPLE_ROUTES;

/** The signed-in person, as both the API and the console's menus see them. */
export interface Access {
  /** The marketplace role; null for an employee without one. */
  role: StaffRole | null;
  employeeId: string | null;
  /** Other employees report to them. */
  leads: boolean;
  grants: Grant[];
}

/** Reading comes with doing: who may record costs sees them, and so on. */
const INCLUDED: Partial<Record<Permission, (have: Permission) => boolean>> = {
  'eng.view': (have) => have.startsWith('eng.') && !have.startsWith('eng.costs'),
  'eng.costs.view': (have) => have === 'eng.costs.manage',
};
/** Does this person hold it anywhere (whole company or at least one department)? */
export const holds = (a: Access, p: Permission) =>
  a.role === 'super_admin' ||
  a.grants.some((g) => g.permission === p || !!INCLUDED[p]?.(g.permission));

export function mayPeople(a: Access, route: PeopleRoute): boolean {
  const need = PEOPLE_ROUTES[route];
  if (a.role === 'super_admin') return true;
  if (need === 'super_admin') return false;
  if (need === 'team') return a.employeeId !== null;
  if (need.startsWith('lead or '))
    return a.leads || holds(a, need.slice('lead or '.length) as Permission);
  return holds(a, need as Permission);
}

export function mayAdmin(a: Access, route: AdminRoute): boolean {
  if (a.role && staffMay(a.role, route)) return true;
  const p = PERMISSION_OPENS[route];
  return !!p && holds(a, p);
}

// ───────────────────────────── Records ─────────────────────────────

export const EMPLOYMENT_TYPES = [
  'full_time',
  'part_time',
  'intern',
  'contract',
  'freelancer',
] as const;
export const EMPLOYEE_STATUSES = [
  'active',
  'probation',
  'on_leave',
  'notice_period',
  'resigned',
  'terminated',
  'inactive',
] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
/** Nobody in these states can sign in; their record stays. */
export const LEFT_STATUSES = ['resigned', 'terminated', 'inactive'] as const;
export const hasLeft = (s: EmployeeStatus) => (LEFT_STATUSES as readonly string[]).includes(s);
export const FOUNDER_STATUSES = ['founder', 'co_founder'] as const;

const uuid = z.string().uuid();
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => !Number.isNaN(Date.parse(d)), 'Enter a real date');

export const employeeInputSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter the name').max(120),
    email: z.string().trim().email('Enter a correct email').max(200).nullable(),
    phone: z
      .string()
      .regex(/^\+91[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number')
      .nullable(),
    founderStatus: z.enum(FOUNDER_STATUSES).nullable(),
    designationId: uuid.nullable(),
    extraDesignationIds: z.array(uuid).max(10),
    departmentId: uuid.nullable(),
    extraDepartmentIds: z.array(uuid).max(10),
    responsibilities: text(2000),
    joiningDate: date.nullable(),
    employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
    workLocation: text(120),
    reason: staffReasonSchema,
  })
  .superRefine((v, ctx) => {
    const twice = (main: string | null, extra: string[], path: string) => {
      if (new Set(extra).size !== extra.length || (main && extra.includes(main)))
        ctx.addIssue({ code: 'custom', path: [path], message: 'The same one is chosen twice' });
    };
    twice(v.designationId, v.extraDesignationIds, 'extraDesignationIds');
    twice(v.departmentId, v.extraDepartmentIds, 'extraDepartmentIds');
  });
export type EmployeeInput = z.output<typeof employeeInputSchema>;

export const employeeStatusInputSchema = z.object({
  status: z.enum(EMPLOYEE_STATUSES),
  reason: staffReasonSchema,
});
export const employeeManagerInputSchema = z.object({
  managerId: uuid.nullable(),
  reason: staffReasonSchema,
});
export const employeeAccessInputSchema = z
  .object({
    enabled: z.boolean(),
    /** The number on the super admin's screen, so a number changed meanwhile is not let in. */
    phone: z.string().nullable().default(null),
    reason: staffReasonSchema,
  })
  .refine((v) => !v.enabled || v.phone, { path: ['phone'], message: 'Add their number first' });
export const employeePermissionsInputSchema = z.object({
  grants: z
    .array(z.object({ permission: permissionSchema, departmentId: uuid.nullable() }))
    .max(100)
    .refine((g) => g.every((x) => !x.departmentId || PERMISSIONS[x.permission].scoped), {
      message: 'This permission is for the whole company only',
    }),
  reason: staffReasonSchema,
});
export const departmentInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter the name').max(80),
  about: text(300),
  headId: uuid.nullable(),
  active: z.boolean(),
  /** Its own steps for work in progress, in order. */
  stages: z.array(z.string().trim().min(2).max(40)).max(8).default([]),
  /** Its tasks go only to people who belong to it (Finance, for example). */
  membersOnly: z.boolean().default(false),
  reason: staffReasonSchema,
});
export const designationInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter the name').max(80),
  level: z.number().int().min(1).max(20),
  active: z.boolean(),
  reason: staffReasonSchema,
});
export const levelInputSchema = z.object({
  name: z.string().trim().min(2, 'Enter the name').max(80),
  reason: staffReasonSchema,
});
export const employeeSearchSchema = z.object({
  q: z.string().trim().max(80).optional(),
  departmentId: uuid.optional(),
  /** Everyone still here, or those who left (records permission only). */
  show: z.enum(['current', 'left']).default('current'),
  cursor: uuid.optional(),
});

// ───────────────────────────── Views ─────────────────────────────

export interface NamedRef {
  id: string;
  name: string;
}
/** What every colleague may see. */
export interface EmployeeCard {
  id: string;
  code: string;
  name: string;
  founderStatus: (typeof FOUNDER_STATUSES)[number] | null;
  designation: (NamedRef & { level: number }) | null;
  extraDesignations: NamedRef[];
  department: NamedRef | null;
  extraDepartments: NamedRef[];
  responsibilities: string | null;
  managerId: string | null;
  managerName: string | null;
  workLocation: string | null;
  photoUrl: string | null;
}
/** Only for the person, their department head, and holders of the records permission. */
export interface EmployeePrivate {
  email: string | null;
  phone: string | null;
  joiningDate: string | null;
  employmentType: (typeof EMPLOYMENT_TYPES)[number] | null;
  status: EmployeeStatus;
  createdAt: string;
}
export interface EmployeeRow extends EmployeeCard {
  private: EmployeePrivate | null;
}
export interface EmployeeDetail extends EmployeeRow {
  isMe: boolean;
  reports: { id: string; code: string; name: string; designation: string | null }[];
  heads: NamedRef[];
  /** For the person and super admins. */
  access: {
    signIn: 'on' | 'off' | 'never';
    marketplaceRole: StaffRole | null;
    grants: (Grant & { departmentName: string | null })[];
  } | null;
  /** Changes to this record, for the records permission. */
  history:
    { id: string; action: string; by: string | null; reason: string | null; at: string }[] | null;
}
export interface OrgView {
  levels: { level: number; name: string }[];
  departments: (NamedRef & {
    about: string | null;
    active: boolean;
    stages: string[];
    membersOnly: boolean;
    headId: string | null;
    headName: string | null;
    people: number;
  })[];
  designations: (NamedRef & { level: number; active: boolean; people: number })[];
  people: EmployeeCard[];
}
export interface PeopleOverview {
  headcount: number;
  joinedLast30Days: number;
  left: number;
  withSignIn: number;
  byDepartment: (NamedRef & { people: number })[];
  byStatus: { status: EmployeeStatus; people: number }[];
  byType: { type: (typeof EMPLOYMENT_TYPES)[number] | null; people: number }[];
  /** What is still missing in the records, so it can be filled in. */
  missing: { phone: number; joiningDate: number; manager: number; designation: number };
}
