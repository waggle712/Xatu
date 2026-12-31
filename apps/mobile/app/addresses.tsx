import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Address } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { EmptyState, ErrorState } from '../src/components/States';
import { Block, Skeleton, Tag } from '../src/components/varor';
import { orderKeys, useAddresses } from '../src/features/orders/api';
import { apiRequest } from '../src/lib/api';
import { errorMessage } from '../src/lib/errors';
import { whileOrdering } from '../src/features/orders/OrderingGate';

/** Saved delivery addresses: add, change and remove. */
function AddressesScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const qc = useQueryClient();
  const addresses = useAddresses();
  const remove = useMutation({
    mutationFn: (id: string) => apiRequest(`/me/addresses/${id}`, { method: 'DELETE' }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: orderKeys.addresses }),
  });
  const list = addresses.data ?? [];

  return (
    <SimplePage
      title={t('v.addresses.title')}
      flush
      footer={
        <Button
          label={t('checkout.addAddress')}
          icon={<Plus size={20} color={theme.colors.onMarigold} />}
          onPress={() => router.push('/address-new')}
        />
      }
    >
      {addresses.isPending ? (
        <Block>
          <Skeleton height={88} />
          <Skeleton height={88} />
        </Block>
      ) : addresses.isError ? (
        <ErrorState
          message={errorMessage(addresses.error, t)}
          onRetry={() => void addresses.refetch()}
        />
      ) : list.length === 0 ? (
        <EmptyState art="pin" title={t('v.addresses.none')} body={t('v.addresses.noneBody')} />
      ) : (
        list.map((a: Address) => (
          <Block key={a.id} style={{ gap: theme.space[2] }}>
            <View
              style={{
                flexDirection: 'row',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: theme.space[2],
              }}
            >
              <Text variant="heading">{a.name}</Text>
              {a.isDefault ? <Tag label={t('v.addresses.default')} /> : null}
            </View>
            <Text color="inkMuted">
              {[a.line1, a.line2, a.landmark, `${a.city} ${a.pincode}`].filter(Boolean).join(', ')}
            </Text>
            <Text color="inkMuted">{a.phone}</Text>
            <View style={{ flexDirection: 'row', gap: theme.space[2], paddingTop: theme.space[1] }}>
              <Button
                size="small"
                variant="secondary"
                label={t('v.addresses.change')}
                accessibilityLabel={t('v.addresses.edit', { name: a.name })}
                onPress={() => router.push(`/address-new?id=${a.id}`)}
              />
              <Button
                size="small"
                variant="tonal"
                label={t('v.addresses.remove')}
                onPress={() =>
                  Alert.alert(t('v.addresses.removeTitle'), undefined, [
                    { text: t('v.cancel'), style: 'cancel' },
                    {
                      text: t('v.addresses.remove'),
                      style: 'destructive',
                      onPress: () =>
                        remove.mutate(a.id, {
                          onError: (err) => Alert.alert(errorMessage(err, t)),
                        }),
                    },
                  ])
                }
              />
            </View>
          </Block>
        ))
      )}
      <Text variant="caption" color="inkMuted" style={{ padding: theme.space[4] }}>
        {t('v.addresses.note')}
      </Text>
    </SimplePage>
  );
}

export default whileOrdering(AddressesScreen);
