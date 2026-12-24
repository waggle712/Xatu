'use client';

import type { EmployeeCard, OrgView } from '@xatu/shared';
import { ChevronDown, ChevronRight, Network, Pencil, Plus } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { FounderBadge, TextField, CheckField, useOrg } from '@/components/people/bits';
import { useMay } from '@/components/staff-context';
import { ConfirmAction } from '@/components/ui/confirm';
import { SelectField } from '@/components/ui/filters';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Empty,
  ErrorState,
  Loading,
  PageHeader,
  Segment,
} from '@/components/ui/primitives';
import { count, plural } from '@/lib/client/format';

type Designation = OrgView['designations'][number];

export default function Organisation() {
  const { data, error, reload } = useOrg();
  const [view, setView] = useState<'lines' | 'levels'>('lines');
  const may = useMay()('POST /admin/people/designations');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading tall />;
  return (
    <>
      <PageHeader
        title="Organisation structure"
        lead="Who works here, on which level, and who reports to whom."
        actions={
          <Segment
            label="Arrange by"
            value={view}
            onChange={setView}
            options={[
              { value: 'lines', label: 'Reporting lines' },
              { value: 'levels', label: 'Levels' },
            ]}
          />
        }
      />
      <div className="stack loose">
        {data.people.length === 0 ? (
          <Card>
            <Empty icon={Network} title="The chart fills itself">
              It shows everyone in the employee directory. Add the first employee there.
            </Empty>
          </Card>
        ) : view === 'lines' ? (
          <Lines people={data.people} />
        ) : (
          <Levels org={data} />
        )}
        {may && <Setup org={data} onDone={reload} />}
      </div>
    </>
  );
}

function OrgCard({ person: p }: { person: EmployeeCard }) {
  const also = p.extraDesignations.map((d) => d.name).join(', ');
  return (
    <div className="org-card">
      <Avatar name={p.name} src={p.photoUrl} />
      <div className="grow">
        <div className="row tight">
          <Link className="strong" href={`/people/employees/${p.id}`}>
            {p.name}
          </Link>
          <FounderBadge status={p.founderStatus} />
        </div>
        <p className="small">
          {p.designation?.name ?? 'No designation yet'}
          {also && `, also ${also}`}
        </p>
        <p className="muted small">
          {p.department?.name ?? 'No department yet'}
          {p.extraDepartments.length > 0 &&
            `, also ${p.extraDepartments.map((d) => d.name).join(', ')}`}
        </p>
        {p.responsibilities && <p className="muted small">{p.responsibilities}</p>}
      </div>
    </div>
  );
}

function Lines({ people }: { people: EmployeeCard[] }) {
  const [closed, setClosed] = useState<string[]>([]);
  const { top, under } = useMemo(() => {
    const here = new Set(people.map((p) => p.id));
    const under = new Map<string, EmployeeCard[]>();
    const top: EmployeeCard[] = [];
    for (const p of people) {
      if (p.managerId && here.has(p.managerId))
        under.set(p.managerId, [...(under.get(p.managerId) ?? []), p]);
      else top.push(p);
    }
    // Higher levels first; without a designation last.
    const level = (p: EmployeeCard) => p.designation?.level ?? 99;
    const byLevel = (a: EmployeeCard, b: EmployeeCard) => level(a) - level(b);
    top.sort(byLevel);
    for (const list of under.values()) list.sort(byLevel);
    return { top, under };
  }, [people]);
  const branch = (p: EmployeeCard) => {
    const team = under.get(p.id) ?? [];
    const open = !closed.includes(p.id);
    return (
      <li key={p.id}>
        <OrgCard person={p} />
        {team.length > 0 && (
          <Button
            size="sm"
            variant="quiet"
            icon={open ? ChevronDown : ChevronRight}
            aria-expanded={open}
            onClick={() => setClosed(open ? [...closed, p.id] : closed.filter((c) => c !== p.id))}
          >
            {plural(team.length, 'person reports', 'people report')} to {p.name}
          </Button>
        )}
        {team.length > 0 && open && <ul>{team.map(branch)}</ul>}
      </li>
    );
  };
  return (
    <>
      {under.size === 0 && people.length > 1 && (
        <p className="muted">
          No reporting lines are set yet, so everyone stands beside each other. Set them on each
          person’s page.
        </p>
      )}
      <ul className="org">{top.map(branch)}</ul>
    </>
  );
}

