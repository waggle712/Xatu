import type { OrderStatus } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Check, MapPin, ShoppingBag, Smartphone } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Linking, Platform, Pressable, View } from 'react-native';
import { useSession } from '../../store/session';
import { dayLabel, orderSteps, type Slot, slotsByDay, timeOf, timeRange } from './format';

/** "Tomorrow, 4:00 pm – 5:00 pm" in the person's language. */
export function useSlotText() {
  const { t } = useTranslation();
  const lang = useSession((s) => s.language);
  return (slot: Slot) => {
    const start = new Date(slot.start);
    const day = dayLabel(start, new Date(), lang, {
      today: t('fulfil.today'),
      tomorrow: t('fulfil.tomorrow'),
    });
    return `${day}, ${timeRange(start, new Date(slot.end), lang)}`;
  };
}

/** Checkout: one-hour pickup slots, grouped by day. Each is a 48dp radio. */
export function SlotPicker({
  slots,
  value,
  onChange,
}: {
  slots: Slot[];
  value: string | null;
  onChange: (start: string) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  if (slots.length === 0) {
    return (
      <Text color="inkMuted" accessibilityLiveRegion="polite">
        {t('fulfil.noSlots')}
      </Text>
    );
  }
  return (
    <View style={{ gap: theme.space[3] }}>
      {slotsByDay(slots).map((g) => (
        <View key={g.day} style={{ gap: theme.space[2] }} accessibilityRole="radiogroup">
          <Text variant="label" color="inkMuted">
            {dayLabel(new Date(g.slots[0]!.start), new Date(), lang, {
              today: t('fulfil.today'),
              tomorrow: t('fulfil.tomorrow'),
            })}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
            {g.slots.map((s) => {
              const selected = s.start === value;
              const label = timeOf(new Date(s.start), lang);
              return (
                <Pressable
                  key={s.start}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityLabel={timeRange(new Date(s.start), new Date(s.end), lang)}
                  onPress={() => onChange(s.start)}
                  style={{
                    minHeight: 48,
                    minWidth: 96,
                    paddingHorizontal: theme.space[4],
                    justifyContent: 'center',
                    alignItems: 'center',
                    borderRadius: theme.radius.pill,
                    borderWidth: selected ? 1.5 : 1,
                    borderColor: selected ? theme.colors.brandFill : theme.colors.line,
                    backgroundColor: selected ? theme.colors.blush : theme.colors.surfaceRaised,
                  }}
                >
                  <Text variant="label">{label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

/**
 * The buyer's handover code (the Order design's dark card). Six digits, read out or shown to the
 * maker at pickup or delivery. Each digit is its own box; the whole card is one accessible label.
 */
export function PickupCodeCard({
  code,
  makerName,
  mode,
}: {
  code: string;
  makerName: string;
  mode: 'pickup' | 'local_delivery';
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const delivery = mode === 'local_delivery';
  const title = t(delivery ? 'fulfil.deliveryCodeTitle' : 'fulfil.codeTitle');
  const body = t(delivery ? 'fulfil.deliveryCodeBody' : 'fulfil.codeBody', { name: makerName });
  return (
    <View
      accessible
      accessibilityLabel={`${title}: ${code.split('').join(' ')}. ${body}`}
      style={{
        backgroundColor: theme.colors.plum,
        borderRadius: theme.radius.lg,
        padding: theme.space[4],
        gap: theme.space[3],
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
        <Smartphone size={22} strokeWidth={1.75} color={theme.colors.onPlum} />
        <Text variant="heading" color="onPlum">
          {title}
        </Text>
      </View>
      <View
        style={{
          flexDirection: 'row',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: theme.space[2],
        }}
      >
        {code.split('').map((d, i) => (
          <View
            key={i}
            style={{
              minWidth: 44,
              paddingVertical: theme.space[2],
              paddingHorizontal: theme.space[2],
              borderRadius: theme.radius.md,
              backgroundColor: theme.colors.surfaceRaised,
              alignItems: 'center',
            }}
          >
            <Text variant="display" color="ink">
              {d}
            </Text>
          </View>
        ))}
      </View>
      <Text color="onPlum">{body}</Text>
    </View>
  );
}

/** When and where: the pickup slot, and (once accepted) the exact place with directions. */
export function PickupPlaceCard({
  slot,
  place,
  makerName,
}: {
  slot: Slot | null;
  place: { addressLine: string; landmark: string | null } | null;
  makerName: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const slotText = useSlotText();
  const where = place ? [place.addressLine, place.landmark].filter(Boolean).join(', ') : null;
  const directions = () => {
    if (!where) return;
    const q = encodeURIComponent(`${makerName}, ${where}`);
    void Linking.openURL(
      Platform.OS === 'ios' ? `http://maps.apple.com/?q=${q}` : `geo:0,0?q=${q}`,
    );
  };
  return (
    <View
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: theme.space[3],
        padding: theme.space[4],
        borderRadius: theme.radius.lg,
        borderWidth: 1,
        borderColor: theme.colors.line,
        backgroundColor: theme.colors.surfaceRaised,
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.blush,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ShoppingBag size={22} strokeWidth={1.75} color={theme.colors.ink} />
      </View>
      <View style={{ flex: 1, minWidth: 160, gap: theme.space[1] }}>
        <Text variant="heading">{slot ? slotText(slot) : t('checkout.modes.pickup')}</Text>
        <Text variant="caption" color="inkMuted">
          {where ? `${makerName}, ${where}` : t('fulfil.placeAfterAccept')}
        </Text>
      </View>
      {where ? (
        <Button
          label={t('fulfil.directions')}
          icon={<MapPin size={20} strokeWidth={2} color={theme.colors.onMarigold} />}
          onPress={directions}
        />
      ) : null}
    </View>
  );
}

/** Order progress (the Order design): done steps in sage, the current one in marigold. */
export function OrderTimeline({
  order,
  makerName,
  slotLabel,
}: {
  order: {
    status: OrderStatus;
    fulfilmentMode: 'pickup' | 'local_delivery';
    timeline: { status: OrderStatus; at: string }[];
  };
  /** null on the maker's own screen: "You accepted". */
  makerName: string | null;
  slotLabel: string | null;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const lang = useSession((s) => s.language);
  const steps = orderSteps(order);
  if (steps.length === 0) return null;
  const when = (iso: string) => {
    const d = new Date(iso);
    return `${dayLabel(d, new Date(), lang, { today: t('fulfil.today'), tomorrow: t('fulfil.tomorrow') })}, ${timeOf(d, lang)}`;
  };
  return (
    <View style={{ gap: theme.space[2] }}>
      <Text variant="heading" accessibilityRole="header">
        {t('fulfil.progress')}
      </Text>
      {steps.map((s, i) => {
        const last = i === steps.length - 1;
        const dot =
          s.state === 'done'
            ? theme.colors.sage
            : s.state === 'current'
              ? theme.colors.marigold
              : 'transparent';
        const title =
          s.key === 'accepted' && makerName === null
            ? t('fulfil.youAccepted')
            : s.key === 'completed' && order.fulfilmentMode === 'local_delivery'
              ? t('fulfil.delivered')
              : t(`fulfil.steps.${s.key}`, { name: makerName ?? '' });
        const sub = s.at
          ? when(s.at)
          : s.key === 'ready_for_pickup' && slotLabel
            ? t('fulfil.slotHint', { slot: slotLabel })
            : s.key === 'completed'
              ? t('fulfil.afterCode')
              : '';
        return (
          <View
            key={s.key}
            accessible
            accessibilityLabel={`${title}. ${sub}. ${t(`fulfil.state.${s.state}`)}`}
            style={{ flexDirection: 'row', gap: theme.space[3] }}
          >
            <View style={{ alignItems: 'center', width: 28 }}>
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  backgroundColor: dot,
                  borderWidth: s.state === 'todo' ? 2 : 0,
                  borderColor: theme.colors.line,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {s.state === 'done' ? (
                  <Check size={16} strokeWidth={3} color={theme.colors.surfaceRaised} />
                ) : null}
              </View>
              {!last ? (
                <View
                  style={{
                    flex: 1,
                    width: 2,
                    minHeight: 16,
                    backgroundColor: s.state === 'done' ? theme.colors.sage : theme.colors.line,
                  }}
                />
              ) : null}
            </View>
            <View style={{ flex: 1, paddingBottom: theme.space[3], gap: 2 }}>
              <Text variant="label" color={s.state === 'todo' ? 'inkMuted' : 'ink'}>
                {title}
              </Text>
              {sub ? (
                <Text variant="caption" color="inkMuted">
                  {sub}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** A note card (warm background). */
export function NoteCard({ title, body }: { title: string; body?: string }) {
  const theme = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{
        padding: theme.space[4],
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surfaceWarm,
        gap: theme.space[1],
      }}
    >
      <Text variant="label">{title}</Text>
      {body ? (
        <Text variant="caption" color="inkMuted">
          {body}
        </Text>
      ) : null}
    </View>
  );
}
