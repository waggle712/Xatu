'use client';

import {
  ArrowDownRight,
  ArrowUpRight,
  CircleAlert,
  LockKeyhole,
  Info,
  LoaderCircle,
  type LucideIcon,
  RotateCw,
  TriangleAlert,
  CircleCheck,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { NO_ACCESS } from '@/lib/client/api';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { statusLabel, type StatusKind, type Tone } from '@/lib/client/labels';

type Variant = 'default' | 'primary' | 'danger' | 'danger-solid' | 'quiet';
const cls = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' ');

export function Button({
  variant = 'default',
  size,
  busy,
  icon: Icon,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant;
  size?: 'sm';
  busy?: boolean;
  icon?: LucideIcon;
}) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={cls('btn', variant !== 'default' && variant, size, className)}
    >
      {busy ? (
        <LoaderCircle size={17} className="spin" aria-hidden />
      ) : (
        Icon && <Icon size={17} aria-hidden />
      )}
      {children}
    </button>
  );
}

export function LinkButton(props: {
  href: string;
  variant?: Variant;
  size?: 'sm';
  icon?: LucideIcon;
  children: ReactNode;
}) {
  const { variant, icon: Icon } = props;
  return (
    <Link href={props.href} className={cls('btn', variant !== 'default' && variant, props.size)}>
      {Icon && <Icon size={17} aria-hidden />}
      {props.children}
    </Link>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cls('badge', tone !== 'neutral' && tone)}>{children}</span>;
}
export function Status({ kind, value }: { kind: StatusKind; value: string }) {
  const { label, tone } = statusLabel(kind, value);
  return <Badge tone={tone}>{label}</Badge>;
}

const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    // Whole characters, so Tamil vowel signs stay with their letter.
    .map((w) => [...new Intl.Segmenter().segment(w)][0]?.segment ?? '')
    .join('')
    .toUpperCase();

/** A person or shop: their real photo when there is one, else their initials. */
export function Avatar(props: { name: string | null; src?: string | null; lg?: boolean }) {
  const { name, src, lg } = props;
  return (
    <span className={cls('avatar', lg && 'lg')} aria-hidden>
      {src ? (
        <img src={src} alt="" loading="lazy" />
      ) : (
        initials(name ?? '') || <UserRound size={lg ? 26 : 18} />
      )}
    </span>
  );
}
/** A product or reel photo; the icon shows when there is no photo. */
export function Thumb({
  src,
  icon: Icon,
  lg,
}: {
  src: string | null | undefined;
  icon: LucideIcon;
  lg?: boolean;
}) {
  return (
    <span className={cls('thumb', lg && 'lg')} aria-hidden>
      {src ? <img src={src} alt="" loading="lazy" /> : <Icon size={20} />}
    </span>
  );
}

/** Photo + two lines of text. With `href`, the link covers the whole table row or list item. */
export function Who(props: { photo: ReactNode; title: ReactNode; sub?: ReactNode; href?: string }) {
  return (
    <div className="who-cell">
      {props.photo}
      <div>
        {props.href ? (
          <Link className="t row-link" href={props.href}>
            {props.title}
          </Link>
        ) : (
          <span className="t">{props.title}</span>
        )}
        {props.sub && <span className="s">{props.sub}</span>}
      </div>
    </div>
  );
}

export function PageHeader(props: {
  title: ReactNode;
  lead?: ReactNode;
  badges?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="page-head">
      <div>
        <div className="title-row">
          <h1>{props.title}</h1>
          {props.badges}
        </div>
        {props.lead && <p className="lead">{props.lead}</p>}
      </div>
      {props.actions && <div className="actions">{props.actions}</div>}
    </header>
  );
}

export function Card(props: {
  title?: ReactNode;
  note?: ReactNode;
  action?: ReactNode;
  flush?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="card">
      {props.title && (
        <div className="card-head">
          <div>
            <h2>{props.title}</h2>
            {props.note && <p>{props.note}</p>}
          </div>
          {props.action}
        </div>
      )}
      <div className={cls('card-body', props.flush && 'flush')}>{props.children}</div>
    </section>
  );
}
export function MoreLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link className="more" href={href}>
      {children}
    </Link>
  );
}

export function Kpi(props: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  icon?: LucideIcon;
  href?: string;
  /** Something is waiting for a person. */
  alert?: boolean;
}) {
  const Icon = props.icon;
  const body = (
    <>
      <span className="k">
        {Icon && <Icon size={17} aria-hidden />}
        {props.label}
      </span>
      <span className="v num">{props.value}</span>
      {props.note && <span className="d">{props.note}</span>}
    </>
  );
  const c = cls('kpi', props.alert && 'alert');
  return props.href ? (
    <Link href={props.href} className={c}>
      {body}
    </Link>
  ) : (
    <div className={c}>{body}</div>
  );
}

