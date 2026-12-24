'use client';

import {
  type Access,
  type EmployeeCard,
  type FileRef,
  MAX_PEOPLE_FILE_BYTES,
  type NamedRef,
  type OrgView,
  type Permission,
  PEOPLE_FILE_TYPES,
} from '@xatu/shared';
import { Check as CheckIcon, FileText, Paperclip, X } from 'lucide-react';
import { type ReactNode, useId, useRef, useState } from 'react';
import { apiGet, apiPost, newKey } from '@/lib/client/api';
import { FOUNDER } from '@/lib/client/labels';
import { useToast } from '../ui/toast';
import { Avatar, Badge, Button, Who } from '../ui/primitives';
import { SelectField } from '../ui/filters';
import { useData } from '../use-list';

/** Departments, designations, levels and everyone's card: what most forms choose from. */
export const useOrg = () => useData<OrgView>('people/org');

const problem = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

/** A small change without a form. The same try keeps its key, so pressing twice does it once. */
export function usePost() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const key = useRef(newKey());
  async function post<T>(path: string, body: object, done?: string, after?: (r: T) => void) {
    setBusy(path);
    try {
      const r = await apiPost<T>(path, body, key.current);
      key.current = newKey();
      if (done) toast(done);
      after?.(r);
      return true;
    } catch (e) {
      toast(problem(e), { bad: true });
      // The API answered no: the next press is a new try.
      key.current = newKey();
      return false;
    } finally {
      setBusy(null);
    }
  }
  return { post, busy };
}

// ───────────────────────────── People ─────────────────────────────

export function Person(props: { person: EmployeeCard; link?: boolean; sub?: ReactNode }) {
  const p = props.person;
  return (
    <Who
      photo={<Avatar name={p.name} src={p.photoUrl} />}
      title={p.name}
      sub={props.sub ?? p.designation?.name ?? p.code}
      {...(props.link === false ? {} : { href: `/people/employees/${p.id}` })}
    />
  );
}
export const FounderBadge = ({ status }: { status: EmployeeCard['founderStatus'] }) =>
  status ? <Badge tone="info">{FOUNDER[status]}</Badge> : null;

export function PersonSelect(props: {
  label: string;
  value: string;
  onChange: (id: string) => void;
  people: readonly NamedRef[];
  none: string;
  hint?: ReactNode;
}) {
  return (
    <SelectField
      label={props.label}
      value={props.value}
      onChange={props.onChange}
      hint={props.hint}
      options={[['', props.none], ...props.people.map((p) => [p.id, p.name] as const)]}
    />
  );
}

/** What the signed-in person may do with this permission: the server decides, this keeps lists short. */
export function reachOf(
  me: Access | null,
  permission: Permission,
  people: readonly EmployeeCard[],
) {
  const grants = me?.grants.filter((g) => g.permission === permission) ?? [];
  const all = me?.role === 'super_admin' || grants.some((g) => g.departmentId === null);
  const team = new Set<string>();
  if (me?.leads && me.employeeId) {
    const next = [me.employeeId];
    while (next.length) {
      const above = next.pop();
      for (const p of people)
        if (p.managerId === above && p.id !== me.employeeId && !team.has(p.id)) {
          team.add(p.id);
          next.push(p.id);
        }
    }
  }
  const inDepartment = (id: string | undefined) => all || grants.some((g) => g.departmentId === id);
  return {
    all,
    inDepartment,
    covers: (p: EmployeeCard) => team.has(p.id) || inDepartment(p.department?.id),
  };
}

/** People of one department come first; everyone else can still be chosen. */
export const nearestFirst = (people: readonly EmployeeCard[], departmentId: string) => {
  const near = (p: EmployeeCard) =>
    p.department?.id === departmentId || p.extraDepartments.some((d) => d.id === departmentId);
  return [...people.filter(near), ...people.filter((p) => !near(p))];
};

// ───────────────────────────── Form fields ─────────────────────────────

export function TextField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  hint?: ReactNode;
  area?: boolean;
  max?: number;
  type?: 'text' | 'email' | 'tel' | 'number' | 'time' | 'month';
  min?: number;
  top?: number;
  step?: number;
  placeholder?: string;
  required?: boolean;
  wide?: boolean;
}) {
  const id = useId();
  const field = {
    id,
    className: 'input',
    value: props.value,
    maxLength: props.max,
    placeholder: props.placeholder,
    required: props.required,
    'aria-describedby': props.hint ? `${id}-hint` : undefined,
  };
  return (
    <div className={props.wide || props.area ? 'field all' : 'field'}>
      <label htmlFor={id}>{props.label}</label>
      {props.area ? (
        <textarea {...field} onChange={(e) => props.onChange(e.target.value)} />
      ) : (
        <input
          {...field}
          type={props.type ?? 'text'}
          min={props.min}
          max={props.top}
          step={props.step}
          onChange={(e) => props.onChange(e.target.value)}
        />
      )}
      {props.hint && (
        <span className="hint" id={`${id}-hint`}>
          {props.hint}
        </span>
      )}
    </div>
  );
}

