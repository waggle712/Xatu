'use client';

import {
  ASSET_KINDS,
  ASSET_STATUSES,
  type AssetKind,
  type AssetView,
  ENVIRONMENTS,
  todayIst,
} from '@xatu/shared';
import { Pencil, Plus, RefreshCw, Server, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { choices, Out, states, Unknown, WHERE } from '@/components/engineering/bits';
import { ListView } from '@/components/list-view';
import { orNull, PersonSelect, TextField, useOrg, usePost } from '@/components/people/bits';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { DateField, SelectField, useFilters } from '@/components/ui/filters';
import { Badge, Button, PageHeader, Status, Tabs } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago, calendarDay, day } from '@/lib/client/format';

const KINDS: Record<AssetKind, string> = {
  server: 'Server',
  database: 'Database',
  storage: 'File storage',
  domain: 'Domain',
  subdomain: 'Web address',
  service: 'Outside service',
  repository: 'Code repository',
};
const TABS = {
  all: { label: 'Everything', kinds: ASSET_KINDS },
  servers: { label: 'Servers and databases', kinds: ['server', 'database', 'storage'] },
  domains: { label: 'Domains and DNS', kinds: ['domain', 'subdomain'] },
  services: { label: 'Outside services', kinds: ['service', 'repository'] },
} as const satisfies Record<string, { label: string; kinds: readonly AssetKind[] }>;
type Tab = keyof typeof TABS;

