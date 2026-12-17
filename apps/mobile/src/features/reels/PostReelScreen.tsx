import type { ReelsConfig } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Camera, CheckCircle2, Images, RefreshCw } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { BackButton } from '../../components/BackButton';
import { Screen } from '../../components/Screen';
import { ErrorState, LoadingState, OfflineBanner } from '../../components/States';
import { TextField } from '../../components/TextField';
import { Card, PageTitle } from '../../components/varor';
import { ApiRequestError } from '../../lib/api';
import { errorMessage } from '../../lib/errors';
import { useIsOnline } from '../../lib/network';
import { useMyProducts } from '../catalog/api';
import { useServerFlag } from '../flags/api';
import { useMyShop } from '../shop/api';
import { useCreateReel, useReelsConfig } from './api';
import { useVideoUpload } from './useVideoUpload';

/** "Post a reel": a short video, a cover frame, a caption and up to five tagged products. */
export function PostReelScreen() {
  const { t } = useTranslation();
  const on = useServerFlag('reels');
  const shop = useMyShop();
  const config = useReelsConfig(on);

  const closed =
    !on ||
    (config.isError &&
      config.error instanceof ApiRequestError &&
      config.error.code === 'feature_off');

  let body: React.ReactNode;
  if (closed) {
    body = <Text color="inkMuted">{t('reels.post.unavailable')}</Text>;
  } else if (shop.isPending || config.isPending) {
    body = <LoadingState lines={3} />;
  } else if (shop.isError) {
    body = <ErrorState message={errorMessage(shop.error, t)} onRetry={() => void shop.refetch()} />;
  } else if (shop.data?.status !== 'active') {
    body = <Text color="inkMuted">{t('reels.post.shopNotActive')}</Text>;
  } else if (config.isError || !config.data) {
    body = (
      <ErrorState message={errorMessage(config.error, t)} onRetry={() => void config.refetch()} />
    );
  } else {
    return <PostReelForm config={config.data} />;
  }

  return (
    <Screen>
      <BackButton />
      <PageTitle title={t('reels.post.title')} />
      {body}
    </Screen>
  );
}

