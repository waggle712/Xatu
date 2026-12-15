import { APP_NAME } from '@xatu/config/brand';
import { type LegalPage, legalText } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { SimplePage } from '../../src/components/SimplePage';
import { Card } from '../../src/components/varor';
import { useLegalInfo } from '../../src/features/privacy/api';
import { useGrievanceOfficer } from '../../src/features/trust/api';
import { useSession } from '../../src/store/session';

const PAGES: LegalPage[] = ['privacy', 'terms', 'account_deletion'];

/** Privacy policy, terms or account deletion: the same text as the web pages (prompt 21). */
export default function LegalScreen() {
  const { page: raw } = useLocalSearchParams<{ page: string }>();
  const page: LegalPage = PAGES.includes(raw as LegalPage) ? (raw as LegalPage) : 'privacy';
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const info = useLegalInfo().data;
  const officer = useGrievanceOfficer().data;
  const text = legalText(page, language, {
    app: APP_NAME,
    entity: info?.entity ?? '',
    address: info?.address ?? '',
    years: info?.retentionYears ?? 8,
  });

  return (
    <SimplePage title={text.title}>
      {text.draftNotice ? (
        <Card tone="warm">
          <Text variant="label">{text.draftNotice}</Text>
        </Card>
      ) : null}
      {text.sections.map((s) => (
        <View key={s.heading} style={{ gap: theme.space[2] }}>
          <Text variant="heading" accessibilityRole="header">
            {s.heading}
          </Text>
          {s.paragraphs.map((p) => (
            <Text key={p.slice(0, 40)} selectable>
              {p}
            </Text>
          ))}
        </View>
      ))}
      <Card tone="sage" style={{ gap: theme.space[1] }}>
        <Text variant="heading">{t('v.privacy.legal.officer')}</Text>
        {officer?.configured ? (
          <>
            <Text variant="label">
              {officer.name}, {officer.designation}
            </Text>
            <Text selectable>{officer.email}</Text>
            <Text selectable>{officer.phone}</Text>
            <Text selectable>{officer.address}</Text>
          </>
        ) : (
          <Text color="inkMuted">{t('v.privacy.legal.officerPending')}</Text>
        )}
      </Card>
    </SimplePage>
  );
}
