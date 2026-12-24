'use client';

import {
  EMPLOYMENT_TYPES,
  type HomeView,
  type PeopleOverview,
  type WorkspaceView,
} from '@xatu/shared';
import {
  Award,
  CalendarClock,
  CircleCheck,
  ClipboardList,
  Clock3,
  ListChecks,
  Star,
  UserPlus,
  Users,
} from 'lucide-react';
import Link from 'next/link';
import { CheckInOut } from '@/components/people/check-in';
import { FounderBadge } from '@/components/people/bits';
import { TaskMini } from '@/components/people/task-bits';
import { useMay, useMe } from '@/components/staff-context';
import { BarList } from '@/components/ui/charts';
import {
  Avatar,
  Badge,
  Card,
  Empty,
  ErrorState,
  Kpi,
  LinkButton,
  Loading,
  MoreLink,
  Notice,
  PageHeader,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago, calendarDay, count, day, plural } from '@/lib/client/format';
import { EMPLOYMENT, statusLabel } from '@/lib/client/labels';

const greeting = () => {
  const hour = Number(
    new Date().toLocaleString('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hour12: false,
    }),
  );
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
};

export default function Workforce() {
  const may = useMay();
  const me = useMe();
  const { data, error, reload } = useData<HomeView>('people/home');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading tall />;
  const e = data.me;
  const sees = may('GET /admin/people/overview');
  return (
    <div className="stack loose">
      {e ? (
        <section className="hello">
          <div>
            <h1>
              {greeting()}, {e.name.split(' ')[0]}!
            </h1>
            <p>
              Every task you complete moves VAROR forward. Let’s build something meaningful today.
            </p>
          </div>
          <div className="day">
            <CheckInOut today={data.attendance} leave={data.leaveToday} onDone={reload} />
          </div>
        </section>
      ) : (
        <PageHeader
          title="Workforce dashboard"
          lead={`${greeting()}${me?.name ? `, ${me.name.split(' ')[0]}` : ''}. The team in numbers, from its real records.`}
        />
      )}
      {data.waiting.length > 0 && (
        <Card title="Waiting for you" flush>
          <ul className="mini-list">
            {data.waiting.map((w) => (
              <li key={w.href}>
                <Link className="row-link" href={w.href}>
                  {w.text}
                </Link>
                <Badge tone="warn">{count(w.count)}</Badge>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {e && <MyDay home={data} />}
      {data.heads.map((d) => (
        <DepartmentWork key={d.id} id={d.id} name={d.name} />
      ))}
      {sees && <Company />}
      {e && (
        <p className="closing">
          Your contribution matters. Your growth matters. Together, we build VAROR.
        </p>
      )}
    </div>
  );
}

function MyDay({ home }: { home: HomeView }) {
  const { tasks: t, points: p } = home;
  const e = home.me!;
  const news = [
    ...home.announcements.map((a) => ({
      key: a.id,
      at: ago(a.at),
      title: (
        <Link className="row-link" href="/people/announcements">
          {a.title}
        </Link>
      ),
      extra: a.needsAck && <Badge tone="warn">Please confirm</Badge>,
    })),
    ...home.holidays.map((h) => ({
      key: h.day,
      at: calendarDay(h.day, true),
      title: h.name,
      extra: <Badge tone="info">Holiday</Badge>,
    })),
  ];
  return (
    <>
      <div className="kpis">
        <Kpi
          label="To do"
          icon={ListChecks}
          value={count(t.todo + t.doing)}
          note={t.overdue ? `${count(t.overdue)} past the deadline` : 'Nothing is late'}
          href="/people/my-tasks"
          alert={t.overdue > 0}
        />
        <Kpi
          label="With your reviewer"
          icon={Clock3}
          value={count(t.review)}
          href="/people/my-tasks?tab=review"
        />
        <Kpi
          label="Done"
          icon={CircleCheck}
          value={count(t.done)}
          href="/people/my-tasks?tab=done"
        />
        <Kpi
          label="Points this month"
          icon={Star}
          value={count(p.month)}
          note={`${count(p.total)} in total`}
          href="/people/points"
        />
      </div>
      <div className="grid main-side">
        <Card
          title="Next for you"
          note="What is due first comes first."
          action={<MoreLink href="/people/my-tasks">All my tasks</MoreLink>}
          flush
        >
          {t.next.length === 0 ? (
            <Empty small icon={CircleCheck} title="You are all caught up">
              New tasks appear here as soon as someone gives you one.
            </Empty>
          ) : (
            <ul className="mini-list">
              {t.next.map((x) => (
                <TaskMini key={x.id} task={x} />
              ))}
            </ul>
          )}
        </Card>
        <div className="side-col stack loose">
          <Card title="You">
            <div className="row">
              <Avatar name={e.name} src={e.photoUrl} lg />
              <div>
                <p className="strong">{e.name}</p>
                <p className="muted small">
                  {e.designation?.name ?? 'No designation yet'}
                  {e.department && `, ${e.department.name}`}
                </p>
                <FounderBadge status={e.founderStatus} />
              </div>
            </div>
            <p className="small" style={{ marginTop: '0.75rem' }}>
              <Link href={`/people/employees/${e.id}`}>Your profile and photo</Link>
            </p>
          </Card>
          <Card title="News" flush>
            {news.length === 0 ? (
              <p className="card-note">Nothing new. You have read every announcement.</p>
            ) : (
              <ul className="mini-list">
                {news.map((n) => (
                  <li key={n.key}>
                    <div>
                      {n.title}
                      <p className="muted small">{n.at}</p>
                    </div>
                    <span className="end">{n.extra}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card
            title="Your achievements"
            action={<MoreLink href="/people/achievements">See all</MoreLink>}
            flush
          >
            {home.achievements.length === 0 ? (
              <p className="card-note">
                Your first one comes with your first approved tasks. Steady work counts.
              </p>
            ) : (
              <ul className="mini-list">
                {home.achievements.map((a) => (
                  <li key={a.name}>
                    <span className="row tight">
                      <span className="medal won">
                        <Award size={20} aria-hidden />
                      </span>
                      <span>
                        {a.name}
                        <span className="muted small" style={{ display: 'block' }}>
                          {day(a.at)}
                        </span>
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

/** For the head of a department: its work in progress. */
function DepartmentWork({ id, name }: { id: string; name: string }) {
  const { data } = useData<WorkspaceView>(`people/departments/${id}`);
  const w = data?.work;
  if (!w) return null;
  const open = w.counts.todo + w.counts.doing;
  return (
    <Card
      title={name}
      note={`You lead this department. ${plural(data.members.length, 'person', 'people')}.`}
      action={<MoreLink href={`/people/departments/${id}`}>Open the workspace</MoreLink>}
    >
      <div className="kpis tight">
        <Kpi label="Being worked on" value={count(open)} />
        <Kpi
          label="To review"
          value={count(w.counts.review)}
          alert={w.counts.review > 0}
          href="/people/tasks?tab=review"
        />
        <Kpi label="Overdue" value={count(w.counts.overdue)} alert={w.counts.overdue > 0} />
        <Kpi label="Points this month" value={count(w.pointsThisMonth)} />
      </div>
    </Card>
  );
}

/** For those who may see every record. */
function Company() {
  const may = useMay();
  const { data: o, error, reload } = useData<PeopleOverview>('people/overview');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!o) return <Loading rows={3} />;
  if (o.headcount === 0)
    return (
      <Card>
        <Empty
          icon={UserPlus}
          title="Nobody is in the team yet"
          action={
            may('POST /admin/people/employees') && (
              <LinkButton href="/people/employees" variant="primary">
                Add the first employee
              </LinkButton>
            )
          }
        >
          Add each person once. Designation, department and who they report to can follow later.
        </Empty>
      </Card>
    );
  const missing = [
    [o.missing.phone, 'without a phone number'],
    [o.missing.joiningDate, 'without a joining date'],
    [o.missing.designation, 'without a designation'],
    [o.missing.manager, 'reporting to nobody'],
  ].filter(([n]) => n) as [number, string][];
  return (
    <>
      <h2>The team</h2>
      <div className="kpis">
        <Kpi label="People" icon={Users} value={count(o.headcount)} href="/people/employees" />
        <Kpi label="Joined in 30 days" icon={UserPlus} value={count(o.joinedLast30Days)} />
        <Kpi
          label="Can sign in"
          icon={CalendarClock}
          value={count(o.withSignIn)}
          note={`of ${count(o.headcount)}`}
        />
        <Kpi label="Left" icon={ClipboardList} value={count(o.left)} />
      </div>
      {missing.length > 0 && (
        <Notice>
          Records to complete: {missing.map(([n, t]) => `${count(n)} ${t}`).join(', ')}.
        </Notice>
      )}
      <div className="grid cols-3">
        <Card title="By department">
          <BarList
            rows={o.byDepartment.map((d) => ({
              key: d.id,
              name: d.name,
              value: d.people,
              text: count(d.people),
              href: `/people/departments/${d.id}`,
            }))}
          />
        </Card>
        <Card title="By status">
          <BarList
            rows={o.byStatus.map((s) => ({
              key: s.status,
              name: statusLabel('employee', s.status).label,
              value: s.people,
              text: count(s.people),
            }))}
          />
        </Card>
        <Card title="By employment type">
          <BarList
            rows={[...EMPLOYMENT_TYPES, null].flatMap((t) => {
              const n = o.byType.find((x) => x.type === t)?.people ?? 0;
              return n
                ? [
                    {
                      key: t ?? 'none',
                      name: t ? EMPLOYMENT[t]! : 'Not filled in',
                      value: n,
                      text: count(n),
                    },
                  ]
                : [];
            })}
          />
        </Card>
      </div>
    </>
  );
}
