import { z } from 'zod';
import { staffReasonSchema } from './admin.ts';
import { EMPLOYMENT_TYPES, type EmployeeCard, type NamedRef } from './people.ts';

// The daily work of the team: tasks, points, time, leave, HR and reviews. Who may do what is in
// people.ts (PEOPLE_ROUTES); this file is the shapes both the API and the console use.

const uuid = z.string().uuid();
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a day')
  .refine((d) => !Number.isNaN(Date.parse(d)), 'Enter a real date');
const words = (min: number, max: number, message = 'Write a little more') =>
  z.string().trim().min(min, message).max(max);
const maybe = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);

/** Today in India, as 2026-12-24. */
export const todayIst = (now = new Date()) =>
  new Date(now.getTime() + 5.5 * 3_600_000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) =>
  new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

// ───────────────────────────── Tasks ─────────────────────────────

export const TASK_STATUSES = [
  'draft',
  'assigned',
  'accepted',
  'in_progress',
  'blocked',
  'submitted',
  'under_review',
  'revision_requested',
  'approved',
  'completed',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];
export const TASK_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
export const TASK_DIFFICULTIES = [
  'basic',
  'normal',
  'intermediate',
  'advanced',
  'critical',
] as const;
export type TaskDifficulty = (typeof TASK_DIFFICULTIES)[number];
export const REPEAT_EVERY = ['daily', 'weekly', 'monthly'] as const;

/** Whose move it is: the person doing the task, or the one who gives and reviews it. */
export type TaskActor = 'assignee' | 'manager';
/**
 * Every allowed change of status. Approving is never the assignee's move, so nobody can approve
 * their own work; approving is also the only thing that gives points.
 */
export const TASK_MOVES: Record<TaskStatus, Partial<Record<TaskStatus, TaskActor>>> = {
  draft: { assigned: 'manager', cancelled: 'manager' },
  assigned: { accepted: 'assignee', in_progress: 'assignee', cancelled: 'manager' },
  accepted: { in_progress: 'assignee', blocked: 'assignee', cancelled: 'manager' },
  in_progress: { submitted: 'assignee', blocked: 'assignee', cancelled: 'manager' },
  blocked: { in_progress: 'assignee', cancelled: 'manager' },
  submitted: {
    in_progress: 'assignee',
    under_review: 'manager',
    approved: 'manager',
    revision_requested: 'manager',
    cancelled: 'manager',
  },
  under_review: { approved: 'manager', revision_requested: 'manager', cancelled: 'manager' },
  revision_requested: { in_progress: 'assignee', submitted: 'assignee', cancelled: 'manager' },
  approved: { completed: 'manager' },
  completed: {},
  cancelled: {},
};
/** These moves need a few words: what is in the way, what to change, why it stops. */
export const MOVE_NEEDS_NOTE: readonly TaskStatus[] = [
  'blocked',
  'revision_requested',
  'cancelled',
];
/** Work that is still with the assignee, so it can become overdue. */
export const OPEN_TASKS = [
  'assigned',
  'accepted',
  'in_progress',
  'blocked',
  'revision_requested',
] as const satisfies readonly TaskStatus[];
export const TASK_TABS = {
  all: null,
  todo: ['assigned', 'accepted'],
  doing: ['in_progress', 'blocked', 'revision_requested'],
  review: ['submitted', 'under_review'],
  done: ['approved', 'completed'],
  overdue: OPEN_TASKS,
} as const satisfies Record<string, readonly TaskStatus[] | null>;
export type TaskTab = keyof typeof TASK_TABS;

