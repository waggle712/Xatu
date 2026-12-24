import { APP_NAME } from '@xatu/config/brand';
import type { MediaPurpose, ReviewView } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Camera, Star, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, Pressable, View } from 'react-native';
import { TextField } from '../../components/TextField';
import { errorMessage } from '../../lib/errors';
import { useImageUpload } from '../media/useImageUpload';
import { type ReviewPage, useReplyReview } from './api';

/** Up to `max` photos, uploaded one at a time; reports the ready media ids. */
export function PhotoAttach({
  purpose,
  max,
  onChange,
}: {
  purpose: Extract<MediaPurpose, 'review_photo' | 'dispute_evidence'>;
  max: number;
  onChange: (ids: string[]) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const upload = useImageUpload(purpose, [1, 1]);
  const [photos, setPhotos] = useState<{ id: string; uri: string | null }[]>([]);
  const busy = ['preparing', 'uploading', 'processing'].includes(upload.state.step);

  const add = async () => {
    const asset = await upload.pick('library');
    if (!asset) return;
    // Private evidence has no public URL: show the picked file itself.
    const uri = asset.image?.urls.thumb ?? upload.localUri();
    const next = [...photos, { id: asset.id, uri }];
    setPhotos(next);
    onChange(next.map((p) => p.id));
    upload.reset();
  };
  const remove = (id: string) => {
    const next = photos.filter((p) => p.id !== id);
    setPhotos(next);
    onChange(next.map((p) => p.id));
  };

  return (
    <View style={{ gap: theme.space[2] }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {photos.map((p) => (
          <View
            key={p.id}
            style={{
              width: 72,
              height: 72,
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.blush,
              overflow: 'hidden',
            }}
          >
            {p.uri ? <Image source={{ uri: p.uri }} style={{ width: 72, height: 72 }} /> : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('v.trust.photos.remove')}
              onPress={() => remove(p.id)}
              hitSlop={12}
              style={{
                position: 'absolute',
                top: 4,
                right: 4,
                width: 28,
                height: 28,
                borderRadius: 14,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: theme.colors.surfaceRaised,
              }}
            >
              <X size={16} color={theme.colors.ink} />
            </Pressable>
          </View>
        ))}
        {photos.length < max ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('v.trust.photos.add')}
            disabled={busy}
            onPress={() => void add()}
            style={{
              width: 72,
              height: 72,
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderStyle: 'dashed',
              borderColor: theme.colors.line,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
            }}
          >
            <Camera size={22} color={theme.colors.inkMuted} />
            <Text variant="caption" color="inkMuted" numberOfLines={1}>
              {busy ? t('v.trust.photos.adding') : t('v.trust.photos.add')}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <Text variant="caption" color={upload.state.step === 'failed' ? 'critical' : 'inkMuted'}>
        {upload.state.step === 'failed'
          ? t('v.trust.photos.failed')
          : t('v.trust.photos.max', { count: max })}
      </Text>
    </View>
  );
}

/** 1–5 stars; each star is a 48dp target. Read-only when onChange is missing. */
export function Stars({
  value,
  onChange,
  size = 32,
}: {
  value: number;
  onChange?: (v: number) => void;
  size?: number;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View
      accessibilityRole={onChange ? 'radiogroup' : 'text'}
      accessibilityLabel={
        onChange ? t('v.trust.review.rating') : t('v.trust.review.star', { count: value })
      }
      style={{ flexDirection: 'row', gap: onChange ? theme.space[1] : 2 }}
    >
      {[1, 2, 3, 4, 5].map((i) => {
        const star = (
          <Star
            size={size}
            strokeWidth={1.5}
            color={theme.colors.brand}
            fill={i <= value ? theme.colors.brand : 'transparent'}
          />
        );
        return onChange ? (
          <Pressable
            key={i}
            accessibilityRole="radio"
            accessibilityState={{ selected: i === value }}
            accessibilityLabel={t('v.trust.review.star', { count: i })}
            onPress={() => onChange(i)}
            style={{ minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
          >
            {star}
          </Pressable>
        ) : (
          <View key={i}>{star}</View>
        );
      })}
    </View>
  );
}

/** A pill-shaped single-choice option, 48dp tall. */
export function Choice({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        minHeight: 48,
        justifyContent: 'center',
        paddingHorizontal: theme.space[4],
        borderRadius: theme.radius.pill,
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected ? theme.colors.brandFill : theme.colors.line,
        backgroundColor: selected ? theme.colors.blush : theme.colors.surfaceRaised,
      }}
    >
      <Text variant="label">{label}</Text>
    </Pressable>
  );
}

/** Rating summary and review cards. With `canReply` the maker can answer each review once. */
export function ReviewList({
  page,
  limit,
  canReply = false,
}: {
  page: ReviewPage | undefined;
  limit?: number;
  canReply?: boolean;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (!page) return null;
  const { summary } = page;
  const items = limit ? page.items.slice(0, limit) : page.items;
  if (summary.count === 0) {
    return (
      <Text color="inkMuted" style={{ paddingVertical: theme.space[2] }}>
        {t('v.trust.review.none')}
      </Text>
    );
  }
  return (
    <View style={{ gap: theme.space[3] }}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[4],
          padding: theme.space[4],
          borderRadius: theme.radius.lg,
          backgroundColor: theme.colors.sageSoft,
        }}
      >
        <Text variant="display">{summary.average?.toFixed(1)}</Text>
        <View style={{ gap: 2, flex: 1 }}>
          <Stars value={Math.round(summary.average ?? 0)} size={16} />
          <Text variant="caption" color="inkMuted">
            {t('v.trust.review.count', { count: summary.count })}
          </Text>
        </View>
      </View>
      {items.map((r) => (
        <ReviewCard key={r.id} review={r} canReply={canReply} />
      ))}
    </View>
  );
}

function ReviewCard({ review, canReply }: { review: ReviewView; canReply: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [reply, setReply] = useState('');
  const send = useReplyReview();
  return (
    <View
      style={{
        gap: theme.space[2],
        padding: theme.space[4],
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.surfaceRaised,
        borderWidth: 1,
        borderColor: theme.colors.line,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: theme.space[2] }}>
        <Text variant="label" style={{ flexShrink: 1 }}>
          {review.buyerName ?? t('v.privacy.anonymousBuyer', { app: APP_NAME })}
        </Text>
        <Stars value={review.rating} size={14} />
      </View>
      {review.productTitle ? (
        <Text variant="caption" color="inkMuted" numberOfLines={1}>
          {review.productTitle}
        </Text>
      ) : null}
      {review.body ? <Text>{review.body}</Text> : null}
      {review.photos.length > 0 ? (
        <View style={{ flexDirection: 'row', gap: theme.space[2] }}>
          {review.photos.map((p) => (
            <Image
              key={p.url}
              source={{ uri: p.url }}
              accessibilityIgnoresInvertColors
              style={{ width: 72, height: 72, borderRadius: theme.radius.md }}
            />
          ))}
        </View>
      ) : null}
      {review.reply ? (
        <View
          style={{
            gap: 2,
            padding: theme.space[3],
            borderRadius: theme.radius.md,
            backgroundColor: theme.colors.blush,
          }}
        >
          <Text variant="caption" color="inkMuted">
            {t('v.trust.review.makerReply')}
          </Text>
          <Text>{review.reply.body}</Text>
        </View>
      ) : canReply ? (
        <View style={{ gap: theme.space[2] }}>
          <TextField
            label={t('v.trust.review.reply')}
            placeholder={t('v.trust.review.replyPlaceholder')}
            value={reply}
            onChangeText={setReply}
            maxLength={500}
            multiline
          />
          <Button
            size="small"
            variant="tonal"
            label={t('v.trust.review.sendReply')}
            disabled={reply.trim().length === 0}
            loading={send.isPending}
            onPress={() => send.mutate({ reviewId: review.id, body: reply.trim() })}
          />
          {send.error ? <Text color="critical">{errorMessage(send.error, t)}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}
