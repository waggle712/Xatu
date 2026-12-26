'use client';

import {
  type AssetView,
  type DeploymentsView,
  type DeploymentView,
  ENG_APPS,
  type EngApp,
  type Environment,
  ENVIRONMENTS,
  type ReleaseRow,
} from '@xatu/shared';
import { Plus, Rocket } from 'lucide-react';
import { useState } from 'react';
import { APPS, DeploymentLine, Out, Sha, WHERE, TopNotice } from '@/components/engineering/bits';
import { ListView } from '@/components/list-view';
import { orNull, TextField } from '@/components/people/bits';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField, useFilters } from '@/components/ui/filters';
import {
  Badge,
  Button,
  Card,
  ErrorState,
  Loading,
  MoreLink,
  PageHeader,
  Status,
  Tabs,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago } from '@/lib/client/format';

export default function Deployments() {
  const may = useMay()('POST /admin/people/eng/deployments');
  const { data, error, reload } = useData<DeploymentsView>('people/eng/deployments');
  const assets = useData<AssetView[]>('people/eng/assets');
  const { values, set } = useFilters(['tab']);
  const tab = values.tab === 'environments' ? 'environments' : 'all';
  const [write, setWrite] = useState(false);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading tall />;
  return (
    <>
      <PageHeader
        title="Deployments"
        lead="What runs where. Nothing is put on a server from this page: that happens on GitHub or by the release script."
        actions={
          may && (
            <Button icon={Plus} onClick={() => setWrite(true)}>
              Write down a deployment
            </Button>
          )
        }
      />
      {data.running ? (
        <TopNotice>
          You are looking at {WHERE[data.running.environment]}. Its API has run commit{' '}
          <span className="num">{data.running.commit.slice(0, 7)}</span> since{' '}
          {ago(data.running.since)}.
        </TopNotice>
      ) : (
        <TopNotice tone="warn">
          This server does not know its commit. Images made by the release script do.
        </TopNotice>
      )}
      <Tabs
        label="Show"
        value={tab}
        onChange={(t) => set({ tab: t === 'all' ? '' : t })}
        tabs={[
          { value: 'all', label: 'Deployments' },
          { value: 'environments', label: 'Environments' },
        ]}
      />
      {tab === 'all' ? (
        <ListView<DeploymentView>
          items={data.items}
          state="ready"
          error=""
          reload={reload}
          more={null}
          caption="Deployments"
          rowKey={(d) => d.id}
          empty="No deployment is written down yet"
          emptyIcon={Rocket}
          emptyNote="The API writes down each new commit itself when it starts. Deployments before this page existed are not known here."
          columns={[
            {
              label: 'What',
              cell: (d) => (
                <>
                  <span className="strong">{APPS[d.app]}</span>
                  <div className="muted small">{d.version ?? 'No version'}</div>
                </>
              ),
            },
            { label: 'Where', cell: (d) => WHERE[d.environment] },
            {
              label: 'Commit',
              cell: (d) => (
                <>
                  <Sha commit={d.commit} url={d.commitUrl} />
                  {d.branch && <div className="muted small break">{d.branch}</div>}
                </>
              ),
            },
            {
              label: 'By',
              wide: true,
              cell: (d) => (d.source === 'server' ? 'The server itself' : (d.by ?? '—')),
            },
            { label: 'When', cell: (d) => ago(d.at) },
            {
              label: 'Result',
              end: true,
              cell: (d) => (
                <span className="row tight">
                  <Status kind="deploy" value={d.status} />
                  {d.healthy === false && <Badge tone="bad">Not healthy</Badge>}
                </span>
              ),
            },
          ]}
        />
      ) : (
        <div className="grid cols-3">
          {ENVIRONMENTS.map((e) => (
            <EnvironmentCard
              key={e}
              environment={e}
              deployments={data.items}
              assets={assets.data ?? []}
            />
          ))}
        </div>
      )}
      {write && <DeployForm onClose={() => setWrite(false)} onDone={reload} />}
    </>
  );
}

