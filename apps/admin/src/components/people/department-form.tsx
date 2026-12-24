'use client';

import type { OrgView } from '@xatu/shared';
import { useState } from 'react';
import { ConfirmAction } from '../ui/confirm';
import { CheckField, nearestFirst, orNull, PersonSelect, TextField } from './bits';

export function DepartmentForm(props: {
  org: OrgView;
  department?: OrgView['departments'][number];
  onClose: () => void;
  onDone: () => void;
}) {
  const { department: d, org } = props;
  const [name, setName] = useState(d?.name ?? '');
  const [about, setAbout] = useState(d?.about ?? '');
  const [headId, setHead] = useState(d?.headId ?? '');
  const [stages, setStages] = useState(d?.stages.join('\n') ?? '');
  const [membersOnly, setMembersOnly] = useState(d?.membersOnly ?? false);
  const [active, setActive] = useState(d?.active ?? true);
  return (
    <ConfirmAction
      title={d ? `Change ${d.name}` : 'Add a department'}
      label={d ? 'Save changes' : 'Add department'}
      path={d ? `people/departments/${d.id}` : 'people/departments'}
      body={(reason) => ({
        name: name.trim(),
        about: orNull(about),
        headId: headId || null,
        active,
        membersOnly,
        stages: stages
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
        reason,
      })}
      done={d ? 'Saved' : 'Department added'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField label="Name" value={name} max={80} required onChange={setName} />
      <TextField label="What it does" value={about} max={300} onChange={setAbout} />
      <PersonSelect
        label="Head"
        value={headId}
        onChange={setHead}
        people={nearestFirst(org.people, d?.id ?? '')}
        none="Nobody yet"
        hint="The head sees this department’s records and decides on its tasks, leave and attendance. Only a super admin can choose one."
      />
      <TextField
        label="Steps of its work"
        area
        value={stages}
        onChange={setStages}
        hint="One on each line, up to 8. For example Design, Build, Test. Leave empty if it has none."
      />
      <CheckField checked={membersOnly} onChange={setMembersOnly}>
        Only its own people can get its tasks
        <span className="muted small" style={{ display: 'block' }}>
          Right for Finance: nobody else is given a money task by mistake.
        </span>
      </CheckField>
      {d && (
        <CheckField checked={active} onChange={setActive}>
          This department is open
        </CheckField>
      )}
    </ConfirmAction>
  );
}