function Levels({ org }: { org: OrgView }) {
  const groups = [
    ...org.levels.map((l) => ({
      key: String(l.level),
      name: `Level ${l.level}: ${l.name}`,
      people: org.people.filter((p) => p.designation?.level === l.level),
    })),
    {
      key: 'none',
      name: 'No designation yet',
      people: org.people.filter((p) => !p.designation),
    },
  ].filter((g) => g.people.length > 0);
  return groups.map((g) => (
    <section key={g.key} className="stack tight">
      <h2>{g.name}</h2>
      <ul className="org">
        {g.people.map((p) => (
          <li key={p.id}>
            <OrgCard person={p} />
          </li>
        ))}
      </ul>
    </section>
  ));
}

/** Levels and designations are the company's own; nothing in the program depends on their names. */
function Setup({ org, onDone }: { org: OrgView; onDone: () => void }) {
  const [edit, setEdit] = useState<Designation | 'new' | null>(null);
  const [level, setLevel] = useState<{ level: number; name: string } | null>(null);
  const nextLevel = Math.max(0, ...org.levels.map((l) => l.level)) + 1;
  return (
    <div className="grid cols-2 top">
      <Card
        title="Designations"
        action={
          <Button size="sm" icon={Plus} onClick={() => setEdit('new')}>
            Add
          </Button>
        }
        flush
      >
        <ul className="mini-list">
          {org.designations.map((d) => (
            <li key={d.id}>
              <div>
                {d.name} {!d.active && <Badge>Not used any more</Badge>}
                <p className="muted small">
                  Level {d.level}, {plural(d.people, 'person', 'people')}
                </p>
              </div>
              <Button size="sm" icon={Pencil} onClick={() => setEdit(d)}>
                Change<span className="sr-only"> {d.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      </Card>
      <Card
        title="Levels"
        note="1 is the top."
        action={
          nextLevel <= 20 && (
            <Button size="sm" icon={Plus} onClick={() => setLevel({ level: nextLevel, name: '' })}>
              Add
            </Button>
          )
        }
        flush
      >
        <ul className="mini-list">
          {org.levels.map((l) => (
            <li key={l.level}>
              <span>
                {count(l.level)}. {l.name}
              </span>
              <Button size="sm" icon={Pencil} onClick={() => setLevel(l)}>
                Rename<span className="sr-only"> {l.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      </Card>
      {edit && (
        <DesignationForm
          org={org}
          designation={edit === 'new' ? null : edit}
          onClose={() => setEdit(null)}
          onDone={onDone}
        />
      )}
      {level && <LevelForm level={level} onClose={() => setLevel(null)} onDone={onDone} />}
    </div>
  );
}

function DesignationForm(props: {
  org: OrgView;
  designation: Designation | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { designation: d, org } = props;
  const [name, setName] = useState(d?.name ?? '');
  const [level, setLevel] = useState(String(d?.level ?? org.levels.at(-1)?.level ?? 1));
  const [active, setActive] = useState(d?.active ?? true);
  return (
    <ConfirmAction
      title={d ? `Change ${d.name}` : 'Add a designation'}
      label={d ? 'Save changes' : 'Add designation'}
      path={d ? `people/designations/${d.id}` : 'people/designations'}
      body={(reason) => ({ name: name.trim(), level: Number(level), active, reason })}
      done={d ? 'Saved' : 'Designation added'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField label="Name" value={name} max={80} required onChange={setName} />
      <SelectField
        label="Level"
        value={level}
        onChange={setLevel}
        options={org.levels.map((l) => [String(l.level), `${l.level}. ${l.name}`] as const)}
        hint="A level gives no permission. A super admin gives those one by one."
      />
      {d && (
        <CheckField checked={active} onChange={setActive}>
          Can be chosen for employees
        </CheckField>
      )}
    </ConfirmAction>
  );
}

function LevelForm(props: {
  level: { level: number; name: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const [name, setName] = useState(props.level.name);
  return (
    <ConfirmAction
      title={`Level ${props.level.level}`}
      label="Save"
      path={`people/levels/${props.level.level}`}
      body={(reason) => ({ name: name.trim(), reason })}
      done="Level saved"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField label="Name" value={name} max={80} required onChange={setName} />
    </ConfirmAction>
  );
}
