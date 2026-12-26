'use client';

import {
  type DeploymentsView,
  INCIDENT_SEVERITIES,
  INCIDENT_STATUSES,
  type IncidentDetail,
} from '@xatu/shared';
import { Pencil } from 'lucide-react';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { APPS, DeploymentLine, History, states, WHERE } from '@/components/engineering/bits';
import { SERVICES, SEVERITIES } from '@/components/engineering/incident-words';
import { orNull, PersonSelect, TextField, useOrg } from '@/components/people/bits';
import { useCrumb } from '@/components/shell/topbar';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField } from '@/components/ui/filters';
import {
  Button,
  Card,
  ErrorState,
  Facts,
  Loading,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago } from '@/lib/client/format';

export default function Incident() {
  const { id } = useParams<{ id: string }>();
  const { data: i, error, reload } = useData<IncidentDetail>(`people/eng/incidents/${id}`);
  const [edit, setEdit] = useState(false);
  useCrumb(i?.code);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!i) return <Loading tall />;
  const text = (title: string, value: string | null, none: string) => (
    <Card title={title}>
      {value ? <p className="pre prose">{value}</p> : <p className="muted">{none}</p>}
    </Card>
  );
  return (
    <>
      <PageHeader
        title={i.title}
        lead={`${i.code}, ${SERVICES[i.service]}, ${WHERE[i.environment]}`}
        badges={
          <>
            <Status kind="sev" value={i.severity} />
            <Status kind="incident" value={i.status} />
          </>
        }
        actions={
          i.mayManage && (
            <Button variant="primary" icon={Pencil} onClick={() => setEdit(true)}>
              Update
            </Button>
          )
        }
      />
      <div className="grid main-side">
        <div className="stack loose">
          {text('Who feels it, and how', i.impact, '')}
          {text('Cause', i.cause, 'Not known yet.')}
          {text('What fixed it', i.resolution, 'Not fixed yet.')}
          {text('What we learned', i.postmortem, 'Written after it is resolved.')}
          <History events={i.events} kind="incident" />
        </div>
        <div className="side-col stack loose">
          <Card title="Details">
            <Facts
              items={[
                ['Leads it', i.owner?.name ?? 'Nobody yet'],
                ['Started', when(i.startedAt)],
                ['Resolved', i.resolvedAt ? when(i.resolvedAt) : 'Not yet'],
              ]}
            />
          </Card>
          <Card title="Deployment behind it">
            {i.deployment ? (
              <ul className="mini-list bare">
                <DeploymentLine d={i.deployment} />
              </ul>
            ) : (
              <p className="muted small">None is linked.</p>
            )}
          </Card>
        </div>
      </div>
      {edit && <UpdateForm incident={i} onClose={() => setEdit(false)} onDone={reload} />}
    </>
  );
}

function UpdateForm(props: { incident: IncidentDetail; onClose: () => void; onDone: () => void }) {
  const i = props.incident;
  const { data: org } = useOrg();
  const deployments = useData<DeploymentsView>('people/eng/deployments');
  const at = INCIDENT_STATUSES.indexOf(i.status);
  const [status, setStatus] = useState<string>(i.status);
  const [severity, setSeverity] = useState<string>(i.severity);
  const [ownerId, setOwner] = useState(i.owner?.id ?? '');
  const [deploymentId, setDeployment] = useState(i.deployment?.id ?? '');
  const [cause, setCause] = useState(i.cause ?? '');
  const [resolution, setResolution] = useState(i.resolution ?? '');
  const [postmortem, setPostmortem] = useState(i.postmortem ?? '');
  const [note, setNote] = useState('');
  const over = status === 'resolved' || status === 'postmortem';
  return (
    <ConfirmAction
      wide
      title={`Update ${i.code}`}
      label="Save"
      minReason={0}
      path={`people/eng/incidents/${i.id}`}
      body={() => ({
        status,
        severity,
        ownerId: ownerId || null,
        deploymentId: deploymentId || null,
        cause: orNull(cause),
        resolution: orNull(resolution),
        postmortem: orNull(postmortem),
        note,
      })}
      done="Updated"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="State"
        value={status}
        onChange={setStatus}
        options={states('incident', INCIDENT_STATUSES.slice(Math.max(0, at - 1)))}
      />
      <SelectField
        label="How bad"
        value={severity}
        onChange={setSeverity}
        options={INCIDENT_SEVERITIES.map((s) => [s, SEVERITIES[s]] as const)}
      />
      <PersonSelect
        label="Leads it"
        value={ownerId}
        onChange={setOwner}
        people={org?.people ?? []}
        none="Nobody yet"
      />
      <SelectField
        label="Deployment behind it"
        value={deploymentId}
        onChange={setDeployment}
        options={[
          ['', 'None or not known'],
          ...(deployments.data?.items ?? [])
            .filter((d) => d.environment === i.environment)
            .map((d) => [d.id, `${APPS[d.app]} ${d.commit.slice(0, 7)}, ${ago(d.at)}`] as const),
        ]}
      />
      <TextField
        label="Cause"
        area
        max={4000}
        value={cause}
        onChange={setCause}
        required={status === 'postmortem'}
      />
      <TextField
        label="What fixed it"
        area
        max={4000}
        value={resolution}
        required={over}
        onChange={setResolution}
      />
      {over && (
        <TextField
          label="What we learned"
          area
          max={8000}
          value={postmortem}
          required={status === 'postmortem'}
          hint="What happened, why we did not notice earlier, and what we change. No blame."
          onChange={setPostmortem}
        />
      )}
      <TextField
        label="What happened since the last update"
        area
        max={2000}
        required
        value={note}
        onChange={setNote}
      />
    </ConfirmAction>
  );
}
