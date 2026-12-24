'use client';

import {
  type LeadershipView,
  MILESTONE_KINDS,
  MILESTONE_STATUSES,
  type NamedRef,
} from '@xatu/shared';
import { Flag, Landmark, Plus } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { FounderBadge, orNull, PersonSelect, TextField } from '@/components/people/bits';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { DateField, SelectField } from '@/components/ui/filters';
import {
  Avatar,
  Button,
  Card,
  Empty,
  ErrorState,
  Loading,
  PageHeader,
  Status,
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { calendarDay } from '@/lib/client/format';
import { statusLabel } from '@/lib/client/labels';

type Milestone = LeadershipView['milestones'][number];
const KIND = { initiative: 'Initiatives', milestone: 'Milestones', achievement: 'Achievements' };
const ONE = { initiative: 'Initiative', milestone: 'Milestone', achievement: 'Achievement' };

export default function Leadership() {
  const { data, error, reload } = useData<LeadershipView>('people/leadership');
  const may = useMay()('POST /admin/people/milestones');
  const [edit, setEdit] = useState<Milestone | 'new' | null>(null);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading tall />;
  return (
    <>
      <PageHeader
        title="Founders and leadership"
        lead="Who leads VAROR, what each of them takes care of, and where we are going."
        actions={
          may && (
            <Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>
              Add a milestone
            </Button>
          )
        }
      />
      <div className="stack loose">
        {data.people.length === 0 ? (
          <Card>
            <Empty icon={Landmark} title="Nobody to show yet">
              Founders and everyone on levels 1 to 3 appear here from the directory.
            </Empty>
          </Card>
        ) : (
          <div className="grid cols-3">
            {data.people.map((p) => (
              <article key={p.id} className="card pad stack tight tile-link">
                <Avatar name={p.name} src={p.photoUrl} lg />
                <div>
                  <h2>
                    <Link className="row-link" href={`/people/employees/${p.id}`}>
                      {p.name}
                    </Link>
                  </h2>
                  <p>{p.designation?.name}</p>
                  <p className="muted small">{p.department?.name}</p>
                </div>
                <div>
                  <FounderBadge status={p.founderStatus} />
                </div>
                {p.responsibilities && <p className="small pre">{p.responsibilities}</p>}
              </article>
            ))}
          </div>
        )}
        {MILESTONE_KINDS.map((k) => {
          const list = data.milestones.filter((m) => m.kind === k);
          if (list.length === 0) return null;
          return (
            <Card key={k} title={KIND[k]} flush>
              <ul className="mini-list">
                {list.map((m) => (
                  <li key={m.id}>
                    <div>
                      <span className="strong">{m.title}</span>
                      {m.about && <p className="small pre">{m.about}</p>}
                      <p className="muted small">
                        {[m.day && calendarDay(m.day, true), m.owner && `led by ${m.owner.name}`]
                          .filter(Boolean)
                          .join(', ')}
                      </p>
                    </div>
                    <div className="end row tight">
                      <Status kind="milestone" value={m.status} />
                      {may && (
                        <Button size="sm" onClick={() => setEdit(m)}>
                          Change<span className="sr-only"> {m.title}</span>
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
        {data.milestones.length === 0 && (
          <Card>
            <Empty small icon={Flag} title="No milestones yet">
              Initiatives, milestones and achievements of the company appear here.
            </Empty>
          </Card>
        )}
      </div>
      {edit && (
        <MilestoneForm
          milestone={edit === 'new' ? null : edit}
          people={data.people}
          onClose={() => setEdit(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

function MilestoneForm(props: {
  milestone: Milestone | null;
  people: NamedRef[];
  onClose: () => void;
  onDone: () => void;
}) {
  const m = props.milestone;
  const [f, setF] = useState({
    kind: m?.kind ?? 'milestone',
    title: m?.title ?? '',
    about: m?.about ?? '',
    status: m?.status ?? 'planned',
    day: m?.day ?? '',
    ownerId: m?.owner?.id ?? '',
  });
  const set = (change: Partial<typeof f>) => setF({ ...f, ...change });
  const people =
    m?.owner && !props.people.some((p) => p.id === m.owner!.id)
      ? [...props.people, m.owner]
      : props.people;
  return (
    <ConfirmAction
      title={m ? `Change “${m.title}”` : 'Add a milestone'}
      label={m ? 'Save changes' : 'Add'}
      path={m ? `people/milestones/${m.id}` : 'people/milestones'}
      minReason={0}
      body={() => ({
        ...f,
        title: f.title.trim(),
        about: orNull(f.about),
        day: f.day || null,
        ownerId: f.ownerId || null,
      })}
      done={m ? 'Saved' : 'Added'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <div className="form-grid">
        <SelectField
          label="Kind"
          value={f.kind}
          onChange={(v) => set({ kind: v as typeof f.kind })}
          options={MILESTONE_KINDS.map((k) => [k, ONE[k]] as const)}
        />
        <SelectField
          label="Status"
          value={f.status}
          onChange={(v) => set({ status: v as typeof f.status })}
          options={MILESTONE_STATUSES.map((s) => [s, statusLabel('milestone', s).label] as const)}
        />
        <TextField
          label="Title"
          wide
          required
          max={160}
          value={f.title}
          onChange={(title) => set({ title })}
        />
        <TextField
          label="About"
          area
          max={2000}
          value={f.about}
          onChange={(about) => set({ about })}
        />
        <DateField label="Day" value={f.day} onChange={(d) => set({ day: d })} />
        <PersonSelect
          label="Led by"
          value={f.ownerId}
          onChange={(ownerId) => set({ ownerId })}
          people={people}
          none="Nobody named"
        />
      </div>
    </ConfirmAction>
  );
}
