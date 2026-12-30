import { SHOP_CHAT_LIMITS, type ShopMessageView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Ban, ChevronDown, Flag, ImagePlus, X } from 'lucide-react-native';
import { type ComponentRef, Fragment, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardRoom } from '../../components/KeyboardRoom';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../components/States';
import { IconButton } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { ApiRequestError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useCheckoutEnabled } from '../orders/api';
import { useSession } from '../../store/session';
import { dayOffset, timeOf } from '../fulfilment/format';
import { useImageUpload } from '../media/useImageUpload';
import { Composer } from '../messaging/Composer';
import { DayDivider } from '../messaging/DayDivider';
import { MessageBubble } from '../messaging/MessageBubble';
import { useStickToEnd } from '../messaging/useStickToEnd';
import { useTightRoom } from '../messaging/useTightRoom';
import { fetchEarlier, MESSAGE_PAGE, useBlock, useSendShopMessage, useThread } from './api';
import { ContextCard } from './ContextCard';
import { chatBoxes, restoreChatBoxes, useChatBox } from './outbox';
import { QuickQuestions } from './QuickQuestions';
import { WaitingBubble } from './WaitingBubble';

const SQUARE: [number, number] = [1, 1];

/**
 * One shop-chat conversation, for the buyer or the shop owner. Polled every 10 s while open.
 * A standing note says payments go through the app; a block (either side) or a closed shop
 * replaces the message box with a plain sentence. Only a buyer ever starts a conversation (from
 * "Ask the seller"); the shop owner only replies here.
 */
export function Thread({ conversationId }: { conversationId: string }) {
  // Keyed by id: opening another conversation in the same screen starts with clean state
  // (loaded messages, "no more earlier", scroll position).
  return <ThreadBody key={conversationId} conversationId={conversationId} />;
}

