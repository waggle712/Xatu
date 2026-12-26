'use client';

import {
  type Currency,
  type DeploymentView,
  type EngEventView,
  type EngLinkView,
  LINK_KINDS,
  type TaskLinksView,
  type LinkKind,
  todayIst,
} from '@xatu/shared';
import { ExternalLink, Plus, X } from 'lucide-react';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { when } from '@/lib/client/api';
import { ago, money } from '@/lib/client/format';
import { statusLabel, type StatusKind } from '@/lib/client/labels';
import { useMay } from '../staff-context';
import { useData } from '../use-list';
import { TextField, usePost } from '../people/bits';
import { ConfirmAction } from '../ui/confirm';
import { SelectField } from '../ui/filters';
import { Badge, Button, Card, Notice, Status, Timeline } from '../ui/primitives';

export const APPS = { api: 'API', console: 'Staff console', mobile: 'Phone app' } as const;
export const PLACES = {
  android: 'Android app',
  iphone: 'iPhone app',
  console: 'Staff console',
  api: 'API',
} as const;
export const WHERE = {
  development: 'Laptop',
  staging: 'Staging (test server)',
  production: 'Production',
  shared: 'Everywhere',
} as const;
export const LINKS: Record<LinkKind, string> = {
  branch: 'Branch',
  pull_request: 'Pull request',
  commit: 'Commit',
  run: 'Check run',
  build: 'App build',
};
/** An object of labels → choices for a select. */
export const choices = <K extends string>(o: Record<K, string>) =>
  Object.entries(o) as [K, string][];
/** The choices of a status list, in its order. */
export const states = (kind: StatusKind, all: readonly string[]) =>
  all.map((v) => [v, statusLabel(kind, v).label] as const);

export const amount = (minor: number, currency: Currency) =>
  currency === 'INR'
    ? money(minor)
    : `US$${(minor / 100).toLocaleString('en-US', { minimumFractionDigits: minor % 100 ? 2 : 0 })}`;
/** Typed by a person → paise or cents. Zero is an answer too: a free plan. */
export const toMinor = (text: string): number | null =>
  /^\d{1,9}(\.\d{1,2})?$/.test(text.trim()) ? Math.round(Number(text) * 100) : null;
export const thisMonth = () => todayIst().slice(0, 7);
export const monthName = (month: string) =>
  new Date(`${month}-15T12:00:00Z`).toLocaleDateString('en-IN', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });

export function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
      <ExternalLink size={13} aria-hidden style={{ marginLeft: '0.25rem' }} />
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
export const Sha = ({ commit, url }: { commit: string; url?: string | null | undefined }) => {
  const short = <span className="num">{commit.slice(0, 7)}</span>;
  return url ? <Out href={url}>{short}</Out> : short;
};
export const Unknown = ({ children = 'Not known' }: { children?: ReactNode }) => (
  <span className="muted">{children}</span>
);

/** Between a page's title and its tabs or list. */
export const TopNotice = (props: ComponentProps<typeof Notice>) => (
  <div style={{ marginBottom: '1rem' }}>
    <Notice {...props} />
  </div>
);

/** What was put where, when and by whom. */
export function DeploymentLine({ d }: { d: DeploymentView }) {
  return (
    <li>
      <div>
        <span className="strong">
          {APPS[d.app]}
          {d.version && ` ${d.version}`}
        </span>
        <p className="muted small">
          {WHERE[d.environment]}, <Sha commit={d.commit} url={d.commitUrl} />
          {d.branch && ` from ${d.branch}`}
        </p>
        <p className="muted small">
          {d.source === 'server' ? 'The server said so itself' : `Entered by ${d.by ?? 'someone'}`},{' '}
          {ago(d.at)}
        </p>
        {d.note && <p className="small pre">{d.note}</p>}
      </div>
      <div className="end stack tight ends">
        <Status kind="deploy" value={d.status} />
        {d.healthy === null ? (
          <Badge>Nobody looked yet</Badge>
        ) : (
          !d.healthy && <Badge tone="bad">Did not work well</Badge>
        )}
      </div>
    </li>
  );
}

