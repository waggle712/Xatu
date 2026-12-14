import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert, Pressable, Share, View } from 'react-native';
import { BackButton } from '../../src/components/BackButton';
import { Screen } from '../../src/components/Screen';
import { TextField } from '../../src/components/TextField';
import { PageTitle } from '../../src/components/varor';
import { SlotPicker } from '../../src/features/fulfilment/parts';
import { newKey } from '../../src/features/customs/api';
import { useCreateGroup, useGroupSlots } from '../../src/features/groups/api';
import { errorMessage } from '../../src/lib/errors';

const HOUR = 3_600_000;
/** Close-time choices: in 1 h, 3 h, or tomorrow at 10:00 IST. Rounded to the next 5 minutes. */
function closeChoices(now = Date.now()): { key: string; at: string }[] {
  const round = (ms: number) => new Date(Math.ceil(ms / 300_000) * 300_000).toISOString();
  const istNow = new Date(now + 5.5 * HOUR);
  const tomorrow10 =
    Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate() + 1, 10, 0) -
    5.5 * HOUR;
  return [
    { key: 'in1h', at: round(now + HOUR) },
    { key: 'in3h', at: round(now + 3 * HOUR) },
    { key: 'tomorrow10', at: new Date(tomorrow10).toISOString() },
  ];
}

/** Order Together (prompt 29): start a group at this maker and share the link. */
export default function NewGroupScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { handle, name } = useLocalSearchParams<{ handle: string; name?: string }>();
  const choices = useMemo(() => closeChoices(), []);
  const [closeKey, setCloseKey] = useState('in3h');
  const closesAt = choices.find((c) => c.key === closeKey)!.at;
  const [slot, setSlot] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [key] = useState(newKey);
  const slots = useGroupSlots(handle, closesAt);
  const create = useCreateGroup();

  const submit = () =>
    create.mutate(
      {
        input: {
          shopHandle: handle,
          closesAt,
          pickupSlotStart: slot!,
          ...(title.trim().length >= 2 ? { title: title.trim() } : {}),
        },
        key,
      },
      {
        onSuccess: (g) => {
          router.replace(`/together/${g.token}` as never);
          void Share.share({
            message: t('group.shareMessage', {
              shop: g.shop.businessName,
              time: new Date(g.closesAt).toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
                weekday: 'short',
                hour: 'numeric',
                minute: '2-digit',
              }),
              url: g.shareUrl,
            }),
          });
        },
        onError: (err) => Alert.alert(t('group.startFailed'), errorMessage(err, t)),
      },
    );

  return (
    <Screen>
      <BackButton />
      <PageTitle title={t('group.startTitle')} subtitle={name ?? undefined} />
      <Text color="inkMuted">{t('group.startBody')}</Text>
      <TextField
        label={t('group.nameLabel')}
        value={title}
        onChangeText={setTitle}
        maxLength={60}
        placeholder={t('group.namePlaceholder')}
      />
      <Text variant="label">{t('group.closeLabel')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}>
        {choices.map((c) => {
          const selected = c.key === closeKey;
          return (
            <Pressable
              key={c.key}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => {
                setCloseKey(c.key);
                setSlot(null);
              }}
              style={{
                minHeight: 48,
                paddingHorizontal: theme.space[4],
                justifyContent: 'center',
                borderRadius: theme.radius.pill,
                borderWidth: selected ? 1.5 : 1,
                borderColor: selected ? theme.colors.brandFill : theme.colors.line,
                backgroundColor: selected ? theme.colors.blush : theme.colors.surfaceRaised,
              }}
            >
              <Text variant="label">{t(`group.close.${c.key}`)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text variant="label">{t('group.pickupLabel')}</Text>
      {slots.isPending ? (
        <Text color="inkMuted">{t('states.loading')}</Text>
      ) : slots.isError ? (
        <Text color="inkMuted">{errorMessage(slots.error, t)}</Text>
      ) : (
        <SlotPicker slots={slots.data} value={slot} onChange={setSlot} />
      )}
      <Button label={t('group.start')} disabled={!slot || create.isPending} onPress={submit} />
    </Screen>
  );
}