function PostReelForm({ config }: { config: ReelsConfig }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const online = useIsOnline();
  const upload = useVideoUpload(config);
  const post = useCreateReel();
  const products = useMyProducts();
  const live = useMemo(
    () =>
      (products.data ?? []).filter((p) => p.status === 'active' && p.moderationStatus === 'live'),
    [products.data],
  );
  const [caption, setCaption] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);

  const full = chosen.length >= config.maxProducts;
  const toggle = (id: string) =>
    setChosen((c) =>
      c.includes(id) ? c.filter((x) => x !== id) : c.length >= config.maxProducts ? c : [...c, id],
    );

  const ready = upload.state === 'ready' && !!upload.videoId && !!upload.coverId;
  const canPost = ready && online && !post.isPending && caption.trim().length <= config.captionMax;

  const submit = () => {
    if (!canPost || !upload.videoId || !upload.coverId) return;
    post.mutate(
      {
        videoId: upload.videoId,
        coverId: upload.coverId,
        caption: caption.trim(),
        productIds: chosen,
      },
      // The server has the files now: delete the phone's compressed copy and frames.
      { onSuccess: () => upload.reset() },
    );
  };

  const startAgain = () => {
    upload.reset();
    post.reset();
    setCaption('');
    setChosen([]);
  };

  if (post.isSuccess) {
    return (
      <Screen>
        <BackButton />
        <PageTitle title={t('reels.post.title')} />
        <Card tone="sage" style={{ gap: theme.space[3] }}>
          <CheckCircle2 size={28} color={theme.colors.brand} />
          <Text variant="heading" accessibilityRole="alert">
            {t('reels.post.posted')}
          </Text>
          <Text color="inkMuted">{t('reels.post.postedBody')}</Text>
        </Card>
        <Button
          label={t('reels.post.done')}
          accessibilityLabel={t('reels.post.done')}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/create' as never))}
        />
        <Button
          variant="secondary"
          label={t('reels.post.another')}
          accessibilityLabel={t('reels.post.another')}
          onPress={startAgain}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <BackButton />
      <PageTitle
        title={t('reels.post.title')}
        subtitle={t('reels.post.subtitle', { perDay: config.perDay })}
      />
      <OfflineBanner />

      {/* 1. Video */}
      <View style={{ gap: theme.space[3] }}>
        <Text variant="label">{t('reels.post.video')}</Text>
        <VideoSection upload={upload} config={config} />
      </View>

      {/* 2. Caption */}
      <View style={{ gap: theme.space[1] }}>
        <TextField
          label={t('reels.post.caption')}
          value={caption}
          onChangeText={setCaption}
          maxLength={config.captionMax}
          multiline
          placeholder={t('reels.post.captionHint')}
          style={{ minHeight: 96, textAlignVertical: 'top', paddingVertical: theme.space[3] }}
        />
        <Text
          variant="caption"
          color="inkMuted"
          style={{ alignSelf: 'flex-end' }}
          accessibilityLiveRegion="polite"
        >
          {t('reels.post.captionCount', { count: caption.length, max: config.captionMax })}
        </Text>
      </View>

      {/* 3. Products (optional) */}
      <View style={{ gap: theme.space[2] }}>
        <Text variant="label">{t('reels.post.products', { max: config.maxProducts })}</Text>
        {products.isPending ? (
          <ActivityIndicator color={theme.colors.brand} accessibilityLabel={t('states.loading')} />
        ) : products.isError ? (
          <View style={{ gap: theme.space[2] }}>
            <Text color="inkMuted">{t('reels.post.productsFailed')}</Text>
            <Button
              size="small"
              variant="secondary"
              label={t('states.retry')}
              accessibilityLabel={t('reels.post.productsRetry')}
              onPress={() => void products.refetch()}
            />
          </View>
        ) : live.length === 0 ? (
          <Text color="inkMuted">{t('reels.post.noProducts')}</Text>
        ) : (
          <>
            <Text variant="caption" color="inkMuted" accessibilityLiveRegion="polite">
              {t('reels.post.productsCount', { count: chosen.length, max: config.maxProducts })}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
              {live.map((p) => {
                const selected = chosen.includes(p.id);
                const label = p.title ?? t('reels.post.untitled');
                return (
                  <Chip
                    key={p.id}
                    label={label}
                    accessibilityLabel={label}
                    selected={selected}
                    disabled={!selected && full}
                    style={{ opacity: !selected && full ? 0.5 : 1 }}
                    onPress={() => toggle(p.id)}
                  />
                );
              })}
            </View>
          </>
        )}
      </View>

      {post.isError ? (
        <Text color="critical" accessibilityRole="alert">
          {errorMessage(post.error, t)}
        </Text>
      ) : null}
      <Button
        label={t('reels.post.submit')}
        accessibilityLabel={t('reels.post.submit')}
        loading={post.isPending}
        disabled={!canPost}
        onPress={submit}
      />
      {!ready ? (
        <Text variant="caption" color="inkMuted" style={{ textAlign: 'center' }}>
          {t('reels.post.needVideo')}
        </Text>
      ) : null}
    </Screen>
  );
}

