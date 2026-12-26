'use client';

import { ENG_APPS, type EngApp, RELEASE_KINDS, type ReleaseDetail } from '@xatu/shared';
import { useState } from 'react';
import { ManyField, orNull, TextField } from '../people/bits';
import { ConfirmAction } from '../ui/confirm';
import { SelectField } from '../ui/filters';
import { APPS } from './bits';

const KINDS = {
  major: 'Major: people have to learn something new',
  minor: 'Minor: new features',
  patch: 'Patch: only fixes',
  hotfix: 'Hotfix: one urgent repair',
} as const;

/** Also changes one: another commit means it has to be signed again. */
export function ReleaseForm(props: {
  release?: ReleaseDetail;
  onClose: () => void;
  onDone: (r: { id: string }) => void;
}) {
  const r = props.release;
  const [version, setVersion] = useState(r?.version ?? '');
  const [kind, setKind] = useState<string>(r?.kind ?? 'patch');
  const [apps, setApps] = useState<string[]>(r?.apps ?? []);
  const [commit, setCommit] = useState(r?.commit ?? '');
  const [features, setFeatures] = useState(r?.features ?? '');
  const [fixes, setFixes] = useState(r?.fixes ?? '');
  const [knownIssues, setKnown] = useState(r?.knownIssues ?? '');
  const [rollback, setRollback] = useState(r?.rollback ?? '');
  return (
    <ConfirmAction<{ id: string }>
      wide
      title={r ? `Change release ${r.version}` : 'New release'}
      lead={
        r?.commit
          ? 'Another commit has to be signed again by all three.'
          : 'With a commit it is ready to check. Without one it stays a draft.'
      }
      label={r ? 'Save' : 'Create'}
      path={r ? `people/eng/releases/${r.id}` : 'people/eng/releases'}
      body={(reason) =>
        apps.length === 0
          ? 'Choose what is released.'
          : {
              version: version.trim(),
              kind,
              apps: ENG_APPS.filter((a) => apps.includes(a)),
              commit: orNull(commit),
              features: orNull(features),
              fixes: orNull(fixes),
              knownIssues: orNull(knownIssues),
              rollback: orNull(rollback),
              reason,
            }
      }
      done={r ? 'Saved' : 'Release created'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField
        label="Version"
        value={version}
        max={11}
        required
        placeholder="1.2.0"
        onChange={setVersion}
      />
      <SelectField
        label="What kind"
        value={kind}
        onChange={setKind}
        options={RELEASE_KINDS.map((k) => [k, KINDS[k]] as const)}
      />
      <ManyField
        label="What is released"
        value={apps}
        onChange={setApps}
        empty=""
        options={ENG_APPS.map((a: EngApp) => ({ id: a, name: APPS[a] }))}
      />
      <TextField
        label="Commit"
        value={commit}
        max={40}
        wide
        hint="All 40 letters and digits, from the page of the commit on GitHub."
        onChange={setCommit}
      />
      <TextField label="New for people" area max={5000} value={features} onChange={setFeatures} />
      <TextField label="Fixed" area max={5000} value={fixes} onChange={setFixes} />
      <TextField label="Known problems" area max={5000} value={knownIssues} onChange={setKnown} />
      <TextField
        label="How to go back"
        area
        max={2000}
        value={rollback}
        hint="What to do when it goes wrong, step by step."
        onChange={setRollback}
      />
    </ConfirmAction>
  );
}
