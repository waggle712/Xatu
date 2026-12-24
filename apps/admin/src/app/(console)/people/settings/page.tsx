'use client';

import {
  LEADERBOARD_FOR,
  type LeaveTypeView,
  type PeopleSettingsView,
  TASK_DIFFICULTIES,
} from '@xatu/shared';
import { Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { CheckField, TextField } from '@/components/people/bits';
import { ConfirmAction } from '@/components/ui/confirm';
import { DateField, SelectField } from '@/components/ui/filters';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Facts,
  Loading,
  Notice,
  PageHeader,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay, plural } from '@/lib/client/format';
import { DIFFICULTY } from '@/lib/client/labels';

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const FOR = {
  everyone: 'Everyone in the team',
  leads: 'Only people who lead others',
  nobody: 'Nobody',
};
type Part = 'work' | 'points' | 'steps';

export default function HrSettings() {
  const { data: s, error, reload } = useData<PeopleSettingsView>('people/settings');
  const [part, setPart] = useState<Part | null>(null);
  const [type, setType] = useState<LeaveTypeView | 'new' | null>(null);
  const [holiday, setHoliday] = useState<PeopleSettingsView['holidays'][number] | 'new' | null>(
    null,
  );
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!s) return <Loading />;
  const change = (p: Part) => (
    <Button size="sm" icon={Pencil} onClick={() => setPart(p)}>
      Change
    </Button>
  );
  const steps = (list: string[]) =>
    list.length === 0 ? (
      <p className="muted">No steps yet.</p>
    ) : (
      <ol className="numbered">
        {list.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
    );
  return (
    <>
      <PageHeader
        title="HR settings"
        lead="The rules the team pages follow. A change counts from now on, never backwards."
      />
      <div className="grid cols-2 top">
        <Card title="Working days" action={change('work')}>
          <Facts
            items={[
              ['Days', s.workdays.map((d) => DAYS[d]).join(', ')],
              ['Hours', `${s.dayStart} to ${s.dayEnd}`],
              ['Leaderboard is for', FOR[s.leaderboardFor]],
            ]}
          />
        </Card>
        <Card title="Points for each difficulty" action={change('points')}>
          <Facts
            items={TASK_DIFFICULTIES.map((d) => [DIFFICULTY[d]!, plural(s.points[d], 'point')])}
          />
          <p className="muted small" style={{ marginTop: '0.75rem' }}>
            Points have no cash value. Rewards for points are not open.
          </p>
        </Card>
        <Card
          title="Kinds of leave"
          action={
            <Button size="sm" icon={Plus} onClick={() => setType('new')}>
              Add
            </Button>
          }
          flush
        >
          {s.leaveTypes.length === 0 ? (
            <p className="card-note">None yet. Nobody can ask for leave until you add one.</p>
          ) : (
            <ul className="mini-list">
              {s.leaveTypes.map((t) => (
                <li key={t.id}>
                  <div>
                    {t.name} {!t.active && <Badge>Not used any more</Badge>}
                    <p className="muted small">
                      {t.yearlyDays === null
                        ? 'No yearly limit'
                        : `${plural(t.yearlyDays, 'day')} a year`}
                      , {t.paid ? 'paid' : 'unpaid'}
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setType(t)}>
                    Change<span className="sr-only"> {t.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card
          title="Holidays"
          action={
            <Button size="sm" icon={Plus} onClick={() => setHoliday('new')}>
              Add
            </Button>
          }
          flush
        >
          {s.holidays.length === 0 ? (
            <p className="card-note">None yet. A holiday is never counted as leave.</p>
          ) : (
            <ul className="mini-list">
              {s.holidays.map((h) => (
                <li key={h.id}>
                  <div>
                    {h.name}
                    <p className="muted small">{calendarDay(h.day, true)}</p>
                  </div>
                  <Button size="sm" onClick={() => setHoliday(h)}>
                    Remove<span className="sr-only"> {h.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Steps when someone joins" action={change('steps')}>
          {steps(s.onboarding)}
        </Card>
        <Card title="Steps when someone leaves" action={change('steps')}>
          {steps(s.offboarding)}
        </Card>
      </div>
      {part && <SettingsForm s={s} part={part} onClose={() => setPart(null)} onDone={reload} />}
      {type && (
        <LeaveTypeForm
          type={type === 'new' ? null : type}
          onClose={() => setType(null)}
          onDone={reload}
        />
      )}
      {holiday === 'new' && <HolidayForm onClose={() => setHoliday(null)} onDone={reload} />}
      {holiday && holiday !== 'new' && (
        <ConfirmAction
          title={`Remove ${holiday.name}`}
          lead={`${calendarDay(holiday.day, true)} becomes a normal day.`}
          label="Remove holiday"
          danger
          path={`people/holidays/${holiday.id}/remove`}
          body={(reason) => ({ reason })}
          done="Holiday removed"
          onClose={() => setHoliday(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

const TITLES: Record<Part, string> = {
  work: 'Working days',
  points: 'Points for each difficulty',
  steps: 'Steps when someone joins or leaves',
};

function SettingsForm(props: {
  s: PeopleSettingsView;
  part: Part;
  onClose: () => void;
  onDone: () => void;
}) {
  const { s, part } = props;
  const [workdays, setWorkdays] = useState(s.workdays);
  const [dayStart, setStart] = useState(s.dayStart);
  const [dayEnd, setEnd] = useState(s.dayEnd);
  const [board, setBoard] = useState(s.leaderboardFor);
  const [points, setPoints] = useState<Record<string, string>>(
    Object.fromEntries(TASK_DIFFICULTIES.map((d) => [d, String(s.points[d])])),
  );
  const [onboarding, setOn] = useState(s.onboarding.join('\n'));
  const [offboarding, setOff] = useState(s.offboarding.join('\n'));
  const lines = (t: string) =>
    t
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
  return (
    <ConfirmAction
      title={TITLES[part]}
      label="Save"
      path="people/settings"
      body={(reason) => ({
        leaderboardFor: board,
        workdays: [...workdays].sort(),
        dayStart,
        dayEnd,
        points: Object.fromEntries(TASK_DIFFICULTIES.map((d) => [d, Number(points[d])])),
        onboarding: lines(onboarding),
        offboarding: lines(offboarding),
        reason,
      })}
      done="Settings saved"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      {part === 'work' && (
        <>
          <fieldset className="choices">
            <legend>Days people work</legend>
            <div className="row">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => (
                <CheckField
                  key={d}
                  checked={workdays.includes(d)}
                  onChange={(on) =>
                    setWorkdays(on ? [...workdays, d] : workdays.filter((x) => x !== d))
                  }
                >
                  {DAYS[d]}
                </CheckField>
              ))}
            </div>
          </fieldset>
          <div className="form-grid">
            <TextField label="Day starts" type="time" value={dayStart} onChange={setStart} />
            <TextField label="Day ends" type="time" value={dayEnd} onChange={setEnd} />
          </div>
          <SelectField
            label="Who sees the leaderboard"
            value={board}
            onChange={(v) => setBoard(v as typeof board)}
            options={LEADERBOARD_FOR.map((k) => [k, FOR[k]] as const)}
          />
        </>
      )}
      {part === 'points' && (
        <>
          <Notice>Tasks already given keep the points they have.</Notice>
          <div className="form-grid">
            {TASK_DIFFICULTIES.map((d) => (
              <TextField
                key={d}
                label={DIFFICULTY[d]!}
                type="number"
                min={0}
                top={500}
                required
                value={points[d]!}
                onChange={(v) => setPoints({ ...points, [d]: v })}
              />
            ))}
          </div>
        </>
      )}
      {part === 'steps' && (
        <>
          <Notice>One step on each line. Lists already started keep their steps.</Notice>
          <TextField label="When someone joins" area value={onboarding} onChange={setOn} />
          <TextField label="When someone leaves" area value={offboarding} onChange={setOff} />
        </>
      )}
    </ConfirmAction>
  );
}

function LeaveTypeForm(props: {
  type: LeaveTypeView | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = props.type;
  const [name, setName] = useState(t?.name ?? '');
  const [limit, setLimit] = useState(t?.yearlyDays?.toString() ?? '');
  const [paid, setPaid] = useState(t?.paid ?? true);
  const [active, setActive] = useState(t?.active ?? true);
  return (
    <ConfirmAction
      title={t ? `Change ${t.name}` : 'Add a kind of leave'}
      label={t ? 'Save changes' : 'Add'}
      path={t ? `people/leave-types/${t.id}` : 'people/leave-types'}
      body={(reason) => ({
        name: name.trim(),
        yearlyDays: limit.trim() === '' ? null : Number(limit),
        paid,
        active,
        reason,
      })}
      done={t ? 'Saved' : 'Added'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField
        label="Name"
        value={name}
        max={60}
        required
        placeholder="Casual leave"
        onChange={setName}
      />
      <TextField
        label="Days a year"
        type="number"
        min={0}
        top={365}
        step={0.5}
        value={limit}
        hint="Empty: no yearly limit."
        onChange={setLimit}
      />
      <CheckField checked={paid} onChange={setPaid}>
        Paid leave
      </CheckField>
      {t && (
        <CheckField checked={active} onChange={setActive}>
          Can be asked for
        </CheckField>
      )}
    </ConfirmAction>
  );
}

function HolidayForm(props: { onClose: () => void; onDone: () => void }) {
  const [day, setDay] = useState('');
  const [name, setName] = useState('');
  return (
    <ConfirmAction
      title="Add a holiday"
      label="Add holiday"
      path="people/holidays"
      body={(reason) => (day ? { day, name: name.trim(), reason } : 'Choose the day.')}
      done="Holiday added"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField
        label="Name"
        value={name}
        max={80}
        required
        placeholder="Pongal"
        onChange={setName}
      />
      <DateField label="Day" value={day} onChange={setDay} />
    </ConfirmAction>
  );
}
