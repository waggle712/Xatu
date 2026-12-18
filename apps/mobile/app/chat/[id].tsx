import { APP_NAME } from '@xatu/config/brand';
import { Text, useTheme } from '@xatu/ui';
import { useLocalSearchParams } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '../../src/components/BackButton';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../src/components/States';
import { timeOf } from '../../src/features/fulfilment/format';
import { useChat, useSendMessage } from '../../src/features/messaging/api';
import { Composer } from '../../src/features/messaging/Composer';
import { MessageBubble } from '../../src/features/messaging/MessageBubble';
import { ApiRequestError } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { useSession } from '../../src/store/session';

/**
 * Order chat between the buyer and the maker. Phone numbers, UPI ids and links are hidden by
 * the server (keeps the order and its protection on Xatu); the note above the box says so.
 */
export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const chat = useChat(id);
  const send = useSendMessage(id);
  const [text, setText] = useState('');
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const gone = chat.error instanceof ApiRequestError && chat.error.status === 404;

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    send.mutate(body, { onSuccess: () => setText('') });
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[1] }}>
          <BackButton />
          <Text variant="title" accessibilityRole="header">
            {chat.data ? t('chat.title', { code: chat.data.code }) : t('chat.titlePlain')}
          </Text>
          <OfflineBanner />
        </View>
        {gone ? (
          <View style={{ padding: theme.space[4] }}>
            <EmptyState title={t('order.notFound')} body={t('order.notFoundBody')} />
          </View>
        ) : chat.isPending ? (
          <View style={{ padding: theme.space[4] }}>
            <LoadingState />
          </View>
        ) : chat.isError ? (
          <View style={{ padding: theme.space[4] }}>
            <ErrorState message={errorMessage(chat.error, t)} onRetry={() => void chat.refetch()} />
          </View>
        ) : (
          <>
            <ScrollView
              ref={scroll}
              onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
              contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], flexGrow: 1 }}
            >
              {chat.data.items.length === 0 ? (
                <EmptyState title={t('chat.emptyTitle')} body={t('chat.emptyBody')} />
              ) : (
                chat.data.items.map((m) => {
                  const mine = m.from === chat.data.me;
                  return (
                    <MessageBubble
                      key={m.id}
                      mine={mine}
                      senderLabel={mine ? t('chat.you') : t(`chat.from.${m.from}`)}
                      body={m.body}
                      removed={m.removed}
                      time={timeOf(new Date(m.createdAt), lang)}
                    />
                  );
                })
              )}
            </ScrollView>
            {chat.data.open ? (
              <Composer
                note={t('chat.maskNote', { app: APP_NAME })}
                value={text}
                onChange={setText}
                onSend={submit}
                canSend={!!text.trim()}
                sending={send.isPending}
                error={send.isError ? errorMessage(send.error, t) : null}
              />
            ) : (
              <Text color="inkMuted" style={{ padding: theme.space[4] }}>
                {t('chat.closed')}
              </Text>
            )}
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
