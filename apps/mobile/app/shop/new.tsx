import { handleSchema } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SimplePage } from '../../src/components/SimplePage';
import { LoadingState, OfflineBanner } from '../../src/components/States';
import { TextField } from '../../src/components/TextField';
import { checkHandle, suggestHandle, useCreateShop, useMyShop } from '../../src/features/shop/api';
import { CategoryChips } from '../../src/features/shop/CategoryChips';
import { errorMessage } from '../../src/lib/errors';

type HandleState = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

/** Also where "Sell what you make" leads after sign-in: a maker who has a shop goes to it. */
export default function NewShop() {
  const { t } = useTranslation();
  const shop = useMyShop();
  // Decided once: the shop made on this page opens itself.
  const [creating, setCreating] = useState(false);
  if (shop.data && !creating) return <Redirect href="/shop" />;
  if (shop.isPending) {
    return (
      <SimplePage title={t('shop.new.title')}>
        <LoadingState lines={3} />
      </SimplePage>
    );
  }
  return <NewShopForm onCreate={() => setCreating(true)} />;
}

function NewShopForm({ onCreate }: { onCreate: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const create = useCreateShop();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [handleEdited, setHandleEdited] = useState(false);
  const [handleState, setHandleState] = useState<HandleState>('idle');
  const [categoryId, setCategoryId] = useState<string | null>(null);

  useEffect(() => {
    if (!handleEdited) setHandle(suggestHandle(name));
  }, [name, handleEdited]);

  // Debounced availability check.
  useEffect(() => {
    if (!handle) return setHandleState('idle');
    if (!handleSchema.safeParse(handle).success) return setHandleState('invalid');
    setHandleState('checking');
    const timer = setTimeout(() => {
      checkHandle(handle)
        .then((ok) => setHandleState(ok ? 'available' : 'taken'))
        .catch(() => setHandleState('idle'));
    }, 400);
    return () => clearTimeout(timer);
  }, [handle]);

  const canSubmit = name.trim().length >= 2 && handleState === 'available' && categoryId !== null;
  const handleMessage =
    handleState === 'available'
      ? t('shop.new.handleAvailable')
      : handleState === 'taken'
        ? t('shop.new.handleTaken')
        : t('shop.new.handleHint');

  return (
    <SimplePage
      title={t('shop.new.title')}
      subtitle={t('shop.openBody')}
      footer={
        <>
          {create.isError ? (
            <Text variant="label" color="critical" accessibilityLiveRegion="polite">
              {errorMessage(create.error, t)}
            </Text>
          ) : null}
          <Button
            label={t('shop.new.create')}
            disabled={!canSubmit}
            loading={create.isPending}
            onPress={() => {
              if (!categoryId) return;
              onCreate();
              create.mutate(
                { businessName: name.trim(), handle, categoryId },
                { onSuccess: () => router.replace('/shop') },
              );
            }}
          />
        </>
      }
    >
      <OfflineBanner />
      <Text variant="label" color="inkMuted">
        {t('shop.new.need')}
      </Text>
      <TextField
        label={t('shop.new.name')}
        defaultValue=""
        onChangeText={setName}
        placeholder={t('shop.new.namePlaceholder')}
        maxLength={60}
        autoFocus
      />
      <View style={{ gap: theme.space[1] }}>
        <TextField
          label={t('shop.new.handle')}
          value={handle}
          onChangeText={(v) => {
            setHandleEdited(true);
            setHandle(v.toLowerCase().replace(/[^a-z0-9_]/g, ''));
          }}
          autoCapitalize="none"
          autoCorrect={false}
          maxLength={30}
          prefix={
            <Text variant="heading" color="inkMuted">
              @
            </Text>
          }
          error={handleState === 'taken' || handleState === 'invalid' ? handleMessage : null}
        />
        {handleState !== 'taken' && handleState !== 'invalid' ? (
          <Text
            variant="caption"
            color={handleState === 'available' ? 'sage' : 'inkMuted'}
            accessibilityLiveRegion="polite"
          >
            {handleMessage}
          </Text>
        ) : null}
      </View>

      <CategoryChips label={t('shop.new.category')} value={categoryId} onChange={setCategoryId} />
    </SimplePage>
  );
}
