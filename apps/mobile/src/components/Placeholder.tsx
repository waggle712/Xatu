import type { ReactNode } from 'react';
import { Screen } from './Screen';
import { EmptyState } from './States';

/** Shown in place of a page that is switched off for this person. */
export function Placeholder({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <Screen>
      <EmptyState title={title} body={body} action={children} />
    </Screen>
  );
}