const SIGNER = { qa: 'QA', tech: 'Tech Lead', cto: 'Technical head' } as const;
/** Everything that happened, newest first. */
export function History(props: {
  events: EngEventView[];
  kind: 'bug' | 'release' | 'incident';
  children?: ReactNode;
}) {
  const title = (e: EngEventView): ReactNode => {
    if (e.kind === 'comment')
      return (
        <span className="pre" style={{ fontWeight: 400 }}>
          {e.text}
        </span>
      );
    if (e.kind === 'created') return 'Written down';
    if (e.kind === 'changed') return 'Details changed';
    if (e.kind === 'signed')
      return `${SIGNER[e.from as keyof typeof SIGNER]}: ${e.to === 'yes' ? 'approved' : 'not approved'}`;
    if (e.kind === 'linked')
      return `${LINKS[(e.to ?? e.from) as LinkKind]} ${e.to ? 'linked' : 'link removed'}`;
    return e.to ? statusLabel(props.kind, e.to).label : 'Changed';
  };
  return (
    <Card title="History" note="Nobody can change or delete these entries.">
      <Timeline
        items={props.events.map((e) => ({
          key: e.id,
          title: title(e),
          sub: (
            <>
              {e.kind !== 'comment' && e.text && <span className="pre break">{e.text}</span>}
              <div>
                {e.by ?? 'By itself'}, {when(e.at)}
              </div>
            </>
          ),
        }))}
      />
      {props.children}
    </Card>
  );
}

/** Branch, pull request, commit and builds of a bug, a task or a release. */
export function LinksCard(props: {
  items: EngLinkView[];
  target: { bugId?: string; taskId?: string; releaseId?: string };
  mayAdd: boolean;
  onDone: () => void;
}) {
  const { post, busy } = usePost();
  const [add, setAdd] = useState(false);
  return (
    <Card
      title="On GitHub"
      action={
        props.mayAdd && (
          <Button size="sm" icon={Plus} onClick={() => setAdd(true)}>
            Link
          </Button>
        )
      }
    >
      {props.items.length === 0 ? (
        <p className="muted small">
          No branch, pull request or commit yet. Linked commits show here when they reach a server.
        </p>
      ) : (
        <ul className="mini-list bare">
          {props.items.map((l) => (
            <li key={l.id}>
              <div>
                <p className="muted small">{LINKS[l.kind]}</p>
                <span className="break">
                  {l.url ? (
                    <Out href={l.url}>
                      {l.kind === 'commit'
                        ? l.ref.slice(0, 7)
                        : l.kind === 'pull_request'
                          ? `#${l.ref}`
                          : l.ref}
                    </Out>
                  ) : (
                    l.ref
                  )}
                </span>
              </div>
              {l.mayRemove && (
                <Button
                  size="sm"
                  variant="quiet"
                  icon={X}
                  busy={busy === `people/eng/links/${l.id}/remove`}
                  onClick={() =>
                    void post(`people/eng/links/${l.id}/remove`, {}, 'Link removed', props.onDone)
                  }
                >
                  <span className="sr-only">Remove this link</span>
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {add && (
        <LinkForm target={props.target} onClose={() => setAdd(false)} onDone={props.onDone} />
      )}
    </Card>
  );
}

/** On a task's page, for people who may see engineering. */
export function TaskLinks({ id }: { id: string }) {
  const may = useMay()('GET /admin/people/eng/tasks/:id/links');
  const { data, reload } = useData<TaskLinksView>(may ? `people/eng/tasks/${id}/links` : null);
  // Most tasks are not about code: no empty card for people who can't add to it.
  if (!data || (data.items.length === 0 && !data.mayAdd)) return null;
  return (
    <LinksCard items={data.items} target={{ taskId: id }} mayAdd={data.mayAdd} onDone={reload} />
  );
}

const HINTS: Record<LinkKind, string> = {
  branch: 'For example feature/VAR-TASK-0012-photo-order',
  pull_request: 'Only the number, for example 42',
  commit: 'All 40 letters and digits',
  run: 'The number at the end of the run’s address',
  build: 'The id from the build service',
};
function LinkForm(props: {
  target: { bugId?: string; taskId?: string; releaseId?: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<LinkKind>('pull_request');
  const [ref, setRef] = useState('');
  return (
    <ConfirmAction
      title="Link something on GitHub"
      label="Link"
      minReason={0}
      path="people/eng/links"
      body={() => ({ ...props.target, kind, ref: ref.trim() })}
      done="Linked"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="What"
        value={kind}
        onChange={(v) => setKind(v as LinkKind)}
        options={LINK_KINDS.map((k) => [k, LINKS[k]] as const)}
      />
      <TextField
        label={LINKS[kind]}
        value={ref}
        max={130}
        required
        hint={HINTS[kind]}
        onChange={setRef}
      />
    </ConfirmAction>
  );
}