const taskFields = {
  title: words(3, 160, 'Enter a title'),
  about: maybe(5000),
  acceptance: maybe(3000),
  departmentId: uuid,
  assigneeId: uuid.nullable(),
  priority: z.enum(TASK_PRIORITIES),
  difficulty: z.enum(TASK_DIFFICULTIES),
  estimateHours: z.number().min(0.5).max(999).nullable(),
  /** Null uses the points of the difficulty. */
  points: z.number().int().min(0).max(500).nullable(),
};
export const taskInputSchema = z
  .object({
    ...taskFields,
    startOn: day.nullable(),
    dueOn: day.nullable(),
    dependsOnIds: z.array(uuid).max(20).default([]),
    fileIds: z.array(uuid).max(10).default([]),
    draft: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if (v.startOn && v.dueOn && v.dueOn < v.startOn)
      ctx.addIssue({
        code: 'custom',
        path: ['dueOn'],
        message: 'The deadline is before the start',
      });
    if (!v.draft && !v.assigneeId)
      ctx.addIssue({ code: 'custom', path: ['assigneeId'], message: 'Choose who does it' });
  });
export type TaskInput = z.output<typeof taskInputSchema>;
export const taskMoveSchema = z.object({
  to: z.enum(TASK_STATUSES),
  note: maybe(2000),
});
export const taskProgressSchema = z.object({
  progress: z.number().int().min(0).max(100),
  stage: maybe(40),
});
export const taskCommentSchema = z.object({
  text: words(1, 2000, 'Write a comment'),
  fileIds: z.array(uuid).max(5).default([]),
});
export const taskSearchSchema = z.object({
  view: z.enum(['mine', 'managed']).default('mine'),
  tab: z.enum(Object.keys(TASK_TABS) as [TaskTab, ...TaskTab[]]).default('all'),
  q: z.string().trim().max(80).optional(),
  departmentId: uuid.optional(),
  assigneeId: uuid.optional(),
  cursor: uuid.optional(),
});
export const repeatInputSchema = z.object({
  ...taskFields,
  assigneeId: uuid,
  every: z.enum(REPEAT_EVERY),
  firstOn: day,
  dueInDays: z.number().int().min(0).max(60),
});

export interface FileRef {
  id: string;
  name: string;
  bytes: number;
}
export interface TaskRow {
  id: string;
  code: string;
  title: string;
  status: TaskStatus;
  priority: (typeof TASK_PRIORITIES)[number];
  difficulty: TaskDifficulty;
  points: number;
  progress: number;
  stage: string | null;
  startOn: string | null;
  dueOn: string | null;
  overdue: boolean;
  department: NamedRef;
  assignee: NamedRef | null;
  updatedAt: string;
}
export interface TaskDetail extends TaskRow {
  about: string | null;
  acceptance: string | null;
  estimateHours: number | null;
  createdByName: string | null;
  createdAt: string;
  approvedAt: string | null;
  approvedByName: string | null;
  stages: string[];
  dependsOn: { id: string; code: string; title: string; status: TaskStatus }[];
  files: FileRef[];
  events: {
    id: string;
    kind: 'created' | 'status' | 'comment' | 'changed' | 'progress';
    from: TaskStatus | null;
    to: TaskStatus | null;
    text: string | null;
    byName: string | null;
    at: string;
  }[];
  /** What the signed-in person may do now. */
  may: { moves: TaskStatus[]; edit: boolean; progress: boolean };
}
export interface TaskList {
  items: TaskRow[];
  counts: Record<TaskTab, number>;
  nextCursor: string | null;
}
export interface RepeatRow {
  id: string;
  title: string;
  every: (typeof REPEAT_EVERY)[number];
  nextOn: string;
  active: boolean;
  department: NamedRef;
  assignee: NamedRef;
}

// ───────────────────────────── Points ─────────────────────────────

export const pointAdjustSchema = z.object({
  employeeId: uuid,
  points: z
    .number()
    .int()
    .min(-500)
    .max(500)
    .refine((n) => n !== 0, 'Enter a number other than 0'),
  reason: staffReasonSchema,
});
export const reasonOnlySchema = z.object({ reason: staffReasonSchema });
export const PERIODS = ['week', 'month', 'quarter', 'all'] as const;
export const leaderboardSchema = z.object({
  period: z.enum(PERIODS).default('month'),
  departmentId: uuid.optional(),
});
export const pointsQuerySchema = z.object({ employeeId: uuid.optional(), cursor: uuid.optional() });

