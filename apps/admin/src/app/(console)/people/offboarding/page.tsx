'use client';

import { type HiringView, type ResignationView, todayIst } from '@xatu/shared';
import { DoorOpen } from 'lucide-react';
import { useState } from 'react';
import { orNull, PersonSelect, TextField, useOrg, usePost } from '@/components/people/bits';
import { Checklists } from '@/components/people/checklists';
import { useMay, useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { DateField } from '@/components/ui/filters';
import {
  Button,
  Card,
  Empty,
  ErrorState,
  Loading,
  Notice,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay, day } from '@/lib/client/format';

export default function Offboarding() {
  const me = useMe();
  const manages = useMay()('POST /admin/people/resignations/:id/decide');
  const { data, error, reload } = useData<ResignationView[]>('people/resignations');
  const lists = useData<HiringView>(manages ? 'people/hiring' : null);
  const { data: org } = useOrg();
  const { post, busy } = usePost();
  const [open, setOpen] = useState<'resign' | 'start' | null>(null);
  const [decide, setDecide] = useState<ResignationView | null>(null);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const all = () => {
    reload();
    lists.reload();
  };
  const mine = data.filter((r) => r.mine);
  const others = data.filter((r) => !r.mine);
  const waits = mine.some((r) => r.status === 'submitted' || r.status === 'accepted');
  const leaving = lists.data?.checklists.filter((c) => c.kind === 'offboarding') ?? [];
  const row = (r: ResignationView) => (
    <li key={r.id}>
      <div>
        <span className="strong">{r.mine ? 'Your resignation' : r.employee.name}</span>
        <p className="small">
          {r.lastDay
            ? `Last day ${calendarDay(r.lastDay, true)}`
            : `Asks to leave on ${calendarDay(r.askedLastDay, true)}`}
          , handed in {day(r.createdAt)}
        </p>
        <p className="muted small pre">{r.reason}</p>
        {r.note && <p className="small pre">Answer: {r.note}</p>}
      </div>
      <div className="end row tight">
        <Status kind="resignation" value={r.status} />
        {r.mine && r.status === 'submitted' && (
          <Button
            size="sm"
            busy={busy !== null}
            onClick={() =>
              void post(`people/resignations/${r.id}/withdraw`, {}, 'Taken back', reload)
            }
          >
            Take it back
          </Button>
        )}
        {!r.mine && manages && r.status === 'submitted' && (
          <Button size="sm" onClick={() => setDecide(r)}>
            Decide<span className="sr-only"> for {r.employee.name}</span>
          </Button>
        )}
      </div>
    </li>
  );
  return (
    <>
      <PageHeader
        title="Resignation and offboarding"
        lead={
          manages
            ? 'Confidential. A calm, complete goodbye: every step, and access ended on the right day.'
            : 'Only HR reads what you write here.'
        }
        actions={
          <>
            {manages && (
              <Button disabled={!org} onClick={() => setOpen('start')}>
                Start offboarding
              </Button>
            )}
            {me?.employeeId && !waits && (
              <Button onClick={() => setOpen('resign')}>Hand in a resignation</Button>
            )}
          </>
        }
      />
      <div className="stack loose">
        {mine.length > 0 && (
          <Card title="Yours" flush>
            <ul className="mini-list">{mine.map(row)}</ul>
          </Card>
        )}
        {manages && (
          <Card title="Resignations" flush>
            {others.length === 0 ? (
              <Empty small icon={DoorOpen} title="Nobody is leaving">
                A resignation appears here as soon as someone hands it in.
              </Empty>
            ) : (
              <ul className="mini-list">{others.map(row)}</ul>
            )}
          </Card>
        )}
        {leaving.length > 0 && <Checklists lists={leaving} onDone={all} />}
        {!manages && mine.length === 0 && (
          <Notice>
            Thinking about leaving? You can also talk to HR first, under Feedback and HR requests.
          </Notice>
        )}
      </div>
      {open === 'resign' && <ResignForm onClose={() => setOpen(null)} onDone={reload} />}
      {open === 'start' && org && (
        <StartForm people={org.people} onClose={() => setOpen(null)} onDone={all} />
      )}
      {decide && <DecideResignation r={decide} onClose={() => setDecide(null)} onDone={all} />}
    </>
  );
}

function ResignForm(props: { onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState('');
  const [lastDay, setLastDay] = useState('');
  return (
    <ConfirmAction
      title="Hand in a resignation"
      lead="HR gets a notice. You can take it back until it is answered."
      label="Hand it in"
      danger
      path="people/resignations"
      minReason={0}
      body={() => (lastDay ? { reason: reason.trim(), lastDay } : 'Choose your last day.')}
      done="Handed in. HR will answer you."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <DateField
        label="Last day you would work"
        value={lastDay}
        min={todayIst()}
        onChange={setLastDay}
      />
      <TextField label="Why" area required max={2000} value={reason} onChange={setReason} />
    </ConfirmAction>
  );
}

function StartForm(props: {
  people: { id: string; name: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [employeeId, setEmployee] = useState('');
  const [lastDay, setLastDay] = useState('');
  return (
    <ConfirmAction
      title="Start offboarding"
      lead="For someone who leaves without a resignation here. An accepted resignation starts it by itself."
      label="Start offboarding"
      path="people/checklists"
      minReason={0}
      body={() => {
        if (!employeeId) return 'Choose who leaves.';
        return lastDay ? { employeeId, kind: 'offboarding', lastDay } : 'Choose their last day.';
      }}
      done="Offboarding started"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <PersonSelect
        label="Who leaves"
        value={employeeId}
        onChange={setEmployee}
        people={props.people}
        none="Choose a person"
      />
      <DateField label="Last day" value={lastDay} onChange={setLastDay} />
    </ConfirmAction>
  );
}

function DecideResignation(props: { r: ResignationView; onClose: () => void; onDone: () => void }) {
  const { r } = props;
  const [accept, setAccept] = useState(true);
  const [lastDay, setLastDay] = useState(r.askedLastDay);
  const [note, setNote] = useState('');
  return (
    <ConfirmAction
      title={`Resignation of ${r.employee.name}`}
      lead={`Asks to leave on ${calendarDay(r.askedLastDay, true)}`}
      label={accept ? 'Accept' : 'Don’t accept'}
      danger={!accept}
      path={`people/resignations/${r.id}/decide`}
      minReason={0}
      body={() =>
        !accept && !note.trim()
          ? 'Say why, so they know what to do.'
          : { accept, lastDay, note: orNull(note) }
      }
      done="Answered. They get a notice."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <blockquote className="quote pre">{r.reason}</blockquote>
      <fieldset className="choices row">
        <legend>Your answer</legend>
        {[true, false].map((v) => (
          <label key={String(v)} className="choice">
            <input
              type="radio"
              name="accept"
              checked={accept === v}
              onChange={() => setAccept(v)}
            />
            <span>
              {v ? 'Accept' : 'Don’t accept'}
              <small>
                {v ? 'Notice period and the offboarding list start' : 'Nothing changes for them'}
              </small>
            </span>
          </label>
        ))}
      </fieldset>
      {accept && (
        <DateField label="Last day" value={lastDay} min={todayIst()} onChange={setLastDay} />
      )}
      <TextField
        label="A few words for them"
        area
        max={1000}
        value={note}
        onChange={setNote}
        required={!accept}
      />
    </ConfirmAction>
  );
}
