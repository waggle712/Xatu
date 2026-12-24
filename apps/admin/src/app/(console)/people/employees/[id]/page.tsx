'use client';

import { type EmployeeDetail, hasLeft, PERMISSIONS } from '@xatu/shared';
import { Camera, KeyRound, Network, Pencil, ShieldCheck, UserRoundCog } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { FounderBadge, uploadFile, useOrg, usePost } from '@/components/people/bits';
import {
  AccessForm,
  EmployeeForm,
  ManagerForm,
  PermissionsForm,
  StatusForm,
} from '@/components/people/employee-forms';
import { useCrumb } from '@/components/shell/topbar';
import { useMay, useMe } from '@/components/staff-context';
import {
  Avatar,
  Badge,
  Button,
  Card,
  ErrorState,
  Facts,
  Loading,
  Notice,
  PageHeader,
  Status,
  Timeline,
} from '@/components/ui/primitives';
import { useToast } from '@/components/ui/toast';
import { useData } from '@/components/use-list';
import { calendarDay } from '@/lib/client/format';
import { when } from '@/lib/client/api';
import { actionLabel, EMPLOYMENT, ROLE_NAMES } from '@/lib/client/labels';

const SIGN_IN = {
  on: ['Can sign in', 'good'],
  off: ['Sign-in stopped', 'neutral'],
  never: ['No sign-in yet', 'neutral'],
} as const;