export interface PointRow {
  id: string;
  kind: 'award' | 'adjustment' | 'reversal';
  points: number;
  reason: string;
  task: { id: string; code: string; title: string } | null;
  byName: string | null;
  at: string;
  reversed: boolean;
}
export interface PointsView {
  employee: NamedRef;
  total: number;
  thisMonth: number;
  items: PointRow[];
  nextCursor: string | null;
}
export interface LeaderboardView {
  visible: boolean;
  period: (typeof PERIODS)[number];
  from: string | null;
  rows: {
    rank: number;
    employee: NamedRef & { photoUrl: string | null; department: string | null };
    points: number;
    tasks: number;
    isMe: boolean;
  }[];
}

/** How an achievement is earned; `given` means a person decides. */
export const ACHIEVEMENT_RULES = {
  tasks_done: 'Tasks approved',
  tasks_on_time: 'Tasks handed in on time',
  weeks_in_a_row: 'Weeks in a row with an approved task',
  big_tasks: 'Advanced or critical tasks approved',
  thanks_received: 'Thanks received from different colleagues',
  given: 'Given by a person',
} as const;
export type AchievementRule = keyof typeof ACHIEVEMENT_RULES;
export const achievementInputSchema = z.object({
  name: words(3, 80, 'Enter the name'),
  about: words(3, 300, 'Say what it is for'),
  rule: z.enum(Object.keys(ACHIEVEMENT_RULES) as [AchievementRule, ...AchievementRule[]]),
  threshold: z.number().int().min(1).max(1000),
  active: z.boolean(),
  reason: staffReasonSchema,
});
export const achievementGiveSchema = z.object({ employeeId: uuid, reason: staffReasonSchema });
export interface AchievementView {
  id: string;
  name: string;
  about: string;
  rule: AchievementRule;
  threshold: number;
  active: boolean;
  /** The signed-in person's own count towards it; null when a person decides. */
  mine: number | null;
  earnedAt: string | null;
  holders: { name: string; at: string }[];
}

// ───────────────────────────── Settings ─────────────────────────────

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time');
export const LEADERBOARD_FOR = ['everyone', 'leads', 'nobody'] as const;
export const CHECKLIST_KINDS = ['onboarding', 'offboarding'] as const;
export const settingsInputSchema = z
  .object({
    leaderboardFor: z.enum(LEADERBOARD_FOR),
    /** 0 is Sunday. */
    workdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
    dayStart: clock,
    dayEnd: clock,
    points: z.record(z.enum(TASK_DIFFICULTIES), z.number().int().min(0).max(500)),
    onboarding: z.array(words(3, 200)).max(40),
    offboarding: z.array(words(3, 200)).max(40),
    reason: staffReasonSchema,
  })
  .refine((v) => v.dayStart < v.dayEnd, { message: 'The day ends before it starts' });
export const leaveTypeInputSchema = z.object({
  name: words(2, 60, 'Enter the name'),
  /** Null: no yearly limit is kept. */
  yearlyDays: z.number().min(0).max(365).multipleOf(0.5).nullable(),
  paid: z.boolean(),
  active: z.boolean(),
  reason: staffReasonSchema,
});
export const holidayInputSchema = z.object({
  day,
  name: words(2, 80, 'Enter the name'),
  reason: staffReasonSchema,
});
export interface PeopleSettingsView {
  leaderboardFor: (typeof LEADERBOARD_FOR)[number];
  workdays: number[];
  dayStart: string;
  dayEnd: string;
  points: Record<TaskDifficulty, number>;
  onboarding: string[];
  offboarding: string[];
  leaveTypes: LeaveTypeView[];
  holidays: { id: string; day: string; name: string }[];
}
export interface LeaveTypeView {
  id: string;
  name: string;
  yearlyDays: number | null;
  paid: boolean;
  active: boolean;
}

// ───────────────────────────── Attendance and leave ─────────────────────────────

