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
import { SimplePage } from '../src/components/SimplePage';
import { EmptyState, ErrorState, OfflineBanner } from '../src/components/States';
import { Block, Divider, IconButton, SectionTitle, Skeleton } from '../src/components/varor';
import { dayOffset, timeOf } from '../src/features/fulfilment/format';
import {
  notificationTarget,
  useMarkRead,
  useNotifications,
} from '../src/features/notifications/api';
import { useCheckoutEnabled } from '../src/features/orders/api';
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
  const ordering = useCheckoutEnabled();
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
    <SimplePage
      title={t('notifications.title')}
      flush
      refreshControl={<RefreshControl {...pull} />}
      right={
        <IconButton
          label={t('v.settings.title')}
          icon={<Settings size={22} color={theme.colors.ink} />}
          onPress={() => router.push('/settings' as never)}
        />
      }
      below={
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -theme.space[4] }}
          contentContainerStyle={{
            gap: theme.space[2],
            paddingHorizontal: theme.space[4],
            paddingBottom: theme.space[3],
          }}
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
      }
    >
      <OfflineBanner />
      {push === 'denied' ? (
        <Block>
          <SectionTitle title={t('notifications.offTitle')} subtitle={t('notifications.offBody')} />
          <Button
            variant="secondary"
            size="small"
            label={t('notifications.turnOn')}
            onPress={() => void registerForPush(true).then(setPush)}
          />
        </Block>
      ) : null}
      {inbox.isPending ? (
        <Block>
          <Skeleton height={64} radius={theme.radius.sm} />
          <Skeleton height={64} radius={theme.radius.sm} />
          <Skeleton height={64} radius={theme.radius.sm} />
        </Block>
      ) : inbox.isError ? (
        <ErrorState message={errorMessage(inbox.error, t)} onRetry={() => void inbox.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState
          art="bell"
          title={t('notifications.noneTitle')}
          body={t(ordering ? 'notifications.noneBody' : 'notifications.noneBodySoon')}
        />
      ) : (
        groups.map((g, gi) => (
          <Block key={g.key}>
            <SectionTitle
              title={t(`v.notifications.${g.key}`)}
              {...(gi === 0 && (inbox.data?.unread ?? 0) > 0
                ? {
                    action: t('v.notifications.markAll'),
                    onAction: () => markRead.mutate('all'),
                  }
                : {})}
            />
            <View>
              {g.items.map((n, i) => (
                <View key={n.id}>
                  {i > 0 ? <Divider /> : null}
                  <Row n={n} onOpen={() => !n.read && markRead.mutate(n.id)} />
                </View>
              ))}
            </View>
          </Block>
        ))
      )}
    </SimplePage>
  );
}

function iconFor(n: NotificationView, color: string) {
  const s = n.template;
  if (s.includes('delivery')) return <Bike size={24} color={color} />;
  if (s.includes('accepted') || s.includes('confirmed'))
    return <BadgeCheck size={24} color={color} />;
  if (s.includes('ready') || s.includes('completed'))
    return <PackageCheck size={24} color={color} />;
  if (s.includes('refund')) return <Undo2 size={24} color={color} />;
  if (s.includes('review')) return <Star size={24} color={color} />;
  if (s.includes('maker')) return <Megaphone size={24} color={color} />;
  return <Bell size={24} color={color} />;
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
        paddingVertical: theme.space[3],
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ width: 28, paddingTop: 1 }}>
        {iconFor(n, n.read ? theme.colors.inkMuted : theme.colors.brand)}
        {!n.read ? (
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: 17,
              width: 9,
              height: 9,
              borderRadius: 5,
              borderWidth: 1.5,
              borderColor: theme.colors.surfaceRaised,
              backgroundColor: theme.colors.coral,
            }}
          />
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={n.read ? 500 : 700}>{n.title}</Text>
        <Text variant="label" weight={400} color="inkMuted">
          {n.body}
        </Text>
        <Text variant="caption" color="inkMuted">
          {when}
        </Text>
      </View>
      {target ? (
        <ChevronRight size={18} color={theme.colors.inkMuted} style={{ alignSelf: 'center' }} />
      ) : null}
    </Pressable>
  );
}
