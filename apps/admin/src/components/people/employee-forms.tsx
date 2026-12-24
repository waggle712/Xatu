'use client';

import {
  type EmployeeDetail,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  FOUNDER_STATUSES,
  type Grant,
  hasLeft,
  HEAD_PERMISSIONS,
  type OrgView,
  type Permission,
  PERMISSION_KEYS,
  PERMISSIONS,
} from '@xatu/shared';
import { useState } from 'react';
import { EMPLOYMENT, FOUNDER, statusLabel } from '@/lib/client/labels';
import { ConfirmAction } from '../ui/confirm';
import { DateField, SelectField } from '../ui/filters';
import { Badge, Notice } from '../ui/primitives';
import { CheckField, ManyField, orNull, PersonSelect, TextField } from './bits';

type Done = { onClose: () => void; onDone: (r: { id: string }) => void };

/** One form for a new record and for changes. Only the name must be filled in. */
export function EmployeeForm(props: Done & { org: OrgView; employee?: EmployeeDetail }) {
  const { org, employee: e } = props;
  const p = e?.private;
  const [f, setF] = useState({
    name: e?.name ?? '',
    email: p?.email ?? '',
    phone: p?.phone?.replace('+91', '') ?? '',
    founderStatus: e?.founderStatus ?? '',
    designationId: e?.designation?.id ?? '',
    extraDesignationIds: e?.extraDesignations.map((d) => d.id) ?? [],
    departmentId: e?.department?.id ?? '',
    extraDepartmentIds: e?.extraDepartments.map((d) => d.id) ?? [],
    responsibilities: e?.responsibilities ?? '',
    joiningDate: p?.joiningDate ?? '',
    employmentType: p?.employmentType ?? '',
    workLocation: e?.workLocation ?? '',
  });
  const set = (change: Partial<typeof f>) => setF((old) => ({ ...old, ...change }));
  // An inactive one stays in the list while this person still has it.
  const choices = <T extends { id: string; name: string; active: boolean }>(
    all: T[],
    now: string[],
  ) => all.filter((x) => x.active || now.includes(x.id));
  const titles = choices(org.designations, [f.designationId, ...f.extraDesignationIds]);
  const departments = choices(org.departments, [f.departmentId, ...f.extraDepartmentIds]);
  return (
    <ConfirmAction<{ id: string }>
      wide
      title={e ? `Change ${e.name}` : 'Add an employee'}
      lead={
        e
          ? undefined
          : 'Only the name is needed now. They get an employee number by themselves; signing in is a separate step.'
      }
      label={e ? 'Save changes' : 'Add employee'}
      path={e ? `people/employees/${e.id}` : 'people/employees'}
      done={e ? 'Saved' : 'Employee added'}
      reasonHint="Kept in the audit log, for example “New joiner” or “Moved to Operations”."
      body={(reason) => {
        const phone = f.phone.replace(/[\s-]/g, '').replace(/^\+91/, '');
        if (phone && !/^[6-9]\d{9}$/.test(phone)) return 'Enter a 10-digit Indian mobile number.';
        return {
          name: f.name.trim(),
          email: orNull(f.email),
          phone: phone ? `+91${phone}` : null,
          founderStatus: f.founderStatus || null,
          designationId: f.designationId || null,
          extraDesignationIds: f.extraDesignationIds,
          departmentId: f.departmentId || null,
          extraDepartmentIds: f.extraDepartmentIds,
          responsibilities: orNull(f.responsibilities),
          joiningDate: f.joiningDate || null,
          employmentType: f.employmentType || null,
          workLocation: orNull(f.workLocation),
          reason,
        };
      }}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <div className="form-grid">
        <TextField
          label="Full name"
          value={f.name}
          max={120}
          required
          onChange={(name) => set({ name })}
        />
        <SelectField
          label="Founder status"
          value={f.founderStatus}
          onChange={(v) => set({ founderStatus: v as typeof f.founderStatus })}
          options={[
            ['', 'Not a founder'],
            ...FOUNDER_STATUSES.map((s) => [s, FOUNDER[s]!] as const),
          ]}
        />
        <SelectField
          label="Designation"
          value={f.designationId}
          onChange={(designationId) =>
            set({
              designationId,
              extraDesignationIds: f.extraDesignationIds.filter((x) => x !== designationId),
            })
          }
          options={[['', 'Not decided yet'], ...titles.map((d) => [d.id, d.name] as const)]}
        />
        <SelectField
          label="Department"
          value={f.departmentId}
          onChange={(departmentId) =>
            set({
              departmentId,
              extraDepartmentIds: f.extraDepartmentIds.filter((x) => x !== departmentId),
            })
          }
          options={[['', 'Not decided yet'], ...departments.map((d) => [d.id, d.name] as const)]}
        />
        <ManyField
          label="Also works in"
          empty="No other department yet."
          options={departments.filter((d) => d.id !== f.departmentId)}
          value={f.extraDepartmentIds}
          onChange={(extraDepartmentIds) => set({ extraDepartmentIds })}
        />
        <ManyField
          label="Further designations"
          empty="No other designation yet."
          options={titles.filter((d) => d.id !== f.designationId)}
          value={f.extraDesignationIds}
          onChange={(extraDesignationIds) => set({ extraDesignationIds })}
        />
        <TextField
          label="Additional responsibilities"
          area
          max={2000}
          value={f.responsibilities}
          hint="Shown on their card. It gives no permission by itself."
          onChange={(responsibilities) => set({ responsibilities })}
        />
        <TextField
          label="Mobile number"
          type="tel"
          value={f.phone}
          placeholder="10 digits"
          hint="They sign in with this number."
          onChange={(phone) => set({ phone })}
        />
        <TextField
          label="Email"
          type="email"
          max={200}
          value={f.email}
          onChange={(email) => set({ email })}
        />
        <DateField
          label="Joining date"
          value={f.joiningDate}
          onChange={(joiningDate) => set({ joiningDate })}
        />
        <SelectField
          label="Employment type"
          value={f.employmentType}
          onChange={(v) => set({ employmentType: v as typeof f.employmentType })}
          options={[
            ['', 'Not filled in'],
            ...EMPLOYMENT_TYPES.map((t) => [t, EMPLOYMENT[t]!] as const),
          ]}
        />
        <TextField
          label="Work location"
          max={120}
          value={f.workLocation}
          onChange={(workLocation) => set({ workLocation })}
        />
      </div>
    </ConfirmAction>
  );
}

