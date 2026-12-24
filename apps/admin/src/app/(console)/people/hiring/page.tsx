'use client';

import {
  CANDIDATE_STAGES,
  EMPLOYMENT_TYPES,
  type HiringView,
  OPENING_STATUSES,
  type OrgView,
} from '@xatu/shared';
import { Briefcase, Plus, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { orNull, PersonSelect, TextField, useOrg } from '@/components/people/bits';
import { Checklists } from '@/components/people/checklists';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField } from '@/components/ui/filters';
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorState,
  Loading,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { ago, count, plural } from '@/lib/client/format';
import { EMPLOYMENT, STAGE, statusLabel } from '@/lib/client/labels';

type Opening = HiringView['openings'][number];
type Candidate = HiringView['candidates'][number];

export default function Hiring() {
  const { data, error, reload } = useData<HiringView>('people/hiring');
  const { data: org } = useOrg();
  const [opening, setOpening] = useState<Opening | 'new' | null>(null);
  const [candidate, setCandidate] = useState<Candidate | 'new' | null>(null);
  const [erase, setErase] = useState<Candidate | null>(null);
  const [start, setStart] = useState(false);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const title = (id: string) => data.openings.find((o) => o.id === id)?.name ?? '—';
  const onboarding = data.checklists.filter((c) => c.kind === 'onboarding');
  return (
    <>
      <PageHeader
        title="Recruitment and onboarding"
        lead="From an open position to the first good day at work."
        actions={
          <>
            <Button icon={UserPlus} disabled={!org} onClick={() => setStart(true)}>
              Start onboarding
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => setOpening('new')}>
              Add opening
            </Button>
          </>
        }
      />
      <div className="stack loose">
        {onboarding.length > 0 && <Checklists lists={onboarding} onDone={reload} />}
        <Card title="Openings" note="For your own planning. Nothing is published." flush>
          {data.openings.length === 0 ? (
            <Empty small icon={Briefcase} title="No openings yet">
              Add one when you look for someone.
            </Empty>
          ) : (
            <ul className="mini-list">
              {data.openings.map((o) => (
                <li key={o.id}>
                  <div>
                    <span className="strong">{o.name}</span>
                    <p className="muted small">
                      {EMPLOYMENT[o.employmentType]}
                      {o.department && `, ${o.department.name}`},{' '}
                      {plural(o.wanted, 'person', 'people')} wanted,{' '}
                      {plural(
                        data.candidates.filter((c) => c.openingId === o.id).length,
                        'candidate',
                      )}
                    </p>
                  </div>
                  <div className="end row tight">
                    <Status kind="opening" value={o.status} />
                    <Button size="sm" onClick={() => setOpening(o)}>
                      Change<span className="sr-only"> {o.name}</span>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <div className="stack tight">
          <div className="between">
            <h2>Candidates</h2>
            <Button
              icon={Plus}
              disabled={!data.openings.some((o) => o.status !== 'closed')}
              onClick={() => setCandidate('new')}
            >
              Add candidate
            </Button>
          </div>
          {data.candidates.length > 0 && (
            <div className="row tight">
              {CANDIDATE_STAGES.map((s) => (
                <Badge key={s}>
                  {STAGE[s]} {count(data.candidates.filter((c) => c.stage === s).length)}
                </Badge>
              ))}
            </div>
          )}
          <ListView
            items={data.candidates}
            state="ready"
            error=""
            reload={reload}
            more={null}
            caption="Candidates"
            rowKey={(c) => c.id}
            empty="No candidates yet"
            emptyIcon={UserPlus}
            emptyNote="Add an opening first, then the people who apply."
            columns={[
              {
                label: 'Name',
                cell: (c) => (
                  <>
                    <span className="strong">{c.name}</span>
                    <div className="muted small">{title(c.openingId)}</div>
                  </>
                ),
              },
              {
                label: 'Contact',
                wide: true,
                cell: (c) => [c.phone, c.email].filter(Boolean).join(', ') || '—',
              },
              {
                label: 'Stage',
                cell: (c) => (
                  <Badge
                    tone={
                      c.stage === 'hired' ? 'good' : c.stage === 'not_selected' ? 'neutral' : 'info'
                    }
                  >
                    {STAGE[c.stage]}
                  </Badge>
                ),
              },
              { label: 'Changed', wide: true, cell: (c) => ago(c.updatedAt) },
              {
                label: '',
                end: true,
                cell: (c) => (
                  <span className="row tight">
                    <Button size="sm" onClick={() => setCandidate(c)}>
                      Change<span className="sr-only"> {c.name}</span>
                    </Button>
                    <Button size="sm" variant="danger" onClick={() => setErase(c)}>
                      Erase<span className="sr-only"> {c.name}</span>
                    </Button>
                  </span>
                ),
              },
            ]}
          />
        </div>
      </div>
      {opening && org && (
        <OpeningForm
          org={org}
          opening={opening === 'new' ? null : opening}
          onClose={() => setOpening(null)}
          onDone={reload}
        />
      )}
      {candidate && (
        <CandidateForm
          openings={data.openings}
          candidate={candidate === 'new' ? null : candidate}
          onClose={() => setCandidate(null)}
          onDone={reload}
        />
      )}
      {erase && (
        <ConfirmAction
          title={`Erase ${erase.name}`}
          lead="Name, contact details and notes are deleted for good. This can’t be undone."
          label="Erase for good"
          danger
          path={`people/candidates/${erase.id}/erase`}
          body={(reason) => ({ reason })}
          reasonHint="For example “Not selected, kept long enough”. Don’t write the name here."
          done="Candidate erased"
          onClose={() => setErase(null)}
          onDone={reload}
        />
      )}
      {start && org && <StartForm org={org} onClose={() => setStart(false)} onDone={reload} />}
    </>
  );
}

function OpeningForm(props: {
  org: OrgView;
  opening: Opening | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const o = props.opening;
  const [f, setF] = useState({
    title: o?.name ?? '',
    about: o?.about ?? '',
    departmentId: o?.department?.id ?? '',
    employmentType: o?.employmentType ?? 'full_time',
    wanted: String(o?.wanted ?? 1),
    status: o?.status ?? 'open',
  });
  const set = (change: Partial<typeof f>) => setF({ ...f, ...change });
  return (
    <ConfirmAction
      title={o ? `Change ${o.name}` : 'Add an opening'}
      label={o ? 'Save changes' : 'Add opening'}
      path={o ? `people/openings/${o.id}` : 'people/openings'}
      minReason={0}
      body={() => ({
        ...f,
        title: f.title.trim(),
        about: orNull(f.about),
        departmentId: f.departmentId || null,
        wanted: Number(f.wanted),
      })}
      done={o ? 'Saved' : 'Opening added'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <div className="form-grid">
        <TextField
          label="Position"
          wide
          required
          max={120}
          value={f.title}
          onChange={(title) => set({ title })}
        />
        <SelectField
          label="Department"
          value={f.departmentId}
          onChange={(departmentId) => set({ departmentId })}
          options={[
            ['', 'Not decided yet'],
            ...props.org.departments.filter((d) => d.active).map((d) => [d.id, d.name] as const),
          ]}
        />
        <SelectField
          label="Employment type"
          value={f.employmentType}
          onChange={(v) => set({ employmentType: v as typeof f.employmentType })}
          options={EMPLOYMENT_TYPES.map((t) => [t, EMPLOYMENT[t]!] as const)}
        />
        <TextField
          label="How many people"
          type="number"
          min={1}
          top={100}
          value={f.wanted}
          onChange={(wanted) => set({ wanted })}
        />
        <SelectField
          label="Status"
          value={f.status}
          onChange={(v) => set({ status: v as typeof f.status })}
          options={OPENING_STATUSES.map((s) => [s, statusLabel('opening', s).label] as const)}
        />
        <TextField
          label="What the work is"
          area
          max={3000}
          value={f.about}
          onChange={(about) => set({ about })}
        />
      </div>
    </ConfirmAction>
  );
}

function CandidateForm(props: {
  openings: Opening[];
  candidate: Candidate | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const c = props.candidate;
  const openings = props.openings.filter((o) => o.status !== 'closed' || o.id === c?.openingId);
  const [f, setF] = useState({
    openingId: c?.openingId ?? openings[0]?.id ?? '',
    name: c?.name ?? '',
    email: c?.email ?? '',
    phone: c?.phone?.replace('+91', '') ?? '',
    stage: c?.stage ?? 'applied',
    notes: c?.notes ?? '',
  });
  const set = (change: Partial<typeof f>) => setF({ ...f, ...change });
  return (
    <ConfirmAction
      title={c ? `Change ${c.name}` : 'Add a candidate'}
      label={c ? 'Save changes' : 'Add candidate'}
      path={c ? `people/candidates/${c.id}` : 'people/candidates'}
      minReason={0}
      body={() => {
        const phone = f.phone.replace(/[\s-]/g, '').replace(/^\+91/, '');
        if (phone && !/^[6-9]\d{9}$/.test(phone)) return 'Enter a 10-digit Indian mobile number.';
        return {
          ...f,
          name: f.name.trim(),
          email: orNull(f.email),
          phone: phone ? `+91${phone}` : null,
          notes: orNull(f.notes),
        };
      }}
      done={c ? 'Saved' : 'Candidate added'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <div className="form-grid">
        <TextField
          label="Name"
          required
          max={120}
          value={f.name}
          onChange={(name) => set({ name })}
        />
        <SelectField
          label="Opening"
          value={f.openingId}
          onChange={(openingId) => set({ openingId })}
          options={openings.map((o) => [o.id, o.name] as const)}
        />
        <TextField
          label="Mobile number"
          type="tel"
          value={f.phone}
          onChange={(phone) => set({ phone })}
        />
        <TextField
          label="Email"
          type="email"
          max={200}
          value={f.email}
          onChange={(email) => set({ email })}
        />
        <SelectField
          label="Stage"
          value={f.stage}
          onChange={(v) => set({ stage: v as typeof f.stage })}
          options={CANDIDATE_STAGES.map((s) => [s, STAGE[s]!] as const)}
        />
        <TextField
          label="Notes"
          area
          max={5000}
          value={f.notes}
          hint="Keep to the work. The candidate may ask to see what is written here."
          onChange={(notes) => set({ notes })}
        />
      </div>
    </ConfirmAction>
  );
}

function StartForm(props: { org: OrgView; onClose: () => void; onDone: () => void }) {
  const [employeeId, setEmployee] = useState('');
  return (
    <ConfirmAction
      title="Start onboarding"
      lead="Makes a list from the steps in HR settings. Add the person to the directory first."
      label="Start onboarding"
      path="people/checklists"
      minReason={0}
      body={() =>
        employeeId ? { employeeId, kind: 'onboarding', lastDay: null } : 'Choose the new colleague.'
      }
      done="Onboarding started"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <PersonSelect
        label="New colleague"
        value={employeeId}
        onChange={setEmployee}
        people={props.org.people}
        none="Choose a person"
      />
    </ConfirmAction>
  );
}
