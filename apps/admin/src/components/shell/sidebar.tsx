'use client';

import { APP_NAME } from '@xatu/config/brand';
import { ChevronDown, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import emblem from '@/assets/emblem-dark.png';
import wordmark from '@/assets/wordmark-dark.png';
import { homeOf } from '@/lib/client/access';
import type { Me } from '../staff-context';
import { useCounts } from './counts';
import { NAV, opens, pageOf } from './nav';

const CLOSED_GROUPS = 'varor-console-groups';

export function Sidebar(props: {
  me: Me;
  collapsed: boolean;
  onCollapse: () => void;
  onNavigate: () => void;
}) {
  const here = pageOf(usePathname())?.href;
  const { counts } = useCounts();
  const [tip, setTip] = useState<{ text: string; top: number; left: number } | null>(null);
  // The name of an icon-only item, next to it (fixed, so the scrolling menu can't cut it off).
  const show = (text: string) => (e: { currentTarget: HTMLElement }) => {
    if (!props.collapsed) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ text, top: r.top + r.height / 2, left: r.right + 10 });
  };
  const hide = () => setTip(null);
  // Groups someone folded away, remembered on this computer. The one with this page stays open.
  const [folded, setFolded] = useState<string[]>([]);
  useEffect(() => setFolded(JSON.parse(localStorage.getItem(CLOSED_GROUPS) ?? '[]')), []);
  const fold = (title: string) => {
    const next = folded.includes(title) ? folded.filter((t) => t !== title) : [...folded, title];
    localStorage.setItem(CLOSED_GROUPS, JSON.stringify(next));
    setFolded(next);
  };
  return (
    <div className="sidebar" id="menu">
      <Link
        href={homeOf(props.me)}
        className="brand"
        onClick={props.onNavigate}
        aria-label={`${APP_NAME} dashboard`}
      >
        <img className="emblem" src={emblem.src} alt="" width={40} height={30} />
        <img className="wordmark" src={wordmark.src} alt="" width={82} height={24} />
      </Link>
      <nav className="side-scroll" aria-label="Main menu">
        {NAV.map((group) => {
          const items = group.items.filter((i) => opens(props.me, i));
          if (items.length === 0) return null;
          const open =
            props.collapsed || !folded.includes(group.title) || items.some((i) => i.href === here);
          return (
            <div className="side-group" key={group.title} role="group" aria-label={group.title}>
              {/* A heading over a single item says nothing the item doesn't. */}
              {group.title !== 'Main' && (
                <button
                  type="button"
                  className="side-title"
                  aria-expanded={open}
                  onClick={() => fold(group.title)}
                >
                  {group.title}
                  <ChevronDown size={15} aria-hidden />
                </button>
              )}
              <ul hidden={!open}>
                {items.map((i) => {
                  const n = counts && i.waiting ? i.waiting(counts) : 0;
                  return (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        className="side-link"
                        aria-current={here === i.href ? 'page' : undefined}
                        aria-label={n > 0 ? `${i.label}, ${n} waiting` : i.label}
                        onClick={() => {
                          hide();
                          props.onNavigate();
                        }}
                        onMouseEnter={show(i.label)}
                        onMouseLeave={hide}
                        onFocus={show(i.label)}
                        onBlur={hide}
                      >
                        <i.icon size={19} strokeWidth={1.8} aria-hidden />
                        <span className="label">{i.label}</span>
                        {n > 0 && <span className="side-count">{n > 99 ? '99+' : n}</span>}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="side-foot">
        <button
          type="button"
          className="side-link collapse"
          onClick={() => {
            hide();
            props.onCollapse();
          }}
          aria-expanded={!props.collapsed}
          aria-controls="menu"
          aria-label={props.collapsed ? 'Widen the menu' : 'Narrow the menu'}
          onMouseEnter={show('Widen the menu')}
          onMouseLeave={hide}
        >
          {props.collapsed ? (
            <PanelLeftOpen size={19} strokeWidth={1.8} aria-hidden />
          ) : (
            <PanelLeftClose size={19} strokeWidth={1.8} aria-hidden />
          )}
          <span className="label" style={{ textAlign: 'left' }}>
            Narrow the menu
          </span>
        </button>
      </div>
      {tip && (
        <div className="side-tip" style={{ top: tip.top, left: tip.left }} aria-hidden>
          {tip.text}
        </div>
      )}
    </div>
  );
}
