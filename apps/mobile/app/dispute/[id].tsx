import {
  DISPUTE_REASONS,
  DISPUTE_WINDOW_HOURS,
  type DisputeView,
  formatPaise,
  openDisputeSchema,
  respondDisputeSchema,
} from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, View } from 'react-native';
import { SimplePage } from '../../src/components/SimplePage';
import { ErrorState, LoadingState } from '../../src/components/States';
import { TextField } from '../../src/components/TextField';
import { Card, Tag } from '../../src/components/varor';
import { dayLabel, timeOf } from '../../src/features/fulfilment/format';
import {
  useDispute,
  useOpenDispute,
  useRespondDispute,
  useWithdrawDispute,
} from '../../src/features/trust/api';
import { Choice, PhotoAttach } from '../../src/features/trust/parts';
import { errorMessage } from '../../src/lib/errors';
import { useSession } from '../../src/store/session';
import { whileOrdering } from '../../src/features/orders/OrderingGate';

type Reason = (typeof DISPUTE_REASONS)[number];

/**
 * A problem with an order (/dispute/<orderId>). The buyer opens it within 48 hours of handover;
 * the maker (?as=seller) responds once; our team decides. Evidence photos are private links.
 */
function DisputeScreen() {
  const { id: orderId = '', as } = useLocalSearchParams<{ id?: string; as?: string }>();
  const seller = as === 'seller';
  const { t } = useTranslation();
  const dispute = useDispute(orderId);

  if (dispute.isPending) {
    return (
      <SimplePage title={t('v.trust.dispute.title')}>
        <LoadingState />
      </SimplePage>
    );
  }
  if (dispute.isError) {
    return (
      <SimplePage title={t('v.trust.dispute.title')}>
        <ErrorState
          message={errorMessage(dispute.error, t)}
          onRetry={() => void dispute.refetch()}
        />
      </SimplePage>
    );
  }
  if (!dispute.data) return seller ? null : <OpenForm orderId={orderId} />;
  return <Case d={dispute.data} seller={seller} />;
}

function OpenForm({ orderId }: { orderId: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [reason, setReason] = useState<Reason | null>(null);
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const open = useOpenDispute(orderId);
  const input = { reason, description: description.trim(), evidenceMediaIds: photos };
  const valid = reason !== null && openDisputeSchema.safeParse(input).success;

  return (
    <SimplePage
      title={t('v.trust.dispute.title')}
      subtitle={t('v.trust.dispute.subtitle', { hours: DISPUTE_WINDOW_HOURS })}
      footer={
        <Button
          label={t('v.trust.dispute.submit')}
          disabled={!valid}
          loading={open.isPending}
          onPress={() => valid && reason && open.mutate({ ...input, reason })}
        />
      }
    >
      <Text variant="label" color="inkMuted">
        {t('v.trust.dispute.reason')}
      </Text>
      <View
        accessibilityRole="radiogroup"
        style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
      >
        {DISPUTE_REASONS.map((r) => (
          <Choice
            key={r}
            label={t(`v.trust.dispute.reasons.${r}`)}
            selected={r === reason}
            onPress={() => setReason(r)}
          />
        ))}
      </View>
      <TextField
        label={t('v.trust.dispute.description')}
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={1000}
        style={{ minHeight: 120, textAlignVertical: 'top' }}
      />
      <Text variant="caption" color="inkMuted">
        {t('v.trust.dispute.descriptionHint')}
      </Text>
      <PhotoAttach purpose="dispute_evidence" max={5} onChange={setPhotos} />
      {open.error ? <Text color="critical">{errorMessage(open.error, t)}</Text> : null}
    </SimplePage>
  );
}

function Case({ d, seller }: { d: DisputeView; seller: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const [response, setResponse] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const respond = useRespondDispute(d.orderId);
  const withdraw = useWithdrawDispute(d.orderId);
  const isOpen = d.status === 'awaiting_seller' || d.status === 'under_review';
  const canRespond = seller && d.status === 'awaiting_seller';
  const reply = { response: response.trim(), evidenceMediaIds: photos };
  const replyValid = respondDisputeSchema.safeParse(reply).success;
  const respondBy = new Date(d.respondBy);
  const error = respond.error ?? withdraw.error;

  return (
    <SimplePage
      title={t('v.trust.dispute.title')}
      footer={
        canRespond ? (
          <Button
            label={t('v.trust.dispute.submitResponse')}
            disabled={!replyValid}
            loading={respond.isPending}
            onPress={() => replyValid && respond.mutate(reply)}
          />
        ) : !seller && isOpen ? (
          <Button
            variant="secondary"
            label={t('v.trust.dispute.withdraw')}
            loading={withdraw.isPending}
            onPress={() => withdraw.mutate()}
          />
        ) : undefined
      }
    >
      <Card tone={isOpen ? 'warm' : 'sage'} style={{ gap: theme.space[1] }}>
        <Tag label={t(`v.trust.dispute.status.${d.status}`)} />
        {d.status === 'awaiting_seller' ? (
          <Text variant="caption" color="inkMuted">
            {t('v.trust.dispute.respondBy', {
              time: `${dayLabel(respondBy, new Date(), lang, {
                today: t('fulfil.today'),
                tomorrow: t('fulfil.tomorrow'),
              })} ${timeOf(respondBy, lang)}`,
            })}
          </Text>
        ) : null}
        {d.decision ? <Text>{t('v.trust.dispute.decision', { reason: d.decision })}</Text> : null}
        {d.refundPaise !== null ? (
          <Text variant="label">
            {t('v.trust.dispute.refund', { amount: formatPaise(d.refundPaise) })}
          </Text>
        ) : null}
      </Card>
      <Card style={{ gap: theme.space[2] }}>
        <Text variant="heading">{t('v.trust.dispute.yourSide')}</Text>
        <Text variant="label">{t(`v.trust.dispute.reasons.${d.reason}`)}</Text>
        <Text>{d.description}</Text>
        <Evidence photos={d.evidence} />
      </Card>
      <Card style={{ gap: theme.space[2] }}>
        <Text variant="heading">{t('v.trust.dispute.makerSide')}</Text>
        {d.sellerResponse ? (
          <>
            <Text>{d.sellerResponse}</Text>
            <Evidence photos={d.sellerEvidence} />
          </>
        ) : canRespond ? (
          <>
            <Text variant="caption" color="inkMuted">
              {t('v.trust.dispute.respondHint')}
            </Text>
            <TextField
              label={t('v.trust.dispute.respondTitle')}
              value={response}
              onChangeText={setResponse}
              multiline
              maxLength={1000}
              style={{ minHeight: 120, textAlignVertical: 'top' }}
            />
            <PhotoAttach purpose="dispute_evidence" max={5} onChange={setPhotos} />
          </>
        ) : (
          <Text color="inkMuted">{t('v.trust.dispute.noResponse')}</Text>
        )}
      </Card>
      {error ? <Text color="critical">{errorMessage(error, t)}</Text> : null}
    </SimplePage>
  );
}

function Evidence({ photos }: { photos: DisputeView['evidence'] }) {
  const theme = useTheme();
  const { t } = useTranslation();
  if (photos.length === 0) return null;
  return (
    <View
      accessibilityLabel={t('v.trust.dispute.evidence')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
    >
      {photos.map((p) => (
        <Image
          key={p.url}
          source={{ uri: p.url }}
          style={{ width: 96, height: 96, borderRadius: theme.radius.md }}
        />
      ))}
    </View>
  );
}

export default whileOrdering(DisputeScreen);
