import { type Address, addressInputSchema } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { ErrorState, LoadingState } from '../src/components/States';
import { SimplePage } from '../src/components/SimplePage';
import { TextField } from '../src/components/TextField';
import { useAddresses, useSaveAddress } from '../src/features/orders/api';
import { errorMessage } from '../src/lib/errors';
import { whileOrdering } from '../src/features/orders/OrderingGate';

/** Add a delivery address, or change a saved one (`?id=`). */
function AddressScreen() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const saved = useAddresses();
  if (!id) return <AddressForm />;
  const address = saved.data?.find((a) => a.id === id);
  if (address) return <AddressForm address={address} />;
  return (
    <SimplePage title={t('address.editTitle')}>
      {saved.isPending ? (
        <LoadingState />
      ) : (
        <ErrorState message={errorMessage(saved.error, t)} onRetry={() => void saved.refetch()} />
      )}
    </SimplePage>
  );
}

/** Checked with the same schema as the API. */
function AddressForm({ address }: { address?: Address }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const save = useSaveAddress(address?.id);
  const [form, setForm] = useState({
    name: address?.name ?? '',
    phone: address?.phone.replace(/^\+91/, '') ?? '',
    line1: address?.line1 ?? '',
    line2: address?.line2 ?? '',
    landmark: address?.landmark ?? '',
    city: address?.city ?? 'Trichy',
    pincode: address?.pincode ?? '',
  });
  const [shown, setShown] = useState(false);
  const input = {
    name: form.name,
    phone: form.phone,
    line1: form.line1,
    // When changing an address an emptied box is sent too, so the old text goes away.
    ...(address || form.line2.trim() ? { line2: form.line2 } : {}),
    ...(address || form.landmark.trim() ? { landmark: form.landmark } : {}),
    city: form.city,
    pincode: form.pincode,
  };
  const parsed = addressInputSchema.safeParse(input);
  const issue = (field: string) =>
    shown && !parsed.success && parsed.error.issues.some((i) => i.path[0] === field)
      ? t(`address.errors.${field}`)
      : null;
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <SimplePage
      title={t(address ? 'address.editTitle' : 'address.title')}
      subtitle={t('address.subtitle')}
      footer={
        <>
          {save.isError ? (
            <Text variant="label" color="critical" accessibilityLiveRegion="polite">
              {errorMessage(save.error, t)}
            </Text>
          ) : null}
          <Button
            label={t('address.save')}
            loading={save.isPending}
            onPress={() => {
              setShown(true);
              if (parsed.success) save.mutate(input, { onSuccess: () => router.back() });
            }}
          />
        </>
      }
    >
      <View style={{ gap: theme.space[4] }}>
        <TextField
          label={t('address.name')}
          value={form.name}
          onChangeText={set('name')}
          autoComplete="name"
          maxLength={80}
          error={issue('name')}
        />
        <TextField
          label={t('address.phone')}
          value={form.phone}
          onChangeText={set('phone')}
          keyboardType="phone-pad"
          autoComplete="tel"
          maxLength={14}
          error={issue('phone')}
        />
        <TextField
          label={t('address.line1')}
          value={form.line1}
          onChangeText={set('line1')}
          autoComplete="street-address"
          maxLength={200}
          error={issue('line1')}
        />
        <TextField
          label={t('address.line2')}
          value={form.line2}
          onChangeText={set('line2')}
          maxLength={200}
        />
        <TextField
          label={t('address.landmark')}
          value={form.landmark}
          onChangeText={set('landmark')}
          maxLength={100}
        />
        <TextField
          label={t('address.city')}
          value={form.city}
          onChangeText={set('city')}
          maxLength={60}
          error={issue('city')}
        />
        <TextField
          label={t('address.pincode')}
          value={form.pincode}
          onChangeText={set('pincode')}
          keyboardType="number-pad"
          autoComplete="postal-code"
          maxLength={6}
          error={issue('pincode')}
        />
      </View>
    </SimplePage>
  );
}

export default whileOrdering(AddressScreen);
