import type { Access, AdminCounts } from '@xatu/shared';
import {
  Gauge,
  GitBranch,
  Bug,
  FlaskConical,
  Tag,
  Rocket,
  Siren,
  Server,
  ReceiptIndianRupee,
  BookOpen,
  UsersRound,
  History,
  Wrench,
  Award,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  CalendarOff,
  ChartColumn,
  ClipboardCheck,
  ClipboardList,
  ContactRound,
  DoorOpen,
  HeartHandshake,
  Landmark,
  ListChecks,
  Megaphone,
  MessagesSquare,
  Network,
  SlidersHorizontal,
  Star,
  Trophy,
  UserPlus,
  BadgeCheck,
  Boxes,
  CalendarHeart,
  Clapperboard,
  Flag,
  HandCoins,
  Images,
  LayoutDashboard,
  type LucideIcon,
  MessageSquareWarning,
  Percent,
  Scale,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Sprout,
  Store,
  ToggleRight,
  Users,
  Wallet,
} from 'lucide-react';
import { type AnyRoute, mayOpen } from '@/lib/client/access';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** The route the page needs: people who may not call it don't see the page. */
  route: AnyRoute;
  /** Shows someone their own work, so it needs an employee record. */
  own?: boolean;
  /** How many things there wait for a person. */
  waiting?: (c: AdminCounts) => number;
}

export const opens = (me: Access, p: NavItem) =>
  mayOpen(me, p.route) && (!p.own || me.employeeId !== null);

/** The page at this exact address, when this person may not open it (an old or shared link). */
export const closedPage = (path: string, me: Access) =>
  PAGES.find((p) => p.href === path && !opens(me, p));

