import { SHOP_CHAT_LIMITS, type ShopMessageView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Ban, Flag, ImagePlus, ShoppingBag, X } from 'lucide-react-native';
import { type ComponentRef, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '../../components/ScreenHeader';
import { EmptyState, ErrorState, LoadingState, OfflineBanner } from '../../components/States';
import { IconButton } from '../../components/varor';
import { XImage } from '../../components/XImage';
import { ApiRequestError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useCheckoutEnabled } from '../orders/api';
import { useSession } from '../../store/session';
import { timeOf } from '../fulfilment/format';
import { useImageUpload } from '../media/useImageUpload';
import { Composer } from '../messaging/Composer';
import { MessageBubble } from '../messaging/MessageBubble';
import { fetchEarlier, MESSAGE_PAGE, useBlock, useSendShopMessage, useThread } from './api';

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
  const [text, setText] = useState('');
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  // Older messages the person asked for, kept apart from the polled latest page.
  // Every message ever loaded (earlier pages, polled latest pages, sent ones), by id. The polled
  // latest page is a sliding window, so it must be merged, never concatenated.
  const known = useRef(new Map<string, ShopMessageView>());
  const [, bump] = useState(0);
  const newestShown = useRef<string | null>(null);
  const [noMoreEarlier, setNoMoreEarlier] = useState(false);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [earlierFailed, setEarlierFailed] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const gone = thread.error instanceof ApiRequestError && thread.error.status === 404;
  const conv = thread.data?.conversation;
  const uploading = ['preparing', 'uploading', 'processing'].includes(upload.state.step);

  const addPhoto = async () => {
    const asset = await upload.pick('library');
    if (asset) setPhotoIds((ids) => [...ids, asset.id].slice(0, SHOP_CHAT_LIMITS.photosPerMessage));
  };

  for (const m of thread.data?.items ?? []) known.current.set(m.id, m);
  // Ids are uuid v7: time ordered.
  const all = [...known.current.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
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
      bump((n) => n + 1);
      if (older.length < MESSAGE_PAGE) setNoMoreEarlier(true);
    } catch {
      setEarlierFailed(true);
    } finally {
      setLoadingEarlier(false);
    }
  };

  const submit = () => {
    const body = text.trim();
    if (!body && photoIds.length === 0) return;
    send.mutate(
      { ...(body ? { body } : {}), ...(photoIds.length ? { photoIds } : {}) },
      {
        onSuccess: () => {
          setText('');
          setPhotoIds([]);
          upload.reset();
        },
      },
    );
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
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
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
          <Text variant="caption" color="inkMuted">
            {t(ordering ? 'shopChat.paymentsNotice' : 'shopChat.paymentsNoticeSoon')}
          </Text>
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
            <ScrollView
              ref={scroll}
              onContentSizeChange={() => {
                // Only when a newer message arrived; prepending earlier ones keeps the place.
                const newest = all[all.length - 1]?.id ?? null;
                if (newest !== newestShown.current) {
                  newestShown.current = newest;
                  scroll.current?.scrollToEnd({ animated: false });
                }
              }}
              contentContainerStyle={{ padding: theme.space[4], gap: theme.space[2], flexGrow: 1 }}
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
              {all.length === 0 ? (
                <EmptyState
                  title={t('shopChat.emptyTitle')}
                  body={t(
                    thread.data.conversation.me === 'buyer'
                      ? 'shopChat.emptyBodyBuyer'
                      : 'shopChat.emptyBodySeller',
                  )}
                />
              ) : (
                all.map((m) => {
                  const mine = m.from === thread.data.conversation.me;
                  return (
                    <MessageBubble
                      key={m.id}
                      mine={mine}
                      senderLabel={mine ? t('chat.you') : t(`shopChat.from.${m.from}`)}
                      body={m.body}
                      removed={!!m.removed}
                      time={timeOf(new Date(m.createdAt), lang)}
                    >
                      {photoRow(m)}
                    </MessageBubble>
                  );
                })
              )}
            </ScrollView>
            {thread.data.conversation.canSend ? (
              <Composer
                note={t('shopChat.maskNote')}
                value={text}
                onChange={setText}
                onSend={submit}
                canSend={(!!text.trim() || photoIds.length > 0) && !uploading}
                sending={send.isPending}
                maxLength={SHOP_CHAT_LIMITS.bodyMax}
                error={
                  send.isError
                    ? errorMessage(send.error, t)
                    : upload.state.step === 'failed'
                      ? t('shopChat.photoFailed')
                      : null
                }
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
                          setPhotoIds([]);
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
                {t(thread.data.conversation.blocked ? 'shopChat.blocked' : 'shopChat.unavailable')}
              </Text>
            )}
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** "About a product / reel" at the top of a conversation that started from one. */
function ContextCard({ context }: { context: { type: 'product' | 'reel'; id: string } }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const open = context.type === 'product';
  return (
    <Pressable
      accessibilityRole={open ? 'button' : 'text'}
      accessibilityLabel={t(open ? 'shopChat.aboutProduct' : 'shopChat.aboutReel')}
      disabled={!open}
      onPress={() => router.push(`/p/${context.id}` as never)}
      style={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        padding: theme.space[3],
        borderRadius: theme.radius.md,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.surfaceRaised,
      }}
    >
      <ShoppingBag size={22} color={theme.colors.brand} />
      <Text style={{ flex: 1 }}>{t(open ? 'shopChat.aboutProduct' : 'shopChat.aboutReel')}</Text>
    </Pressable>
  );
}
