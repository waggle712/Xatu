import type { ConversationView } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { useSession } from '../../store/session';
import { timeOf } from '../fulfilment/format';
import { useConversations } from './api';

/** Inbox of conversations: a buyer's chats with shops, or (role "seller") a shop's enquiries. */
export function ConversationList({ role }: { role: 'buyer' | 'seller' }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const q = useConversations(role);
  const pull = useRefreshByUser(q.refetch);
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];

  if (q.isPending) return <LoadingState />;
  if (q.isError)
    return <ErrorState message={errorMessage(q.error, t)} onRetry={() => void q.refetch()} />;
  if (items.length === 0)
    return (
      <EmptyState
        title={t('shopChat.inboxEmptyTitle')}
        body={t(role === 'buyer' ? 'shopChat.inboxEmptyBuyer' : 'shopChat.inboxEmptySeller')}
      />
    );

  return (
    <FlatList
      data={items}
      keyExtractor={(c) => c.id}
      refreshControl={<RefreshControl {...pull} />}
      onEndReached={() => {
        if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage();
      }}
      ItemSeparatorComponent={() => <View style={{ height: theme.space[2] }} />}
      renderItem={({ item }) => <Row c={item} lang={lang} />}
    />
  );
}

function Row({ c, lang }: { c: ConversationView; lang: 'en' | 'ta' }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const buyerName = c.buyer.deleted
    ? t('shopChat.deletedBuyer')
    : (c.buyer.displayName ?? t('shopChat.buyerFallback'));
  const name = c.me === 'seller' ? buyerName : c.shop.businessName;
  const preview = c.lastMessage
    ? c.lastMessage.kind === 'photo'
      ? t('shopChat.photoPreview')
      : c.lastMessage.preview
    : t('shopChat.noMessages');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}. ${preview}${c.unread > 0 ? `. ${t('shopChat.unreadCount', { count: c.unread })}` : ''}`}
      onPress={() => router.push(`/messages/${c.id}` as never)}
      style={{
        minHeight: 64,
        padding: theme.space[3],
        gap: 2,
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: c.unread > 0 ? theme.colors.blush : theme.colors.surfaceRaised,
      }}
    >
      <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'center' }}>
        <Text variant="label" style={{ flex: 1 }} numberOfLines={2}>
          {name}
        </Text>
        {c.lastMessage ? (
          <Text variant="caption" color="inkMuted">
            {timeOf(new Date(c.lastMessage.at), lang)}
          </Text>
        ) : null}
        {c.unread > 0 ? (
          <View
            style={{
              minWidth: 24,
              paddingHorizontal: 6,
              borderRadius: 12,
              backgroundColor: theme.colors.brand,
              alignItems: 'center',
            }}
          >
            <Text variant="caption" style={{ color: theme.colors.surface }}>
              {c.unread}
            </Text>
          </View>
        ) : null}
      </View>
      <Text variant="caption" color="inkMuted" numberOfLines={2}>
        {preview}
      </Text>
    </Pressable>
  );
}