export function StatusForm(props: Done & { employee: EmployeeDetail }) {
  const { employee: e } = props;
  const now = e.private!.status;
  const [status, setStatus] = useState(now);
  const leaving = hasLeft(status) && !hasLeft(now);
  return (
    <ConfirmAction<{ id: string }>
      title={`Status of ${e.name}`}
      label="Change status"
      danger={leaving}
      path={`people/employees/${e.id}/status`}
      body={(reason) => (status === now ? 'Choose another status.' : { status, reason })}
      done="Status changed"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <SelectField
        label="Employment status"
        value={status}
        onChange={(v) => setStatus(v as typeof status)}
        options={EMPLOYEE_STATUSES.map((s) => [s, statusLabel('employee', s).label] as const)}
      />
      {leaving && (
        <Notice tone="warn">
          Their sign-in, their permissions and any department they lead end at once. Their record,
          tasks and points stay. For a resignation, use the page Resignation, offboarding.
        </Notice>
      )}
      {hasLeft(now) && !hasLeft(status) && (
        <Notice>
          They come back without sign-in and without permissions. A super admin gives both again.
        </Notice>
      )}
    </ConfirmAction>
  );
}

export function ManagerForm(props: Done & { employee: EmployeeDetail; org: OrgView }) {
  const { employee: e } = props;
  const [managerId, setManager] = useState(e.managerId ?? '');
  return (
    <ConfirmAction<{ id: string }>
      title={`Who ${e.name} reports to`}
      lead="That person gives and reviews their tasks, and decides on their leave and attendance."
      label="Save"
      path={`people/employees/${e.id}/manager`}
      body={(reason) =>
        managerId === (e.managerId ?? '')
          ? 'Choose someone else.'
          : { managerId: managerId || null, reason }
      }
      done="Reporting line changed"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      <PersonSelect
        label="Reports to"
        value={managerId}
        onChange={setManager}
        people={props.org.people.filter((p) => p.id !== e.id)}
        none="Nobody"
      />
    </ConfirmAction>
  );
}

