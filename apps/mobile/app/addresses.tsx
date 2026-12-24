import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Address } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Building2, Home, MapPin, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Alert, View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { EmptyState, ErrorState } from '../src/components/States';
import { Card, IconBubble, IconButton, Rise, Skeleton, Tag } from '../src/components/varor';
import { orderKeys, useAddresses } from '../src/features/orders/api';
import { apiRequest } from '../src/lib/api';
import { errorMessage } from '../src/lib/errors';

/** Saved delivery addresses: add, change and remove. */
export default function AddressesScreen() {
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
      subtitle={t('v.addresses.subtitle')}
      footer={
        <Button
          label={t('checkout.addAddress')}
          icon={<Plus size={20} color={theme.colors.onMarigold} />}
          onPress={() => router.push('/address-new')}
        />
      }
    >
      {addresses.isPending ? (
        <Skeleton height={100} radius={20} />
      ) : addresses.isError ? (
        <ErrorState
          message={errorMessage(addresses.error, t)}
          onRetry={() => void addresses.refetch()}
        />
      ) : list.length === 0 ? (
        <EmptyState title={t('v.addresses.none')} body={t('v.addresses.noneBody')} />
      ) : (
        list.map((a: Address, i) => {
          const Icon = i === 0 ? Home : Building2;
          return (
            <Rise key={a.id} index={i}>
              <Card style={{ flexDirection: 'row', gap: theme.space[3] }}>
                <IconBubble>
                  <Icon size={22} color={theme.colors.brand} />
                </IconBubble>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
                    <Text variant="heading">{a.name}</Text>
                    {a.isDefault ? <Tag label={t('v.addresses.default')} /> : null}
                  </View>
                  <Text color="inkMuted">
                    {[a.line1, a.line2, a.landmark, `${a.city} – ${a.pincode}`]
                      .filter(Boolean)
                      .join(', ')}
                  </Text>
                  <Text variant="caption" color="inkMuted">
                    {a.phone}
                  </Text>
                </View>
                <IconButton
                  label={t('v.addresses.edit', { name: a.name })}
                  icon={<Pencil size={20} color={theme.colors.brand} />}
                  onPress={() => router.push(`/address-new?id=${a.id}`)}
                />
                <IconButton
                  label={t('v.addresses.remove')}
                  icon={<Trash2 size={20} color={theme.colors.critical} />}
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
              </Card>
            </Rise>
          );
        })
      )}
      <View style={{ flexDirection: 'row', gap: theme.space[2], alignItems: 'center' }}>
        <MapPin size={16} color={theme.colors.inkMuted} />
        <Text variant="caption" color="inkMuted" style={{ flex: 1 }}>
          {t('v.addresses.note')}
        </Text>
      </View>
    </SimplePage>
  );
}
