'use client';

import { ACHIEVEMENT_RULES, type AchievementRule, type AchievementView } from '@xatu/shared';
import { Award, Plus } from 'lucide-react';
import { useState } from 'react';
import { CheckField, PersonSelect, Progress, TextField, useOrg } from '@/components/people/bits';
import { useMay } from '@/components/staff-context';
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
} from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { count, day } from '@/lib/client/format';

export default function Achievements() {
  const { data, error, reload } = useData<AchievementView[]>('people/achievements');
  const may = useMay();
  const { data: org } = useOrg();
  const [edit, setEdit] = useState<AchievementView | 'new' | null>(null);
  const [give, setGive] = useState<AchievementView | null>(null);
  const manages = may('POST /admin/people/achievements');
  const gives = may('POST /admin/people/achievements/:id/give');
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const shown = data.filter((a) => a.active || a.earnedAt || manages);
  return (
    <>
      <PageHeader
        title="Achievements"
        lead="Earned by real work, and yours for good."
        actions={
          manages && (
            <Button variant="primary" icon={Plus} onClick={() => setEdit('new')}>
              Add achievement
            </Button>
          )
        }
      />
      {shown.length === 0 ? (
        <Card>
          <Empty icon={Award} title="No achievements are set up yet">
            HR can add the first one here.
          </Empty>
        </Card>
      ) : (
        <div className="grid cols-3">
          {shown.map((a) => (
            <article key={a.id} className="card pad stack tight">
              <div className="row" style={{ flexWrap: 'nowrap' }}>
                <span className={a.earnedAt ? 'medal won' : 'medal'}>
                  <Award size={22} aria-hidden />
                </span>
                <div>
                  <h2>{a.name}</h2>
                  {a.earnedAt ? (
                    <Badge tone="good">Yours since {day(a.earnedAt)}</Badge>
                  ) : (
                    !a.active && <Badge>Not given any more</Badge>
                  )}
                </div>
              </div>
              <p>{a.about}</p>
              <p className="muted small">
                {ACHIEVEMENT_RULES[a.rule]}
                {a.rule !== 'given' && `: ${count(a.threshold)}`}
              </p>
              {!a.earnedAt && a.mine !== null && a.active && (
                <Progress value={Math.min(100, Math.floor((a.mine / a.threshold) * 100))} />
              )}
              {a.holders.length > 0 && (
                <p className="small">
                  Earned by{' '}
                  {a.holders
                    .slice(0, 6)
                    .map((h) => h.name)
                    .join(', ')}
                  {a.holders.length > 6 && ` and ${a.holders.length - 6} more`}
                </p>
              )}
              {(manages || gives) && (
                <div className="row tight">
                  {manages && (
                    <Button size="sm" onClick={() => setEdit(a)}>
                      Change<span className="sr-only"> {a.name}</span>
                    </Button>
                  )}
                  {gives && a.active && a.rule === 'given' && (
                    <Button size="sm" onClick={() => setGive(a)}>
                      Give it<span className="sr-only">: {a.name}</span>
                    </Button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
      {edit && (
        <AchievementForm
          achievement={edit === 'new' ? null : edit}
          onClose={() => setEdit(null)}
          onDone={reload}
        />
      )}
      {give && org && (
        <GiveForm
          achievement={give}
          people={org.people}
          onClose={() => setGive(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

function AchievementForm(props: {
  achievement: AchievementView | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const a = props.achievement;
  const [name, setName] = useState(a?.name ?? '');
  const [about, setAbout] = useState(a?.about ?? '');
  const [rule, setRule] = useState<AchievementRule>(a?.rule ?? 'tasks_done');
  const [threshold, setThreshold] = useState(String(a?.threshold ?? 10));
  const [active, setActive] = useState(a?.active ?? true);
  return (
    <ConfirmAction
      title={a ? `Change ${a.name}` : 'Add an achievement'}
      lead={a ? 'People who already have it keep it.' : undefined}
      label={a ? 'Save changes' : 'Add achievement'}
      path={a ? `people/achievements/${a.id}` : 'people/achievements'}
      body={(reason) => ({
        name: name.trim(),
        about: about.trim(),
        rule,
        threshold: rule === 'given' ? 1 : Number(threshold),
        active,
        reason,
      })}
      done={a ? 'Saved' : 'Achievement added'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField label="Name" value={name} max={80} required onChange={setName} />
      <TextField label="What it is for" value={about} max={300} required onChange={setAbout} />
      <SelectField
        label="Earned by"
        value={rule}
        onChange={(v) => setRule(v as AchievementRule)}
        options={Object.entries(ACHIEVEMENT_RULES)}
      />
      {rule !== 'given' && (
        <TextField
          label="How many"
          type="number"
          min={1}
          top={1000}
          value={threshold}
          onChange={setThreshold}
        />
      )}
      {a && (
        <CheckField checked={active} onChange={setActive}>
          Can still be earned
        </CheckField>
      )}
    </ConfirmAction>
  );
}

function GiveForm(props: {
  achievement: AchievementView;
  people: { id: string; name: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [employeeId, setEmployee] = useState('');
  return (
    <ConfirmAction
      title={`Give “${props.achievement.name}”`}
      label="Give it"
      path={`people/achievements/${props.achievement.id}/give`}
      body={(reason) => (employeeId ? { employeeId, reason } : 'Choose a person.')}
      reasonLabel="What did they do?"
      done="Given. They get a notice."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <PersonSelect
        label="To"
        value={employeeId}
        onChange={setEmployee}
        people={props.people}
        none="Choose a person"
      />
    </ConfirmAction>
  );
}