function VideoSection({
  upload,
  config,
}: {
  upload: ReturnType<typeof useVideoUpload>;
  config: ReelsConfig;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const percent = Math.round(upload.progress * 100);

  if (upload.state === 'idle') {
    return (
      <View style={{ gap: theme.space[3] }}>
        <Text color="inkMuted">
          {t('reels.post.videoHint', { min: config.minSeconds, max: config.maxSeconds })}
        </Text>
        {upload.denied ? (
          <Text color="critical" accessibilityRole="alert">
            {t('reels.post.permission')}
          </Text>
        ) : null}
        <Button
          label={t('reels.post.record')}
          accessibilityLabel={t('reels.post.record')}
          icon={<Camera size={20} color={theme.colors.onMarigold} />}
          onPress={() => void upload.pick('camera')}
        />
        <Button
          variant="secondary"
          label={t('reels.post.library')}
          accessibilityLabel={t('reels.post.library')}
          icon={<Images size={20} color={theme.colors.brand} />}
          onPress={() => void upload.pick('library')}
        />
      </View>
    );
  }

  if (upload.state === 'error') {
    const message =
      upload.error === 'too_long'
        ? t('reels.tooLong', { max: config.maxSeconds })
        : upload.error === 'too_short'
          ? t('reels.tooShort', { min: config.minSeconds })
          : upload.error === 'too_large'
            ? t('reels.tooLarge', { mb: Math.floor(config.maxBytes / (1024 * 1024)) })
            : t('reels.uploadFailed');
    return (
      <Card tone="coral" style={{ gap: theme.space[3] }}>
        <Text accessibilityRole="alert">{message}</Text>
        {upload.error === 'failed' ? (
          <Button
            label={t('states.retry')}
            accessibilityLabel={t('states.retry')}
            icon={<RefreshCw size={18} color={theme.colors.onMarigold} />}
            onPress={() => void upload.retry()}
          />
        ) : null}
        <Button
          variant="secondary"
          label={t('reels.post.anotherVideo')}
          accessibilityLabel={t('reels.post.anotherVideo')}
          onPress={upload.reset}
        />
      </Card>
    );
  }

  if (upload.state !== 'ready') {
    const label =
      upload.state === 'checking'
        ? t('reels.post.checking')
        : upload.state === 'compressing'
          ? t('reels.post.compressing', { percent })
          : upload.progress < 1
            ? t('reels.post.uploading', { percent })
            : t('reels.post.processing');
    const bar = upload.state === 'checking' ? 0 : upload.progress;
    return (
      <Card style={{ gap: theme.space[3] }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <ActivityIndicator color={theme.colors.brand} />
          <Text style={{ flex: 1 }} accessibilityLiveRegion="polite">
            {label}
          </Text>
        </View>
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={label}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(bar * 100) }}
          style={{
            height: 6,
            borderRadius: 3,
            backgroundColor: theme.colors.line,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: `${Math.round(bar * 100)}%`,
              height: 6,
              backgroundColor: theme.colors.brand,
            }}
          />
        </View>
        <Text variant="caption" color="inkMuted">
          {t('reels.post.keepOpen')}
        </Text>
      </Card>
    );
  }

  return (
    <View style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
        <CheckCircle2 size={20} color={theme.colors.brand} />
        <Text style={{ flex: 1 }}>{t('reels.post.videoReady')}</Text>
      </View>
      {upload.covers.length > 1 ? (
        <View style={{ gap: theme.space[2] }}>
          <Text variant="label">{t('reels.post.cover')}</Text>
          <View style={{ flexDirection: 'row', gap: theme.space[3] }}>
            {upload.covers.map((uri, i) => {
              const selected = i === upload.coverIndex;
              return (
                <Pressable
                  key={uri}
                  accessibilityRole="button"
                  accessibilityLabel={t('reels.post.coverOption', { n: i + 1 })}
                  accessibilityState={{ selected }}
                  onPress={() => void upload.chooseCover(i)}
                  style={{
                    width: 72,
                    height: 128,
                    borderRadius: theme.radius.md,
                    borderWidth: selected ? 3 : 1,
                    borderColor: selected ? theme.colors.brand : theme.colors.line,
                    overflow: 'hidden',
                  }}
                >
                  <Image
                    source={{ uri }}
                    style={{ width: '100%', height: '100%' }}
                    contentFit="cover"
                    accessible={false}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}
      <Button
        variant="secondary"
        size="small"
        label={t('reels.post.changeVideo')}
        accessibilityLabel={t('reels.post.changeVideo')}
        onPress={upload.reset}
      />
    </View>
  );
}
