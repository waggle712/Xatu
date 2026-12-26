import { REEL_COMMENT_MAX, type ReelCommentView, type ReelView } from '@xatu/shared';
import { Button, fontFor, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Flag, SendHorizontal, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Alert, TextInput, View } from 'react-native';
import { Sheet, useCloseSheet } from '../../components/Sheet';
import { EmptyState, ErrorState } from '../../components/States';
import { IconButton, Skeleton, Tag } from '../../components/varor';
import { dayText } from '../../lib/dates';
import { errorMessage } from '../../lib/errors';
import { useSession } from '../../store/session';
import { useAddReelComment, useDeleteReelComment, useReelComments } from './api';

/** The count shows up only when there is little room left. */
const COUNT_FROM = REEL_COMMENT_MAX - 60;

/** What people wrote under a reel, over the (paused) reel, with a box to write in. */
export function CommentsSheet({ reel, onClose }: { reel: ReelView; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const query = useReelComments(reel.id);
  const remove = useDeleteReelComment(reel.id);
  const items = query.data?.pages.flatMap((p) => p.items) ?? [];
  const total = query.data?.pages[0]?.total ?? reel.comments;
  const askDelete = (c: ReelCommentView) =>
    Alert.alert(t('reels.comments.deleteTitle'), c.body, [
      { text: t('v.cancel'), style: 'cancel' },
      {
        text: t('reels.comments.delete'),
        style: 'destructive',
        onPress: () =>
          remove.mutate(c.id, {
            onError: (err) => Alert.alert(t('reels.comments.deleteFailed'), errorMessage(err, t)),
          }),
      },
    ]);
  return (
    <Sheet
      testID="comments-sheet"
      title={total > 0 ? t('reels.comments.title', { count: total }) : t('reels.comments.heading')}
      onClose={onClose}
      footer={<Write reelId={reel.id} />}
    >
      {query.isPending ? (
        <View accessibilityLabel={t('reels.comments.loading')} style={{ gap: theme.space[4] }}>
          <Skeleton height={44} />
          <Skeleton height={44} width="80%" />
          <Skeleton height={44} width="60%" />
        </View>
      ) : !query.data ? (
        <ErrorState message={errorMessage(query.error, t)} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <EmptyState title={t('reels.comments.empty')} body={t('reels.comments.emptyBody')} />
      ) : (
        <View style={{ gap: theme.space[2] }}>
          {items.map((c) => (
            <CommentRow key={c.id} comment={c} onDelete={() => askDelete(c)} />
          ))}
          {query.hasNextPage ? (
            <Button
              variant="secondary"
              label={t('reels.comments.more')}
              loading={query.isFetchingNextPage}
              onPress={() => void query.fetchNextPage()}
            />
          ) : null}
        </View>
      )}
    </Sheet>
  );
}

function CommentRow({ comment: c, onDelete }: { comment: ReelCommentView; onDelete: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const signedIn = useSession((s) => s.status === 'signedIn');
  const close = useCloseSheet();
  const author = c.author ?? t('reels.comments.someone');
  const report = () =>
    close(() =>
      router.push(
        (signedIn ? { pathname: '/report', params: { commentId: c.id } } : '/welcome') as never,
      ),
    );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: theme.space[2] }}>
      <View style={{ flex: 1, paddingVertical: theme.space[2] }}>
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: theme.space[2],
          }}
        >
          <Text variant="label" weight={700}>
            {author}
          </Text>
          {c.byMaker ? <Tag label={t('reels.comments.maker')} /> : null}
          <Text variant="caption" color="inkMuted">
            {dayText(c.createdAt, language)}
          </Text>
        </View>
        <Text>{c.body}</Text>
      </View>
      {c.canDelete ? (
        <IconButton
          label={t('reels.comments.deleteOf', { name: author })}
          icon={<Trash2 size={19} strokeWidth={1.8} color={theme.colors.inkMuted} />}
          onPress={onDelete}
        />
      ) : (
        <IconButton
          label={t('reels.comments.reportOf', { name: author })}
          icon={<Flag size={19} strokeWidth={1.8} color={theme.colors.inkMuted} />}
          onPress={report}
        />
      )}
    </View>
  );
}

function Write({ reelId }: { reelId: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const close = useCloseSheet();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const add = useAddReelComment(reelId);
  const [text, setText] = useState('');
  const body = text.trim();
  if (!signedIn) {
    return (
      <Button
        label={t('reels.comments.signIn')}
        onPress={() => close(() => router.push('/welcome' as never))}
      />
    );
  }
  const send = () => {
    if (!body || add.isPending) return;
    add.mutate(body, { onSuccess: () => setText('') });
  };
  const placeholder = t('reels.comments.placeholder');
  return (
    <View style={{ gap: theme.space[1] }}>
      {add.isError ? (
        <Text variant="caption" color="critical" accessibilityLiveRegion="polite">
          {errorMessage(add.error, t)}
        </Text>
      ) : null}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          paddingLeft: theme.space[4],
          borderRadius: theme.radius.lg,
          borderWidth: 1,
          borderColor: theme.colors.line,
          backgroundColor: theme.colors.surface,
        }}
      >
        <TextInput
          testID="comment-input"
          accessibilityLabel={t('reels.comments.yours')}
          placeholder={placeholder}
          placeholderTextColor={theme.colors.inkMuted}
          selectionColor={theme.colors.brandFill}
          value={text}
          onChangeText={setText}
          maxLength={REEL_COMMENT_MAX}
          multiline
          style={{
            flex: 1,
            minHeight: 48,
            maxHeight: 120,
            paddingVertical: 13,
            color: theme.colors.ink,
            fontFamily: fontFor(500, text || placeholder),
            fontSize: 16,
          }}
        />
        {add.isPending ? (
          <View style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={theme.colors.brand} />
          </View>
        ) : (
          <IconButton
            label={t('reels.comments.send')}
            icon={
              <SendHorizontal
                size={22}
                strokeWidth={2}
                color={body ? theme.colors.brand : theme.colors.inkMuted}
              />
            }
            onPress={send}
          />
        )}
      </View>
      {text.length >= COUNT_FROM ? (
        <Text variant="caption" color="inkMuted" style={{ textAlign: 'right' }}>
          {t('reels.post.captionCount', { count: text.length, max: REEL_COMMENT_MAX })}
        </Text>
      ) : null}
    </View>
  );
}