export const NAV: { title: string; items: NavItem[] }[] = [
  {
    title: 'Main',
    items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard, route: 'GET /admin/overview' }],
  },
  {
    title: 'Marketplace',
    items: [
      { href: '/users', label: 'Customers', icon: Users, route: 'GET /admin/users' },
      { href: '/sellers', label: 'Makers', icon: Store, route: 'GET /admin/sellers' },
      {
        href: '/kyc',
        label: 'KYC verification',
        icon: BadgeCheck,
        route: 'GET /admin/kyc',
        waiting: (c) => (c.kyc?.submitted ?? 0) + (c.kyc?.in_review ?? 0),
      },
      {
        href: '/products',
        label: 'Product moderation',
        icon: Boxes,
        route: 'GET /admin/products',
        waiting: (c) => c.products?.held ?? 0,
      },
      {
        href: '/orders',
        label: 'Orders and refunds',
        icon: ShoppingBag,
        route: 'GET /admin/orders',
        waiting: (c) => c.refunds.toApprove + c.refunds.notSent,
      },
      {
        href: '/disputes',
        label: 'Disputes',
        icon: Scale,
        route: 'GET /admin/disputes',
        waiting: (c) => c.disputes.under_review ?? 0,
      },
    ],
  },
  {
    title: 'Content',
    items: [
      {
        href: '/reels',
        label: 'Reels',
        icon: Clapperboard,
        route: 'GET /admin/reels',
        waiting: (c) => (c.reels?.reported ?? 0) + (c.reels?.waiting ?? 0),
      },
      {
        href: '/collections',
        label: 'Collections',
        icon: Images,
        route: 'GET /admin/collections',
        waiting: (c) => c.collections?.waiting ?? 0,
      },
      {
        href: '/reports',
        label: 'Reports',
        icon: Flag,
        route: 'GET /admin/reports',
        waiting: (c) => (c.reports?.open ?? 0) + (c.reports?.reviewing ?? 0),
      },
    ],
  },
  {
    title: 'Operations',
    items: [
      {
        href: '/grievances',
        label: 'Grievances',
        icon: MessageSquareWarning,
        route: 'GET /admin/grievances',
        waiting: (c) => (c.grievances?.open ?? 0) + (c.grievances?.acknowledged ?? 0),
      },
      {
        href: '/settlements',
        label: 'Settlements',
        icon: Wallet,
        route: 'GET /admin/settlements',
        waiting: (c) => c.settlements?.pending_approval?.count ?? 0,
      },
      {
        href: '/reconciliation',
        label: 'Reconciliation',
        icon: HandCoins,
        route: 'GET /admin/reconciliation',
        waiting: (c) => c.reconciliation?.open ?? 0,
      },
      {
        href: '/commission',
        label: 'Commission',
        icon: Percent,
        route: 'GET /admin/commission',
        waiting: (c) => c.commissionProposals ?? 0,
      },
    ],
  },
  {
    title: 'Platform',
    items: [
      {
        href: '/flags',
        label: 'Features and kill switches',
        icon: ToggleRight,
        route: 'GET /admin/flags',
      },
      {
        href: '/growth',
        label: 'Growth features',
        icon: Sprout,
        route: 'GET /admin/custom-requests/metrics',
      },
      {
        href: '/festivals',
        label: 'Festivals',
        icon: CalendarHeart,
        route: 'GET /admin/festivals',
      },
    ],
  },
  {
    title: 'People and culture',
    items: [
      {
        href: '/people',
        label: 'Workforce dashboard',
        icon: BriefcaseBusiness,
        route: 'GET /admin/people/home',
      },
      {
        href: '/people/my-tasks',
        label: 'My tasks',
        icon: ListChecks,
        route: 'GET /admin/people/tasks',
        own: true,
      },
      {
        href: '/people/tasks',
        label: 'Task management',
        icon: ClipboardList,
        route: 'GET /admin/people/repeats',
      },
      {
        href: '/people/employees',
        label: 'Employee directory',
        icon: ContactRound,
        route: 'GET /admin/people/employees',
      },
      {
        href: '/people/org',
        label: 'Organisation structure',
        icon: Network,
        route: 'GET /admin/people/org',
      },
      {
        href: '/people/departments',
        label: 'Departments',
        icon: Building2,
        route: 'GET /admin/people/departments/:id',
      },
      {
        href: '/people/points',
        label: 'Performance and points',
        icon: Star,
        route: 'GET /admin/people/points',
      },
      {
        href: '/people/leaderboard',
        label: 'Leaderboard',
        icon: Trophy,
        route: 'GET /admin/people/leaderboard',
      },
      {
        href: '/people/achievements',
        label: 'Achievements',
        icon: Award,
        route: 'GET /admin/people/achievements',
      },
      {
        href: '/people/attendance',
        label: 'Attendance',
        icon: CalendarClock,
        route: 'GET /admin/people/attendance',
      },
      {
        href: '/people/leave',
        label: 'Leave',
        icon: CalendarOff,
        route: 'GET /admin/people/leave',
      },
      {
        href: '/people/announcements',
        label: 'Announcements',
        icon: Megaphone,
        route: 'GET /admin/people/announcements',
      },
      {
        href: '/people/welfare',
        label: 'Employee welfare',
        icon: HeartHandshake,
        route: 'GET /admin/people/welfare',
      },
      {
        href: '/people/feedback',
        label: 'Feedback, HR requests',
        icon: MessagesSquare,
        route: 'GET /admin/people/cases',
      },
      {
        href: '/people/reviews',
        label: 'Performance reviews',
        icon: ClipboardCheck,
        route: 'GET /admin/people/reviews',
      },
      {
        href: '/people/hiring',
        label: 'Recruitment, onboarding',
        icon: UserPlus,
        route: 'GET /admin/people/hiring',
      },
      {
        href: '/people/offboarding',
        label: 'Resignation, offboarding',
        icon: DoorOpen,
        route: 'GET /admin/people/resignations',
      },
      {
        href: '/people/leadership',
        label: 'Founders and leadership',
        icon: Landmark,
        route: 'GET /admin/people/leadership',
      },
      {
        href: '/people/reports',
        label: 'HR reports',
        icon: ChartColumn,
        route: 'GET /admin/people/reports/:kind',
      },
      {
        href: '/people/settings',
        label: 'HR settings',
        icon: SlidersHorizontal,
        route: 'POST /admin/people/settings',
      },
    ],
  },
  {
    title: 'Engineering and DevOps',
    items: [
      {
        href: '/engineering',
        label: 'Engineering overview',
        icon: Gauge,
        route: 'GET /admin/people/eng/overview',
      },
      {
        href: '/engineering/code',
        label: 'Code and checks',
        icon: GitBranch,
        route: 'GET /admin/people/eng/code',
      },
      { href: '/engineering/bugs', label: 'Bugs', icon: Bug, route: 'GET /admin/people/eng/bugs' },
      {
        href: '/engineering/qa',
        label: 'Testing',
        icon: FlaskConical,
        route: 'GET /admin/people/eng/releases',
      },
      {
        href: '/engineering/releases',
        label: 'Releases',
        icon: Tag,
        route: 'GET /admin/people/eng/releases',
      },
      {
        href: '/engineering/deployments',
        label: 'Deployments',
        icon: Rocket,
        route: 'GET /admin/people/eng/deployments',
      },
      {
        href: '/engineering/incidents',
        label: 'Incidents',
        icon: Siren,
        route: 'GET /admin/people/eng/incidents',
      },
      {
        href: '/engineering/infrastructure',
        label: 'Servers and services',
        icon: Server,
        route: 'GET /admin/people/eng/assets',
      },
      {
        href: '/engineering/costs',
        label: 'Engineering costs',
        icon: ReceiptIndianRupee,
        route: 'GET /admin/people/eng/costs',
      },
      {
        href: '/engineering/docs',
        label: 'Architecture and guides',
        icon: BookOpen,
        route: 'GET /admin/people/eng/overview',
      },
      {
        href: '/engineering/team',
        label: 'Engineering team',
        icon: UsersRound,
        route: 'GET /admin/people/eng/team',
      },
      {
        href: '/engineering/log',
        label: 'Engineering log',
        icon: History,
        route: 'GET /admin/people/eng/log',
      },
      {
        href: '/engineering/settings',
        label: 'DevOps settings',
        icon: Wrench,
        route: 'GET /admin/people/eng/setup',
      },
    ],
  },
  {
    title: 'System',
    items: [
      { href: '/settings', label: 'Settings', icon: Settings, route: 'GET /admin/me' },
      { href: '/staff', label: 'Admin management', icon: ShieldCheck, route: 'GET /admin/staff' },
      { href: '/audit', label: 'Audit log', icon: ScrollText, route: 'GET /admin/audit' },
    ],
  },
];

