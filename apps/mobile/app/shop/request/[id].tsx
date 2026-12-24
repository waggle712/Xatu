import { CUSTOM_MAX_QUOTES, formatPaise, type ReportCustomRequest } from '@xatu/shared';
import { Button, Chip, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image, View } from 'react-native';
import { ChoiceSheet } from '../../../src/components/ChoiceSheet';
import { BackButton } from '../../../src/components/BackButton';
import { Screen } from '../../../src/components/Screen';
import { ErrorState, LoadingState } from '../../../src/components/States';
import { TextField } from '../../../src/components/TextField';
import { Card, PageTitle, Tag } from '../../../src/components/varor';
import {
  dayFromToday,
  newKey,
  useNearbyRequest,
  useReportRequest,
  useSendQuote,
} from '../../../src/features/customs/api';
import { VoiceNotePlayer } from '../../../src/features/customs/VoiceNotePlayer';
import { shortDate } from '../../../src/lib/dates';
import { errorMessage } from '../../../src/lib/errors';

const READY_IN_DAYS = [1, 3, 5, 7, 14];
const REASONS: ReportCustomRequest['reason'][] = ['spam', 'abusive', 'not_allowed', 'other'];

/** A maker reads a nearby request, listens to the voice note, and sends one quote. */
export default function MakerRequest() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const request = useNearbyRequest(id);
  const send = useSendQuote(id);
  const report = useReportRequest(id);
  const [key] = useState(newKey);
  const [reporting, setReporting] = useState(false);
  const [rupees, setRupees] = useState('');
  const [readyIn, setReadyIn] = useState(3);
  const [note, setNote] = useState('');

  if (request.isPending) {
    return (
      <Screen>
        <BackButton />
        <LoadingState />
      </Screen>
    );
  }
  if (request.isError) {
    return (
      <Screen>
        <BackButton />
        <ErrorState
          message={errorMessage(request.error, t)}
          onRetry={() => void request.refetch()}
        />
      </Screen>
    );
  }
  const r = request.data;
  const price = Math.round(Number(rupees.replace(/[^0-9.]/g, '')) * 100);
  const full = r.quoteCount >= CUSTOM_MAX_QUOTES;

  return (
    <Screen>
      <BackButton />
      <PageTitle
        title={t('custom.maker.one')}
        trailing={<Tag label={t('custom.maker.km', { count: r.distanceKm })} tone="brand" />}
      />
      <Card style={{ gap: theme.space[3] }}>
        {r.voiceNoteUrl ? <VoiceNotePlayer uri={r.voiceNoteUrl} /> : null}
        <Text>{r.text || t('custom.voiceOnly')}</Text>
        {r.photoUrl ? (
          <Image
            source={{ uri: r.photoUrl }}
            accessibilityLabel={t('custom.new.photo')}
            style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: theme.radius.lg }}
          />
        ) : null}
        <Text variant="caption" color="inkMuted">
          {t('custom.budgetLine', {
            min: formatPaise(r.budgetMinPaise),
            max: formatPaise(r.budgetMaxPaise),
            date: shortDate(r.neededBy, i18n.language),
          })}
        </Text>
      </Card>

      {r.myQuote ? (
        <Card style={{ gap: theme.space[2] }}>
          <Text variant="label">{t('custom.maker.yourQuote')}</Text>
          <Text variant="heading">{formatPaise(r.myQuote.pricePaise)}</Text>
          <Text variant="caption" color="inkMuted">
            {t('custom.readyBy', { date: r.myQuote.readyBy })}
          </Text>
          <Tag label={t(`custom.quoteStatus.${r.myQuote.status}`)} tone="warm" />
        </Card>
      ) : full ? (
        <Text color="inkMuted">{t('custom.maker.full')}</Text>
      ) : (
        <Card style={{ gap: theme.space[3] }}>
          <Text variant="label">{t('custom.maker.sendTitle')}</Text>
          <TextField
            label={t('custom.maker.price')}
            prefix={<Text>₹</Text>}
            keyboardType="numeric"
            value={rupees}
            onChangeText={setRupees}
          />
          <Text variant="label">{t('custom.maker.readyIn')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
            {READY_IN_DAYS.map((d) => (
              <Chip
                key={d}
                label={t('custom.new.inDays', { count: d })}
                selected={readyIn === d}
                onPress={() => setReadyIn(d)}
              />
            ))}
          </View>
          <TextField
            label={t('custom.maker.note')}
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={500}
          />
          {send.isError ? <Text color="critical">{errorMessage(send.error, t)}</Text> : null}
          <Button
            label={t('custom.maker.send')}
            disabled={!(price >= 100)}
            loading={send.isPending}
            onPress={() =>
              send.mutate({
                key,
                input: {
                  pricePaise: price,
                  readyBy: dayFromToday(readyIn),
                  ...(note.trim() ? { note: note.trim() } : {}),
                },
              })
            }
          />
        </Card>
      )}
      <Button variant="tonal" label={t('custom.report.cta')} onPress={() => setReporting(true)} />
      {reporting ? (
        <ChoiceSheet
          title={t('custom.report.title')}
          body={t('custom.report.body')}
          choices={REASONS.map((reason) => ({
            label: t(`custom.report.${reason}`),
            onPress: () => report.mutate({ reason }, { onSuccess: () => router.back() }),
          }))}
          closeLabel={t('custom.notNow')}
          onClose={() => setReporting(false)}
        />
      ) : null}
    </Screen>
  );
}