function EnvironmentCard(props: {
  environment: Environment;
  deployments: DeploymentView[];
  assets: AssetView[];
}) {
  const e = props.environment;
  const latest = ENG_APPS.flatMap(
    (a) => props.deployments.find((d) => d.app === a && d.environment === e) ?? [],
  );
  const parts = props.assets.filter((a) => a.environment === e);
  return (
    <Card
      title={WHERE[e]}
      action={<MoreLink href={`/engineering/infrastructure?environment=${e}`}>Its parts</MoreLink>}
    >
      <div className="stack">
        {latest.length === 0 ? (
          <p className="muted">
            {e === 'production'
              ? 'Production does not exist yet: nothing was put there.'
              : 'No deployment is written down.'}
          </p>
        ) : (
          <ul className="mini-list bare">
            {latest.map((d) => (
              <DeploymentLine key={d.id} d={d} />
            ))}
          </ul>
        )}
        {parts.length > 0 && (
          <ul className="mini-list bare">
            {parts.map((a) => (
              <li key={a.id}>
                <div>
                  <span className="break">{a.url ? <Out href={a.url}>{a.name}</Out> : a.name}</span>
                  <p className="muted small">
                    {[a.provider, a.purpose].filter(Boolean).join(', ')}
                    {a.owner && `. Kept by ${a.owner.name}`}
                  </p>
                </div>
                <Status kind="asset" value={a.status} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function DeployForm(props: { onClose: () => void; onDone: () => void }) {
  const releases = useData<ReleaseRow[]>('people/eng/releases');
  const [app, setApp] = useState<EngApp>('console');
  const [environment, setEnvironment] = useState<'staging' | 'production'>('staging');
  const [releaseId, setRelease] = useState('');
  const [commit, setCommit] = useState('');
  const [branch, setBranch] = useState('');
  const [status, setStatus] = useState('succeeded');
  const [healthy, setHealthy] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const fits = (releases.data ?? []).filter((r) => r.commit && r.apps.includes(app));
  const chosen = fits.find((r) => r.id === releaseId);
  return (
    <ConfirmAction
      wide
      title="Write down a deployment"
      lead="For what the API can’t see by itself, like the console, the phone app or a failed try. This puts nothing on a server."
      label="Write down"
      minReason={0}
      path="people/eng/deployments"
      body={() => ({
        app,
        environment,
        version: chosen?.version ?? null,
        commit: chosen?.commit ?? commit,
        branch: orNull(branch),
        status,
        healthy: healthy === '' ? null : healthy === 'yes',
        releaseId: chosen?.id ?? null,
        url: orNull(url),
        note,
      })}
      done="Written down"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="What"
        value={app}
        onChange={(v) => setApp(v as EngApp)}
        options={ENG_APPS.map((a) => [a, APPS[a]] as const)}
      />
      <SelectField
        label="Where"
        value={environment}
        onChange={(v) => setEnvironment(v as typeof environment)}
        hint="Production needs a release with all three signatures."
        options={[
          ['staging', WHERE.staging],
          ['production', WHERE.production],
        ]}
      />
      <SelectField
        label="Release"
        value={releaseId}
        onChange={setRelease}
        options={[['', 'None'], ...fits.map((r) => [r.id, r.version] as const)]}
      />
      {!chosen && (
        <TextField
          label="Commit"
          value={commit}
          max={40}
          required
          hint="All 40 letters and digits."
          onChange={setCommit}
        />
      )}
      <TextField label="Branch" value={branch} max={120} onChange={setBranch} />
      <SelectField
        label="Did it work?"
        value={status}
        onChange={setStatus}
        options={[
          ['succeeded', 'Yes'],
          ['failed', 'No, it failed'],
        ]}
      />
      <SelectField
        label="Did someone open it afterwards?"
        value={healthy}
        onChange={setHealthy}
        options={[
          ['', 'Nobody looked yet'],
          ['yes', 'Yes, it works'],
          ['no', 'Yes, it does not work well'],
        ]}
      />
      <TextField
        label="Address of the run or build"
        value={url}
        max={500}
        placeholder="https://"
        onChange={setUrl}
      />
      <TextField label="Note" area max={1000} required value={note} onChange={setNote} />
    </ConfirmAction>
  );
}