export function AccessForm(props: Done & { employee: EmployeeDetail }) {
  const { employee: e } = props;
  const on = e.access?.signIn === 'on';
  const phone = e.private?.phone ?? null;
  return (
    <ConfirmAction<{ id: string }>
      title={on ? `Stop ${e.name} from signing in` : `Let ${e.name} sign in`}
      label={on ? 'Stop sign-in' : 'Allow sign-in'}
      danger={on}
      path={`people/employees/${e.id}/access`}
      body={(reason) =>
        on || phone
          ? { enabled: !on, phone, reason }
          : 'Close this and add their mobile number under Change details first.'
      }
      done={on ? 'Sign-in stopped' : 'They can sign in now'}
      onClose={props.onClose}
      onDone={props.onDone}
    >
      {on ? (
        <Notice tone="warn">
          They are signed out everywhere at once. Their record and permissions stay.
        </Notice>
      ) : phone ? (
        <Notice>
          They open this console and sign in with a code sent to <strong>{phone}</strong>. The first
          time they also set up an authenticator app. They see only their own pages until you give
          them permissions. Nothing is sent to them now.
        </Notice>
      ) : (
        <Notice tone="warn">Add their mobile number first.</Notice>
      )}
    </ConfirmAction>
  );
}

const GROUPS: [title: string, prefix: string][] = [
  ['People', 'people.'],
  ['Work', 'tasks.'],
  ['Points', 'points.'],
  ['Finance', 'finance.'],
];
const everywhere = (g: Grant) => g.departmentId === null;

/** Every permission one by one. A designation or responsibility never ticks a box by itself. */
export function PermissionsForm(props: Done & { employee: EmployeeDetail; org: OrgView }) {
  const { employee: e } = props;
  const [grants, setGrants] = useState<Grant[]>(
    e.access!.grants.map(({ permission, departmentId }) => ({ permission, departmentId })),
  );
  const departments = props.org.departments.filter((d) => d.active);
  const of = (p: Permission) => grants.filter((g) => g.permission === p);
  const set = (p: Permission, next: Grant[]) =>
    setGrants((old) => [...old.filter((g) => g.permission !== p), ...next]);
  return (
    <ConfirmAction<{ id: string }>
      wide
      title={`Permissions of ${e.name}`}
      lead="Tick only what they need for their work. Every change is in the audit log."
      label="Save permissions"
      path={`people/employees/${e.id}/permissions`}
      body={(reason) => ({ grants, reason })}
      done="Permissions saved"
      onClose={props.onClose}
      onDone={props.onDone}
    >
      {e.heads.length > 0 && (
        <Notice>
          As the head of {e.heads.map((h) => h.name).join(' and ')} they already have these for that
          department: {HEAD_PERMISSIONS.map((p) => PERMISSIONS[p].label.toLowerCase()).join(', ')}.
        </Notice>
      )}
      {GROUPS.map(([title, prefix]) => (
        <fieldset key={title} className="choices">
          <legend>{title}</legend>
          {PERMISSION_KEYS.filter((k) => k.startsWith(prefix)).map((k) => {
            const info = PERMISSIONS[k];
            const mine = of(k);
            const all = mine.some(everywhere);
            return (
              <div key={k} className="permission">
                <CheckField
                  checked={mine.length > 0}
                  onChange={(on) => set(k, on ? [{ permission: k, departmentId: null }] : [])}
                >
                  <span className="strong">{info.label}</span>{' '}
                  {!info.inUse && <Badge>No page yet</Badge>}
                  <span className="muted small" style={{ display: 'block' }}>
                    {info.about}
                  </span>
                </CheckField>
                {info.scoped && mine.length > 0 && departments.length > 0 && (
                  <div className="where row">
                    <CheckField
                      checked={all}
                      onChange={() => set(k, [{ permission: k, departmentId: null }])}
                    >
                      Whole company
                    </CheckField>
                    {departments.map((d) => (
                      <CheckField
                        key={d.id}
                        checked={mine.some((g) => g.departmentId === d.id)}
                        onChange={(on) => {
                          const rest = mine.filter(
                            (g) => !everywhere(g) && g.departmentId !== d.id,
                          );
                          const next = on ? [...rest, { permission: k, departmentId: d.id }] : rest;
                          set(k, next);
                        }}
                      >
                        {d.name}
                      </CheckField>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
      ))}
    </ConfirmAction>
  );
}
