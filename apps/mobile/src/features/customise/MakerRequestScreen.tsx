import { CUSTOMISE_MAX_DAYS, type CustomisationView, formatPaise } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshControl, View } from 'react-native';
import { BackButton } from '../../components/BackButton';
import { Screen } from '../../components/Screen';
import { ErrorState, LoadingState } from '../../components/States';
import { TextField } from '../../components/TextField';
import { Card, PageTitle } from '../../components/varor';
import { errorMessage } from '../../lib/errors';
import { useRefreshByUser } from '../../lib/useRefreshByUser';
import { uuidv4 } from '../../lib/uuid';
import { useSession } from '../../store/session';
import { Stepper } from '../catalog/parts';
import { paiseToRupeesInput, rupeesToPaise } from '../catalog/price';
import { useAsk, useCustomisation, useDecline, useOffer } from './api';
import {
  AskedLines,
  CustomiseStatusTag,
  daysText,
  Line,
  Messages,
  untilText,
  useTitle,
} from './parts';

/** The maker reads one request, then approves it, changes the price or days, asks, or says no. */
export function MakerRequestScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const request = useCustomisation('maker', id);
  const pull = useRefreshByUser(request.refetch);
  return (
    <Screen edges={['top', 'bottom']} refreshControl={<RefreshControl {...pull} />}>
      <BackButton />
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
    </Screen>
  );
}

