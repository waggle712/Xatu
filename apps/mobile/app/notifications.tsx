import type { NotificationView } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import {
  Bike,
  BadgeCheck,
  Bell,
  ChevronRight,
  Megaphone,
  PackageCheck,
  Settings,
  Star,
  Undo2,
} from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyState, ErrorState, OfflineBanner } from '../src/components/States';
import {
  BrandHeader,
  IconBubble,
  IconButton,
  PageTitle,
  Rise,
  Skeleton,
  Skyline,
} from '../src/components/varor';
import { dayOffset, timeOf } from '../src/features/fulfilment/format';
import { NoteCard } from '../src/features/fulfilment/parts';
import {
  notificationTarget,
  useMarkRead,
  useNotifications,
} from '../src/features/notifications/api';
import { type PushSetup, registerForPush } from '../src/features/notifications/push';
import { errorMessage } from '../src/lib/errors';
import { useRefreshByUser } from '../src/lib/useRefreshByUser';
import { useSession } from '../src/store/session';

type Filter = 'all' | 'orders' | 'makers' | 'updates';
const kind = (n: NotificationView): Exclude<Filter, 'all'> =>
  n.orderId || n.template.includes('order') || n.template.includes('refund')
    ? 'orders'
    : n.template.includes('maker')
      ? 'makers'
      : 'updates';

/** The in-app inbox, grouped by day, with filter chips. */
export default function NotificationsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const inbox = useNotifications();
  const pull = useRefreshByUser(inbox.refetch);
  const markRead = useMarkRead();
  const [push, setPush] = useState<PushSetup | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  useEffect(() => {
    void registerForPush(false).then(setPush);
  }, []);
  const items = (inbox.data?.items ?? []).filter((n) => filter === 'all' || kind(n) === filter);
  const groups = useMemo(() => {
    const now = new Date();
    const out: { key: string; items: NotificationView[] }[] = [];
    for (const n of items) {
      const off = -dayOffset(new Date(n.createdAt), now);
      const key = off <= 0 ? 'today' : off === 1 ? 'yesterday' : off < 7 ? 'week' : 'earlier';
      const g = out.find((x) => x.key === key);
      if (g) g.items.push(n);
      else out.push({ key, items: [n] });
    }
    return out;
  }, [items]);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader
          right={
            <IconButton
              label={t('v.settings.title')}
              icon={<Settings size={22} color={theme.colors.ink} />}
              onPress={() => router.push('/settings' as never)}
            />
          }
        />
      </View>
      <ScrollView
        contentContainerStyle={{ padding: theme.space[4], gap: theme.space[4] }}
        refreshControl={<RefreshControl {...pull} />}
      >
        <PageTitle title={t('notifications.title')} subtitle={t('v.notifications.subtitle')} />
        <OfflineBanner />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: theme.space[2] }}
        >
          {(['all', 'orders', 'makers', 'updates'] as Filter[]).map((f) => (
            <Chip
              key={f}
              label={t(`v.notifications.${f}`)}
              selected={filter === f}
              onPress={() => setFilter(f)}
            />
          ))}
        </ScrollView>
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
        {inbox.isPending ? (
          <>
            <Skeleton height={84} radius={20} />
            <Skeleton height={84} radius={20} />
            <Skeleton height={84} radius={20} />
          </>
        ) : inbox.isError ? (
          <ErrorState message={errorMessage(inbox.error, t)} onRetry={() => void inbox.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState title={t('notifications.noneTitle')} body={t('notifications.noneBody')} />
        ) : (
          groups.map((g, gi) => (
            <View key={g.key} style={{ gap: theme.space[2] }}>
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <Text variant="title">{t(`v.notifications.${g.key}`)}</Text>
                {gi === 0 && (inbox.data?.unread ?? 0) > 0 ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => markRead.mutate('all')}
                    style={{ minHeight: 48, justifyContent: 'center' }}
                  >
                    <Text variant="label" color="brand">
                      {t('v.notifications.markAll')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
              {g.items.map((n, i) => (
                <Rise key={n.id} index={i}>
                  <Row n={n} onOpen={() => !n.read && markRead.mutate(n.id)} />
                </Rise>
              ))}
            </View>
          ))
        )}
        <Skyline height={70} variant="line" />
      </ScrollView>
    </SafeAreaView>
  );
}

function iconFor(n: NotificationView, color: string) {
  const s = n.template;
  if (s.includes('delivery')) return <Bike size={22} color={color} />;
  if (s.includes('accepted') || s.includes('confirmed'))
    return <BadgeCheck size={22} color={color} />;
  if (s.includes('ready') || s.includes('completed'))
    return <PackageCheck size={22} color={color} />;
  if (s.includes('refund')) return <Undo2 size={22} color={color} />;
  if (s.includes('review')) return <Star size={22} color={color} />;
  if (s.includes('maker')) return <Megaphone size={22} color={color} />;
  return <Bell size={22} color={color} />;
}

function Row({ n, onOpen }: { n: NotificationView; onOpen: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const d = new Date(n.createdAt);
  const mins = Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  const when =
    mins < 60 ? t('v.notifications.minsAgo', { count: Math.max(1, mins) }) : timeOf(d, lang);
  const target = notificationTarget(n);
  const tone = n.template.includes('review')
    ? 'gold'
    : n.template.includes('maker')
      ? 'coral'
      : 'sage';
  return (
    <Pressable
      accessibilityRole={target ? 'link' : 'text'}
      accessibilityLabel={`${n.read ? '' : `${t('notifications.unread')}, `}${n.title}. ${n.body}. ${when}`}
      onPress={() => {
        onOpen();
        if (target) router.push(target as never);
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: theme.space[3],
        padding: theme.space[3],
        borderRadius: theme.radius.lg,
        backgroundColor: n.read ? theme.colors.surfaceRaised : theme.colors.sageSoft,
        borderWidth: 1,
        borderColor: n.read ? theme.colors.line : 'transparent',
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <IconBubble tone={tone}>
        {iconFor(
          n,
          tone === 'coral'
            ? theme.colors.critical
            : tone === 'gold'
              ? theme.colors.goldText
              : theme.colors.brand,
        )}
      </IconBubble>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'flex-start' }}>
          <Text variant="label" style={{ flex: 1 }}>
            {n.title}
          </Text>
          <Text variant="caption" color="inkMuted">
            {when}
          </Text>
          {!n.read ? (
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                marginTop: 6,
                backgroundColor: theme.colors.coral,
              }}
            />
          ) : null}
        </View>
        <Text variant="caption" color="inkMuted">
          {n.body}
        </Text>
      </View>
      {target ? (
        <ChevronRight size={18} color={theme.colors.inkMuted} style={{ alignSelf: 'center' }} />
      ) : null}
    </Pressable>
  );
}