export const WORK_MODES = ['office', 'remote', 'hybrid'] as const;
export const checkSchema = z.object({
  action: z.enum(['in', 'out']),
  mode: z.enum(WORK_MODES).default('office'),
});
export const attendanceQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional(),
  employeeId: uuid.optional(),
});
export const attendanceFixSchema = z
  .object({ day, in: clock, out: clock, mode: z.enum(WORK_MODES), note: words(5, 500) })
  .refine((v) => v.in < v.out, { path: ['out'], message: 'The end is before the start' });
export const decideSchema = z.object({ approve: z.boolean(), note: maybe(500) });

export interface AttendanceDayView {
  day: string;
  kind: 'worked' | 'leave' | 'holiday' | 'day_off' | 'missing' | 'future';
  in: string | null;
  out: string | null;
  minutes: number | null;
  mode: (typeof WORK_MODES)[number] | null;
  note: string | null;
}
export interface AttendanceView {
  employee: NamedRef;
  month: string;
  today: { in: string | null; out: string | null };
  days: AttendanceDayView[];
  totals: { worked: number; minutes: number; leave: number; missing: number; workdays: number };
}
export interface AttendanceToday {
  rows: {
    employee: NamedRef & { department: string | null };
    state: 'in' | 'finished' | 'leave' | 'not_yet';
    in: string | null;
    out: string | null;
    mode: (typeof WORK_MODES)[number] | null;
  }[];
}
export interface AttendanceFixView {
  id: string;
  employee: NamedRef;
  day: string;
  in: string;
  out: string;
  mode: (typeof WORK_MODES)[number];
  note: string;
  status: 'pending' | 'approved' | 'rejected';
  decisionNote: string | null;
  mayDecide: boolean;
}

export const leaveInputSchema = z
  .object({
    typeId: uuid,
    from: day,
    to: day,
    halfDay: z.boolean().default(false),
    reason: words(3, 1000, 'Say why, in a few words'),
    fileId: uuid.nullable().default(null),
  })
  .superRefine((v, ctx) => {
    if (v.to < v.from)
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'The last day is before the first' });
    if (v.halfDay && v.from !== v.to)
      ctx.addIssue({ code: 'custom', path: ['halfDay'], message: 'A half day is one day only' });
    if (Date.parse(v.to) - Date.parse(v.from) > 366 * 86_400_000)
      ctx.addIssue({ code: 'custom', path: ['to'], message: 'That is more than a year' });
  });
export const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'] as const;
export interface LeaveView {
  id: string;
  employee: NamedRef;
  type: string;
  from: string;
  to: string;
  days: number;
  status: (typeof LEAVE_STATUSES)[number];
  /** Private: only for the person and whoever decides. */
  reason: string | null;
  file: FileRef | null;
  decidedByName: string | null;
  decisionNote: string | null;
  createdAt: string;
  mayDecide: boolean;
}
export interface MyLeave {
  balances: { type: LeaveTypeView; used: number; waiting: number; left: number | null }[];
  requests: LeaveView[];
  year: number;
}

// ───────────────────────────── Announcements, HR requests, welfare ─────────────────────────────

export const announcementInputSchema = z.object({
  title: words(3, 160, 'Enter a title'),
  body: words(3, 5000, 'Write the announcement'),
  departmentId: uuid.nullable(),
  needsAck: z.boolean().default(false),
});
export const announcementSeenSchema = z.object({ acknowledge: z.boolean() });
export interface AnnouncementView {
  id: string;
  title: string;
  body: string;
  department: NamedRef | null;
  needsAck: boolean;
  byName: string | null;
  at: string;
  readAt: string | null;
  acknowledgedAt: string | null;
  /** For those who publish. */
  reach: { people: number; read: number; acknowledged: number } | null;
  mayArchive: boolean;
}

