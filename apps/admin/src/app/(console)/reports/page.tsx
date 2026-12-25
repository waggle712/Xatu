'use client';

import type { AdminReportItem } from '@xatu/shared';
import {
  Boxes,
  Clapperboard,
  Flag,
  MessageCircle,
  MessagesSquare,
  Star,
  Store,
  UserRound,
} from 'lucide-react';
import { useState } from 'react';
import { ListView } from '@/components/list-view';
import { ReportResolve } from '@/components/report-resolve-form';
import { useCounts } from '@/components/shell/counts';
import { useMay } from '@/components/staff-context';
import { useFilters, withQuery } from '@/components/ui/filters';
import { Badge, Button, PageHeader, Status, Tabs, Thumb, Who } from '@/components/ui/primitives';
import { useList } from '@/components/use-list';
import { when } from '@/lib/client/api';
import { ago } from '@/lib/client/format';
import { REPORT_REASON, REPORT_TARGET, words } from '@/lib/client/labels';

const ICON = {
  user: UserRound,
  seller: Store,
  product: Boxes,
  review: Star,
  conversation: MessagesSquare,
  reel: Clapperboard,
  reel_comment: MessageCircle,
};
/** Where staff can look at the reported thing. A review has no page of its own. */
const page = (r: AdminReportItem): string | undefined =>
  ({
    user: `/users/${r.targetId}`,
    seller: `/sellers/${r.targetId}`,
    product: `/products/${r.targetId}`,
    reel: `/reels/${r.targetId}`,
    conversation: `/reports/conversation/${r.id}`,
    reel_comment: r.target?.reelId ? `/reels/${r.target.reelId}` : undefined,
    review: undefined,
  })[r.targetType];

export default function Reports() {
  const { values: f, set } = useFilters(['status']);
  const { counts, refresh } = useCounts();
  const may = useMay();
  const n = counts?.reports;
  const list = useList<AdminReportItem>(withQuery('reports', f));
  const [resolving, setResolving] = useState<AdminReportItem | null>(null);
  return (
    <>
      <PageHeader
        title="Reports"
        lead="What people reported in the app. Look at it, then resolve the report with a note."
      />
      <Tabs
        label="State"
        value={f.status}
        onChange={(status) => set({ status })}
        tabs={[
          { value: '', label: 'Open', n: n ? (n.open ?? 0) + (n.reviewing ?? 0) : undefined },
          { value: 'actioned', label: 'Action taken', n: n ? (n.actioned ?? 0) : undefined },
          { value: 'dismissed', label: 'Dismissed', n: n ? (n.dismissed ?? 0) : undefined },
        ]}
      />
      <ListView
        {...list}
        caption="Reports"
        rowKey={(r) => r.id}
        empty={f.status ? 'No reports here' : 'No open reports'}
        emptyIcon={Flag}
        columns={[
          {
            label: 'Reported',
            cell: (r) => (
              <Who
                photo={<Thumb src={r.target?.photoUrl} icon={ICON[r.targetType]} />}
                href={r.target ? page(r) : undefined}
                title={r.target?.title || `A deleted ${REPORT_TARGET[r.targetType]?.toLowerCase()}`}
                sub={[REPORT_TARGET[r.targetType], r.target?.detail].filter(Boolean).join(', ')}
              />
            ),
          },
          {
            label: 'Why',
            cell: (r) => (
              <>
                {REPORT_REASON[r.reason] ?? words(r.reason)}
                {r.details && <div className="muted small prose">{r.details}</div>}
              </>
            ),
          },
          {
            label: 'Open on this',
            end: true,
            wide: true,
            cell: (r) =>
              r.openOnTarget > 1 ? <Badge tone="bad">{r.openOnTarget}</Badge> : r.openOnTarget,
          },
          { label: 'Sent', cell: (r) => <span title={when(r.createdAt)}>{ago(r.createdAt)}</span> },
          {
            label: 'State',
            cell: (r) => (
              <>
                <Status kind="report" value={r.status} />
                {r.resolution && (
                  <div className="muted small prose">
                    {r.resolution}
                    {r.handledByName && ` (${r.handledByName})`}
                  </div>
                )}
              </>
            ),
          },
          {
            label: '',
            end: true,
            cell: (r) =>
              ['open', 'reviewing'].includes(r.status) && may('POST /admin/reports/:id/resolve') ? (
                <Button size="sm" onClick={() => setResolving(r)}>
                  Resolve
                </Button>
              ) : null,
          },
        ]}
      />
      {resolving && (
        <ReportResolve
          reportId={resolving.id}
          targetType={resolving.targetType}
          onClose={() => setResolving(null)}
          onDone={() => {
            list.reload();
            refresh();
          }}
        />
      )}
    </>
  );
}
