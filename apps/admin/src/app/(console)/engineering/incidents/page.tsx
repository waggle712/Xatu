'use client';

import {
  type Environment,
  ENVIRONMENTS,
  INCIDENT_SERVICES,
  INCIDENT_SEVERITIES,
  type IncidentRow,
} from '@xatu/shared';
import { Plus, Siren } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { WHERE } from '@/components/engineering/bits';
import { ListView } from '@/components/list-view';
import { TextField } from '@/components/people/bits';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField } from '@/components/ui/filters';
import { Button, PageHeader, Status } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { SERVICES, SEVERITIES } from '@/components/engineering/incident-words';

export default function Incidents() {
  const router = useRouter();
  const { data, error, reload } = useData<IncidentRow[]>('people/eng/incidents');
  const [write, setWrite] = useState(false);
  return (
    <>
      <PageHeader
        title="Incidents"
        lead="Something people need stopped working. One person leads, everyone sees the state, and afterwards we write what we learned."
        actions={
          <Button variant="danger" icon={Plus} onClick={() => setWrite(true)}>
            Report an incident
          </Button>
        }
      />
      <ListView<IncidentRow>
        items={data ?? []}
        state={error ? 'error' : data ? 'ready' : 'loading'}
        error={error}
        reload={reload}
        more={null}
        caption="Incidents"
        rowKey={(i) => i.id}
        empty="No incident was written down"
        emptyIcon={Siren}
        columns={[
          {
            label: 'Incident',
            cell: (i) => (
              <>
                <Link className="row-link strong" href={`/engineering/incidents/${i.id}`}>
                  {i.title}
                </Link>
                <div className="muted small">
                  {i.code}, {SERVICES[i.service]}, {WHERE[i.environment]}
                </div>
              </>
            ),
          },
          { label: 'How bad', cell: (i) => <Status kind="sev" value={i.severity} /> },
          {
            label: 'Leads it',
            cell: (i) => i.owner?.name ?? <span className="muted">Nobody yet</span>,
          },
          { label: 'Started', wide: true, cell: (i) => when(i.startedAt) },
          {
            label: 'Resolved',
            wide: true,
            cell: (i) => (i.resolvedAt ? when(i.resolvedAt) : 'Not yet'),
          },
          { label: 'State', end: true, cell: (i) => <Status kind="incident" value={i.status} /> },
        ]}
      />
      {write && (
        <ReportForm
          onClose={() => setWrite(false)}
          onDone={(r) => router.push(`/engineering/incidents/${r.id}`)}
        />
      )}
    </>
  );
}

function ReportForm(props: { onClose: () => void; onDone: (r: { id: string }) => void }) {
  const [title, setTitle] = useState('');
  const [severity, setSeverity] = useState<string>('sev2');
  const [service, setService] = useState<string>('api');
  const [environment, setEnvironment] = useState<Environment>('staging');
  const [impact, setImpact] = useState('');
  const [minutes, setMinutes] = useState('0');
  return (
    <ConfirmAction<{ id: string; code: string }>
      wide
      title="Report an incident"
      lead="Everyone who leads incidents gets a notice at once."
      label="Report"
      danger
      minReason={0}
      path="people/eng/incidents"
      body={() => ({
        title,
        severity,
        service,
        environment,
        impact,
        startedAt: new Date(Date.now() - Number(minutes) * 60_000).toISOString(),
      })}
      done={(r) => `${r.code} is reported`}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField
        label="What stopped working"
        value={title}
        max={160}
        required
        wide
        onChange={setTitle}
      />
      <SelectField
        label="How bad"
        value={severity}
        onChange={setSeverity}
        options={INCIDENT_SEVERITIES.map((s) => [s, SEVERITIES[s]] as const)}
      />
      <SelectField
        label="Which part"
        value={service}
        onChange={setService}
        options={INCIDENT_SERVICES.map((s) => [s, SERVICES[s]] as const)}
      />
      <SelectField
        label="On which server"
        value={environment}
        onChange={(v) => setEnvironment(v as Environment)}
        options={ENVIRONMENTS.map((e) => [e, WHERE[e]] as const)}
      />
      <SelectField
        label="Since when"
        value={minutes}
        onChange={setMinutes}
        options={[
          ['0', 'Just now'],
          ['15', '15 minutes ago'],
          ['60', 'An hour ago'],
          ['180', '3 hours ago'],
          ['720', '12 hours ago'],
          ['1440', 'A day ago'],
        ]}
      />
      <TextField
        label="Who feels it, and how"
        area
        max={2000}
        required
        value={impact}
        onChange={setImpact}
      />
    </ConfirmAction>
  );
}