export default function Employee() {
  const { id } = useParams<{ id: string }>();
  // Opening someone's record is written down, so it is not read again by itself.
  const {
    data: e,
    error,
    reload,
  } = useData<EmployeeDetail>(`people/employees/${id}`, { live: false });
  const { data: org } = useOrg();
  const may = useMay();
  const me = useMe();
  const [open, setOpen] = useState<'edit' | 'status' | 'manager' | 'access' | 'permissions' | null>(
    null,
  );
  useCrumb(e?.name);
  if (error) return <ErrorState message={error} retry={reload} />;
  if (!e) return <Loading tall />;
  const p = e.private;
  const left = !!p && hasLeft(p.status);
  const close = () => setOpen(null);
  const act = { onClose: close, onDone: reload };
  const superAdmin = me?.role === 'super_admin';
  return (
    <>
      <PageHeader
        title={
          <span className="row">
            <Avatar name={e.name} src={e.photoUrl} lg />
            {e.name}
          </span>
        }
        lead={e.code}
        badges={
          <>
            <FounderBadge status={e.founderStatus} />
            {p && <Status kind="employee" value={p.status} />}
          </>
        }
        actions={
          <>
            {e.isMe && <PhotoButton has={!!e.photoUrl} onDone={reload} />}
            {p && org && may('POST /admin/people/employees/:id') && (
              <Button icon={Pencil} onClick={() => setOpen('edit')}>
                Change details
              </Button>
            )}
            {p && !e.isMe && may('POST /admin/people/employees/:id/status') && (
              <Button icon={UserRoundCog} onClick={() => setOpen('status')}>
                Change status
              </Button>
            )}
          </>
        }
      />
      <div className="grid main-side">
        <div className="stack loose">
          <Card
            title="Role"
            action={
              org &&
              !left &&
              !e.isMe &&
              may('POST /admin/people/employees/:id/manager') && (
                <Button size="sm" icon={Network} onClick={() => setOpen('manager')}>
                  Change who they report to
                </Button>
              )
            }
          >
            <Facts
              items={[
                ['Designation', e.designation?.name ?? 'Not decided yet'],
                e.extraDesignations.length > 0 && [
                  'Further designations',
                  e.extraDesignations.map((d) => d.name).join(', '),
                ],
                [
                  'Department',
                  e.department ? (
                    <Link href={`/people/departments/${e.department.id}`}>{e.department.name}</Link>
                  ) : (
                    'None yet'
                  ),
                ],
                e.extraDepartments.length > 0 && [
                  'Also works in',
                  e.extraDepartments.map((d) => d.name).join(', '),
                ],
                e.heads.length > 0 && ['Leads', e.heads.map((d) => d.name).join(', ')],
                [
                  'Reports to',
                  e.managerId ? (
                    <Link href={`/people/employees/${e.managerId}`}>{e.managerName}</Link>
                  ) : (
                    'Nobody'
                  ),
                ],
                ['Work location', e.workLocation],
                !!e.responsibilities && [
                  'Additional responsibilities',
                  <span key="r" className="pre">
                    {e.responsibilities}
                  </span>,
                ],
              ]}
            />
          </Card>
          {p && (
            <Card
              title="Contact and employment"
              note={
                e.isMe
                  ? 'Only you, your department head and HR see this.'
                  : 'Confidential. That you opened this is in the audit log.'
              }
            >
              <Facts
                items={[
                  ['Mobile number', p.phone],
                  ['Email', p.email],
                  ['Joined', p.joiningDate ? calendarDay(p.joiningDate, true) : null],
                  ['Employment type', p.employmentType ? EMPLOYMENT[p.employmentType] : null],
                ]}
              />
            </Card>
          )}
          {e.history && (
            <Card title="Changes to this record">
              {e.history.length === 0 ? (
                <p className="muted">No changes yet.</p>
              ) : (
                <Timeline
                  items={e.history.map((h) => ({
                    key: h.id,
                    title: actionLabel(h.action),
                    sub: (
                      <>
                        {when(h.at)}
                        {h.by && ` by ${h.by}`}
                        {h.reason && <div>{h.reason}</div>}
                      </>
                    ),
                  }))}
                />
              )}
            </Card>
          )}
        </div>
        <div className="side-col stack loose">
          <Card title="Their team" flush>
            {e.reports.length === 0 ? (
              <p className="card-note">Nobody reports to {e.isMe ? 'you' : e.name}.</p>
            ) : (
              <ul className="mini-list">
                {e.reports.map((r) => (
                  <li key={r.id}>
                    <div>
                      <Link className="row-link" href={`/people/employees/${r.id}`}>
                        {r.name}
                      </Link>
                      <p className="muted small">{r.designation ?? r.code}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {e.access && (
            <Card title="Access">
              <div className="stack">
                <div className="row tight">
                  <Badge tone={SIGN_IN[e.access.signIn][1]}>{SIGN_IN[e.access.signIn][0]}</Badge>
                  {e.access.marketplaceRole && (
                    <Badge tone="info">Marketplace: {ROLE_NAMES[e.access.marketplaceRole]}</Badge>
                  )}
                </div>
                {e.access.grants.length === 0 ? (
                  <p className="muted small">
                    No extra permissions. {e.isMe ? 'You see' : 'They see'} only{' '}
                    {e.isMe ? 'your' : 'their'} own work and what the whole team sees.
                  </p>
                ) : (
                  <ul className="stack tight small">
                    {e.access.grants.map((g) => (
                      <li key={`${g.permission}${g.departmentId}`}>
                        {PERMISSIONS[g.permission].label}
                        <span className="muted">
                          {' '}
                          ({g.departmentName ?? 'whole company'}
                          {!PERMISSIONS[g.permission].inUse && ', no page yet'})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {superAdmin && !left && !e.isMe && (
                  <div className="row tight">
                    <Button size="sm" icon={KeyRound} onClick={() => setOpen('access')}>
                      {e.access.signIn === 'on' ? 'Stop sign-in' : 'Let them sign in'}
                    </Button>
                    <Button
                      size="sm"
                      icon={ShieldCheck}
                      disabled={!org}
                      onClick={() => setOpen('permissions')}
                    >
                      Permissions
                    </Button>
                  </div>
                )}
                {e.isMe && (
                  <p className="muted small">
                    Nobody can change their own access. A super admin does it.
                  </p>
                )}
              </div>
            </Card>
          )}
        </div>
      </div>
      {left && (
        <Notice>
          {e.name} no longer works here. The record stays for the history of tasks and points.
        </Notice>
      )}
      {open === 'edit' && org && <EmployeeForm org={org} employee={e} {...act} />}
      {open === 'status' && <StatusForm employee={e} {...act} />}
      {open === 'manager' && org && <ManagerForm org={org} employee={e} {...act} />}
      {open === 'access' && <AccessForm employee={e} {...act} />}
      {open === 'permissions' && org && <PermissionsForm org={org} employee={e} {...act} />}
    </>
  );
}

function PhotoButton({ has, onDone }: { has: boolean; onDone: () => void }) {
  const box = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const { post, busy } = usePost();
  const save = async (f: File | undefined) => {
    if (!f) return;
    try {
      const file = await uploadFile(f);
      await post('people/me/photo', { fileId: file.id }, 'Your photo is saved', onDone);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'This photo could not be saved.', { bad: true });
    }
  };
  return (
    <>
      <input
        ref={box}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-label="Your photo"
        accept="image/jpeg,image/png,image/webp"
        onChange={(e) => void save(e.target.files?.[0])}
      />
      <Button icon={Camera} busy={busy !== null} onClick={() => box.current?.click()}>
        {has ? 'Change your photo' : 'Add your photo'}
      </Button>
      {has && (
        <Button
          variant="quiet"
          onClick={() => void post('people/me/photo', { fileId: null }, 'Photo removed', onDone)}
        >
          Remove
        </Button>
      )}
    </>
  );
}