export const CASE_KINDS = ['feedback', 'hr_request'] as const;
export const CASE_STATUSES = ['open', 'in_progress', 'closed'] as const;
export const caseInputSchema = z
  .object({
    kind: z.enum(CASE_KINDS),
    subject: words(3, 160, 'Enter a subject'),
    text: words(5, 5000),
    /** Feedback only: no name is stored, so nobody can answer it. */
    anonymous: z.boolean().default(false),
  })
  .refine((v) => !v.anonymous || v.kind === 'feedback', {
    message: 'An HR request needs a name, so someone can help',
  });
export const caseReplySchema = z.object({ text: words(1, 5000, 'Write a reply') });
export const caseStatusSchema = z.object({ status: z.enum(CASE_STATUSES) });
export interface CaseRow {
  id: string;
  code: string;
  kind: (typeof CASE_KINDS)[number];
  subject: string;
  status: (typeof CASE_STATUSES)[number];
  /** Null when it was sent without a name. */
  from: NamedRef | null;
  mine: boolean;
  updatedAt: string;
}
export interface CaseDetail extends CaseRow {
  messages: { id: string; fromHr: boolean; name: string | null; text: string; at: string }[];
  maySetStatus: boolean;
}

export const recognitionInputSchema = z.object({
  toId: uuid,
  text: words(5, 500, 'Say what they did'),
});
export const birthdayInputSchema = z.object({
  /** Month and day only; no year is asked. */
  birthday: z
    .string()
    .regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Choose a day')
    .refine(
      (v) =>
        !Number.isNaN(Date.parse(`2024-${v}`)) &&
        new Date(`2024-${v}`).toISOString().slice(5, 10) === v,
      'Choose a real day',
    )
    .nullable(),
  show: z.boolean(),
});
export const photoInputSchema = z.object({ fileId: uuid.nullable() });
const questionSchema = z.object({
  text: words(3, 300, 'Write the question'),
  kind: z.enum(['rating', 'text']),
});
export type SurveyQuestion = z.output<typeof questionSchema>;
export const surveyInputSchema = z.object({
  title: words(3, 160, 'Enter a title'),
  about: maybe(1000),
  questions: z.array(questionSchema).min(1, 'Add a question').max(20),
  closesOn: day,
});
export const surveyAnswerSchema = z.object({
  answers: z.array(z.union([z.number().int().min(1).max(5), z.string().trim().max(2000)])).max(20),
});
/** Fewer answers than this could show who said what. */
export const SURVEY_MIN = 3;
export interface SurveyView {
  id: string;
  title: string;
  about: string | null;
  questions: SurveyQuestion[];
  closesOn: string;
  open: boolean;
  answered: boolean;
  answers: number | null;
}
export interface SurveyResults {
  title: string;
  answers: number;
  /** Results are shown only after it closed. */
  closed: boolean;
  enough: boolean;
  questions: { text: string; average: number | null; counts: number[] | null; texts: string[] }[];
}
export interface WelfareView {
  thanks: { id: string; from: string; to: NamedRef; text: string; at: string }[];
  birthdays: { name: string; day: string }[];
  mine: { birthday: string | null; show: boolean } | null;
  surveys: SurveyView[];
}

// ───────────────────────────── Joining and leaving ─────────────────────────────

