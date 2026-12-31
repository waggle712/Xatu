import { Chip, useTheme } from '@xatu/ui';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { Moon, Smartphone, Sun } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { MenuGroup, MenuRow, MenuToggle } from '../src/components/Menu';
import { SimplePage } from '../src/components/SimplePage';
import { Block, SectionTitle } from '../src/components/varor';
import { useBuyerLocation } from '../src/features/discovery/useBuyerLocation';
import { useAutoFollow, useWeeklyDigest } from '../src/features/engagement/api';
import { useServerFlag } from '../src/features/flags/api';
import { LanguageChoice } from '../src/features/onboarding/LanguageChoice';
import { useCheckoutEnabled } from '../src/features/orders/api';
import { type PushSetup, registerForPush } from '../src/features/notifications/push';
import { type AppearanceChoice, useAppearance } from '../src/lib/appearance';
import { useSession } from '../src/store/session';

/** Language, appearance, notifications and legal pages. */
export default function SettingsScreen() {
  const ordering = useCheckoutEnabled();
  const autoFollow = useAutoFollow();
  const digestOn = useServerFlag('weekly_digest');
  const location = useBuyerLocation();
  const digest = useWeeklyDigest(location.point);
  const { t } = useTranslation();
  const theme = useTheme();
  const appearance = useAppearance();
  const signedIn = useSession((s) => s.status === 'signedIn');
  const [push, setPush] = useState<PushSetup | null>(null);
  useEffect(() => {
    if (signedIn) void registerForPush(false).then(setPush);
  }, [signedIn]);

  return (
    <SimplePage title={t('v.settings.title')} flush>
      <Block tone="plain" style={{ paddingVertical: theme.space[2] }}>
        <SectionTitle title={t('profile.language')} />
        <LanguageChoice />
      </Block>

      <Block tone="plain" style={{ paddingVertical: theme.space[2] }}>
        <SectionTitle title={t('v.settings.appearance')} />
        <View
          style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[2] }}
          accessibilityRole="radiogroup"
        >
          {(
            [
              ['system', Smartphone],
              ['light', Sun],
              ['dark', Moon],
            ] as [AppearanceChoice, typeof Sun][]
          ).map(([c, Icon]) => (
            <Chip
              key={c}
              accessibilityRole="radio"
              label={t(`v.settings.${c}`)}
              selected={appearance.choice === c}
              icon={(col) => <Icon size={16} color={col} />}
              onPress={() => appearance.set(c)}
            />
          ))}
        </View>
      </Block>

      {/* Alerts and privacy choices belong to an account. */}
      {signedIn ? (
        <MenuGroup title={t('notifications.title')}>
          <MenuToggle
            label={t(ordering ? 'v.settings.orderUpdates' : 'v.settings.messageUpdates')}
            body={
              push === 'denied'
                ? t('notifications.offBody')
                : t(ordering ? 'v.settings.orderUpdatesBody' : 'v.settings.messageUpdatesBody')
            }
            value={push === 'registered'}
            onChange={() =>
              push === 'denied'
                ? void Linking.openSettings()
                : void registerForPush(true).then(setPush)
            }
          />
          {ordering && autoFollow.available ? (
            <MenuToggle
              label={t('prefs.autoFollow')}
              body={t('prefs.autoFollowBody')}
              value={autoFollow.enabled}
              onChange={autoFollow.toggle}
            />
          ) : null}
          {digestOn && digest.available ? (
            <MenuToggle
              label={t('prefs.digest')}
              body={digest.needsLocation ? t('prefs.digestNeedsLocation') : t('prefs.digestBody')}
              value={digest.enabled}
              onChange={() =>
                digest.needsLocation ? router.push('/location' as never) : digest.toggle()
              }
            />
          ) : null}
        </MenuGroup>
      ) : null}

      <MenuGroup title={t('v.settings.legal')}>
        {signedIn ? (
          <MenuRow
            label={t('v.settings.privacyChoices')}
            onPress={() => router.push('/privacy-choices' as never)}
          />
        ) : null}
        <MenuRow
          label={t('v.settings.terms')}
          onPress={() => router.push('/legal/terms' as never)}
        />
        <MenuRow
          label={t('v.settings.privacy')}
          onPress={() => router.push('/legal/privacy' as never)}
        />
      </MenuGroup>
    </SimplePage>
  );
}
