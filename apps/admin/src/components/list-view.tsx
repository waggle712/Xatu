'use client';

import type { ReactNode } from 'react';

export interface Column<T> {
  label: string;
  cell: (row: T) => ReactNode;
}

/** A table with the loading, error and empty states every list needs. */
export function ListView<T>(props: {
  items: T[];
  state: 'loading' | 'ready' | 'error';
  error: string;
  columns: Column<T>[];
  empty: string;
  rowKey: (row: T) => string;
  reload: () => void;
  more: (() => void) | null;
  expanded?: (row: T) => ReactNode;
}) {
  const { items, state } = props;
  if (state === 'error') {
    return (
      <div className="card" role="alert">
        <p className="error">{props.error}</p>
        <button onClick={props.reload}>Try again</button>
      </div>
    );
  }
  if (state === 'loading' && items.length === 0) {
    return (
      <p className="muted" aria-live="polite">
        Loading…
      </p>
    );
  }
  if (items.length === 0) return <p className="muted">{props.empty}</p>;
  return (
    <div className="card">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              {props.columns.map((c) => (
                <th key={c.label} scope="col">
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <Row
                key={props.rowKey(row)}
                row={row}
                columns={props.columns}
                expanded={props.expanded}
              />
            ))}
          </tbody>
        </table>
      </div>
      {props.more && (
        <button onClick={props.more} disabled={state === 'loading'}>
          {state === 'loading' ? 'Loading…' : 'Load more'}
        </button>
      )}
    </div>
  );
}

function Row<T>({
  row,
  columns,
  expanded,
}: {
  row: T;
  columns: Column<T>[];
  expanded?: (row: T) => ReactNode;
}) {
  const extra = expanded?.(row);
  return (
    <>
      <tr>
        {columns.map((c) => (
          <td key={c.label}>{c.cell(row)}</td>
        ))}
      </tr>
      {extra && (
        <tr>
          <td colSpan={columns.length}>{extra}</td>
        </tr>
      )}
    </>
  );
}
