import { BATCH_MAX_QUANTITY, istDay, type MyBatch } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Camera, Minus, Plus } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, View } from 'react-native';
import { BackButton } from '../src/components/BackButton';
import { Screen } from '../src/components/Screen';
import { ErrorState, LoadingState } from '../src/components/States';
import { Card, PageTitle, Tag } from '../src/components/varor';
import { XImage } from '../src/components/XImage';
import { useMyProducts, useSellerProduct } from '../src/features/catalog/api';
import { useServerFlag } from '../src/features/flags/api';
import { newBatchKey, useCloseBatch, useMyBatches, usePostBatch } from '../src/features/fresh/api';
import { useImageUpload } from '../src/features/media/useImageUpload';
import { errorMessage } from '../src/lib/errors';

const QUICK_QUANTITIES = [10, 20, 30, 50];
const READY_IN_HOURS = [0, 1, 2, 3];

/** Fresh Today for makers: a photo, how many, ready when. Then today's batches. */
export default function PostBatchScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const on = useServerFlag('fresh_today');
  const products = useMyProducts();
  const live = useMemo(
    () =>
      (products.data ?? []).filter((p) => p.status === 'active' && p.moderationStatus === 'live'),
    [products.data],
  );
  const [productId, setProductId] = useState<string | null>(null);
  const chosen = productId ?? (live.length === 1 ? live[0]!.id : null);
  const product = useSellerProduct(chosen ?? '', false);
  const [variantId, setVariantId] = useState<string | null>(null);
  const variants = chosen ? (product.data?.variants ?? []) : [];
  const variant = variantId ?? (variants.length === 1 ? variants[0]!.id : null);

  const upload = useImageUpload('product_photo', [4, 3]);
  const [quantity, setQuantity] = useState(20);
  const [readyIn, setReadyIn] = useState(0);
  const [key, setKey] = useState(newBatchKey);
  const post = usePostBatch();
  const mine = useMyBatches(on);
  const close = useCloseBatch();

  const photo = upload.state.step === 'ready' ? upload.state.asset : null;
  const uploading = ['preparing', 'uploading', 'processing'].includes(upload.state.step);
  const now = Date.now();
  const endOfDay = istDay(new Date(now)).end.getTime();
  const readyChoices = READY_IN_HOURS.filter((h) => now + h * 3_600_000 < endOfDay);

  if (!on) {
    return (
      <Screen>
        <BackButton />
        <PageTitle title={t('fresh.post.title')} />
        <Text color="inkMuted">{t('fresh.post.unavailable')}</Text>
      </Screen>
    );
  }

  const submit = () => {
    if (!chosen || !variant || !photo) return;
    post.mutate(
      {
        key,
        input: {
          productId: chosen,
          variantId: variant,
          mediaId: photo.id,
          quantity,
          readyAt: new Date(now + readyIn * 3_600_000).toISOString(),
        },
      },
      {
        onSuccess: () => {
          setKey(newBatchKey());
          upload.reset();
        },
      },
    );
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ padding: theme.space[4], gap: theme.space[6] }}>
        <BackButton />
        <PageTitle title={t('fresh.post.title')} />

        {products.isPending ? (
          <LoadingState lines={3} />
        ) : products.isError ? (
          <ErrorState
            message={errorMessage(products.error, t)}
            onRetry={() => void products.refetch()}
          />
        ) : live.length === 0 ? (
          <Card tone="warm" style={{ gap: theme.space[3] }}>
            <Text>{t('fresh.post.noLiveProducts')}</Text>
            <Button label={t('catalog.addProduct')} onPress={() => router.replace('/create')} />
          </Card>
        ) : (
          <>
            {live.length > 1 ? (
              <View style={{ gap: theme.space[2] }}>
                <Text variant="label">{t('fresh.post.what')}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                  {live.map((p) => (
                    <Chip
                      key={p.id}
                      label={p.title ?? ''}
                      selected={p.id === chosen}
                      onPress={() => {
                        setProductId(p.id);
                        setVariantId(null);
                      }}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            {variants.length > 1 ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                {variants.map((v) => (
                  <Chip
                    key={v.id}
                    label={v.label ?? ''}
                    selected={v.id === variant}
                    onPress={() => setVariantId(v.id)}
                  />
                ))}
              </View>
            ) : null}

            {/* 1. Photo */}
            <View style={{ gap: theme.space[2] }}>
              <Text variant="label">{t('fresh.post.photo')}</Text>
              {photo ? (
                <XImage
                  image={photo.image ?? null}
                  aspectRatio={4 / 3}
                  accessibilityLabel={t('fresh.post.photo')}
                />
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={t('fresh.post.takePhoto')}
                  disabled={uploading}
                  onPress={() => void upload.pick('camera')}
                  style={{
                    minHeight: 140,
                    borderRadius: theme.radius.lg,
                    borderWidth: 1,
                    borderStyle: 'dashed',
                    borderColor: theme.colors.line,
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: theme.space[2],
                  }}
                >
                  <Camera size={28} color={theme.colors.brand} />
                  <Text color="inkMuted">
                    {uploading ? t('fresh.post.uploading') : t('fresh.post.takePhoto')}
                  </Text>
                </Pressable>
              )}
              {upload.state.step === 'failed' ? (
                <Text color="critical">{t('fresh.post.photoFailed')}</Text>
              ) : null}
            </View>

            {/* 2. How many */}
            <View style={{ gap: theme.space[2] }}>
              <Text variant="label">{t('fresh.post.howMany')}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
                <Stepper
                  label={t('fresh.post.less')}
                  icon={<Minus size={22} color={theme.colors.ink} />}
                  onPress={() => setQuantity((q) => Math.max(1, q - 1))}
                />
                <Text variant="heading" accessibilityLiveRegion="polite">
                  {quantity}
                </Text>
                <Stepper
                  label={t('fresh.post.more')}
                  icon={<Plus size={22} color={theme.colors.ink} />}
                  onPress={() => setQuantity((q) => Math.min(BATCH_MAX_QUANTITY, q + 1))}
                />
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                {QUICK_QUANTITIES.map((q) => (
                  <Chip
                    key={q}
                    label={String(q)}
                    selected={q === quantity}
                    onPress={() => setQuantity(q)}
                  />
                ))}
              </View>
            </View>

            {/* 3. Ready when */}
            <View style={{ gap: theme.space[2] }}>
              <Text variant="label">{t('fresh.post.readyWhen')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
                {readyChoices.map((h) => (
                  <Chip
                    key={h}
                    label={h === 0 ? t('fresh.post.now') : t('fresh.post.inHours', { count: h })}
                    selected={h === readyIn}
                    onPress={() => setReadyIn(h)}
                  />
                ))}
              </View>
            </View>

            {post.isError ? (
              <Text color="critical" accessibilityRole="alert">
                {errorMessage(post.error, t)}
              </Text>
            ) : null}
            {post.isSuccess ? (
              <Text color="sage" accessibilityRole="alert">
                {t('fresh.post.posted')}
              </Text>
            ) : null}
            <Button
              label={t('fresh.post.submit', { count: quantity })}
              disabled={!chosen || !variant || !photo || post.isPending}
              onPress={submit}
            />
          </>
        )}

        {(mine.data ?? []).length > 0 ? (
          <View style={{ gap: theme.space[3] }}>
            <Text variant="heading">{t('fresh.post.today')}</Text>
            {mine.data!.map((b) => (
              <MyBatchRow key={b.id} batch={b} onClose={() => close.mutate(b.id)} />
            ))}
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function Stepper({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: React.ReactNode;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        width: 48,
        height: 48,
        borderRadius: 24,
        borderWidth: 1,
        borderColor: theme.colors.line,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {icon}
    </Pressable>
  );
}

function MyBatchRow({ batch, onClose }: { batch: MyBatch; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const open = batch.status !== 'closed';
  return (
    <Card style={{ flexDirection: 'row', gap: theme.space[3], alignItems: 'center' }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="label">{batch.title}</Text>
        <Text variant="caption" color="inkMuted">
          {t('fresh.left', { left: batch.left, total: batch.quantity })}
        </Text>
        <Tag
          label={t(`fresh.status.${batch.status}`)}
          tone={batch.status === 'sold_out' ? 'warm' : 'sage'}
        />
      </View>
      {open ? <Button label={t('fresh.post.close')} variant="secondary" onPress={onClose} /> : null}
    </Card>
  );
}