export const OPENING_STATUSES = ['open', 'paused', 'closed'] as const;
export const CANDIDATE_STAGES = [
  'applied',
  'screening',
  'interview',
  'offer',
  'hired',
  'not_selected',
] as const;
export const openingInputSchema = z.object({
  title: words(3, 120, 'Enter a title'),
  about: maybe(3000),
  departmentId: uuid.nullable(),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  wanted: z.number().int().min(1).max(100),
  status: z.enum(OPENING_STATUSES),
});
export const candidateInputSchema = z.object({
  openingId: uuid,
  name: words(2, 120, 'Enter the name'),
  email: z.string().trim().email('Enter a correct email').max(200).nullable(),
  phone: z
    .string()
    .regex(/^\+91[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number')
    .nullable(),
  stage: z.enum(CANDIDATE_STAGES),
  notes: maybe(5000),
});
export const checklistInputSchema = z.object({
  employeeId: uuid,
  kind: z.enum(CHECKLIST_KINDS),
  lastDay: day.nullable().default(null),
});
export const checklistStepSchema = z.object({ done: z.boolean() });
export interface ChecklistView {
  id: string;
  employee: NamedRef;
  kind: (typeof CHECKLIST_KINDS)[number];
  lastDay: string | null;
  finishedAt: string | null;
  steps: { id: string; title: string; doneAt: string | null; doneByName: string | null }[];
}
export interface HiringView {
  openings: (NamedRef & {
    about: string | null;
    department: NamedRef | null;
    employmentType: (typeof EMPLOYMENT_TYPES)[number];
    wanted: number;
    status: (typeof OPENING_STATUSES)[number];
  })[];
  candidates: {
    id: string;
    openingId: string;
    name: string;
    email: string | null;
    phone: string | null;
    stage: (typeof CANDIDATE_STAGES)[number];
    notes: string | null;
    updatedAt: string;
  }[];
  checklists: ChecklistView[];
}
export const resignationInputSchema = z.object({ reason: words(5, 2000), lastDay: day });
export const resignationDecideSchema = z.object({
  accept: z.boolean(),
  lastDay: day,
  note: maybe(1000),
});
export interface ResignationView {
  id: string;
  employee: NamedRef;
  reason: string;
  askedLastDay: string;
  lastDay: string | null;
  /** `ended`: they left, or their notice period was called off. */
  status: 'submitted' | 'accepted' | 'declined' | 'withdrawn' | 'ended';
  note: string | null;
  createdAt: string;
  mine: boolean;
}

// ───────────────────────────── Reviews ─────────────────────────────

export const REVIEW_KINDS = ['monthly', 'quarterly', 'half_yearly', 'annual'] as const;
export const reviewRoundInputSchema = z
  .object({ name: words(3, 80, 'Enter the name'), kind: z.enum(REVIEW_KINDS), from: day, to: day })
  .refine((v) => v.from < v.to, { path: ['to'], message: 'The end is before the start' });
const reviewText = { went: words(3, 5000), improve: words(3, 5000), goals: maybe(5000) };
export const reviewSelfSchema = z.object(reviewText);
export const reviewManagerSchema = z.object({
  ...reviewText,
  rating: z.number().int().min(1).max(5),
  /** False keeps it as a draft only the writer sees. */
  share: z.boolean(),
});
export type ReviewText = { went: string; improve: string; goals: string | null };
export interface TeamReviewView {
  id: string;
  round: NamedRef & { from: string; to: string; closed: boolean };
  employee: NamedRef;
  reviewer: NamedRef | null;
  isMe: boolean;
  /** The part the person writes; the reviewer sees it once it is there. */
  self: ReviewText | null;
  /** The person sees this only after it was shared. */
  manager: (ReviewText & { rating: number }) | null;
  sharedAt: string | null;
  acknowledgedAt: string | null;
  facts: { tasks: number; onTime: number; points: number };
  mayReview: boolean;
}
export interface TeamReviewsView {
  mine: TeamReviewView[];
  toWrite: TeamReviewView[];
  rounds: (NamedRef & {
    kind: (typeof REVIEW_KINDS)[number];
    from: string;
    to: string;
    closedAt: string | null;
    people: number;
    shared: number;
    /** Nobody to review them: they report to no one. */
    noReviewer: string[];
  })[];
}

// ───────────────────────────── Leadership, home, notices, reports ─────────────────────────────

export const MILESTONE_KINDS = ['initiative', 'milestone', 'achievement'] as const;
export const MILESTONE_STATUSES = ['planned', 'active', 'done'] as const;
export const milestoneInputSchema = z.object({
  kind: z.enum(MILESTONE_KINDS),
  title: words(3, 160, 'Enter a title'),
  about: maybe(2000),
  status: z.enum(MILESTONE_STATUSES),
  day: day.nullable(),
  ownerId: uuid.nullable(),
});
export interface LeadershipView {
  /** Founders and everyone on levels 1 to 3. */
  people: EmployeeCard[];
  milestones: {
    id: string;
    kind: (typeof MILESTONE_KINDS)[number];
    title: string;
    about: string | null;
    status: (typeof MILESTONE_STATUSES)[number];
    day: string | null;
    owner: NamedRef | null;
  }[];
}

export const NOTICE_KINDS = {
  task: 'Tasks',
  points: 'Points and achievements',
  leave: 'Leave and attendance',
  announcement: 'Announcements',
  hr: 'HR requests',
  review: 'Performance reviews',
  thanks: 'Thanks from colleagues',
  engineering: 'Bugs, releases and incidents',
} as const;
export type NoticeKind = keyof typeof NOTICE_KINDS;
export const noticesReadSchema = z.object({ ids: z.array(uuid).max(100).nullable() });
export const noticePrefsSchema = z.object({
  muted: z.array(z.enum(Object.keys(NOTICE_KINDS) as [NoticeKind, ...NoticeKind[]])).max(20),
});
export const noticesQuerySchema = z.object({ cursor: uuid.optional() });
export interface NoticesView {
  unread: number;
  muted: NoticeKind[];
  items: {
    id: string;
    kind: NoticeKind;
    title: string;
    body: string | null;
    href: string | null;
    readAt: string | null;
    at: string;
  }[];
  nextCursor: string | null;
}

export const MAX_PEOPLE_FILE_BYTES = 5 * 1024 * 1024;
export const PEOPLE_FILE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;
export const fileInputSchema = z.object({
  name: words(1, 160, 'The file has no name'),
  type: z.enum(PEOPLE_FILE_TYPES, 'Only PDF, JPG, PNG or WebP files'),
  /** The file itself, base64. */
  data: z
    .string()
    .min(4)
    .max(Math.ceil((MAX_PEOPLE_FILE_BYTES * 4) / 3) + 4, 'At most 5 MB'),
});

export interface HomeView {
  me: EmployeeCard | null;
  tasks: Record<Exclude<TaskTab, 'all'>, number> & { next: TaskRow[]; progress: number | null };
  points: { total: number; month: number };
  achievements: { name: string; about: string; at: string }[];
  attendance: { in: string | null; out: string | null } | null;
  leaveToday: string | null;
  announcements: { id: string; title: string; needsAck: boolean; at: string }[];
  holidays: { day: string; name: string }[];
  /** What waits for this person to decide, with the page it is on. */
  waiting: { text: string; count: number; href: string }[];
  /** Departments they head. */
  heads: NamedRef[];
}

export interface WorkspaceView {
  department: NamedRef & { about: string | null; headName: string | null; stages: string[] };
  members: EmployeeCard[];
  /** For its head and holders of the task permission. */
  work: {
    counts: Record<TaskTab, number>;
    pointsThisMonth: number;
    byStage: { stage: string; tasks: number }[];
    recent: {
      id: string;
      taskId: string;
      code: string;
      title: string;
      to: TaskStatus | null;
      byName: string | null;
      at: string;
    }[];
  } | null;
}

export const REPORTS = {
  headcount: 'People',
  tasks: 'Tasks',
  points: 'Points',
  leave: 'Leave',
  attendance: 'Attendance',
  turnover: 'Joined and left',
} as const;
export type ReportKind = keyof typeof REPORTS;
export const reportKindSchema = z.enum(Object.keys(REPORTS) as [ReportKind, ...ReportKind[]]);
export const reportQuerySchema = z
  .object({ from: day, to: day, departmentId: uuid.optional() })
  .refine((v) => v.from <= v.to, { path: ['to'], message: 'The end is before the start' })
  .refine((v) => Date.parse(v.to) - Date.parse(v.from) <= 366 * 86_400_000, {
    path: ['to'],
    message: 'At most one year at a time',
  });
export interface ReportView {
  kind: ReportKind;
  from: string;
  to: string;
  columns: { key: string; label: string; number?: boolean }[];
  rows: Record<string, string | number | null>[];
  /** One number per person, for the chart; null when there is nothing to compare. */
  chart: { label: string; column: string } | null;
}
