import Link from 'next/link';
import type { AdminReelItem } from '@xatu/shared';
import type { Column } from '@/components/list-view';
import { when } from '@/lib/client/api';

/** Table columns for the reels list (rows arrive newest first from the API). */
export const reelColumns: Column<AdminReelItem>[] = [
  {
    label: 'Reel',
    cell: (r) => (
      <>
        <Link href={`/reels/${r.id}`}>{r.caption.trim() ? r.caption : 'No caption'}</Link>
        {r.deleted && (
          <>
            {' '}
            <span className="badge">deleted by seller</span>
          </>
        )}
      </>
    ),
  },
  {
    label: 'Shop',
    cell: (r) => (
      <>
        {r.shop.businessName}
        <br />
        <span className="muted">@{r.shop.handle}</span>
      </>
    ),
  },
  { label: 'Status', cell: (r) => <span className="badge">{r.status}</span> },
  { label: 'Open reports', cell: (r) => r.openReports },
  { label: 'Posted', cell: (r) => when(r.createdAt) },
];
