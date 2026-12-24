'use client';

import type { AdminSearchResults, EmployeeRow } from '@xatu/shared';
import {
  Boxes,
  type LucideIcon,
  MessageSquareWarning,
  Search,
  SearchX,
  ShoppingBag,
  UserRound,
  X,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet } from '@/lib/client/api';
import { money } from '@/lib/client/format';
import { useMe } from '../staff-context';
import { Avatar, Empty, Status, Thumb } from '../ui/primitives';
import { mayOpen } from '@/lib/client/access';
import { opens, PAGES } from './nav';

interface Hit {
  key: string;
  href: string;
  photo: ReactNode;
  title: string;
  sub?: string;
  end?: ReactNode;
}

const icon = (I: LucideIcon) => <Thumb src={null} icon={I} />;

function groups(
  r: AdminSearchResults | null,
  team: EmployeeRow[],
): { title: string; hits: Hit[] }[] {
  return [
    ...(r ? marketplace(r) : []),
    {
      title: 'Colleagues',
      hits: team.slice(0, 6).map((e) => ({
        key: e.id,
        href: `/people/employees/${e.id}`,
        photo: <Avatar name={e.name} src={e.photoUrl} />,
        title: e.name,
        sub: e.designation?.name ?? e.code,
      })),
    },
  ].filter((g) => g.hits.length > 0);
}
function marketplace(r: AdminSearchResults): { title: string; hits: Hit[] }[] {
  return [
    {
      title: 'Orders',
      hits: r.orders.map((o) => ({
        key: o.id,
        href: `/orders/${o.id}`,
        photo: icon(ShoppingBag),
        title: o.code,
        sub: money(o.totalPaise),
        end: <Status kind="order" value={o.status} />,
      })),
    },
    {
      title: 'Makers',
      hits: r.sellers.map((s) => ({
        key: s.id,
        href: `/sellers/${s.id}`,
        photo: <Avatar name={s.businessName} src={s.photoUrl} />,
        title: s.businessName,
        sub: `@${s.handle}`,
        end: <Status kind="seller" value={s.status} />,
      })),
    },
    {
      title: 'Customers',
      hits: (r.users ?? []).map((u) => ({
        key: u.id,
        href: `/users/${u.id}`,
        photo: u.name ? <Avatar name={u.name} /> : icon(UserRound),
        title: u.name ?? 'No name yet',
        sub: u.phone,
      })),
    },
    {
      title: 'Products',
      hits: (r.products ?? []).map((p) => ({
        key: p.id,
        href: `/products/${p.id}`,
        photo: <Thumb src={p.photoUrl} icon={Boxes} />,
        title: p.title ?? 'Untitled draft',
        sub: p.shop,
      })),
    },
    {
      title: 'Grievances',
      hits: (r.grievances ?? []).map((g) => ({
        key: g.id,
        href: `/grievances?ticket=${encodeURIComponent(g.ticket)}&status=${g.status}`,
        photo: icon(MessageSquareWarning),
        title: g.ticket,
        end: <Status kind="grievance" value={g.status} />,
      })),
    },
  ];
}

/** Searches the whole marketplace on the server (not only what is on screen), by role. */
export function SearchPalette({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const me = useMe();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<{
    q: string;
    r: AdminSearchResults | null;
    team: EmployeeRow[];
  } | null>(null);
  const [error, setError] = useState('');
  const [active, setActive] = useState(0);
  const text = q.trim();

  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  useEffect(() => {
    setError('');
    setActive(0);
    if (text.length < 2) return;
    let old = false;
    const t = setTimeout(() => {
      const q = encodeURIComponent(text);
      const market = me && mayOpen(me, 'GET /admin/search');
      const team = me && mayOpen(me, 'GET /admin/people/employees');
      Promise.all([
        market ? apiGet<AdminSearchResults>(`search?q=${q}`) : null,
        team ? apiGet<{ items: EmployeeRow[] }>(`people/employees?q=${q}`) : null,
      ])
        .then(([r, t]) => !old && setFound({ q: text, r, team: t?.items ?? [] }))
        .catch(
          (e: unknown) => !old && setError(e instanceof Error ? e.message : 'Could not search.'),
        );
    }, 220);
    return () => {
      old = true;
      clearTimeout(t);
    };
  }, [text, me]);

  const shown = useMemo(() => {
    const pages = PAGES.filter(
      (p) =>
        me && opens(me, p) && (text === '' || p.label.toLowerCase().includes(text.toLowerCase())),
    ).map((p) => ({ key: p.href, href: p.href, photo: icon(p.icon), title: p.label }));
    return [
      ...(found && text.length >= 2 ? groups(found.r, found.team) : []),
      ...(pages.length ? [{ title: text ? 'Pages' : 'Go to a page', hits: pages as Hit[] }] : []),
    ];
  }, [found, text, me]);
  const flat = shown.flatMap((g) => g.hits);
  const go = (href: string) => {
    onClose();
    router.push(href);
  };

  useEffect(() => {
    list.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const waiting = text.length >= 2 && found?.q !== text && !error;
  return (
    <dialog
      ref={ref}
      className="palette"
      aria-label="Search"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => e.target === ref.current && onClose()}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        if (step && flat.length) {
          e.preventDefault();
          setActive((a) => (a + step + flat.length) % flat.length);
        }
        const hit = flat[active];
        if (e.key === 'Enter' && hit) {
          e.preventDefault();
          go(hit.href);
        }
      }}
    >
      <div className="palette-input">
        <Search size={20} aria-hidden />
        <input
          autoFocus
          value={q}
          maxLength={80}
          onChange={(e) => setQ(e.target.value)}
          placeholder={
            me && mayOpen(me, 'GET /admin/search')
              ? 'Order code, shop, name, phone, product or ticket'
              : 'Name of a colleague, or a page'
          }
          aria-label="Search"
          role="combobox"
          aria-expanded
          aria-controls="search-results"
          aria-activedescendant={flat[active] ? `hit-${flat[active].key}` : undefined}
        />
        <button type="button" className="icon-btn" aria-label="Close search" onClick={onClose}>
          <X size={18} aria-hidden />
        </button>
      </div>
      <div className="palette-list" id="search-results" role="listbox" ref={list}>
        <p className="sr-only" role="status">
          {waiting ? 'Searching' : `${flat.length} results`}
        </p>
        {error && <p className="error menu-head">{error}</p>}
        {flat.length === 0 && !error && !waiting && (
          <Empty icon={SearchX} title={`Nothing found for “${text}”`} small>
            Try part of a name, or a number like an order code.
          </Empty>
        )}
        {waiting && flat.length === 0 && <p className="muted menu-head">Searching…</p>}
        {shown.map((g) => (
          <div key={g.title} role="group" aria-label={g.title}>
            <h3>{g.title}</h3>
            {g.hits.map((h) => {
              const i = flat.indexOf(h);
              return (
                <a
                  key={h.key}
                  id={`hit-${h.key}`}
                  href={h.href}
                  className="menu-item"
                  role="option"
                  aria-selected={i === active}
                  data-active={i === active}
                  onMouseMove={() => setActive(i)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey) return;
                    e.preventDefault();
                    go(h.href);
                  }}
                >
                  <span className="who-cell grow">
                    {h.photo}
                    <span>
                      <span className="t">{h.title}</span>
                      {h.sub && <span className="s">{h.sub}</span>}
                    </span>
                  </span>
                  {h.end}
                </a>
              );
            })}
          </div>
        ))}
      </div>
    </dialog>
  );
}
