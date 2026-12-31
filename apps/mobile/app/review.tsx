import { createReviewSchema, MAX_REVIEW_PHOTOS } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { TextField } from '../src/components/TextField';
import { useCreateReview } from '../src/features/trust/api';
import { PhotoAttach, Stars } from '../src/features/trust/parts';
import { errorMessage } from '../src/lib/errors';
import { whileOrdering } from '../src/features/orders/OrderingGate';

/** Review one item of a completed order (?orderItemId=&title=). */
function ReviewScreen() {
  const { orderItemId = '', title = '' } = useLocalSearchParams<{
    orderItemId?: string;
    title?: string;
  }>();
  const { t } = useTranslation();
  const theme = useTheme();
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const create = useCreateReview();
  const input = { orderItemId, rating, body: body.trim() || undefined, photoMediaIds: photos };
  const valid = rating > 0 && createReviewSchema.safeParse(input).success;

  if (create.isSuccess) {
    return (
      <SimplePage title={t('v.trust.review.thanks')} subtitle={t('v.trust.review.thanksBody')}>
        <View style={{ alignItems: 'center', paddingVertical: theme.space[6] }}>
          <CheckCircle2 size={56} strokeWidth={1.5} color={theme.colors.sage} />
        </View>
        <Button label={t('social.done')} onPress={() => router.back()} />
      </SimplePage>
    );
  }

  return (
    <SimplePage
      title={t('v.trust.review.title')}
      subtitle={title ? t('v.trust.review.subtitle', { title }) : undefined}
      footer={
        <Button
          label={t('v.trust.review.submit')}
          disabled={!valid}
          loading={create.isPending}
          onPress={() => valid && create.mutate(input)}
        />
      }
    >
      <View style={{ gap: theme.space[2] }}>
        <Text variant="label" color="inkMuted">
          {t('v.trust.review.rating')}
        </Text>
        <Stars value={rating} onChange={setRating} size={36} />
      </View>
      <TextField
        label={t('v.trust.review.body')}
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={1000}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />
      <PhotoAttach purpose="review_photo" max={MAX_REVIEW_PHOTOS} onChange={setPhotos} />
      {create.error ? <Text color="critical">{errorMessage(create.error, t)}</Text> : null}
    </SimplePage>
  );
}

export default whileOrdering(ReviewScreen);
