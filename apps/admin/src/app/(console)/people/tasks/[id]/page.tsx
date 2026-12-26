'use client';

import { type FileRef, MOVE_NEEDS_NOTE, type TaskDetail, type TaskStatus } from '@xatu/shared';
import { MessageSquare, Pencil, Star } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  FileLink,
  FilePicker,
  orNull,
  Progress,
  TextField,
  useOrg,
  usePost,
} from '@/components/people/bits';
import { Due, taskPoints } from '@/components/people/task-bits';
import { TaskForm } from '@/components/people/task-form';
import { TaskLinks } from '@/components/engineering/bits';
import { useCrumb } from '@/components/shell/topbar';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField } from '@/components/ui/filters';
import {
  Button,
  Card,
  ErrorState,
  Facts,
  Loading,
  Notice,
  PageHeader,
  Status,
  Timeline,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { calendarDay } from '@/lib/client/format';
import { DIFFICULTY, statusLabel } from '@/lib/client/labels';

/** The button for each step, and what the message after it says. */
const MOVES: Partial<Record<TaskStatus, { label: string; done: string; note: string }>> = {
  assigned: { label: 'Give the task', done: 'Task given', note: 'A few words for them' },
  accepted: { label: 'Accept', done: 'You accepted the task', note: 'A few words' },
  in_progress: { label: 'Start working', done: 'Started. Good luck!', note: 'A few words' },
  blocked: {
    label: 'I am blocked',
    done: 'Your reviewer knows you are blocked',
    note: 'What is in the way?',
  },
  submitted: {
    label: 'Hand in for review',
    done: 'Handed in. Your reviewer gets a notice.',
    note: 'What did you do?',
  },
  under_review: { label: 'Start the review', done: 'Review started', note: 'A few words' },
  revision_requested: {
    label: 'Ask for changes',
    done: 'They know what to change',
    note: 'What should be different?',
  },
  approved: { label: 'Approve', done: 'Approved. The points are given.', note: 'A few words' },
  completed: { label: 'Close the task', done: 'Task closed', note: 'A few words' },
  cancelled: { label: 'Cancel the task', done: 'Task cancelled', note: 'Why does it stop?' },
};
/** The step that moves the work forward is the filled button. */
const FORWARD: TaskStatus[] = ['approved', 'submitted', 'in_progress', 'accepted', 'assigned'];

export default function Task() {
  const { id } = useParams<{ id: string }>();
  const { data: t, error, reload } = useData<TaskDetail>(`people/tasks/${id}`);
  const { data: org } = useOrg();
  const { post, busy } = usePost();
  const [move, setMove] = useState<TaskStatus | null>(null);
  const [note, setNote] = useState('');
  const [edit, setEdit] = useState(false);
  useCrumb(t?.code);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!t) return <Loading tall />;
  const main = FORWARD.find((s) => t.may.moves.includes(s));
  const start = (to: TaskStatus) => {
    setNote('');
    // Accepting and starting need no words; the rest opens a small form.
    if (to === 'accepted' || to === 'in_progress' || to === 'under_review')
      void post(`people/tasks/${id}/move`, { to, note: null }, MOVES[to]!.done, reload);
    else setMove(to);
  };
  const waitsFor = t.dependsOn.filter((d) => !['approved', 'completed'].includes(d.status));
  return (
    <>
      <PageHeader
        title={t.title}
        lead={`${t.code}, ${t.department.name}`}
        badges={<Status kind="task" value={t.status} />}
        actions={
          <>
            {t.may.edit && org && (
              <Button icon={Pencil} onClick={() => setEdit(true)}>
                Change
              </Button>
            )}
            {t.may.moves
              .filter((m) => m !== main)
              .map((m) => (
                <Button
                  key={m}
                  variant={m === 'cancelled' ? 'danger' : 'default'}
                  busy={busy !== null}
                  onClick={() => start(m)}
                >
                  {MOVES[m]?.label ?? statusLabel('task', m).label}
                </Button>
              ))}
            {main && (
              <Button variant="primary" busy={busy !== null} onClick={() => start(main)}>
                {t.status === 'submitted' && main === 'in_progress'
                  ? 'Take it back'
                  : t.status === 'blocked' && main === 'in_progress'
                    ? 'Go on working'
                    : MOVES[main]!.label}
              </Button>
            )}
          </>
        }
      />
      <div className="grid main-side">
        <div className="stack loose">
          {waitsFor.length > 0 && (
            <Notice tone="warn">
              Waits for{' '}
              {waitsFor.map((d, i) => (
                <span key={d.id}>
                  {i > 0 && ', '}
                  <Link href={`/people/tasks/${d.id}`}>
                    {d.code} {d.title}
                  </Link>
                </span>
              ))}
              .
            </Notice>
          )}
          <Card title="What to do">
            {t.about ? (
              <p className="pre prose">{t.about}</p>
            ) : (
              <p className="muted">Not described.</p>
            )}
          </Card>
          <Card title="Finished when">
            {t.acceptance ? (
              <p className="pre prose">{t.acceptance}</p>
            ) : (
              <p className="muted">Nothing special is written down. Ask your reviewer if unsure.</p>
            )}
          </Card>
          {t.files.length > 0 && (
            <Card title="Files">
              <div className="row tight">
                {t.files.map((f) => (
                  <FileLink key={f.id} file={f} />
                ))}
              </div>
            </Card>
          )}
          <Card title="History">
            <Timeline
              items={t.events.map((e) => ({
                key: e.id,
                title:
                  e.kind === 'comment' ? (
                    <span className="pre" style={{ fontWeight: 400 }}>
                      {e.text}
                    </span>
                  ) : e.kind === 'created' ? (
                    'Task made'
                  ) : e.kind === 'changed' ? (
                    'Details changed'
                  ) : e.kind === 'progress' ? (
                    (e.text ?? 'Progress changed')
                  ) : (
                    (e.to && statusLabel('task', e.to).label) || 'Changed'
                  ),
                sub: (
                  <>
                    {e.kind !== 'comment' && e.kind !== 'progress' && e.text && (
                      <span className="pre">{e.text}</span>
                    )}
                    <div>
                      {e.byName ?? 'By itself'}, {when(e.at)}
                    </div>
                  </>
                ),
              }))}
            />
            <Comment id={id} onDone={reload} />
          </Card>
        </div>
        <div className="side-col stack loose">
          <Card title="Details">
            <Facts
              items={[
                [
                  'Who does it',
                  t.assignee ? (
                    <Link href={`/people/employees/${t.assignee.id}`}>{t.assignee.name}</Link>
                  ) : (
                    'Nobody yet'
                  ),
                ],
                ['Given by', t.createdByName ?? 'By itself, on its day'],
                ['Priority', <Status key="p" kind="priority" value={t.priority} />],
                ['Difficulty', DIFFICULTY[t.difficulty]],
                [
                  'Points',
                  <span key="pt" className="row tight">
                    <Star size={15} aria-hidden /> {taskPoints(t)}
                  </span>,
                ],
                t.estimateHours !== null && ['Estimated', `${t.estimateHours} hours`],
                !!t.startOn && ['Start', calendarDay(t.startOn, true)],
                ['Deadline', <Due key="d" task={t} />],
                !!t.approvedAt && [
                  'Approved',
                  `${when(t.approvedAt)}${t.approvedByName ? ` by ${t.approvedByName}` : ''}`,
                ],
              ]}
            />
          </Card>
          <Card title="Progress">
            {t.may.progress ? (
              <ProgressForm task={t} onDone={reload} />
            ) : (
              <div className="stack tight">
                <Progress value={t.progress} />
                {t.stage && <p className="small">Step: {t.stage}</p>}
              </div>
            )}
          </Card>
          <TaskLinks id={t.id} />
        </div>
      </div>
      {move && (
        <ConfirmAction
          title={`${MOVES[move]!.label}: ${t.title}`}
          label={MOVES[move]!.label}
          danger={move === 'cancelled'}
          minReason={0}
          path={`people/tasks/${id}/move`}
          body={() =>
            MOVE_NEEDS_NOTE.includes(move) && !note.trim()
              ? `${MOVES[move]!.note} Write a few words.`
              : { to: move, note: orNull(note) }
          }
          done={MOVES[move]!.done}
          onClose={() => setMove(null)}
          onDone={reload}
        >
          {move === 'approved' && (
            <Notice>
              {t.assignee?.name} gets {taskPoints(t)}. This is written once and stays in the
              history.
            </Notice>
          )}
          <TextField
            label={MOVES[move]!.note}
            area
            max={2000}
            value={note}
            onChange={setNote}
            required={MOVE_NEEDS_NOTE.includes(move)}
          />
        </ConfirmAction>
      )}
      {edit && org && (
        <TaskForm org={org} task={t} onClose={() => setEdit(false)} onDone={reload} />
      )}
    </>
  );
}

