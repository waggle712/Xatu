'use client';

import {
  BUG_SEVERITIES,
  type BugDetail,
  type BugStatus,
  type ReleaseRow,
  type TaskList,
} from '@xatu/shared';
import { MessageSquare, Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import {
  DeploymentLine,
  History,
  LinksCard,
  PLACES,
  states,
  WHERE,
} from '@/components/engineering/bits';
import {
  FileLink,
  orNull,
  PersonSelect,
  TextField,
  useOrg,
  usePost,
} from '@/components/people/bits';
import { useCrumb } from '@/components/shell/topbar';
import { useMay } from '@/components/staff-context';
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
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago } from '@/lib/client/format';

/** The button for each step. `ask`: it needs words. */
const MOVES: Record<BugStatus, { label: string; done: string; ask?: string }> = {
  reported: { label: 'New', done: '' },
  triaged: { label: 'Take it on', done: 'Taken on. Now give it to someone.' },
  assigned: { label: 'Give it back', done: 'Given back' },
  in_progress: { label: 'Start fixing', done: 'Started' },
  fixed: { label: 'It is fixed', done: 'Fixed. Hand it over when it is on the test server.' },
  ready_for_qa: { label: 'Hand over to the tester', done: 'The tester gets a notice' },
  testing: { label: 'Start checking', done: 'Checking started' },
  verified: {
    label: 'It works now',
    done: 'Checked. Thank you!',
    ask: 'What did you try, on which phone or browser?',
  },
  rejected: {
    label: 'Not fixed',
    done: 'It goes back to the developer',
    ask: 'What still happens?',
  },
  closed: { label: 'Close', done: 'Closed' },
  not_a_bug: { label: 'Not a bug', done: 'Closed as not a bug', ask: 'Why not?' },
};
const FORWARD: BugStatus[] = [
  'verified',
  'closed',
  'testing',
  'ready_for_qa',
  'fixed',
  'in_progress',
  'triaged',
];

