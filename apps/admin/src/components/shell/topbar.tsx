'use client';

import {
  Bell,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  LogOut,
  Menu as MenuIcon,
  Monitor,
  Moon,
  Search,
  Settings,
  Sun,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, type ReactNode, useContext, useEffect } from 'react';
import { homeOf, roleName } from '@/lib/client/access';
import { type Me, useMay } from '../staff-context';
import { MyNotices, useNotices } from '../people/notices';
import { Menu } from '../ui/menu';
import { Avatar } from '../ui/primitives';
import { useCounts } from './counts';
import { attention, pageOf, PAGES } from './nav';
import { type Theme, useTheme } from './theme';

const CrumbContext = createContext<(name: string | null) => void>(() => {});
/** A detail page names itself in the breadcrumbs (the order code, the shop's name). */
export function useCrumb(name: string | null | undefined) {
  const set = useContext(CrumbContext);
  useEffect(() => {
    set(name ?? null);
    return () => set(null);
  }, [name, set]);
}
export function CrumbProvider(props: { onName: (n: string | null) => void; children: ReactNode }) {
  return <CrumbContext.Provider value={props.onName}>{props.children}</CrumbContext.Provider>;
}

const THEMES: { value: Theme; label: string; icon: typeof Sun }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'Same as this computer', icon: Monitor },
];

export function Topbar(props: {
  me: Me;
  crumb: string | null;
  onMenu: () => void;
  onSearch: () => void;
  onSignOut: () => void;
}) {
  const { me } = props;
  const path = usePathname();
  const page = pageOf(path);
  const detail = page && path !== page.href;
  const { counts } = useCounts();
  const todo = counts ? attention(counts) : [];
  const waiting = todo.reduce((a, t) => a + t.n, 0);
  const may = useMay();
  const market = may('GET /admin/counts');
  const { notices, read } = useNotices();
  const unread = notices?.unread ?? 0;
  const total = waiting + unread;
  const home = homeOf(me);
  const [theme, setTheme] = useTheme();
  const name = me.name ?? me.phone;
  return (
    <header className="topbar">
      <button
        type="button"
        className="icon-btn menu-btn"
        aria-label="Open the menu"
        aria-controls="menu"
        onClick={props.onMenu}
      >
        <MenuIcon size={21} aria-hidden />
      </button>
      <nav className="crumbs" aria-label="Breadcrumbs">
        <ol>
          {path !== home && (
            <li>
              <Link href={home}>Dashboard</Link>
              <ChevronRight size={15} aria-hidden />
            </li>
          )}
          {page && detail && (
            <li>
              <Link href={page.href}>{page.label}</Link>
              <ChevronRight size={15} aria-hidden />
            </li>
          )}
          <li>
            <span aria-current="page">
              {detail ? (props.crumb ?? 'Details') : (page?.label ?? 'Page')}
            </span>
          </li>
        </ol>
      </nav>

      <button type="button" className="search-open" onClick={props.onSearch} aria-label="Search">
        <Search size={17} aria-hidden />
        <span>Search</span>
        <kbd aria-hidden>⌘K</kbd>
      </button>

      <Menu
        label="Notices"
        trigger={({ open, toggle }) => (
          <button
            type="button"
            className="icon-btn"
            aria-expanded={open}
            aria-label={
              total ? `Notices: ${unread} new, ${waiting} waiting for staff` : 'No new notices'
            }
            onClick={toggle}
          >
            <Bell size={20} aria-hidden />
            {total > 0 && <span className="dot">{total > 99 ? '99+' : total}</span>}
          </button>
        )}
      >
        {(close) => (
          <>
            {notices && <MyNotices notices={notices} read={read} close={close} />}
            {market && (
              <div className="menu-head">
                <h3>Waiting for staff</h3>
                {todo.length === 0 && (
                  <p className="muted small">
                    {counts ? 'Nothing needs you right now.' : 'The counts could not be loaded.'}
                  </p>
                )}
              </div>
            )}
            {todo.map((t) => {
              const Icon = PAGES.find((p) => p.href === t.href)?.icon ?? BellRing;
              return (
                <Link key={t.text} className="menu-item" href={t.href} onClick={close}>
                  <Icon size={18} aria-hidden />
                  <span className="grow">{t.text}</span>
                </Link>
              );
            })}
          </>
        )}
      </Menu>

      <Menu
        label="Your account"
        trigger={({ open, toggle }) => (
          <button
            type="button"
            className="profile-btn"
            aria-expanded={open}
            aria-label={`Your account: ${name}`}
            onClick={toggle}
          >
            <Avatar name={me.name ?? 'S'} />
            <span className="who">
              <span className="strong">{name}</span>
              <br />
              <span className="muted small">{roleName(me)}</span>
            </span>
            <ChevronDown size={16} aria-hidden />
          </button>
        )}
      >
        {(close) => (
          <>
            <div className="menu-head">
              <div className="strong">{name}</div>
              <div className="muted small">
                {me.name ? `${me.phone}, ` : ''}
                {roleName(me)}
              </div>
            </div>
            <hr />
            {THEMES.map((t) => (
              <button
                key={t.value}
                type="button"
                className="menu-item"
                aria-pressed={theme === t.value}
                onClick={() => setTheme(t.value)}
              >
                <t.icon size={18} aria-hidden />
                <span className="grow">{t.label}</span>
                {theme === t.value && <Check size={17} aria-hidden />}
              </button>
            ))}
            <hr />
            <Link className="menu-item" href="/settings" onClick={close}>
              <Settings size={18} aria-hidden />
              <span className="grow">Settings</span>
            </Link>
            <button type="button" className="menu-item" onClick={props.onSignOut}>
              <LogOut size={18} aria-hidden />
              <span className="grow">Sign out</span>
            </button>
          </>
        )}
      </Menu>
    </header>
  );
}
