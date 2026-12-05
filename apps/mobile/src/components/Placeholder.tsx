import { Text, useTheme } from '@xatu/ui';
import type { ReactNode } from 'react';
import { Screen } from './Screen';
import { Card, Rise } from './varor';

/** Simple page: a large title and one card of text with optional actions. */
export function Placeholder({
  title,
  body,
  children,
}: {
  title: string;
  body: string;
  children?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <Screen>
      <Text variant="display" color="brand" accessibilityRole="header">
        {title}
      </Text>
      <Rise index={0}>
        <Card tone="sage" style={{ padding: theme.space[6], gap: theme.space[4] }}>
          <Text color="inkMuted">{body}</Text>
          {children}
        </Card>
      </Rise>
    </Screen>
  );
}