/** Change against the period before. Nothing when there is nothing to compare with. */
export function Delta(props: { now: number; before: number; days: number; text: string }) {
  const { now, before, days } = props;
  const pct = before === 0 ? 0 : Math.round(((now - before) / before) * 100);
  const Icon = pct > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <>
      {props.text} in {days} days{' '}
      {pct !== 0 && (
        <span
          className={cls('delta', pct > 0 ? 'up' : 'down')}
          title={`${Math.abs(pct)}% ${pct > 0 ? 'more' : 'less'} than the ${days} days before`}
        >
          <Icon size={15} aria-hidden />
          <span className="sr-only">{pct > 0 ? 'up' : 'down'} </span>
          {Math.abs(pct)}%
        </span>
      )}
    </>
  );
}

export function Facts(props: {
  money?: boolean;
  items: (readonly [label: string, value: ReactNode, total?: 'total'] | null | false)[];
}) {
  return (
    <dl className={cls('facts', props.money && 'money')}>
      {props.items.map(
        (i) =>
          i && (
            <div key={i[0]} className={i[2]}>
              <dt>{i[0]}</dt>
              <dd>{i[1] ?? <span className="muted">Not given</span>}</dd>
            </div>
          ),
      )}
    </dl>
  );
}

const NOTICE_ICON = { info: Info, warn: TriangleAlert, bad: CircleAlert, good: CircleCheck };
export function Notice({
  tone = 'info',
  children,
}: {
  tone?: keyof typeof NOTICE_ICON;
  children: ReactNode;
}) {
  const Icon = NOTICE_ICON[tone];
  return (
    <div
      className={cls('notice', tone !== 'info' && tone)}
      role={tone === 'bad' ? 'alert' : 'note'}
    >
      <Icon size={18} aria-hidden />
      <div>{children}</div>
    </div>
  );
}

export function Empty(props: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  small?: boolean;
}) {
  const Icon = props.icon;
  return (
    <div className={cls('empty', props.small && 'small')}>
      <span className="ico">
        <Icon size={22} aria-hidden />
      </span>
      <h3>{props.title}</h3>
      {props.children && <p>{props.children}</p>}
      {props.action}
    </div>
  );
}
export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  // Asking again can't give a role what it may not see.
  if (message === NO_ACCESS)
    return (
      <Empty icon={LockKeyhole} title="This is not open to you">
        A super admin can change what is open to you.
      </Empty>
    );
  return (
    <div className="empty bad" role="alert">
      <span className="ico">
        <CircleAlert size={22} aria-hidden />
      </span>
      <h3>This could not be loaded</h3>
      <p>{message}</p>
      {retry && (
        <Button icon={RotateCw} onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function Skeleton({ h = '1rem', w = '100%' }: { h?: string; w?: string }) {
  return <div className="skel" style={{ height: h, width: w }} />;
}
/** Placeholder rows while a list or a page loads, announced once to screen readers. */
export function Loading({ rows = 6, tall }: { rows?: number; tall?: boolean }) {
  return (
    <div className="stack" aria-live="polite" aria-busy="true" style={{ padding: '1.25rem' }}>
      <span className="sr-only">Loading</span>
      {tall && <Skeleton h="9rem" />}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="row" style={{ flexWrap: 'nowrap' }}>
          <Skeleton h="2.6rem" w="2.6rem" />
          <Skeleton h="1rem" w={`${62 - ((i * 13) % 34)}%`} />
        </div>
      ))}
    </div>
  );
}

export function Timeline(props: {
  items: { key: string; title: ReactNode; sub?: ReactNode; state?: 'now' | 'todo' }[];
}) {
  return (
    <ol className="timeline">
      {props.items.map((i) => (
        <li key={i.key} className={i.state}>
          <div className="t">{i.title}</div>
          {i.sub && <div className="s">{i.sub}</div>}
        </li>
      ))}
    </ol>
  );
}

/** Filter tabs with real counts beside them. */
export function Tabs<T extends string>(props: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  tabs: readonly { value: T; label: string; n?: number | undefined }[];
}) {
  return (
    <div className="tabs" role="group" aria-label={props.label}>
      {props.tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          className="tab"
          aria-pressed={props.value === t.value}
          onClick={() => props.onChange(t.value)}
        >
          {t.label}
          {t.n !== undefined && <span className="n">{t.n.toLocaleString('en-IN')}</span>}
        </button>
      ))}
    </div>
  );
}

export function Segment<T extends string | number>(props: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; label: string }[];
}) {
  return (
    <div className="segment" role="group" aria-label={props.label}>
      {props.options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === props.value}
          onClick={() => props.onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
