import { APP_NAME } from '@xatu/config/brand';
import { MAX_CHAT_MESSAGE } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useLocalSearchParams } from 'expo-router';
import { Send } from 'lucide-react-native';
import { type ComponentRef, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '../../src/components/BackButton';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../src/components/States';
import { timeOf } from '../../src/features/fulfilment/format';
import { useChat, useSendMessage } from '../../src/features/messaging/api';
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
                    <View
                      key={m.id}
                      accessible
                      accessibilityLabel={`${mine ? t('chat.you') : t(`chat.from.${m.from}`)}: ${m.removed ? t('v.privacy.messageRemoved') : m.body}`}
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
                      {m.removed ? (
                        <Text color="inkMuted" style={{ fontStyle: 'italic' }}>
                          {t('v.privacy.messageRemoved')}
                        </Text>
                      ) : (
                        <Text>{m.body}</Text>
                      )}
                      <Text variant="caption" color="inkMuted">
                        {timeOf(new Date(m.createdAt), lang)}
                      </Text>
                    </View>
                  );
                })
              )}
            </ScrollView>
            {chat.data.open ? (
              <View
                style={{
                  padding: theme.space[4],
                  gap: theme.space[2],
                  borderTopWidth: 1,
                  borderColor: theme.colors.line,
                }}
              >
                <Text variant="caption" color="inkMuted">
                  {t('chat.maskNote', { app: APP_NAME })}
                </Text>
                {send.isError ? (
                  <Text variant="caption" color="critical" accessibilityLiveRegion="polite">
                    {errorMessage(send.error, t)}
                  </Text>
                ) : null}
                <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'flex-end' }}>
                  <TextInput
                    accessibilityLabel={t('chat.placeholder')}
                    placeholder={t('chat.placeholder')}
                    placeholderTextColor={theme.colors.inkMuted}
                    value={text}
                    onChangeText={setText}
                    multiline
                    maxLength={MAX_CHAT_MESSAGE}
                    style={{
                      flex: 1,
                      minHeight: 48,
                      maxHeight: 140,
                      paddingHorizontal: theme.space[3],
                      paddingVertical: theme.space[2],
                      borderRadius: theme.radius.md,
                      borderWidth: 1,
                      borderColor: theme.colors.line,
                      backgroundColor: theme.colors.surfaceRaised,
                      color: theme.colors.ink,
                      fontFamily: 'HindMadurai_500Medium',
                      fontSize: 17,
                    }}
                  />
                  <Button
                    label={t('chat.send')}
                    icon={<Send size={20} strokeWidth={2} color={theme.colors.onMarigold} />}
                    disabled={!text.trim() || send.isPending}
                    loading={send.isPending}
                    onPress={submit}
                  />
                </View>
              </View>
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
