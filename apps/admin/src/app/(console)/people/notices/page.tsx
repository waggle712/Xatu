'use client';

import { NOTICE_KINDS, type NoticesView } from '@xatu/shared';
import { Bell } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { usePost } from '@/components/people/bits';
import { NoticePrefs } from '@/components/people/notices';
import { useCrumb } from '@/components/shell/topbar';
import { Button, Card, Empty, ErrorState, Loading, PageHeader } from '@/components/ui/primitives';
import { useData } from '@/components/use-list';
import { apiGet } from '@/lib/client/api';
import { ago } from '@/lib/client/format';

type Item = NoticesView['items'][number];

export default function Notices() {
  useCrumb('Notices');
  const { data, error, reload } = useData<NoticesView>('people/notices');
  const [older, setOlder] = useState<{ items: Item[]; next: string | null } | null>(null);
  const { post, busy } = usePost();
  const next = older ? older.next : (data?.nextCursor ?? null);
  const items = [...(data?.items ?? []), ...(older?.items ?? [])];
  const more = async () => {
    const page = await apiGet<NoticesView>(`people/notices?cursor=${next}`);
    setOlder({ items: [...(older?.items ?? []), ...page.items], next: page.nextCursor });
  };
  return (
    <>
      <PageHeader
        title="Notices"
        lead="What happened around your work, newest first."
        actions={
          !!data?.unread && (
            <Button
              busy={busy !== null}
              onClick={() => void post('people/notices/read', { ids: null }, undefined, reload)}
            >
              Mark all as read
            </Button>
          )
        }
      />
      {error ? (
        <ErrorState message={error} retry={reload} />
      ) : !data ? (
        <Loading />
      ) : (
        <div className="grid main-side">
          <Card title="History" flush>
            {items.length === 0 ? (
              <Empty small icon={Bell} title="No notices yet">
                Tasks, points and announcements for you appear here.
              </Empty>
            ) : (
              <ul className="mini-list">
                {items.map((n) => (
                  <li key={n.id} className={n.readAt ? undefined : 'unread'}>
                    <div>
                      {n.href ? (
                        <Link className="row-link strong" href={n.href}>
                          {n.title}
                        </Link>
                      ) : (
                        <span className="strong">{n.title}</span>
                      )}
                      {n.body && <p className="small">{n.body}</p>}
                      <p className="muted small">{NOTICE_KINDS[n.kind]}</p>
                    </div>
                    <span className="end muted small">{ago(n.at)}</span>
                  </li>
                ))}
              </ul>
            )}
            {next && (
              <div className="table-foot">
                <span />
                <Button size="sm" onClick={() => void more()}>
                  Load more
                </Button>
              </div>
            )}
          </Card>
          <div className="side-col">
            <Card title="Tell me about" note="Saved for you, on every computer." flush>
              <NoticePrefs muted={data.muted} onSaved={reload} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
