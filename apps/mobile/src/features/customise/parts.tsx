import type {
  CustomisationLine,
  CustomisationSnapshot,
  CustomisationStatus,
  CustomisationView,
} from '@xatu/shared';
import { formatPaise } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Image, View } from 'react-native';
import { Card, Tag } from '../../components/varor';
import { shortDate } from '../../lib/dates';
import { useSession } from '../../store/session';
import type { Side } from './api';

const TONE: Record<CustomisationStatus, 'sage' | 'coral' | 'brand' | 'warm'> = {
  requested: 'warm',
  question: 'coral',
  offered: 'brand',
  accepted: 'brand',
  ordered: 'sage',
  declined: 'warm',
  cancelled: 'warm',
  expired: 'warm',
};

export function CustomiseStatusTag({ status, side }: { status: CustomisationStatus; side: Side }) {
  const { t } = useTranslation();
  // A new request is what the maker must act on; for the buyer it is only waiting.
  const tone = side === 'maker' && status === 'requested' ? 'coral' : TONE[status];
  return (
    <Tag
      label={t(`customise.${side === 'maker' ? 'makerStatus' : 'status'}.${status}`)}
      tone={tone}
    />
  );
}

/** The maker's own heading, else the app's word for it. */
export const lineLabel = (l: Pick<CustomisationLine, 'kind' | 'label'>, t: TFunction): string =>
  l.label ?? t(`customise.kind.${l.kind}`);

export const daysText = (t: TFunction, min: number, max = min): string =>
  min === max ? t('customise.days', { count: min }) : t('customise.range', { min, max });

export const useTitle = () => {
  const language = useSession((s) => s.language);
  return (p: { title: string; titleTa?: string | null }) =>
    language === 'ta' ? p.titleTa || p.title : p.title;
};

/** Label left, value right; wraps instead of cutting at large text sizes. */
export function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        columnGap: theme.space[3],
      }}
    >
      <Text color={strong ? 'ink' : 'inkMuted'} variant={strong ? 'label' : 'body'}>
        {label}
      </Text>
      <Text variant={strong ? 'heading' : 'label'} style={{ flexShrink: 1 }}>
        {value}
      </Text>
    </View>
  );
}

/** The buyer's photo: from the server, or the picked file on this phone before it is sent. */
export function PhotoPreview({ uri, label }: { uri: string; label: string }) {
  const theme = useTheme();
  return (
    <Image
      source={{ uri }}
      accessibilityLabel={label}
      resizeMode="contain"
      style={{
        width: '100%',
        aspectRatio: 4 / 3,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.surfaceWarm,
      }}
    />
  );
}

/** Everything that was asked for: choices, name, how many, instructions, photo, date. */
export function AskedLines({
  lines,
  quantity,
  note,
  neededBy,
  photoUrl,
  photoLabel,
}: Pick<CustomisationView, 'lines' | 'quantity' | 'note'> &
  Partial<Pick<CustomisationView, 'neededBy' | 'photoUrl'>> & { photoLabel?: string }) {
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[2] }}>
      {lines.map((l, i) => (
        <Line key={`${l.kind}${i}`} label={lineLabel(l, t)} value={l.value} />
      ))}
      <Line label={t('customise.quantity')} value={String(quantity)} />
      {neededBy ? (
        <Text>{t('customise.neededLine', { date: shortDate(neededBy, language) })}</Text>
      ) : null}
      {note ? <Text>“{note}”</Text> : null}
      {photoUrl ? (
        <PhotoPreview uri={photoUrl} label={t(photoLabel ?? 'customise.photoAlt')} />
      ) : null}
    </View>
  );
}

/** On a paid order: what both sides agreed. It never changes. */
export function AgreedCard({
  agreed,
  onOpen,
}: {
  agreed: CustomisationSnapshot;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Card tone="sage" style={{ gap: theme.space[2] }}>
      <Text variant="label">{t('customise.agreed')}</Text>
      <AskedLines lines={agreed.lines} quantity={agreed.quantity} note={agreed.note} />
      <Text variant="caption" color="inkMuted">
        {formatPaise(agreed.pricePaise)} ·{' '}
        {t('customise.offer.ready', { time: daysText(t, agreed.days) })}
      </Text>
      {agreed.makerNote ? <Text>“{agreed.makerNote}”</Text> : null}
      <Button
        size="small"
        variant="secondary"
        label={t('customise.viewRequest')}
        onPress={onOpen}
      />
    </Card>
  );
}

export function Messages({
  messages,
  side,
}: {
  messages: CustomisationView['messages'];
  side: Side;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  if (messages.length === 0) return null;
  return (
    <Card style={{ gap: theme.space[3] }}>
      <Text variant="label">{t('customise.messages')}</Text>
      {messages.map((m) => (
        <View key={m.id} style={{ gap: 2 }}>
          <Text variant="caption" color="inkMuted">
            {m.from === side ? t('customise.you') : t(`customise.${m.from}_label`)}
          </Text>
          <Text>{m.body}</Text>
        </View>
      ))}
    </Card>
  );
}

export const untilText = (iso: string, language: string): string =>
  new Date(iso).toLocaleString(language === 'ta' ? 'ta-IN' : 'en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
