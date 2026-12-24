'use client';

import {
  type FileRef,
  type LeaveView,
  type MyLeave,
  type PeopleSettingsView,
  todayIst,
} from '@xatu/shared';
import { CalendarOff, Plus } from 'lucide-react';
import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { CheckField, FileLink, FilePicker, TextField, usePost } from '@/components/people/bits';
import { DecideForm } from '@/components/people/decide-form';
import { useMay, useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { DateField, SelectField } from '@/components/ui/filters';
import { Button, Card, Kpi, Notice, PageHeader, Status } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay, plural } from '@/lib/client/format';

const span = (l: LeaveView) =>
  l.from === l.to
    ? calendarDay(l.from, true)
    : `${calendarDay(l.from, true)} to ${calendarDay(l.to, true)}`;
const days = (n: number) => (n === 0.5 ? 'Half a day' : plural(n, 'day'));

export default function Leave() {
  const me = useMe();
  const may = useMay();
  const mine = useData<MyLeave>(me?.employeeId ? 'people/leave' : null);
  const team = useData<LeaveView[]>(
    may('GET /admin/people/leave/team') ? 'people/leave/team' : null,
  );
  const settings = useData<PeopleSettingsView>('people/settings');
  const { post, busy } = usePost();
  const [ask, setAsk] = useState(false);
  const [decide, setDecide] = useState<LeaveView | null>(null);
  const reload = () => {
    mine.reload();
    team.reload();
  };
  const waiting = team.data?.filter((l) => l.mayDecide) ?? [];
  const others = team.data?.filter((l) => !l.mayDecide) ?? [];
  const coming = settings.data?.holidays.filter((h) => h.day >= todayIst()).slice(0, 8) ?? [];
  return (
    <>
      <PageHeader
        title="Leave"
        lead="Ask here; your lead or HR answers. Time off is part of good work."
        actions={
          me?.employeeId && (
            <Button
              variant="primary"
              icon={Plus}
              disabled={!mine.data}
              onClick={() => setAsk(true)}
            >
              Ask for leave
            </Button>
          )
        }
      />
      <div className="stack loose">
        {waiting.length > 0 && (
          <Card title="Requests to decide" flush>
            <ul className="mini-list">
              {waiting.map((l) => (
                <li key={l.id}>
                  <div>
                    <span className="strong">{l.employee.name}</span>, {l.type}
                    <p className="small">
                      {span(l)}, {days(l.days)}
                    </p>
                  </div>
                  <Button size="sm" onClick={() => setDecide(l)}>
                    Decide<span className="sr-only"> for {l.employee.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {mine.data && (
          <>
            <div className="kpis">
              {mine.data.balances.map((b) => (
                <Kpi
                  key={b.type.id}
                  label={`${b.type.name}${b.type.paid ? '' : ' (unpaid)'}`}
                  value={b.left === null ? 'No limit' : `${b.left} left`}
                  note={`${b.used} taken${b.waiting ? `, ${b.waiting} waiting` : ''} in ${mine.data!.year}`}
                />
              ))}
            </div>
            {mine.data.balances.length === 0 && (
              <Notice>HR has not set up any kind of leave yet.</Notice>
            )}
          </>
        )}
        {me?.employeeId && (
          <div className="stack tight">
            <h2>Your requests</h2>
            <ListView
              items={mine.data?.requests ?? []}
              state={mine.error ? 'error' : mine.data ? 'ready' : 'loading'}
              error={mine.error}
              reload={mine.reload}
              more={null}
              caption="Your leave requests"
              rowKey={(l) => l.id}
              empty="No leave asked for yet"
              emptyIcon={CalendarOff}
              columns={[
                { label: 'Kind', cell: (l) => l.type },
                {
                  label: 'When',
                  cell: (l) => (
                    <>
                      {span(l)}
                      <div className="muted small">{days(l.days)}</div>
                    </>
                  ),
                },
                {
                  label: 'Answer',
                  cell: (l) => (
                    <>
                      <Status kind="request" value={l.status} />
                      {l.decisionNote && <div className="small">{l.decisionNote}</div>}
                    </>
                  ),
                },
                {
                  label: 'By',
                  wide: true,
                  cell: (l) => l.decidedByName ?? '—',
                },
                {
                  label: '',
                  end: true,
                  cell: (l) =>
                    (l.status === 'pending' ||
                      (l.status === 'approved' && l.from > todayIst())) && (
                      <Button
                        size="sm"
                        busy={busy === `people/leave/${l.id}/cancel`}
                        onClick={() =>
                          void post(`people/leave/${l.id}/cancel`, {}, 'Leave cancelled', reload)
                        }
                      >
                        Cancel leave
                      </Button>
                    ),
                },
              ]}
            />
          </div>
        )}
        <div className="grid cols-2 top">
          {others.length > 0 && (
            <Card title="Leave in the team" flush>
              <ul className="mini-list">
                {others.map((l) => (
                  <li key={l.id}>
                    <div>
                      <span className="strong">{l.employee.name}</span>, {l.type}
                      <p className="muted small">
                        {span(l)}, {days(l.days)}
                      </p>
                    </div>
                    <Status kind="request" value={l.status} />
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card title="Holidays" flush>
            {coming.length === 0 ? (
              <p className="card-note">No holidays are entered yet.</p>
            ) : (
              <ul className="mini-list">
                {coming.map((h) => (
                  <li key={h.id}>
                    <span>{h.name}</span>
                    <span className="end">{calendarDay(h.day, true)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      {ask && mine.data && (
        <AskForm leave={mine.data} onClose={() => setAsk(false)} onDone={reload} />
      )}
      {decide && (
        <DecideForm
          title={`Leave for ${decide.employee.name}`}
          lead={`${decide.type}, ${span(decide)}, ${days(decide.days).toLowerCase()}`}
          note={decide.reason}
          path={`people/leave/${decide.id}/decide`}
          onClose={() => setDecide(null)}
          onDone={reload}
        >
          {decide.file && <FileLink file={decide.file} />}
        </DecideForm>
      )}
    </>
  );
}

function AskForm(props: { leave: MyLeave; onClose: () => void; onDone: () => void }) {
  const types = props.leave.balances.filter((b) => b.type.active);
  const [f, setF] = useState({ typeId: types[0]?.type.id ?? '', from: '', to: '', reason: '' });
  const [halfDay, setHalf] = useState(false);
  const [files, setFiles] = useState<FileRef[]>([]);
  const one = f.from !== '' && (f.to === '' || f.to === f.from);
  return (
    <ConfirmAction
      title="Ask for leave"
      label="Send request"
      path="people/leave"
      minReason={0}
      body={() => {
        if (!f.typeId) return 'HR has to set up a kind of leave first.';
        if (!f.from) return 'Choose the first day.';
        return {
          ...f,
          to: f.to || f.from,
          reason: f.reason.trim(),
          halfDay: halfDay && one,
          fileId: files[0]?.id ?? null,
        };
      }}
      done="Sent. You get a notice when it is decided."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="Kind of leave"
        value={f.typeId}
        onChange={(typeId) => setF({ ...f, typeId })}
        options={types.map(
          (b) =>
            [b.type.id, b.left === null ? b.type.name : `${b.type.name} (${b.left} left)`] as const,
        )}
      />
      <div className="form-grid">
        <DateField label="First day" value={f.from} onChange={(from) => setF({ ...f, from })} />
        <DateField
          label="Last day"
          value={f.to || f.from}
          min={f.from}
          onChange={(to) => setF({ ...f, to })}
        />
      </div>
      {one && (
        <CheckField checked={halfDay} onChange={setHalf}>
          Only half of the day
        </CheckField>
      )}
      <TextField
        label="Why"
        area
        required
        max={1000}
        value={f.reason}
        hint="Only the person who decides reads this. Days off and holidays are not counted."
        onChange={(reason) => setF({ ...f, reason })}
      />
      <FilePicker label="Add a document" files={files} onChange={setFiles} max={1} />
    </ConfirmAction>
  );
}