function Request({ r }: { r: CustomisationView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const titleOf = useTitle();
  const language = useSession((s) => s.language);
  const canOffer = ['requested', 'question', 'offered'].includes(r.status);
  return (
    <>
      <PageTitle
        title={titleOf(r.product)}
        subtitle={t('customise.maker.from', { name: r.buyerName ?? t('customise.maker.someone') })}
        trailing={<CustomiseStatusTag status={r.status} side="maker" />}
      />
      <Text accessibilityLiveRegion="polite">{t(`customise.about_maker.${r.status}`)}</Text>
      {r.expiresAt ? (
        <Text variant="caption" color="inkMuted">
          {t('customise.until', { time: untilText(r.expiresAt, language) })}
        </Text>
      ) : null}
      {r.orderId ? (
        <Button
          label={t('customise.maker.openOrder')}
          onPress={() => router.push(`/shop/order/${r.orderId}` as never)}
        />
      ) : null}

      <Card style={{ gap: theme.space[2] }}>
        <Text variant="label">{t('customise.details')}</Text>
        <AskedLines {...r} />
        <Line label={t('customise.estimate')} value={formatPaise(r.estimatePaise)} />
      </Card>
      <Messages messages={r.messages} side="maker" />
      {r.offer && !canOffer ? (
        <Card tone="sage" style={{ gap: theme.space[2] }}>
          <Line label={t('customise.agreed')} value={formatPaise(r.offer.pricePaise)} strong />
          <Text>{t('customise.offer.ready', { time: daysText(t, r.offer.days) })}</Text>
          {r.offer.note ? <Text>“{r.offer.note}”</Text> : null}
        </Card>
      ) : null}
      {r.declineReason ? (
        <Card style={{ gap: theme.space[1] }}>
          <Text variant="label">{t('customise.reason')}</Text>
          <Text>{r.declineReason}</Text>
        </Card>
      ) : null}

      {/* The key reloads the form when the buyer's answer cleared the old offer. */}
      {canOffer ? <OfferForm key={r.offer ? 'offer' : 'new'} r={r} /> : null}
      {r.status === 'requested' || r.status === 'question' ? <AskForm id={r.id} /> : null}
      {canOffer || r.status === 'accepted' ? <DeclineForm id={r.id} /> : null}
    </>
  );
}

function OfferForm({ r }: { r: CustomisationView }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const offer = useOffer(r.id);
  const [rupees, setRupees] = useState(paiseToRupeesInput(r.offer?.pricePaise ?? r.estimatePaise));
  const [days, setDays] = useState(r.offer?.days ?? r.maxDays);
  const [note, setNote] = useState(r.offer?.note ?? '');
  const price = rupeesToPaise(rupees);
  // Nothing to send while the offer on the table is the one in the form.
  const same =
    r.offer?.pricePaise === price && r.offer?.days === days && (r.offer.note ?? '') === note.trim();
  const label =
    price === null
      ? t('customise.maker.priceBad')
      : price !== r.estimatePaise
        ? t('customise.maker.offer', { price: formatPaise(price) })
        : days > r.maxDays
          ? t('customise.maker.offerDays', { time: daysText(t, days) })
          : t('customise.maker.approve', { price: formatPaise(price) });
  return (
    <Card style={{ gap: theme.space[3] }}>
      <TextField
        label={t('customise.maker.price')}
        prefix={<Text color="inkMuted">₹</Text>}
        keyboardType="decimal-pad"
        maxLength={10}
        value={rupees}
        onChangeText={setRupees}
        error={price === null ? t('customise.maker.priceBad') : null}
      />
      <Stepper
        label={t('customise.maker.days')}
        value={days}
        min={1}
        max={CUSTOMISE_MAX_DAYS}
        onChange={setDays}
      />
      <TextField
        label={t('customise.maker.note')}
        value={note}
        onChangeText={setNote}
        multiline
        maxLength={500}
      />
      {offer.isError ? (
        <Text color="critical" accessibilityLiveRegion="polite">
          {errorMessage(offer.error, t)}
        </Text>
      ) : null}
      <Button
        label={label}
        disabled={price === null || same}
        loading={offer.isPending}
        onPress={() =>
          offer.mutate({
            key: uuidv4(),
            body: {
              pricePaise: price!,
              days,
              ...(note.trim() ? { note: note.trim() } : {}),
            },
          })
        }
      />
    </Card>
  );
}

function AskForm({ id }: { id: string }) {
  const { t } = useTranslation();
  const ask = useAsk(id);
  return (
    <WriteBox
      open={t('customise.maker.ask')}
      label={t('customise.maker.ask')}
      send={t('customise.maker.askSend')}
      pending={ask.isPending}
      error={ask.isError ? errorMessage(ask.error, t) : null}
      onSend={(body, done) => ask.mutate({ body: { body } }, { onSuccess: done })}
    />
  );
}

function DeclineForm({ id }: { id: string }) {
  const { t } = useTranslation();
  const decline = useDecline(id);
  return (
    <WriteBox
      open={t('customise.maker.decline')}
      label={t('customise.maker.declineReason')}
      send={t('customise.maker.declineSend')}
      maxLength={300}
      pending={decline.isPending}
      error={decline.isError ? errorMessage(decline.error, t) : null}
      onSend={(reason, done) => decline.mutate({ body: { reason } }, { onSuccess: done })}
    />
  );
}

/** A button that opens a text box with its own send button (so nothing is sent by one tap). */
export function WriteBox({
  open,
  label,
  send,
  maxLength = 1000,
  startOpen = false,
  pending,
  error,
  onSend,
}: {
  open: string;
  label: string;
  send: string;
  maxLength?: number;
  startOpen?: boolean;
  pending: boolean;
  error: string | null;
  onSend: (text: string, done: () => void) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [shown, setShown] = useState(startOpen);
  const [text, setText] = useState('');
  if (!shown) return <Button variant="secondary" label={open} onPress={() => setShown(true)} />;
  return (
    <Card style={{ gap: theme.space[3] }}>
      <TextField
        label={label}
        value={text}
        onChangeText={setText}
        multiline
        maxLength={maxLength}
        autoFocus={!startOpen}
      />
      {error ? (
        <Text color="critical" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <Button
        label={send}
        disabled={text.trim().length === 0}
        loading={pending}
        onPress={() =>
          onSend(text.trim(), () => {
            setText('');
            setShown(false);
          })
        }
      />
      {startOpen ? null : (
        <View>
          <Button
            variant="tonal"
            size="small"
            label={t('customise.offer.notNow')}
            onPress={() => setShown(false)}
          />
        </View>
      )}
    </Card>
  );
}