export default function Infrastructure() {
  const may = useMay()('POST /admin/people/eng/assets');
  const { data, error, reload } = useData<AssetView[]>('people/eng/assets');
  const { values: f, set } = useFilters(['tab', 'environment']);
  const tab = (f.tab in TABS ? f.tab : 'all') as Tab;
  const { post, busy } = usePost();
  const [edit, setEdit] = useState<AssetView | 'new' | null>(null);
  const [gone, setGone] = useState<AssetView | null>(null);
  const inTab = (t: Tab) => (a: AssetView) => (TABS[t].kinds as readonly string[]).includes(a.kind);
  const items = (data ?? []).filter(
    (a) => inTab(tab)(a) && (!f.environment || a.environment === f.environment),
  );
  return (
    <>
      <PageHeader
        title="Servers and services"
        lead="What we run on, who keeps it and when it renews. Never a password or key: only the place where it is kept."
        actions={
          may && (
            <Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>
              Add
            </Button>
          )
        }
      />
      <Tabs
        label="Show"
        value={tab}
        onChange={(t) => set({ tab: t === 'all' ? '' : t })}
        tabs={(Object.keys(TABS) as Tab[]).map((t) => ({
          value: t,
          label: TABS[t].label,
          n: data?.filter(inTab(t)).length,
        }))}
      />
      <div className="toolbar">
        <SelectField
          label="Where"
          value={f.environment}
          onChange={(environment) => set({ environment })}
          options={[['', 'Everywhere'], ...choices(WHERE).filter(([k]) => k !== 'shared')]}
        />
      </div>
      <ListView<AssetView>
        items={items}
        state={error ? 'error' : data ? 'ready' : 'loading'}
        error={error}
        reload={reload}
        more={null}
        caption="Servers and services"
        rowKey={(a) => a.id}
        empty="Nothing is written down here"
        emptyIcon={Server}
        emptyNote={
          may ? 'Add what you know for sure. What you don’t know can stay empty.' : undefined
        }
        columns={[
          {
            label: 'Name',
            cell: (a) => (
              <>
                <span className="strong break">
                  {a.url ? <Out href={a.url}>{a.name}</Out> : a.name}
                </span>
                <div className="muted small">
                  {KINDS[a.kind]}
                  {a.provider && `, ${a.provider}`}
                </div>
                {a.purpose && <div className="small">{a.purpose}</div>}
                {a.details && <div className="muted small pre">{a.details}</div>}
                {a.secretRef && (
                  <div className="muted small">Its key is kept in: {a.secretRef}</div>
                )}
              </>
            ),
          },
          { label: 'Where', wide: true, cell: (a) => WHERE[a.environment] },
          {
            label: 'Kept by',
            wide: true,
            cell: (a) => a.owner?.name ?? <Unknown>Nobody named</Unknown>,
          },
          {
            label: 'Renews',
            cell: (a) =>
              a.renewsOn ? (
                <>
                  {calendarDay(a.renewsOn, true)}
                  <div className="muted small">
                    {a.autoRenew === null
                      ? 'By itself? Not known'
                      : a.autoRenew
                        ? 'By itself'
                        : 'By hand'}
                  </div>
                </>
              ) : (
                <Unknown />
              ),
          },
          {
            label: 'State',
            cell: (a) => (
              <>
                <Status kind="asset" value={a.status} />
                <div className="muted small">
                  {a.verifiedOn
                    ? `Seen at the provider ${calendarDay(a.verifiedOn, true)}`
                    : 'Not confirmed by anyone'}
                </div>
                {a.check && (
                  <div className="small">
                    <Badge tone={a.check.ok ? 'good' : 'bad'}>{a.check.note}</Badge>
                    <div className="muted">
                      {ago(a.check.at)}
                      {a.check.certificateUntil &&
                        `, certificate until ${day(a.check.certificateUntil)}`}
                    </div>
                  </div>
                )}
              </>
            ),
          },
          ...(may
            ? [
                {
                  label: '',
                  end: true,
                  cell: (a: AssetView) => (
                    <span className="row tight">
                      {a.mayCheck && (
                        <Button
                          size="sm"
                          icon={RefreshCw}
                          busy={busy === `people/eng/assets/${a.id}/check`}
                          onClick={() =>
                            void post<{ note: string }>(
                              `people/eng/assets/${a.id}/check`,
                              {},
                              'Looked at it',
                              reload,
                            )
                          }
                        >
                          Look<span className="sr-only"> at {a.name}</span>
                        </Button>
                      )}
                      <Button size="sm" icon={Pencil} onClick={() => setEdit(a)}>
                        <span className="sr-only">Change {a.name}</span>
                      </Button>
                      <Button size="sm" icon={Trash2} onClick={() => setGone(a)}>
                        <span className="sr-only">Take {a.name} off the list</span>
                      </Button>
                    </span>
                  ),
                },
              ]
            : []),
        ]}
      />
      {edit && (
        <AssetForm
          asset={edit === 'new' ? null : edit}
          onClose={() => setEdit(null)}
          onDone={reload}
        />
      )}
      {gone && (
        <ConfirmAction
          title={`Take ${gone.name} off the list`}
          lead="Only our list changes. Nothing happens at the provider, and its bills stay."
          label="Take off the list"
          danger
          path={`people/eng/assets/${gone.id}/remove`}
          body={(reason) => ({ reason })}
          done="Taken off the list"
          onClose={() => setGone(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

function AssetForm(props: { asset: AssetView | null; onClose: () => void; onDone: () => void }) {
  const a = props.asset;
  const { data: org } = useOrg();
  const [kind, setKind] = useState<string>(a?.kind ?? 'service');
  const [name, setName] = useState(a?.name ?? '');
  const [provider, setProvider] = useState(a?.provider ?? '');
  const [purpose, setPurpose] = useState(a?.purpose ?? '');
  const [environment, setEnvironment] = useState<string>(a?.environment ?? 'staging');
  const [status, setStatus] = useState<string>(a?.status ?? 'unknown');
  const [verifiedOn, setVerified] = useState(a?.verifiedOn ?? '');
  const [ownerId, setOwner] = useState(a?.owner?.id ?? '');
  const [renewsOn, setRenews] = useState(a?.renewsOn ?? '');
  const [auto, setAuto] = useState(
    a ? (a.autoRenew === null ? '' : a.autoRenew ? 'yes' : 'no') : '',
  );
  const [url, setUrl] = useState(a?.url ?? '');
  const [secretRef, setSecret] = useState(a?.secretRef ?? '');
  const [details, setDetails] = useState(a?.details ?? '');
  return (
    <ConfirmAction
      wide
      title={a ? `Change ${a.name}` : 'Add a server, address or service'}
      lead="Leave empty what you are not sure of. Never write a password or key."
      label="Save"
      path={a ? `people/eng/assets/${a.id}` : 'people/eng/assets'}
      body={(reason) => ({
        kind,
        name,
        provider: orNull(provider),
        purpose: orNull(purpose),
        environment,
        status,
        verifiedOn: verifiedOn || null,
        ownerId: ownerId || null,
        renewsOn: renewsOn || null,
        autoRenew: auto === '' ? null : auto === 'yes',
        url: orNull(url),
        secretRef: orNull(secretRef),
        details: orNull(details),
        reason,
      })}
      done="Saved"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField label="What" value={kind} onChange={setKind} options={choices(KINDS)} />
      <TextField
        label="Name"
        value={name}
        max={120}
        required
        hint={
          kind === 'domain' || kind === 'subdomain'
            ? 'Only the address, for example shop.example.com'
            : undefined
        }
        onChange={setName}
      />
      <TextField label="Provider" value={provider} max={80} onChange={setProvider} />
      <TextField label="What for" value={purpose} max={300} onChange={setPurpose} />
      <SelectField
        label="Where"
        value={environment}
        onChange={setEnvironment}
        options={[...ENVIRONMENTS, 'shared' as const].map((e) => [e, WHERE[e]] as const)}
      />
      <SelectField
        label="State"
        value={status}
        onChange={setStatus}
        options={states('asset', ASSET_STATUSES)}
      />
      <DateField
        label="Seen at the provider on"
        value={verifiedOn}
        max={todayIst()}
        onChange={setVerified}
      />
      <PersonSelect
        label="Kept by"
        value={ownerId}
        onChange={setOwner}
        people={org?.people ?? []}
        none="Nobody named"
        hint="Gets the reminders."
      />
      <DateField label="Renews on" value={renewsOn} onChange={setRenews} />
      <SelectField
        label="Renews by itself"
        value={auto}
        onChange={setAuto}
        options={[
          ['', 'Not known'],
          ['yes', 'Yes'],
          ['no', 'No'],
        ]}
      />
      <TextField
        label="Its page"
        value={url}
        max={500}
        placeholder="https://"
        hint="At the provider, or our document about it."
        onChange={setUrl}
      />
      <TextField
        label="Where its key is kept"
        value={secretRef}
        max={160}
        hint="The name of the place only."
        onChange={setSecret}
      />
      <TextField label="Details" area max={3000} value={details} onChange={setDetails} />
    </ConfirmAction>
  );
}