function ProgressForm({ task: t, onDone }: { task: TaskDetail; onDone: () => void }) {
  const { post, busy } = usePost();
  const [progress, setProgress] = useState(t.progress);
  const [stage, setStage] = useState(t.stage ?? '');
  useEffect(() => {
    setProgress(t.progress);
    setStage(t.stage ?? '');
  }, [t.progress, t.stage]);
  const changed = progress !== t.progress || stage !== (t.stage ?? '');
  return (
    <div className="stack">
      <label className="field">
        How far are you? {progress}%
        <input
          type="range"
          className="range"
          min={0}
          max={100}
          step={5}
          value={progress}
          onChange={(e) => setProgress(Number(e.target.value))}
        />
      </label>
      {t.stages.length > 0 && (
        <SelectField
          label="Step"
          value={stage}
          onChange={setStage}
          options={[['', 'Not started'], ...t.stages.map((s) => [s, s] as const)]}
        />
      )}
      <Button
        busy={busy !== null}
        disabled={!changed}
        onClick={() =>
          void post(
            `people/tasks/${t.id}/progress`,
            { progress, stage: stage || null },
            'Progress saved',
            onDone,
          )
        }
      >
        Save progress
      </Button>
    </div>
  );
}

function Comment({ id, onDone }: { id: string; onDone: () => void }) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<FileRef[]>([]);
  const { post, busy } = usePost();
  return (
    <form
      className="stack tight comment"
      onSubmit={(e) => {
        e.preventDefault();
        void post(
          `people/tasks/${id}/comments`,
          { text: text.trim(), fileIds: files.map((f) => f.id) },
          'Comment added',
          () => {
            setText('');
            setFiles([]);
            onDone();
          },
        );
      }}
    >
      <TextField label="Add a comment" area max={2000} value={text} onChange={setText} required />
      <div className="between">
        <FilePicker label="Add a file" files={files} onChange={setFiles} />
        <Button type="submit" icon={MessageSquare} busy={busy !== null} disabled={!text.trim()}>
          Send
        </Button>
      </div>
    </form>
  );
}
