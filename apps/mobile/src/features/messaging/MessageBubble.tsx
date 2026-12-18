import { Text, useTheme } from '@xatu/ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

/**
 * One chat bubble, shared by the order chat and the shop chat. Mine sit on the right in blush;
 * theirs on the left. A removed message (sender deleted their account) shows a placeholder.
 */
export function MessageBubble({
  mine,
  senderLabel,
  body,
  removed,
  time,
  children,
}: {
  mine: boolean;
  /** Spoken name of the sender, for screen readers. */
  senderLabel: string;
  body: string;
  removed?: boolean;
  time: string;
  /** Extra content under the text (photos). */
  children?: ReactNode;
}) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityLabel={`${senderLabel}: ${removed ? t('v.privacy.messageRemoved') : body}`}
      style={{
        alignSelf: mine ? 'flex-end' : 'flex-start',
        maxWidth: '85%',
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        backgroundColor: mine ? theme.colors.blush : theme.colors.surfaceRaised,
        borderWidth: mine ? 0 : 1,
        borderColor: theme.colors.line,
        gap: 2,
      }}
    >
      {removed ? (
        <Text color="inkMuted" style={{ fontStyle: 'italic' }}>
          {t('v.privacy.messageRemoved')}
        </Text>
      ) : body ? (
        <Text>{body}</Text>
      ) : null}
      {removed ? null : children}
      <Text variant="caption" color="inkMuted">
        {time}
      </Text>
    </View>
  );
}
