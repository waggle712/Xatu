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

/** Marketplace pages (read only) that a permission opens for someone without the staff role. */
export const PERMISSION_OPENS: Partial<Record<AdminRoute, Permission>> = {
  'GET /admin/settlements': 'finance.settlements.view',
  'GET /admin/settlements/:id': 'finance.settlements.view',
  'GET /admin/reconciliation': 'finance.reconciliation.view',
  'GET /admin/reconciliation/summary': 'finance.reconciliation.view',
  'GET /admin/reconciliation/items': 'finance.reconciliation.view',
};

/**
 * Who may call each people route: any signed-in member of the team, the holders of a permission,
 * or only a super admin. The API's route test fails when one is missing here.
 */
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
} as const satisfies Record<string, Permission | 'team' | 'super_admin'>;
export type PeopleRoute = keyof typeof PEOPLE_ROUTES;

/** The signed-in person, as both the API and the console's menus see them. */
export interface Access {
  /** The marketplace role; null for an employee without one. */
  role: StaffRole | null;
  employeeId: string | null;
  grants: Grant[];
}

/** Does this person hold it anywhere (whole company or at least one department)? */
export const holds = (a: Access, p: Permission) =>
  a.role === 'super_admin' || a.grants.some((g) => g.permission === p);

export function mayPeople(a: Access, route: PeopleRoute): boolean {
  const need = PEOPLE_ROUTES[route];
  if (a.role === 'super_admin') return true;
  if (need === 'super_admin') return false;
  if (need === 'team') return a.employeeId !== null;
  return holds(a, need);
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
export const employeeAccessInputSchema = z.object({
  enabled: z.boolean(),
  reason: staffReasonSchema,
});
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
