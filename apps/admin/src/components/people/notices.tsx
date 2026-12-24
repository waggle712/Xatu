'use client';

import { NOTICE_KINDS, type NoticeKind, type NoticesView } from '@xatu/shared';
import Link from 'next/link';
import { apiPost, newKey } from '@/lib/client/api';
import { ago } from '@/lib/client/format';
import { useMay } from '../staff-context';
import { useData } from '../use-list';
import { usePost } from './bits';

/** This person's own notices, kept fresh by the live connection. */
export function useNotices() {
  const may = useMay();
  const { data, reload } = useData<NoticesView>(
    may('GET /admin/people/notices') ? 'people/notices' : null,
  );
  const read = (ids: string[] | null) => {
    void apiPost('people/notices/read', { ids }, newKey()).then(reload, () => {});
  };
  return { notices: data, read };
}

export function MyNotices(props: {
  notices: NoticesView;
  read: (ids: string[] | null) => void;
  close: () => void;
}) {
  const { items, unread } = props.notices;
  return (
    <>
      <div className="menu-head between">
        <h3>For you</h3>
        {unread > 0 && (
          <button type="button" className="link-btn" onClick={() => props.read(null)}>
            Mark all as read
          </button>
        )}
      </div>
      {items.length === 0 && <p className="menu-head muted small">No notices yet.</p>}
      {items.slice(0, 6).map((n) => {
        const seen = () => {
          if (!n.readAt) props.read([n.id]);
          props.close();
        };
        return (
          <Link
            key={n.id}
            className={n.readAt ? 'menu-item' : 'menu-item unread'}
            href={n.href ?? '/people/notices'}
            onClick={seen}
          >
            <span className="grow">
              {!n.readAt && <span className="sr-only">New: </span>}
              {n.title}
              <span className="muted small" style={{ display: 'block' }}>
                {ago(n.at)}
              </span>
            </span>
          </Link>
        );
      })}
      <Link className="menu-item strong" href="/people/notices" onClick={props.close}>
        All notices and preferences
      </Link>
    </>
  );
}

/** Which kinds arrive. Muting one never hides the thing itself, only the notice about it. */
export function NoticePrefs({ muted, onSaved }: { muted: NoticeKind[]; onSaved: () => void }) {
  const { post, busy } = usePost();
  return (
    <ul className="mini-list">
      {(Object.keys(NOTICE_KINDS) as NoticeKind[]).map((k) => {
        const on = !muted.includes(k);
        const next = on ? [...muted, k] : muted.filter((m) => m !== k);
        return (
          <li key={k}>
            <span id={`kind-${k}`}>{NOTICE_KINDS[k]}</span>
            <button
              type="button"
              className="switch"
              role="switch"
              aria-checked={on}
              aria-labelledby={`kind-${k}`}
              disabled={busy !== null}
              onClick={() =>
                void post(
                  'people/notices/prefs',
                  { muted: next },
                  on ? `${NOTICE_KINDS[k]}: notices are off` : `${NOTICE_KINDS[k]}: notices are on`,
                  onSaved,
                )
              }
            />
          </li>
        );
      })}
    </ul>
  );
}
