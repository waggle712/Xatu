'use client';

import type { AnnouncementView } from '@xatu/shared';
import { Megaphone, Plus } from 'lucide-react';
import { useState } from 'react';
import { CheckField, TextField, useOrg, usePost, Yes } from '@/components/people/bits';
import { useMay, useMe } from '@/components/staff-context';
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
import { ago, count } from '@/lib/client/format';

export default function Announcements() {
  const { data, error, reload } = useData<AnnouncementView[]>('people/announcements');
  const may = useMay()('POST /admin/people/announcements');
  const me = useMe();
  const { post, busy } = usePost();
  const [write, setWrite] = useState(false);
  const [down, setDown] = useState<AnnouncementView | null>(null);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!data) return <Loading />;
  const seen = (a: AnnouncementView, acknowledge: boolean) =>
    void post(
      `people/announcements/${a.id}/seen`,
      { acknowledge },
      acknowledge ? 'Thank you, confirmed' : undefined,
      reload,
    );
  return (
    <>
      <PageHeader
        title="Announcements"
        lead="News for the whole team or for your department."
        actions={
          may && (
            <Button variant="primary" icon={Plus} onClick={() => setWrite(true)}>
              Write announcement
            </Button>
          )
        }
      />
      {data.length === 0 ? (
        <Card>
          <Empty icon={Megaphone} title="No announcements yet">
            New ones appear here and in your notices.
          </Empty>
        </Card>
      ) : (
        <div className="stack">
          {data.map((a) => {
            const open = a.needsAck ? !a.acknowledgedAt : !a.readAt;
            return (
              <article key={a.id} className="card pad stack tight">
                <div className="between">
                  <h2>{a.title}</h2>
                  <span className="row tight">
                    {open && <Badge tone="info">New</Badge>}
                    <Badge>{a.department?.name ?? 'Whole company'}</Badge>
                  </span>
                </div>
                <p className="muted small">
                  {a.byName && `${a.byName}, `}
                  {ago(a.at)}
                </p>
                <p className="pre prose">{a.body}</p>
                <div className="between" style={{ flexWrap: 'wrap' }}>
                  <span>
                    {me?.employeeId && open && (
                      <Button
                        size="sm"
                        variant={a.needsAck ? 'primary' : 'default'}
                        busy={busy === `people/announcements/${a.id}/seen`}
                        onClick={() => seen(a, a.needsAck)}
                      >
                        {a.needsAck ? 'I have read this and agree to follow it' : 'Mark as read'}
                      </Button>
                    )}
                    {me?.employeeId && !open && <Yes>{a.needsAck ? 'You confirmed' : 'Read'}</Yes>}
                  </span>
                  <span className="row tight">
                    {a.reach && (
                      <span className="muted small">
                        {count(a.reach.read)} of {count(a.reach.people)} read
                        {a.needsAck && `, ${count(a.reach.acknowledged)} confirmed`}
                      </span>
                    )}
                    {a.mayArchive && (
                      <Button size="sm" onClick={() => setDown(a)}>
                        Take down<span className="sr-only">: {a.title}</span>
                      </Button>
                    )}
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {write && <WriteForm onClose={() => setWrite(false)} onDone={reload} />}
      {down && (
        <ConfirmAction
          title={`Take down “${down.title}”`}
          lead="Nobody sees it any more. It stays in the records."
          label="Take down"
          danger
          path={`people/announcements/${down.id}/archive`}
          body={(reason) => ({ reason })}
          done="Announcement taken down"
          onClose={() => setDown(null)}
          onDone={reload}
        />
      )}
    </>
  );
}

function WriteForm(props: { onClose: () => void; onDone: () => void }) {
  const { data: org } = useOrg();
  const me = useMe();
  // Someone who may only write to some departments doesn't get the choice of the whole company.
  const grants = me?.grants.filter((g) => g.permission === 'people.announce') ?? [];
  const all = me?.role === 'super_admin' || grants.some((g) => g.departmentId === null);
  const departments =
    org?.departments.filter(
      (d) => d.active && (all || grants.some((g) => g.departmentId === d.id)),
    ) ?? [];
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [departmentId, setDepartment] = useState('');
  const [needsAck, setAck] = useState(false);
  return (
    <ConfirmAction
      wide
      title="Write an announcement"
      label="Publish"
      path="people/announcements"
      minReason={0}
      body={() =>
        !all && !departmentId
          ? 'Choose the department.'
          : {
              title: title.trim(),
              body: body.trim(),
              departmentId: departmentId || null,
              needsAck,
            }
      }
      done="Published. Everyone it is for gets a notice."
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <TextField label="Title" value={title} max={160} required onChange={setTitle} />
      <TextField label="Text" area value={body} max={5000} required onChange={setBody} />
      <SelectField
        label="For"
        value={departmentId}
        onChange={setDepartment}
        options={[
          ['', all ? 'The whole company' : 'Choose a department'],
          ...departments.map((d) => [d.id, d.name] as const),
        ]}
      />
      <CheckField checked={needsAck} onChange={setAck}>
        Everyone has to confirm it
        <span className="muted small" style={{ display: 'block' }}>
          For policies and rules. You see how many confirmed.
        </span>
      </CheckField>
    </ConfirmAction>
  );
}
