import { Button, Text, useTheme } from '@xatu/ui';
import { CloudOff } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useIsOnline } from '../lib/network';
import { BagArt, type BagArtKind } from './BagArt';
import { Skeleton } from './varor';

/** Blocks shaped like a list, shown while it loads. */
export function LoadingState({ lines = 4 }: { lines?: number }) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityLabel={t('states.loading')}
      accessibilityRole="progressbar"
      style={{ gap: theme.space[4] }}
    >
      {Array.from({ length: lines }, (_, i) => (
        <View key={i} style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}>
          <Skeleton height={64} width={64} />
          <View style={{ flex: 1, gap: theme.space[2] }}>
            <Skeleton height={14} width="72%" />
            <Skeleton height={12} width="44%" />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Something could not be loaded: what happened and one way to go on. */
export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  const { t } = useTranslation();
  const online = useIsOnline();
  return (
    <EmptyState
      art={online ? 'error' : 'offline'}
      title={t('states.errorTitle')}
      body={message}
      live
      action={<Button variant="secondary" label={t('states.retry')} onPress={onRetry} />}
    />
  );
}

export function EmptyState({
  title,
  body,
  action,
  art = 'bag',
  live,
}: {
  title: string;
  body: string;
  action?: ReactNode;
  art?: BagArtKind;
  /** Read aloud when it appears (errors). */
  live?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      accessibilityLiveRegion={live ? 'polite' : undefined}
      style={{
        alignItems: 'center',
        gap: theme.space[2],
        paddingVertical: theme.space[8],
        paddingHorizontal: theme.space[4],
      }}
    >
      <BagArt kind={art} />
      <Text
        variant="title"
        accessibilityRole="header"
        style={{ textAlign: 'center', marginTop: theme.space[2] }}
      >
        {title}
      </Text>
      <Text color="inkMuted" style={{ textAlign: 'center', maxWidth: 320 }}>
        {body}
      </Text>
      {action ? (
        <View
          style={{ alignSelf: 'center', width: '100%', maxWidth: 280, marginTop: theme.space[3] }}
        >
          {action}
        </View>
      ) : null}
    </View>
  );
}

/** Thin banner while offline; cached data stays on screen underneath. */
export function OfflineBanner() {
  const online = useIsOnline();
  const theme = useTheme();
  const { t } = useTranslation();
  if (online) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[2],
        paddingVertical: theme.space[2],
        paddingHorizontal: theme.space[3],
        borderRadius: theme.radius.sm,
        backgroundColor: theme.colors.midnightSoft,
      }}
    >
      <CloudOff size={18} strokeWidth={2} color={theme.colors.midnight} />
      <Text variant="caption" weight={600} color="midnight" style={{ flex: 1 }}>
        {t('states.offline')}
      </Text>
    </View>
  );
}
