'use client';

import {
  BUG_PLACES,
  BUG_SEVERITIES,
  type BugRow,
  type BugSeverity,
  type BugsView,
  type Environment,
  ENVIRONMENTS,
  type FileRef,
} from '@xatu/shared';
import { Bug, Plus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { PLACES, states, WHERE } from '@/components/engineering/bits';
import { ListView } from '@/components/list-view';
import { FilePicker, orNull, TextField } from '@/components/people/bits';
import { ConfirmAction } from '@/components/ui/confirm';
import { SearchField, SelectField, useFilters, withQuery } from '@/components/ui/filters';
import { Button, PageHeader, Status, Tabs } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { apiGet } from '@/lib/client/api';
import { ago } from '@/lib/client/format';

const SHOW = { open: 'Open', mine: 'Mine to fix', qa: 'To check', done: 'Closed' };
type Show = keyof typeof SHOW;

export default function Bugs() {
  const router = useRouter();
  const { values: f, set } = useFilters(['show', 'severity', 'q']);
  const show = (f.show in SHOW ? f.show : 'open') as Show;
  const path = withQuery('people/eng/bugs', { ...f, show });
  const { data, error, reload } = useData<BugsView>(path);
  const [older, setOlder] = useState<{ items: BugRow[]; next: string | null } | null>(null);
  const [counts, setCounts] = useState<BugsView['counts'] | null>(null);
  const [write, setWrite] = useState(false);
  useEffect(() => {
    setOlder(null);
    // While another tab loads, its counts stay readable.
    if (data) setCounts(data.counts);
  }, [path, data]);
  const next = older ? older.next : (data?.nextCursor ?? null);
  const more = async () => {
    const page = await apiGet<BugsView>(`${path}&cursor=${next}`);
    setOlder({ items: [...(older?.items ?? []), ...page.items], next: page.nextCursor });
  };
  return (
    <>
      <PageHeader
        title="Bugs"
        lead="What is broken, who fixes it, and who checked that it works again."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => setWrite(true)}>
            Report a bug
          </Button>
        }
      />
      <Tabs
        label="Show"
        value={show}
        onChange={(t) => set({ show: t === 'open' ? '' : t })}
        tabs={(Object.keys(SHOW) as Show[]).map((t) => ({
          value: t,
          label: SHOW[t],
          n: counts?.[t],
        }))}
      />
      <div className="toolbar">
        <SearchField
          label="Search"
          placeholder="Title or number"
          value={f.q}
          onChange={(q) => set({ q })}
        />
        <SelectField
          label="How bad"
          value={f.severity}
          onChange={(severity) => set({ severity })}
          options={[['', 'All'], ...states('severity', BUG_SEVERITIES)]}
        />
      </div>
      <ListView<BugRow>
        items={[...(data?.items ?? []), ...(older?.items ?? [])]}
        state={error ? 'error' : data ? 'ready' : 'loading'}
        error={error}
        reload={reload}
        more={next ? () => void more() : null}
        caption="Bugs"
        rowKey={(b) => b.id}
        empty="No bugs here"
        emptyIcon={Bug}
        emptyNote="When something does not work as it should, report it."
        columns={[
          {
            label: 'Bug',
            cell: (b) => (
              <>
                <Link className="row-link strong" href={`/engineering/bugs/${b.id}`}>
                  {b.title}
                </Link>
                <div className="muted small">
                  {b.code}, {PLACES[b.place]}, {WHERE[b.environment]}
                </div>
              </>
            ),
          },
          { label: 'How bad', cell: (b) => <Status kind="severity" value={b.severity} /> },
          {
            label: 'Fixes it',
            cell: (b) => b.assignee?.name ?? <span className="muted">Nobody yet</span>,
          },
          {
            label: 'Checks it',
            wide: true,
            cell: (b) => b.qa?.name ?? <span className="muted">Any tester</span>,
          },
          { label: 'Reported', wide: true, cell: (b) => ago(b.createdAt) },
          { label: 'State', end: true, cell: (b) => <Status kind="bug" value={b.status} /> },
        ]}
      />
      {write && (
        <ReportForm
          onClose={() => setWrite(false)}
          onDone={(r) => router.push(`/engineering/bugs/${r.id}`)}
        />
      )}
    </>
  );
}

function ReportForm(props: { onClose: () => void; onDone: (r: { id: string }) => void }) {
  const [title, setTitle] = useState('');
  const [steps, setSteps] = useState('');
  const [expected, setExpected] = useState('');
  const [actual, setActual] = useState('');
  const [severity, setSeverity] = useState<BugSeverity>('p2');
  const [environment, setEnvironment] = useState<Environment>('staging');
  const [place, setPlace] = useState<(typeof BUG_PLACES)[number]>('android');
  const [device, setDevice] = useState('');
  const [files, setFiles] = useState<FileRef[]>([]);
  return (
    <ConfirmAction<{ id: string; code: string }>
      wide
      title="Report a bug"
      lead="Write it so that someone else can make it happen again. No passwords, and no names or phone numbers of customers."
      label="Report"
      minReason={0}
      path="people/eng/bugs"
      body={() => ({
        title,
        steps,
        expected,
        actual,
        severity,
        environment,
        place,
        device: orNull(device),
        fileIds: files.map((x) => x.id),
      })}
      done={(r) => `${r.code} is reported`}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField
        label="What is wrong, in one line"
        value={title}
        max={160}
        required
        wide
        onChange={setTitle}
      />
      <TextField
        label="Steps to see it"
        area
        value={steps}
        max={4000}
        required
        placeholder={'1. Open …\n2. Press …'}
        onChange={setSteps}
      />
      <TextField
        label="What should happen"
        area
        value={expected}
        max={2000}
        required
        onChange={setExpected}
      />
      <TextField
        label="What happens instead"
        area
        value={actual}
        max={2000}
        required
        onChange={setActual}
      />
      <SelectField
        label="How bad"
        value={severity}
        onChange={(v) => setSeverity(v as BugSeverity)}
        hint="Critical: nobody can sign in, order or pay, or data is at risk."
        options={states('severity', BUG_SEVERITIES)}
      />
      <SelectField
        label="Where in the product"
        value={place}
        onChange={(v) => setPlace(v as typeof place)}
        options={BUG_PLACES.map((p) => [p, PLACES[p]] as const)}
      />
      <SelectField
        label="On which server"
        value={environment}
        onChange={(v) => setEnvironment(v as Environment)}
        options={ENVIRONMENTS.map((e) => [e, WHERE[e]] as const)}
      />
      <TextField
        label="Phone and app version"
        value={device}
        max={160}
        placeholder="For example Pixel 8, app 0.9.0"
        onChange={setDevice}
      />
      <FilePicker label="Add screenshots" photo files={files} onChange={setFiles} />
    </ConfirmAction>
  );
}