export const PAGES = NAV.flatMap((g) => g.items);

/** The menu page a path belongs to (`/orders/123` → Orders and refunds): the closest one. */
export const pageOf = (path: string): NavItem | undefined =>
  PAGES.filter((p) =>
    p.href === '/' ? path === '/' : path === p.href || path.startsWith(`${p.href}/`),
  ).sort((a, b) => b.href.length - a.href.length)[0];

/** What needs a person now, in plain words, for the bell. Real counts only. */
export function attention(c: AdminCounts): { href: string; text: string; n: number }[] {
  const n = (v: number | undefined | null) => v ?? 0;
  const s = (v: number, one: string, many: string) => `${v} ${v === 1 ? one : many}`;
  const rows: [number, string, string, string][] = [
    [
      n(c.grievances?.late),
      '/grievances',
      'grievance is past its deadline',
      'grievances are past their deadline',
    ],
    [
      c.refunds.notSent,
      '/orders',
      'refund has not reached the buyer',
      'refunds have not reached the buyers',
    ],
    [c.refunds.toApprove, '/orders', 'refund waits for approval', 'refunds wait for approval'],
    [
      n(c.disputes.under_review),
      '/disputes',
      'dispute needs a decision',
      'disputes need a decision',
    ],
    [
      n(c.kyc?.submitted) + n(c.kyc?.in_review),
      '/kyc',
      'maker waits for KYC',
      'makers wait for KYC',
    ],
    [n(c.reels?.reported), '/reels', 'reel was reported', 'reels were reported'],
    [
      n(c.reels?.waiting),
      '/reels?show=waiting',
      'new reel waits for approval',
      'new reels wait for approval',
    ],
    [
      n(c.collections?.waiting),
      '/collections?status=pending',
      'collection waits for approval',
      'collections wait for approval',
    ],
    [
      n(c.reports?.open) + n(c.reports?.reviewing),
      '/reports',
      'report is open',
      'reports are open',
    ],
    [n(c.products?.held), '/products', 'product is on hold', 'products are on hold'],
    [n(c.grievances?.open), '/grievances', 'grievance is new', 'grievances are new'],
    [
      n(c.settlements?.pending_approval?.count),
      '/settlements',
      'payout waits for approval',
      'payouts wait for approval',
    ],
    [
      n(c.reconciliation?.open),
      '/reconciliation',
      'payment does not match',
      'payments do not match',
    ],
    [
      n(c.commissionProposals),
      '/commission',
      'commission change waits for approval',
      'commission changes wait for approval',
    ],
  ];
  return rows
    .filter(([v]) => v > 0)
    .map(([v, href, one, many]) => ({ n: v, href, text: s(v, one, many) }));
}
