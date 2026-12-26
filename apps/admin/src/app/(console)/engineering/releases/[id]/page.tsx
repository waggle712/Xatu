'use client';

import { type ReleaseDetail, SIGNOFFS, type SignoffKind } from '@xatu/shared';
import { Pencil } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import {
  APPS,
  DeploymentLine,
  History,
  LINKS,
  LinksCard,
  Out,
  Sha,
} from '@/components/engineering/bits';
import { ReleaseForm } from '@/components/engineering/release-form';
import { TextField } from '@/components/people/bits';
import { useCrumb } from '@/components/shell/topbar';
import { ConfirmAction } from '@/components/ui/confirm';
import {
  Badge,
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
import { when } from '@/lib/client/api';
import { day } from '@/lib/client/format';

const SIGN = {
  qa: { who: 'QA', says: 'It was tried and works' },
  tech: { who: 'Tech Lead', says: 'The code was read and the checks are green' },
  cto: { who: 'Technical head', says: 'It may go to customers' },
} as const satisfies Record<SignoffKind, object>;
const FINISH = {
  released: {
    label: 'Mark as live',
    done: 'It is live',
    lead: 'Only after its production deployment is written down.',
  },
  rolled_back: {
    label: 'It was taken back',
    done: 'Written down',
    lead: 'For when customers have the version before it again.',
  },
  withdrawn: {
    label: 'Withdraw',
    done: 'Withdrawn',
    lead: 'It is not released. It stays in the list.',
  },
} as const;
type Finish = keyof typeof FINISH;

export default function Release() {
  const { id } = useParams<{ id: string }>();
  const { data: r, error, reload } = useData<ReleaseDetail>(`people/eng/releases/${id}`);
  const [edit, setEdit] = useState(false);
  const [sign, setSign] = useState<{ kind: SignoffKind; approve: boolean } | null>(null);
  const [note, setNote] = useState('');
  const [finish, setFinish] = useState<Finish | null>(null);
  useCrumb(r?.version);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!r) return <Loading tall />;
  const now: Partial<Record<SignoffKind, ReleaseDetail['signatures'][number]>> = Object.fromEntries(
    r.signatures.filter((s) => s.counts).map((s) => [s.kind, s]),
  );
  const early = ['draft', 'candidate', 'approved'].includes(r.status);
  const steps: Finish[] = r.mayManage
    ? r.status === 'approved'
      ? ['withdrawn', 'released']
      : r.status === 'released'
        ? ['rolled_back']
        : early
          ? ['withdrawn']
          : []
    : [];
  const text = (title: string, value: string | null, none: string) => (
    <Card title={title}>
      {value ? <p className="pre prose">{value}</p> : <p className="muted">{none}</p>}
    </Card>
  );
  return (
    <>
      <PageHeader
        title={`Release ${r.version}`}
        lead={r.apps.map((a) => APPS[a]).join(', ')}
        badges={<Status kind="release" value={r.status} />}
        actions={
          <>
            {r.mayManage && early && (
              <Button icon={Pencil} onClick={() => setEdit(true)}>
                Change
              </Button>
            )}
            {steps.map((s) => (
              <Button
                key={s}
                variant={s === 'released' ? 'primary' : 'danger'}
                onClick={() => setFinish(s)}
              >
                {FINISH[s].label}
              </Button>
            ))}
          </>
        }
      />
      <div className="grid main-side">
        <div className="stack loose">
          <Card
            title="Signatures"
            note="Three different people, for exactly this commit, text and list of bugs. When one changes, they start again."
          >
            <ul className="mini-list bare">
              {SIGNOFFS.map((k) => {
                const s = now[k];
                return (
                  <li key={k}>
                    <div>
                      <span className="strong">{SIGN[k].who}</span>
                      <p className="muted small">
                        {s ? `${s.by ?? 'Someone'}, ${when(s.at)}` : `${SIGN[k].says}?`}
                      </p>
                      {s && <p className="small pre">{s.note}</p>}
                      {!s && r.status === 'candidate' && r.whyNot[k] && (
                        <p className="muted small">{r.whyNot[k]}</p>
                      )}
                    </div>
                    <div className="end stack tight ends">
                      <Badge tone={s ? (s.approve ? 'good' : 'bad') : 'neutral'}>
                        {s ? (s.approve ? 'Yes' : 'No') : 'Not signed'}
                      </Badge>
                      {r.whyNot[k] === null && (
                        <span className="row tight">
                          <Button
                            size="sm"
                            onClick={() => {
                              setNote('');
                              setSign({ kind: k, approve: false });
                            }}
                          >
                            Say no<span className="sr-only"> as {SIGN[k].who}</span>
                          </Button>
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              setNote('');
                              setSign({ kind: k, approve: true });
                            }}
                          >
                            Sign<span className="sr-only"> as {SIGN[k].who}</span>
                          </Button>
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
          {!r.rollback && early && (
            <Notice tone="warn">Nobody wrote down how to go back when it goes wrong.</Notice>
          )}
          {text('New for people', r.features, 'Nothing new is written down.')}
          <Card title="Bugs fixed" note="From the person who did the work to the server it is on.">
            {r.bugsFixed.length === 0 ? (
              <p className="muted">No bug is linked. Choose this release on a bug’s page.</p>
            ) : (
              <ul className="mini-list bare">
                {r.bugsFixed.map((b) => (
                  <li key={b.id}>
                    <div>
                      <Link className="strong" href={`/engineering/bugs/${b.id}`}>
                        {b.code} {b.title}
                      </Link>
                      <p className="muted small">
                        Fixed by {b.assignee?.name ?? 'nobody yet'}, checked by{' '}
                        {b.qa?.name ?? 'any tester'}
                        {b.task && `, task ${b.task.code}`}
                      </p>
                      {b.links.length > 0 && (
                        <p className="small row tight">
                          {b.links.map((l) => (
                            <span key={l.id} className="break">
                              {LINKS[l.kind]}{' '}
                              {l.url ? (
                                <Out href={l.url}>
                                  {l.kind === 'commit' ? l.ref.slice(0, 7) : l.ref}
                                </Out>
                              ) : (
                                l.ref
                              )}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                    <Status kind="bug" value={b.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {r.tasks.length > 0 && (
            <Card title="Tasks in it" note="They share a branch, pull request or commit with it.">
              <ul className="mini-list bare">
                {r.tasks.map((t) => (
                  <li key={t.id}>
                    <Link href={`/people/tasks/${t.id}`}>
                      {t.code} {t.title}
                    </Link>
                    <span className="muted small">{t.assignee}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {text('Fixed, in words', r.fixes, 'Nothing is written down.')}
          {text('Known problems', r.knownIssues, 'None are written down.')}
          {text('How to go back', r.rollback, 'Not written down.')}
          <History events={r.events} kind="release" />
        </div>
        <div className="side-col stack loose">
          <Card title="Details">
            <Facts
              items={[
                [
                  'Commit',
                  r.commit ? <Sha key="c" commit={r.commit} url={r.commitUrl} /> : 'Not chosen',
                ],
                ['Kind', r.kind[0]!.toUpperCase() + r.kind.slice(1)],
                ['Prepared by', r.createdBy],
                ['Prepared', day(r.createdAt)],
                ['Live since', r.releasedAt ? when(r.releasedAt) : 'Not live'],
              ]}
            />
          </Card>
          <LinksCard
            items={r.links}
            target={{ releaseId: r.id }}
            mayAdd={r.mayManage}
            onDone={reload}
          />
          <Card title="On the servers">
            {r.deployments.length === 0 ? (
              <p className="muted small">Not on any server as far as we know.</p>
            ) : (
              <ul className="mini-list bare">
                {r.deployments.map((d) => (
                  <DeploymentLine key={d.id} d={d} />
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      {edit && <ReleaseForm release={r} onClose={() => setEdit(false)} onDone={reload} />}
      {sign && (
        <ConfirmAction<{ approved: boolean }>
          title={
            sign.approve ? `Sign as ${SIGN[sign.kind].who}` : `Say no as ${SIGN[sign.kind].who}`
          }
          lead={`Release ${r.version}, commit ${r.commit!.slice(0, 7)}. Your name stays beside it.`}
          label={sign.approve ? 'Sign' : 'Say no'}
          danger={!sign.approve}
          minReason={0}
          path={`people/eng/releases/${id}/sign`}
          body={() => ({ ...sign, commit: r.commit, revision: r.revision, note })}
          done={(x) => (x.approved ? 'All three signed. It may go out.' : 'Written down')}
          onClose={() => setSign(null)}
          onDone={reload}
        >
          <TextField
            label={sign.approve ? 'What did you check?' : 'What has to change?'}
            area
            required
            max={2000}
            value={note}
            onChange={setNote}
          />
        </ConfirmAction>
      )}
      {finish && (
        <ConfirmAction
          title={FINISH[finish].label}
          lead={FINISH[finish].lead}
          label={FINISH[finish].label}
          danger={finish !== 'released'}
          path={`people/eng/releases/${id}/finish`}
          body={(reason) => ({ to: finish, reason })}
          done={FINISH[finish].done}
          onClose={() => setFinish(null)}
          onDone={reload}
        />
      )}
    </>
  );
}