function ThreadBody({ conversationId }: { conversationId: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const ordering = useCheckoutEnabled();
  const lang = useSession((s) => s.language);
  const thread = useThread(conversationId);
  const send = useSendShopMessage(conversationId);
  const block = useBlock(conversationId);
  const upload = useImageUpload('chat_photo', SQUARE);
  const { draft: text, photoIds, waiting } = useChatBox(conversationId);
  const setText = (v: string) => chatBoxes.setDraft(conversationId, v);
  // Older messages the person asked for, kept apart from the polled latest page.
  // Every message ever loaded (earlier pages, polled latest pages, sent ones), by id. The polled
  // latest page is a sliding window, so it must be merged, never concatenated.
  const known = useRef(new Map<string, ShopMessageView>());
  const [, bump] = useState(0);
  const lastSeen = useRef<string | null>(null);
  const [noMoreEarlier, setNoMoreEarlier] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierFailed, setEarlierFailed] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const place = useStickToEnd(scroll);
  const { tight, onLayout: onRoom } = useTightRoom();
  useEffect(() => void restoreChatBoxes(), []);
  const gone = thread.error instanceof ApiRequestError && thread.error.status === 404;
  const conv = thread.data?.conversation;
  const uploading = ['preparing', 'uploading', 'processing'].includes(upload.state.step);

  const addPhoto = async () => {
    const asset = await upload.pick('library');
    if (asset) chatBoxes.addPhoto(conversationId, asset.id);
  };

  for (const m of thread.data?.items ?? []) known.current.set(m.id, m);
  // Ids are uuid v7: time ordered.
  const all = [...known.current.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const newest = all[all.length - 1];
  useEffect(() => {
    if (!place.away) lastSeen.current = newest?.id ?? null;
  }, [place.away, newest?.id]);
  const newBelow =
    place.away && !!newest && newest.id !== lastSeen.current && newest.from !== conv?.me;
  const canLoadEarlier =
    !noMoreEarlier && (thread.data?.items.length ?? 0) >= MESSAGE_PAGE && all.length > 0;
  const loadEarlier = async () => {
    const first = all[0];
    if (!first || loadingEarlier) return;
    setLoadingEarlier(true);
    setEarlierFailed(false);
    try {
      const older = await fetchEarlier(conversationId, first.id);
      for (const m of older) known.current.set(m.id, m);
      if (older.length > 0) place.addAbove();
      bump((n) => n + 1);
      if (older.length < MESSAGE_PAGE) setNoMoreEarlier(true);
    } catch {
      setEarlierFailed(true);
    } finally {
      setLoadingEarlier(false);
    }
  };

  // The box empties at once and keeps the keyboard; the message shows as on its way.
  const submit = () => {
    const message = chatBoxes.take(conversationId);
    if (!message) return;
    upload.reset();
    place.toEnd();
    send.mutate(message);
  };
  const retry = (id: string) => {
    const message = chatBoxes.retry(conversationId, id);
    if (message) send.mutate(message);
  };

  const toggleBlock = () => {
    if (!conv) return;
    // Only the side that blocked can lift it.
    if (conv.blockedByMe) {
      block.mutate(false);
      return;
    }
    Alert.alert(t('shopChat.blockConfirmTitle'), t('shopChat.blockConfirmBody'), [
      { text: t('shopChat.cancel'), style: 'cancel' },
      { text: t('shopChat.block'), style: 'destructive', onPress: () => block.mutate(true) },
    ]);
  };

  const buyerName = conv
    ? conv.buyer.deleted
      ? t('shopChat.deletedBuyer')
      : (conv.buyer.displayName ?? t('shopChat.buyerFallback'))
    : '';
  const title = conv
    ? conv.me === 'seller'
      ? buyerName
      : conv.shop.businessName
    : t('shopChat.title');

  const photoRow = (m: ShopMessageView) =>
    m.photos.length > 0 ? (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {m.photos.map((p) => (
          <View key={p.id} style={{ width: 120 }}>
            <XImage image={p} aspectRatio={1} accessibilityLabel={t('shopChat.photo')} />
          </View>
        ))}
      </View>
    ) : null;

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <KeyboardRoom>
        <View testID="chat-page" onLayout={onRoom} style={{ flex: 1 }}>
          <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[1] }}>
            <ScreenHeader
              title={title}
              right={
                conv ? (
                  <View style={{ flexDirection: 'row' }}>
                    <IconButton
                      label={t(conv.blockedByMe ? 'shopChat.unblock' : 'shopChat.block')}
                      icon={<Ban size={22} strokeWidth={1.9} color={theme.colors.ink} />}
                      onPress={toggleBlock}
                    />
                    <IconButton
                      label={t('shopChat.report')}
                      icon={<Flag size={22} strokeWidth={1.9} color={theme.colors.ink} />}
                      onPress={() =>
                        router.push({ pathname: '/report', params: { conversationId } } as never)
                      }
                    />
                  </View>
                ) : undefined
              }
            />
            <OfflineBanner />
            {tight ? null : (
              <Text variant="caption" color="inkMuted">
                {t(ordering ? 'shopChat.paymentsNotice' : 'shopChat.paymentsNoticeSoon')}
              </Text>
            )}
            {block.isError ? (
              <Text variant="caption" color="critical" accessibilityLiveRegion="polite">
                {t('shopChat.blockFailed')}
              </Text>
            ) : null}
          </View>
          {gone ? (
            <View style={{ padding: theme.space[4] }}>
              <EmptyState title={t('shopChat.goneTitle')} body={t('shopChat.goneBody')} />
            </View>
          ) : thread.isPending ? (
            <View style={{ padding: theme.space[4] }}>
              <LoadingState />
            </View>
          ) : thread.isError || !thread.data ? (
            <View style={{ padding: theme.space[4] }}>
              <ErrorState
                message={errorMessage(thread.error, t)}
                onRetry={() => void thread.refetch()}
              />
            </View>
          ) : (
            <>
              <View style={{ flex: 1 }}>
                <ScrollView
                  testID="messages"
                  ref={scroll}
                  onScroll={place.onScroll}
                  onScrollBeginDrag={place.onScrollBeginDrag}
                  scrollEventThrottle={16}
                  onLayout={place.onLayout}
                  onContentSizeChange={place.onContentSizeChange}
                  contentContainerStyle={{
                    padding: theme.space[4],
                    gap: theme.space[2],
                    flexGrow: 1,
                  }}
                >
                  {thread.data.conversation.context ? (
                    <ContextCard context={thread.data.conversation.context} />
                  ) : null}
                  {canLoadEarlier ? (
                    <>
                      <Button
                        variant="tonal"
                        label={t('shopChat.loadEarlier')}
                        accessibilityLabel={t('shopChat.loadEarlier')}
                        loading={loadingEarlier}
                        onPress={() => void loadEarlier()}
                      />
                      {earlierFailed ? (
                        <Text variant="caption" color="critical" accessibilityLiveRegion="polite">
                          {t('shopChat.loadEarlierFailed')}
                        </Text>
                      ) : null}
                    </>
                  ) : null}
                  {all.length === 0 && waiting.length === 0 ? (
                    <EmptyState
                      title={t('shopChat.emptyTitle')}
                      body={t(
                        thread.data.conversation.me === 'buyer'
                          ? 'shopChat.emptyBodyBuyer'
                          : 'shopChat.emptyBodySeller',
                      )}
                    />
                  ) : (
                    all.map((m, i) => {
                      const mine = m.from === thread.data.conversation.me;
                      const sent = new Date(m.createdAt);
                      const before = all[i - 1];
                      return (
                        <Fragment key={m.id}>
                          {!before || dayOffset(sent, new Date(before.createdAt)) !== 0 ? (
                            <DayDivider day={sent} />
                          ) : null}
                          <MessageBubble
                            mine={mine}
                            senderLabel={mine ? t('chat.you') : t(`shopChat.from.${m.from}`)}
                            body={m.body}
                            removed={!!m.removed}
                            time={timeOf(sent, lang)}
                          >
                            {photoRow(m)}
                          </MessageBubble>
                        </Fragment>
                      );
                    })
                  )}
                  {waiting.map((m) => (
                    <WaitingBubble
                      key={m.id}
                      message={m}
                      onRetry={() => retry(m.id)}
                      onDiscard={() => chatBoxes.drop(conversationId, m.id)}
                    />
                  ))}
                </ScrollView>
                {place.away ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={t(newBelow ? 'shopChat.newMessage' : 'shopChat.toNewest')}
                    accessibilityLiveRegion="polite"
                    onPress={place.toEnd}
                    style={({ pressed }) => ({
                      position: 'absolute',
                      right: theme.space[4],
                      bottom: theme.space[3],
                      minWidth: 48,
                      minHeight: 48,
                      paddingHorizontal: newBelow ? theme.space[4] : 0,
                      borderRadius: 24,
                      borderWidth: 1,
                      borderColor: theme.colors.line,
                      backgroundColor: newBelow
                        ? theme.colors.marigold
                        : theme.colors.surfaceRaised,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: theme.space[2],
                      opacity: pressed ? 0.8 : 1,
                    })}
                  >
                    {newBelow ? (
                      <Text variant="label" color="onMarigold">
                        {t('shopChat.newMessage')}
                      </Text>
                    ) : null}
                    <ChevronDown
                      size={22}
                      strokeWidth={2}
                      color={newBelow ? theme.colors.onMarigold : theme.colors.ink}
                    />
                  </Pressable>
                ) : null}
              </View>
              {thread.data.conversation.canSend ? (
                <Composer
                  {...(tight ? {} : { note: t('shopChat.maskNote') })}
                  value={text}
                  onChange={setText}
                  onSend={submit}
                  canSend={(!!text.trim() || photoIds.length > 0) && !uploading}
                  sending={false}
                  maxLength={SHOP_CHAT_LIMITS.bodyMax}
                  error={upload.state.step === 'failed' ? t('shopChat.photoFailed') : null}
                  above={
                    photoIds.length > 0 ? (
                      <View
                        style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}
                      >
                        <Text variant="caption" style={{ flex: 1 }}>
                          {t('shopChat.photosAttached', { count: photoIds.length })}
                        </Text>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={t('shopChat.removePhotos')}
                          onPress={() => {
                            chatBoxes.removePhotos(conversationId);
                            upload.reset();
                          }}
                          style={{
                            width: 48,
                            height: 48,
                            alignItems: 'center',
                            justifyContent: 'center',
                          }}
                        >
                          <X size={20} color={theme.colors.ink} />
                        </Pressable>
                      </View>
                    ) : uploading ? (
                      <Text variant="caption" color="inkMuted">
                        {t('shopChat.photoUploading')}
                      </Text>
                    ) : thread.data.conversation.me === 'buyer' &&
                      !text &&
                      waiting.length === 0 &&
                      !all.some((m) => m.from === 'buyer') ? (
                      <QuickQuestions onPick={setText} />
                    ) : null
                  }
                  leading={
                    <IconButton
                      label={t('shopChat.addPhoto')}
                      icon={<ImagePlus size={22} strokeWidth={1.9} color={theme.colors.ink} />}
                      onPress={() => {
                        if (!uploading && photoIds.length < SHOP_CHAT_LIMITS.photosPerMessage)
                          void addPhoto();
                      }}
                    />
                  }
                />
              ) : (
                <Text color="inkMuted" style={{ padding: theme.space[4] }}>
                  {t(
                    thread.data.conversation.blocked ? 'shopChat.blocked' : 'shopChat.unavailable',
                  )}
                </Text>
              )}
            </>
          )}
        </View>
      </KeyboardRoom>
    </SafeAreaView>
  );
}
