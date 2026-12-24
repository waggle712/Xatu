'use client';

import { CASE_STATUSES, type CaseDetail, type CaseRow } from '@xatu/shared';
import { MessagesSquare, Plus } from 'lucide-react';
import { useState } from 'react';
import { CheckField, TextField, usePost } from '@/components/people/bits';
import { useMay, useMe } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField, useFilters } from '@/components/ui/filters';
import {
  Button,
  Card,
  Empty,
  ErrorState,
  Loading,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago } from '@/lib/client/format';
import { statusLabel } from '@/lib/client/labels';

const KIND = { feedback: 'Feedback', hr_request: 'HR request' };

export default function Feedback() {
  const me = useMe();
  const manages = useMay()('POST /admin/people/cases/:id/status');
  const { data, error, reload } = useData<CaseRow[]>('people/cases');
  const { values: f, set } = useFilters(['open']);
  const [write, setWrite] = useState(false);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  return (
    <>
      <PageHeader
        title="Feedback and HR requests"
        lead={
          manages
            ? 'Confidential. Opening one is written in the audit log.'
            : 'Only you and HR can read what you write here.'
        }
        actions={
          me?.employeeId && (
            <Button variant="primary" icon={Plus} onClick={() => setWrite(true)}>
              Write to HR
            </Button>
          )
        }
      />
      {data.length === 0 ? (
        <Card>
          <Empty icon={MessagesSquare} title="Nothing here yet">
            Ask HR for something, or say what could be better. Feedback can be sent without your
            name.
          </Empty>
        </Card>
      ) : (
        <div className="workspace">
          <div className="card queue">
            {data.map((c) => (
              <button
                key={c.id}
                type="button"
                className="queue-item"
                aria-current={f.open === c.id}
                onClick={() => set({ open: c.id })}
              >
                <span className="grow">
                  <span className="strong">{c.subject}</span>
                  <span className="muted small" style={{ display: 'block' }}>
                    {c.code}, {KIND[c.kind]}, {c.mine ? 'from you' : (c.from?.name ?? 'no name')},{' '}
                    {ago(c.updatedAt)}
                  </span>
                </span>
                <Status kind="case" value={c.status} />
              </button>
            ))}
          </div>
          <div className="detail">
            {f.open ? (
              <Conversation key={f.open} id={f.open} onChange={reload} />
            ) : (
              <Card>
                <Empty icon={MessagesSquare} title="Choose one from the list">
                  The whole conversation opens here.
                </Empty>
              </Card>
            )}
          </div>
        </div>
      )}
      {write && (
        <WriteForm
          onClose={() => setWrite(false)}
          onDone={(r) => {
            reload();
            if (r.id) set({ open: r.id });
          }}
        />
      )}
    </>
  );
}

function Conversation({ id, onChange }: { id: string; onChange: () => void }) {
  // HR opening one is written down, so it is not opened again by itself.
  const { data: c, error, reload } = useData<CaseDetail>(`people/cases/${id}`, { live: false });
  const { post, busy } = usePost();
  const [text, setText] = useState('');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!c) return <Loading />;
  const done = () => {
    setText('');
    reload();
    onChange();
  };
  const canReply = c.status !== 'closed' && (c.mine || c.from !== null);
  return (
    <Card
      title={c.subject}
      note={`${c.code}, ${KIND[c.kind]}, ${c.mine ? 'from you' : (c.from?.name ?? 'sent without a name')}`}
      action={
        c.maySetStatus ? (
          <SelectField
            label="Status"
            value={c.status}
            onChange={(status) =>
              void post(`people/cases/${id}/status`, { status }, 'Status changed', done)
            }
            options={CASE_STATUSES.map((s) => [s, statusLabel('case', s).label] as const)}
          />
        ) : (
          <Status kind="case" value={c.status} />
        )
      }
    >
      <div className="stack">
        {c.messages.map((m) => (
          <div key={m.id} className={m.fromHr ? 'bubble maker' : 'bubble'}>
            <p className="pre">{m.text}</p>
            <p className="muted small">
              {m.fromHr ? `HR${m.name ? `, ${m.name}` : ''}` : (m.name ?? 'No name')}, {when(m.at)}
            </p>
          </div>
        ))}
        {canReply ? (
          <form
            className="stack tight comment"
            onSubmit={(e) => {
              e.preventDefault();
              void post(`people/cases/${id}/reply`, { text: text.trim() }, 'Sent', done);
            }}
          >
            <TextField label="Reply" area max={5000} required value={text} onChange={setText} />
            <div className="modal-actions">
              <Button type="submit" variant="primary" busy={busy !== null} disabled={!text.trim()}>
                Send reply
              </Button>
            </div>
          </form>
        ) : (
          <p className="muted small">
            {c.status === 'closed'
              ? 'This one is closed.'
              : 'It was sent without a name, so nobody can be answered.'}
          </p>
        )}
      </div>
    </Card>
  );
}

function WriteForm(props: { onClose: () => void; onDone: (r: { id?: string }) => void }) {
  const [kind, setKind] = useState<'feedback' | 'hr_request'>('hr_request');
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  return (
    <ConfirmAction<{ id?: string }>
      title="Write to HR"
      label="Send"
      path="people/cases"
      minReason={0}
      body={() => ({
        kind,
        subject: subject.trim(),
        text: text.trim(),
        anonymous: kind === 'feedback' && anonymous,
      })}
      done="Sent to HR"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="What is it?"
        value={kind}
        onChange={(v) => setKind(v as typeof kind)}
        options={[
          ['hr_request', 'I need something from HR'],
          ['feedback', 'Feedback or an idea'],
        ]}
      />
      <TextField label="Subject" value={subject} max={160} required onChange={setSubject} />
      <TextField label="Text" area value={text} max={5000} required onChange={setText} />
      {kind === 'feedback' && (
        <CheckField checked={anonymous} onChange={setAnonymous}>
          Send it without my name
          <span className="muted small" style={{ display: 'block' }}>
            Your name is not stored at all, so HR can’t answer and you won’t find it in your list.
          </span>
        </CheckField>
      )}
    </ConfirmAction>
  );
}
