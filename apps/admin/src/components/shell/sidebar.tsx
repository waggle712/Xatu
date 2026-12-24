'use client';

import { APP_NAME } from '@xatu/config/brand';
import { staffMay, type StaffRole } from '@xatu/shared';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import emblem from '@/assets/emblem-dark.png';
import wordmark from '@/assets/wordmark-dark.png';
import { useCounts } from './counts';
import { NAV, pageOf } from './nav';

export function Sidebar(props: {
  role: StaffRole;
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
  return (
    <div className="sidebar" id="menu">
      <Link
        href="/"
        className="brand"
        onClick={props.onNavigate}
        aria-label={`${APP_NAME} dashboard`}
      >
        <img className="emblem" src={emblem.src} alt="" width={40} height={30} />
        <img className="wordmark" src={wordmark.src} alt="" width={82} height={24} />
      </Link>
      <nav className="side-scroll" aria-label="Main menu">
        {NAV.map((group) => {
          const items = group.items.filter((i) => staffMay(props.role, i.route));
          if (items.length === 0) return null;
          return (
            <div className="side-group" key={group.title} role="group" aria-label={group.title}>
              {/* A heading over a single item says nothing the item doesn't. */}
              {group.title !== 'Main' && <div className="side-title">{group.title}</div>}
              <ul>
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
