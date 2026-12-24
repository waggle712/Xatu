'use client';

import {
  type AttendanceFixView,
  type AttendanceToday,
  type AttendanceView,
  todayIst,
  WORK_MODES,
} from '@xatu/shared';
import { ChevronLeft, ChevronRight, Clock3, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { hours, TextField, timeOf } from '@/components/people/bits';
import { CheckInOut } from '@/components/people/check-in';
import { DecideForm } from '@/components/people/decide-form';
import { useMay, useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { DateField, SelectField, useFilters, withQuery } from '@/components/ui/filters';
import {
  Button,
  Card,
  ErrorState,
  Kpi,
  Loading,
  Notice,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay, count } from '@/lib/client/format';
import { MODE } from '@/lib/client/labels';

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const KIND = {
  worked: '',
  leave: 'Leave',
  holiday: 'Holiday',
  day_off: 'Day off',
  missing: 'No check-in',
  future: '',
};
const shift = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
};
const monthName = (m: string) =>
  new Date(`${m}-01T12:00:00Z`).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });

export default function Attendance() {
  const me = useMe();
  const may = useMay();
  const team = may('GET /admin/people/attendance/today');
  const { values: f, set } = useFilters(['month', 'employeeId']);
  const now = useData<AttendanceToday>(team ? 'people/attendance/today' : null);
  const fixes = useData<AttendanceFixView[]>('people/attendance/fixes');
  const who = f.employeeId || me?.employeeId;
  const view = useData<AttendanceView>(who ? withQuery('people/attendance', f) : null);
  const [fix, setFix] = useState<string | null>(null);
  const [decide, setDecide] = useState<AttendanceFixView | null>(null);
  const month = f.month || todayIst().slice(0, 7);
  const own = !f.employeeId || f.employeeId === me?.employeeId;
  const waiting = fixes.data?.filter((x) => x.mayDecide) ?? [];
  const mine = fixes.data?.filter((x) => x.employee.id === me?.employeeId) ?? [];
  return (
    <>
      <PageHeader
        title="Attendance"
        lead="Check in, check out. Location, screen and keyboard are never watched."
        actions={
          me?.employeeId && <Button onClick={() => setFix(todayIst())}>Ask for a correction</Button>
        }
      />
      <div className="stack loose">
        {waiting.length > 0 && (
          <Card title="Corrections to decide" flush>
            <ul className="mini-list">
              {waiting.map((x) => (
                <li key={x.id}>
                  <div>
                    <span className="strong">{x.employee.name}</span>, {calendarDay(x.day, true)},{' '}
                    {x.in} to {x.out}
                    <p className="muted small">{x.note}</p>
                  </div>
                  <Button size="sm" onClick={() => setDecide(x)}>
                    Decide<span className="sr-only"> for {x.employee.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {team && (
          <div className="stack tight">
            <h2>The team today</h2>
            <ListView
              items={now.data?.rows ?? []}
              state={now.error ? 'error' : now.data ? 'ready' : 'loading'}
              error={now.error}
              reload={now.reload}
              more={null}
              caption="The team today"
              rowKey={(r) => r.employee.id}
              empty="Nobody to show"
              emptyIcon={UsersRound}
              emptyNote="People you may decide for appear here."
              columns={[
                {
                  label: 'Person',
                  cell: (r) => (
                    <>
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() => set({ employeeId: r.employee.id })}
                      >
                        {r.employee.name}
                      </button>
                      <div className="muted small">{r.employee.department}</div>
                    </>
                  ),
                },
                { label: 'Now', cell: (r) => <Status kind="attendance" value={r.state} /> },
                { label: 'In', cell: (r) => timeOf(r.in) },
                { label: 'Out', cell: (r) => timeOf(r.out) },
                { label: 'Where', wide: true, cell: (r) => (r.mode ? MODE[r.mode] : '—') },
              ]}
            />
          </div>
        )}
        {who && (
          <Card
            title={own ? 'Your month' : `The month of ${view.data?.employee.name ?? '…'}`}
            action={
              <div className="row tight">
                {!own && (
                  <Button size="sm" onClick={() => set({ employeeId: '' })}>
                    {me?.employeeId ? 'Back to mine' : 'Close'}
                  </Button>
                )}
                <span className="month-nav">
                  <Button
                    size="sm"
                    icon={ChevronLeft}
                    aria-label="Month before"
                    onClick={() => set({ month: shift(month, -1) })}
                  />
                  <span className="strong">{monthName(month)}</span>
                  <Button
                    size="sm"
                    icon={ChevronRight}
                    aria-label="Next month"
                    disabled={month >= todayIst().slice(0, 7)}
                    onClick={() => set({ month: shift(month, 1) })}
                  />
                </span>
              </div>
            }
          >
            {view.error ? (
              <ErrorState message={view.error} retry={view.reload} />
            ) : !view.data ? (
              <Loading rows={4} />
            ) : (
              <Month data={view.data} own={own} onFix={own ? setFix : null} onDone={view.reload} />
            )}
          </Card>
        )}
        {!who && !team && (
          <Notice>You have no employee record, so there is nothing to show.</Notice>
        )}
        {mine.length > 0 && (
          <Card title="Your corrections" flush>
            <ul className="mini-list">
              {mine.map((x) => (
                <li key={x.id}>
                  <div>
                    {calendarDay(x.day, true)}, {x.in} to {x.out}
                    <p className="muted small">{x.decisionNote ?? x.note}</p>
                  </div>
                  <Status kind="request" value={x.status} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      {fix && (
        <FixForm
          day={fix}
          onClose={() => setFix(null)}
          onDone={() => {
            fixes.reload();
            view.reload();
          }}
        />
      )}
      {decide && (
        <DecideForm
          title={`Correction for ${decide.employee.name}`}
          lead={`${calendarDay(decide.day, true)}, ${decide.in} to ${decide.out}, ${MODE[decide.mode]}`}
          note={decide.note}
          path={`people/attendance/fixes/${decide.id}`}
          onClose={() => setDecide(null)}
          onDone={() => {
            fixes.reload();
            now.reload();
          }}
        />
      )}
    </>
  );
}

function Month(props: {
  data: AttendanceView;
  own: boolean;
  onFix: ((day: string) => void) | null;
  onDone: () => void;
}) {
  const { data: v, own, onFix } = props;
  const today = todayIst();
  // Monday first; empty places before the first day. Days from before someone was here stay empty.
  const [year, month] = v.month.split('-').map(Number) as [number, number];
  const before = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const known = new Map(v.days.map((d) => [d.day, d]));
  const days = Array.from({ length: new Date(Date.UTC(year, month, 0)).getUTCDate() }, (_, i) => {
    const day = `${v.month}-${String(i + 1).padStart(2, '0')}`;
    return { day, d: known.get(day) };
  });
  return (
    <div className="stack">
      {own && v.month === today.slice(0, 7) && (
        <CheckInOut today={v.today} leave={null} onDone={props.onDone} />
      )}
      <div className="kpis tight">
        <Kpi
          label="Days worked"
          value={`${count(v.totals.worked)} of ${count(v.totals.workdays)}`}
        />
        <Kpi label="Hours" icon={Clock3} value={hours(v.totals.minutes)} />
        <Kpi label="Leave" value={count(v.totals.leave)} />
        <Kpi label="No check-in" value={count(v.totals.missing)} />
      </div>
      <div className="month">
        {WEEK.map((w) => (
          <span key={w} className="wd">
            {w}
          </span>
        ))}
        {Array.from({ length: before }, (_, i) => (
          <span key={i} className="blank" />
        ))}
        {days.map(({ day, d }) => (
          <div key={day} className={`d ${d?.kind ?? 'future'}${day === today ? ' today' : ''}`}>
            <span className="n">
              <span className="sr-only">{calendarDay(day, true)}: </span>
              <span aria-hidden>{Number(day.slice(8))}</span>
            </span>
            {d?.in ? (
              <span>
                {timeOf(d.in)} to {d.out ? timeOf(d.out) : 'now'}
                {d.minutes !== null && <span className="small"> ({hours(d.minutes)})</span>}
              </span>
            ) : (
              d && (
                <span>
                  {KIND[d.kind]}
                  {d.note && ` ${d.note}`}
                </span>
              )
            )}
            {onFix && d?.kind === 'missing' && (
              <button type="button" className="link-btn" onClick={() => onFix(day)}>
                Correct<span className="sr-only"> {calendarDay(day)}</span>
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function FixForm(props: { day: string; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ day: props.day, in: '09:30', out: '18:00', note: '' });
  const [mode, setMode] = useState('office');
  return (
    <ConfirmAction
      title="Ask for a correction"
      lead="Forgot to check in or out? Your lead or HR confirms the right times."
      label="Send"
      path="people/attendance/fixes"
      minReason={0}
      body={() =>
        f.in >= f.out ? 'The end is before the start.' : { ...f, note: f.note.trim(), mode }
      }
      done="Sent. You get a notice when it is decided."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <div className="form-grid">
        <DateField
          label="Day"
          value={f.day}
          max={todayIst()}
          onChange={(day) => setF({ ...f, day })}
        />
        <SelectField
          label="Where"
          value={mode}
          onChange={setMode}
          options={WORK_MODES.map((m) => [m, MODE[m]!] as const)}
        />
        <TextField
          label="Came at"
          type="time"
          value={f.in}
          onChange={(v) => setF({ ...f, in: v })}
        />
        <TextField
          label="Left at"
          type="time"
          value={f.out}
          onChange={(v) => setF({ ...f, out: v })}
        />
        <TextField
          label="What happened"
          area
          max={500}
          required
          value={f.note}
          onChange={(note) => setF({ ...f, note })}
        />
      </div>
    </ConfirmAction>
  );
}