export function CheckField(props: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={props.checked}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.checked)}
      />
      <span>
        {props.children}
        {props.hint && <span className="muted small"> {props.hint}</span>}
      </span>
    </label>
  );
}

/** Several of a list, as check boxes. */
export function ManyField(props: {
  label: string;
  options: readonly NamedRef[];
  value: string[];
  onChange: (v: string[]) => void;
  empty: string;
}) {
  const { value } = props;
  return (
    <fieldset className="choices all">
      <legend>{props.label}</legend>
      {props.options.length === 0 && <p className="muted small">{props.empty}</p>}
      <div className="row">
        {props.options.map((o) => (
          <CheckField
            key={o.id}
            checked={value.includes(o.id)}
            onChange={(on) =>
              props.onChange(on ? [...value, o.id] : value.filter((v) => v !== o.id))
            }
          >
            {o.name}
          </CheckField>
        ))}
      </div>
    </fieldset>
  );
}

// ───────────────────────────── Files ─────────────────────────────

const size = (bytes: number) =>
  bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The link is made when someone presses it: it works for a few minutes and only for them. */
export function FileLink({ file }: { file: FileRef }) {
  const toast = useToast();
  const open = async () => {
    // Opened at the press itself, or the browser blocks it.
    const tab = window.open('', '_blank');
    try {
      const { url } = await apiGet<{ url: string }>(`people/files/${file.id}`);
      if (tab) {
        tab.opener = null;
        tab.location.replace(url);
      }
    } catch (e) {
      tab?.close();
      toast(problem(e), { bad: true });
    }
  };
  return (
    <Button size="sm" icon={FileText} onClick={open}>
      {file.name} <span className="muted small">{size(file.bytes)}</span>
    </Button>
  );
}

const read = (f: File) =>
  new Promise<string>((done, fail) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result).split(',')[1] ?? '');
    r.onerror = () => fail(new Error('This file could not be read.'));
    r.readAsDataURL(f);
  });
export const uploadFile = async (f: File): Promise<FileRef> => {
  if (!(PEOPLE_FILE_TYPES as readonly string[]).includes(f.type))
    throw new Error('Only PDF, JPG, PNG or WebP files.');
  if (f.size > MAX_PEOPLE_FILE_BYTES) throw new Error('The file can be at most 5 MB.');
  const body = { name: f.name.slice(-160), type: f.type, data: await read(f) };
  return apiPost<FileRef>('people/files', body, newKey());
};

export function FilePicker(props: {
  label: string;
  files: FileRef[];
  onChange: (f: FileRef[]) => void;
  max?: number;
  /** Pictures only. */
  photo?: boolean;
}) {
  const { files, max = 5 } = props;
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const add = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    try {
      const added: FileRef[] = [];
      for (const f of [...list].slice(0, max - files.length)) added.push(await uploadFile(f));
      props.onChange([...files, ...added]);
    } catch (e) {
      toast(problem(e), { bad: true });
    } finally {
      setBusy(false);
      if (box.current) box.current.value = '';
    }
  };
  const types = PEOPLE_FILE_TYPES.filter((t) => !props.photo || t.startsWith('image/'));
  return (
    <div className="row tight all">
      {files.map((f) => (
        <span key={f.id} className="badge">
          <Paperclip size={14} aria-hidden /> {f.name}
          <button
            type="button"
            className="chip-x"
            aria-label={`Remove ${f.name}`}
            onClick={() => props.onChange(files.filter((x) => x.id !== f.id))}
          >
            <X size={14} aria-hidden />
          </button>
        </span>
      ))}
      <input
        ref={box}
        type="file"
        className="sr-only"
        tabIndex={-1}
        aria-label={props.label}
        accept={types.join(',')}
        multiple={max > 1}
        onChange={(e) => void add(e.target.files)}
      />
      {files.length < max && (
        <Button size="sm" icon={Paperclip} busy={busy} onClick={() => box.current?.click()}>
          {props.label}
        </Button>
      )}
    </div>
  );
}

// ───────────────────────────── Small things ─────────────────────────────

export function Progress({ value }: { value: number }) {
  return (
    <span className="progress">
      <span aria-hidden>
        <span style={{ width: `${value}%` }} />
      </span>
      <span>{value}%</span>
    </span>
  );
}
export const Yes = ({ children }: { children: ReactNode }) => (
  <span className="row tight small">
    <CheckIcon size={15} aria-hidden /> {children}
  </span>
);

/** 450 → "7 h 30 min" */
export const hours = (minutes: number) => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return [h > 0 && `${h} h`, (m > 0 || h === 0) && `${m} min`].filter(Boolean).join(' ');
};
/** 9:30 am, in India */
export const timeOf = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: 'numeric',
        minute: '2-digit',
      })
    : '—';
export const orNull = (v: string) => v.trim() || null;
