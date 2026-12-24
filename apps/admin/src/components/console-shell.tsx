'use client';

import { LockKeyhole } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { apiGet } from '@/lib/client/api';
import { CountsProvider } from './shell/counts';
import { closedPage } from './shell/nav';
import { SearchPalette } from './shell/search';
import { Sidebar } from './shell/sidebar';
import { CrumbProvider, Topbar } from './shell/topbar';
import { type Me, StaffContext } from './staff-context';
import { homeOf, mayOpen, roleName } from '@/lib/client/access';
import { startLive } from '@/lib/client/live';
import { Empty, ErrorState, LinkButton, Loading } from './ui/primitives';
import { ToastProvider } from './ui/toast';

const COLLAPSED = 'varor-console-menu';

export function ConsoleShell({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState('');
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  const [crumb, setCrumb] = useState<string | null>(null);
  const path = usePathname();
  const router = useRouter();

  const load = useCallback(() => {
    setError('');
    apiGet<Me>('me')
      .then(setMe)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : 'Could not load.'));
  }, []);
  useEffect(() => {
    load();
    setCollapsed(localStorage.getItem(COLLAPSED) === 'narrow');
  }, [load]);
  const live = !!me && mayOpen(me, 'GET /admin/people/stream');
  useEffect(() => (live ? startLive() : undefined), [live]);
  // Someone without a marketplace role starts with their own day.
  const elsewhere = !!me && path === '/' && homeOf(me) !== '/';
  useEffect(() => {
    if (elsewhere) router.replace('/people');
  }, [elsewhere, router]);
  // The phone menu closes when a page opens.
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        // Not over an open form: its text would be hidden behind the search.
        if (!document.querySelector('dialog[open]')) setSearching(true);
      }
      if (e.key === 'Escape') setDrawer(false);
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);

  async function signOut() {
    await fetch('/api/auth/logout', { method: 'POST' });
    window.location.assign('/login');
  }
  function toggleMenu() {
    localStorage.setItem(COLLAPSED, collapsed ? 'wide' : 'narrow');
    setCollapsed(!collapsed);
  }

  if (error) {
    return (
      <main className="page">
        <div className="card">
          <ErrorState message={error} retry={load} />
        </div>
      </main>
    );
  }
  if (!me || elsewhere) {
    return (
      <main className="page">
        <Loading rows={5} tall />
      </main>
    );
  }
  const closed = closedPage(path, me);
  return (
    <StaffContext.Provider value={me}>
      <CountsProvider>
        <ToastProvider>
          <a className="skip-link" href="#content">
            Skip to the page
          </a>
          <div
            className="shell"
            data-collapsed={collapsed}
            data-drawer={drawer ? 'open' : 'closed'}
          >
            <Sidebar
              me={me}
              collapsed={collapsed && !drawer}
              onCollapse={toggleMenu}
              onNavigate={() => setDrawer(false)}
            />
            {drawer && (
              <button
                type="button"
                className="scrim"
                aria-label="Close the menu"
                onClick={() => setDrawer(false)}
              />
            )}
            <Topbar
              me={me}
              crumb={crumb}
              onMenu={() => setDrawer(true)}
              onSearch={() => setSearching(true)}
              onSignOut={() => void signOut()}
            />
            <main className="page" id="content" tabIndex={-1} style={{ outline: 'none' }}>
              <CrumbProvider onName={setCrumb}>
                {closed ? (
                  <div className="card">
                    <Empty
                      icon={LockKeyhole}
                      title={`${closed.label} is not open to you`}
                      action={<LinkButton href={homeOf(me)}>Open the dashboard</LinkButton>}
                    >
                      You are signed in as {roleName(me)}. A super admin can change what is open to
                      you.
                    </Empty>
                  </div>
                ) : (
                  children
                )}
              </CrumbProvider>
            </main>
          </div>
          {searching && <SearchPalette onClose={() => setSearching(false)} />}
        </ToastProvider>
      </CountsProvider>
    </StaffContext.Provider>
  );
}
