'use client';

import { Inbox, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { count } from '@/lib/client/format';
import { Button, Empty, ErrorState, Loading } from './ui/primitives';

export interface Column<T> {
  label: string;
  cell: (row: T) => ReactNode;
  /** Numbers and actions line up on the right. */
  end?: boolean;
  /** Left out when the table is not wide enough; shown again in the phone's card layout. */
  wide?: boolean;
}

/**
 * The table every list uses: loading, error and empty states, a header that stays in view, and
 * cards instead of columns on a phone. Give the first column's link the class `row-link` (or use
 * `Who` with `href`) to make the whole row open it.
 */
export function ListView<T>(props: {
  items: T[];
  state: 'loading' | 'ready' | 'error';
  error: string;
  columns: Column<T>[];
  empty: string;
  emptyIcon?: LucideIcon;
  emptyNote?: ReactNode;
  emptyAction?: ReactNode;
  caption?: string;
  /** Inside a card already: no card of its own. */
  bare?: boolean;
  rowKey: (row: T) => string;
  reload: () => void;
  more: (() => void) | null;
}) {
  const { items, state, columns } = props;
  if (state === 'error' && items.length === 0) {
    return (
      <div className="card">
        <ErrorState message={props.error} retry={props.reload} />
      </div>
    );
  }
  if (state === 'loading' && items.length === 0) {
    return (
      <div className="card">
        <Loading />
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className="card">
        <Empty icon={props.emptyIcon ?? Inbox} title={props.empty} action={props.emptyAction}>
          {props.emptyNote}
        </Empty>
      </div>
    );
  }
  const css = (c: Column<T>) =>
    [c.end && 'end', c.wide && 'wide'].filter(Boolean).join(' ') || undefined;
  return (
    <div className={props.bare ? 'table-card' : 'card table-card'} aria-busy={state === 'loading'}>
      <table className="table">
        {props.caption && <caption className="sr-only">{props.caption}</caption>}
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.label} scope="col" className={css(c)}>
                {c.label || <span className="sr-only">Actions</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((row) => (
            <tr key={props.rowKey(row)} className="data">
              {columns.map((c) => (
                <td key={c.label} data-label={c.label} className={css(c)}>
                  <div className="v">{c.cell(row)}</div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="table-foot">
        <span aria-live="polite">
          {state === 'error'
            ? props.error
            : props.more
              ? `First ${count(items.length)} shown`
              : `${count(items.length)} in total`}
        </span>
        {props.more && (
          <Button size="sm" onClick={props.more} busy={state === 'loading'}>
            {state === 'loading' ? 'Loading…' : 'Load more'}
          </Button>
        )}
      </div>
    </div>
  );
}
