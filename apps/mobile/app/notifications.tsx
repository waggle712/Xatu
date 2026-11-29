import type { NotificationView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '../src/components/BackButton';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../src/components/States';
import { dayLabel, timeOf } from '../src/features/fulfilment/format';
import { NoteCard } from '../src/features/fulfilment/parts';
import {
  notificationTarget,
  useMarkRead,
  useNotifications,
} from '../src/features/notifications/api';
import { type PushSetup, registerForPush } from '../src/features/notifications/push';
import { errorMessage } from '../src/lib/errors';
import { useSession } from '../src/store/session';
import { useRefreshByUser } from '../src/lib/useRefreshByUser';

/** The in-app inbox: every notice, also the ones push couldn't deliver. */
export default function NotificationsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const inbox = useNotifications();
  const pull = useRefreshByUser(inbox.refetch);
  const markRead = useMarkRead();
  const [push, setPush] = useState<PushSetup | null>(null);
  useEffect(() => {
    void registerForPush(false).then(setPush);
  }, []);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[3] }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <BackButton />
        <Text variant="title" accessibilityRole="header">
          {t('notifications.title')}
        </Text>
        <OfflineBanner />
        {push === 'denied' ? (
          <View style={{ gap: theme.space[2] }}>
            <NoteCard title={t('notifications.offTitle')} body={t('notifications.offBody')} />
            <Button
              variant="secondary"
              label={t('notifications.turnOn')}
              onPress={() => void registerForPush(true).then(setPush)}
            />
          </View>
        ) : null}
        {inbox.data && inbox.data.unread > 0 ? (
          <Button
            variant="secondary"
            label={t('notifications.markAll')}
            loading={markRead.isPending}
            onPress={() => markRead.mutate('all')}
          />
        ) : null}
        {inbox.isPending ? (
          <LoadingState />
        ) : inbox.isError ? (
          <ErrorState message={errorMessage(inbox.error, t)} onRetry={() => void inbox.refetch()} />
        ) : inbox.data.items.length === 0 ? (
          <EmptyState title={t('notifications.noneTitle')} body={t('notifications.noneBody')} />
        ) : (
          inbox.data.items.map((n) => (
            <Row key={n.id} n={n} onOpen={() => !n.read && markRead.mutate(n.id)} />
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ n, onOpen }: { n: NotificationView; onOpen: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const d = new Date(n.createdAt);
  const when = `${dayLabel(d, new Date(), lang, { today: t('fulfil.today'), tomorrow: t('fulfil.tomorrow') })}, ${timeOf(d, lang)}`;
  const target = notificationTarget(n);
  return (
    <Pressable
      accessibilityRole={target ? 'link' : 'text'}
      accessibilityLabel={`${n.read ? '' : `${t('notifications.unread')}, `}${n.title}. ${n.body}. ${when}`}
      onPress={() => {
        onOpen();
        if (target) router.push(target as never);
      }}
      style={{
        minHeight: 56,
        padding: theme.space[4],
        gap: theme.space[1],
        borderRadius: theme.radius.md,
        borderWidth: n.read ? 1 : 1.5,
        borderColor: n.read ? theme.colors.line : theme.colors.brandFill,
        backgroundColor: n.read ? theme.colors.surfaceRaised : theme.colors.blush,
      }}
    >
      <Text variant="heading">{n.title}</Text>
      <Text>{n.body}</Text>
      <Text variant="caption" color="inkMuted">
        {when}
      </Text>
    </Pressable>
  );
}