export default function BugPage() {
  const { id } = useParams<{ id: string }>();
  const { data: b, error, reload } = useData<BugDetail>(`people/eng/bugs/${id}`);
  const { post, busy } = usePost();
  const [move, setMove] = useState<BugStatus | null>(null);
  const [note, setNote] = useState('');
  const [edit, setEdit] = useState(false);
  const [comment, setComment] = useState('');
  useCrumb(b?.code);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!b) return <Loading tall />;
  const main = FORWARD.find((s) => b.moves.includes(s));
  const start = (to: BugStatus) => {
    setNote('');
    if (MOVES[to].ask) setMove(to);
    else void post(`people/eng/bugs/${id}/move`, { to, note: null }, MOVES[to].done, reload);
  };
  const label = (to: BugStatus) =>
    b.status === 'closed' || b.status === 'not_a_bug'
      ? 'Open it again'
      : b.status === 'rejected' || (b.status === 'fixed' && to === 'in_progress')
        ? 'Go on fixing'
        : b.status === 'ready_for_qa' && to === 'in_progress'
          ? 'Take it back'
          : MOVES[to].label;
  return (
    <>
      <PageHeader
        title={b.title}
        lead={`${b.code}, ${PLACES[b.place]}, ${WHERE[b.environment]}`}
        badges={
          <>
            <Status kind="severity" value={b.severity} />
            <Status kind="bug" value={b.status} />
          </>
        }
        actions={
          <>
            {b.mayManage && (
              <Button icon={Pencil} onClick={() => setEdit(true)}>
                {b.assignee ? 'Change' : 'Give it to someone'}
              </Button>
            )}
            {b.moves
              .filter((m) => m !== main)
              .map((m) => (
                <Button
                  key={m}
                  variant={m === 'rejected' ? 'danger' : 'default'}
                  busy={busy !== null}
                  onClick={() => start(m)}
                >
                  {label(m)}
                </Button>
              ))}
            {main && (
              <Button variant="primary" busy={busy !== null} onClick={() => start(main)}>
                {label(main)}
              </Button>
            )}
          </>
        }
      />
      <div className="grid main-side">
        <div className="stack loose">
          {b.status === 'verified' && b.verification && (
            <Notice tone="good">Checked: {b.verification}</Notice>
          )}
          {b.status === 'rejected' && b.verification && (
            <Notice tone="bad">Not fixed yet: {b.verification}</Notice>
          )}
          <Card title="Steps to see it">
            <p className="pre prose">{b.steps}</p>
          </Card>
          <div className="grid cols-2">
            <Card title="Should happen">
              <p className="pre prose">{b.expected}</p>
            </Card>
            <Card title="Happens instead">
              <p className="pre prose">{b.actual}</p>
            </Card>
          </div>
          {b.files.length > 0 && (
            <Card title="Screenshots">
              <div className="row tight">
                {b.files.map((f) => (
                  <FileLink key={f.id} file={f} />
                ))}
              </div>
            </Card>
          )}
          <History events={b.events} kind="bug">
            <form
              className="comment"
              onSubmit={(e) => {
                e.preventDefault();
                void post(
                  `people/eng/bugs/${id}/comments`,
                  { text: comment },
                  'Comment added',
                  () => {
                    setComment('');
                    reload();
                  },
                );
              }}
            >
              <TextField label="Comment" area max={2000} value={comment} onChange={setComment} />
              <Button
                type="submit"
                size="sm"
                icon={MessageSquare}
                disabled={comment.trim().length < 3}
                busy={busy === `people/eng/bugs/${id}/comments`}
              >
                Send
              </Button>
            </form>
          </History>
        </div>
        <div className="side-col stack loose">
          <Card title="Details">
            <Facts
              items={[
                ['Fixes it', b.assignee?.name ?? 'Nobody yet'],
                ['Checks it', b.qa?.name ?? 'Any tester'],
                ['Reported by', b.reportedBy],
                ['Reported', ago(b.createdAt)],
                ['Phone and version', b.device],
                [
                  'Task',
                  b.task ? (
                    <Link key="t" href={`/people/tasks/${b.task.id}`}>
                      {b.task.code} {b.task.title}
                    </Link>
                  ) : (
                    'None'
                  ),
                ],
                [
                  'Release',
                  b.release ? (
                    <Link key="r" href={`/engineering/releases/${b.release.id}`}>
                      {b.release.version}
                    </Link>
                  ) : (
                    'None'
                  ),
                ],
              ]}
            />
          </Card>
          <LinksCard items={b.links} target={{ bugId: b.id }} mayAdd={b.mayLink} onDone={reload} />
          <Card title="Where the fix is">
            {b.deployments.length === 0 ? (
              <p className="muted small">None of its commits is known on a server yet.</p>
            ) : (
              <ul className="mini-list bare">
                {b.deployments.map((d) => (
                  <DeploymentLine key={d.id} d={d} />
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      {move && (
        <ConfirmAction
          title={MOVES[move].label}
          label={MOVES[move].label}
          danger={move === 'rejected'}
          minReason={0}
          path={`people/eng/bugs/${id}/move`}
          body={() => ({ to: move, note: orNull(note) })}
          done={MOVES[move].done}
          onClose={() => setMove(null)}
          onDone={reload}
        >
          <TextField
            label={MOVES[move].ask ?? 'A few words'}
            area
            required
            max={2000}
            value={note}
            onChange={setNote}
          />
        </ConfirmAction>
      )}
      {edit && <ChangeForm bug={b} onClose={() => setEdit(false)} onDone={reload} />}
    </>
  );
}

function ChangeForm(props: { bug: BugDetail; onClose: () => void; onDone: () => void }) {
  const b = props.bug;
  const may = useMay();
  const { data: org } = useOrg();
  const releases = useData<ReleaseRow[]>('people/eng/releases');
  const tasks = useData<TaskList>(
    may('POST /admin/people/tasks') ? 'people/tasks?view=managed&tab=all' : null,
  );
  const [severity, setSeverity] = useState<string>(b.severity);
  const [assigneeId, setAssignee] = useState(b.assignee?.id ?? '');
  const [qaId, setQa] = useState(b.qa?.id ?? '');
  const [releaseId, setRelease] = useState(b.release?.id ?? '');
  const [taskId, setTask] = useState(b.task?.id ?? '');
  const open = (releases.data ?? []).filter(
    (r) => r.id === b.release?.id || r.status === 'draft' || r.status === 'candidate',
  );
  const list = tasks.data?.items ?? [];
  return (
    <ConfirmAction
      wide
      title={`Change ${b.code}`}
      lead="Whoever gets it has a notice at once."
      label="Save"
      path={`people/eng/bugs/${b.id}`}
      body={(reason) => ({
        severity,
        assigneeId: assigneeId || null,
        qaId: qaId || null,
        taskId: taskId || null,
        releaseId: releaseId || null,
        reason,
      })}
      done="Saved"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="How bad"
        value={severity}
        onChange={setSeverity}
        options={states('severity', BUG_SEVERITIES)}
      />
      <PersonSelect
        label="Fixes it"
        value={assigneeId}
        onChange={setAssignee}
        people={org?.people ?? []}
        none="Nobody yet"
      />
      <PersonSelect
        label="Checks it"
        value={qaId}
        onChange={setQa}
        people={(org?.people ?? []).filter((p) => p.id !== assigneeId)}
        none="Any tester"
        hint="Never the person who fixes it."
      />
      <SelectField
        label="Goes out with release"
        value={releaseId}
        onChange={setRelease}
        options={[['', 'Not decided'], ...open.map((r) => [r.id, r.version] as const)]}
      />
      <SelectField
        label="Belongs to task"
        value={taskId}
        onChange={setTask}
        options={[
          ['', 'None'],
          ...(b.task && !list.some((t) => t.id === b.task!.id)
            ? [[b.task.id, `${b.task.code} ${b.task.title}`] as const]
            : []),
          ...list.map((t) => [t.id, `${t.code} ${t.title}`] as const),
        ]}
      />
    </ConfirmAction>
  );
}
