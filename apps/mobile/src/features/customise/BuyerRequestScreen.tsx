import { type CustomisationView, formatPaise } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Alert, RefreshControl } from 'react-native';
import { SimplePage } from '../../components/SimplePage';
import { ErrorState, LoadingState } from '../../components/States';
import { Card, PageTitle } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { uuidv4 } from '../../lib/uuid';
import { useSession } from '../../store/session';
import { useCart, useCheckoutEnabled } from '../orders/api';
import { useAcceptOffer, useCancelCustomisation, useCustomisation, useReply } from './api';
import { WriteBox } from './MakerRequestScreen';
import {
  AskedLines,
  CustomiseStatusTag,
  daysText,
  Line,
  Messages,
  untilText,
  useTitle,
} from './parts';

/** The buyer follows one request: answer, accept and pay, ask for a change, or cancel. */
export function BuyerRequestScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const request = useCustomisation('buyer', id);
  const pull = useRefreshByUser(request.refetch);
  return (
    <SimplePage title={t('customise.requestTitle')} refreshControl={<RefreshControl {...pull} />}>
      {request.isPending ? (
        <LoadingState />
      ) : request.isError && !request.data ? (
        <ErrorState
          message={errorMessage(request.error, t)}
          onRetry={() => void request.refetch()}
        />
      ) : (
        <Request r={request.data} />
      )}
    </SimplePage>
  );
}

function Request({ r }: { r: CustomisationView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const titleOf = useTitle();
  const language = useSession((s) => s.language);
  const reply = useReply(r.id);
  const cancel = useCancelCustomisation(r.id);
  const canAnswer = r.status === 'question' || r.status === 'offered';
  const canCancel = ['requested', 'question', 'offered', 'accepted'].includes(r.status);
  return (
    <>
      <PageTitle
        title={titleOf(r.product)}
        subtitle={t('customise.by', { shop: r.shop.businessName })}
        trailing={<CustomiseStatusTag status={r.status} side="buyer" />}
      />
      <Text accessibilityLiveRegion="polite">{t(`customise.about_buyer.${r.status}`)}</Text>
      {r.expiresAt ? (
        <Text variant="caption" color="inkMuted">
          {t('customise.until', { time: untilText(r.expiresAt, language) })}
        </Text>
      ) : null}
      {r.orderId ? (
        <Button
          label={t('customise.viewOrder')}
          onPress={() => router.push(`/order/${r.orderId}` as never)}
        />
      ) : null}
      {r.declineReason ? (
        <Card style={{ gap: theme.space[1] }}>
          <Text variant="label">{t('customise.reason')}</Text>
          <Text>{r.declineReason}</Text>
        </Card>
      ) : null}

      {r.offer ? <OfferCard r={r} offer={r.offer} /> : null}
      <Messages messages={r.messages} side="buyer" />
      {canAnswer ? (
        <WriteBox
          key={r.status}
          startOpen={r.status === 'question'}
          open={t('customise.reply.change')}
          label={t(r.status === 'question' ? 'customise.reply.question' : 'customise.reply.change')}
          send={t(r.status === 'question' ? 'customise.reply.send' : 'customise.reply.sendChange')}
          pending={reply.isPending}
          error={reply.isError ? errorMessage(reply.error, t) : null}
          onSend={(body, done) => reply.mutate({ body: { body } }, { onSuccess: done })}
        />
      ) : null}

      <Card style={{ gap: theme.space[2] }}>
        <Text variant="label">{t('customise.details')}</Text>
        <AskedLines {...r} photoLabel="customise.photo" />
        <Line label={t('customise.estimate')} value={formatPaise(r.estimatePaise)} />
        <Text variant="caption" color="inkMuted">
          {t('customise.about', { time: daysText(t, r.minDays, r.maxDays) })}
        </Text>
      </Card>

      {canCancel ? (
        <>
          {cancel.isError ? <Text color="critical">{errorMessage(cancel.error, t)}</Text> : null}
          <Button
            variant="secondary"
            label={t('customise.cancel')}
            loading={cancel.isPending}
            onPress={() =>
              Alert.alert(t('customise.cancelTitle'), t('customise.cancelBody'), [
                { text: t('customise.keep'), style: 'cancel' },
                {
                  text: t('customise.cancel'),
                  style: 'destructive',
                  onPress: () => cancel.mutate({}),
                },
              ])
            }
          />
        </>
      ) : null}
    </>
  );
}

function OfferCard({
  r,
  offer,
}: {
  r: CustomisationView;
  offer: NonNullable<CustomisationView['offer']>;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const accept = useAcceptOffer(r.id);
  const cart = useCart();
  const price = formatPaise(offer.pricePaise);
  const ordering = useCheckoutEnabled();
  const open = r.status === 'offered' || r.status === 'accepted';

  const pay = () =>
    accept.mutate(
      // A new key each time: a second tap later must put the item back in the bag.
      { offer: { pricePaise: offer.pricePaise, days: offer.days }, key: uuidv4() },
      {
        onSuccess: ({ orderId }) =>
          router.push((orderId ? `/order/${orderId}` : '/checkout') as never),
        onError: (err) => Alert.alert(t('customise.offer.failed'), errorMessage(err, t)),
      },
    );
  const confirm = () =>
    Alert.alert(
      t('customise.offer.confirmTitle', { price }),
      [
        t('customise.offer.confirmBody'),
        ...(r.status === 'offered' && (cart.data?.lines.length ?? 0) > 0
          ? [t('customise.offer.confirmBag')]
          : []),
      ].join('\n\n'),
      [
        { text: t('customise.offer.notNow'), style: 'cancel' },
        { text: t('customise.offer.confirm'), onPress: pay },
      ],
    );

  return (
    <Card tone="sage" style={{ gap: theme.space[2] }}>
      <Line label={t('customise.offer.title')} value={price} strong />
      <Text variant="caption" color="inkMuted">
        {offer.pricePaise === r.estimatePaise
          ? t('customise.offer.same')
          : t('customise.offer.was', { price: formatPaise(r.estimatePaise) })}
      </Text>
      <Text>{t('customise.offer.ready', { time: daysText(t, offer.days) })}</Text>
      {offer.note ? <Text>“{offer.note}”</Text> : null}
      {open && !ordering ? <Text>{t('states.orderingOffBody')}</Text> : null}
      {open && ordering ? (
        <>
          <Text variant="caption" color="inkMuted">
            {t('customise.offer.confirmBody')}
          </Text>
          <Button
            label={t(r.status === 'accepted' ? 'customise.offer.pay' : 'customise.offer.accept', {
              price,
            })}
            loading={accept.isPending}
            onPress={confirm}
          />
        </>
      ) : null}
    </Card>
  );
}
