import { useCheckoutEnabled } from '../orders/api';
import type { ConsentPurpose } from '@xatu/shared';
import { Text, Toggle, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { Divider } from '../../components/varor';

/** One optional consent (offers, WhatsApp, location) with its switch. */
export function OptionalRow({
  purpose,
  value,
  onChange,
  divider,
}: {
  purpose: ConsentPurpose;
  value: boolean;
  onChange: (v: boolean) => void;
  divider?: boolean;
}) {
  const ordering = useCheckoutEnabled();
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <>
      {divider ? <Divider /> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
        <View style={{ flex: 1 }}>
          <Text variant="label">{t(`v.privacy.consent.${purpose}`)}</Text>
          <Text variant="caption" color="inkMuted">
            {t(
              !ordering && purpose !== 'location'
                ? `v.privacy.consent.${purpose}BodySoon`
                : `v.privacy.consent.${purpose}Body`,
            )}
          </Text>
        </View>
        <Toggle
          value={value}
          onChange={onChange}
          accessibilityLabel={t(`v.privacy.consent.${purpose}`)}
        />
      </View>
    </>
  );
}
