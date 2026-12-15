import type { Language } from '@xatu/shared';
import { Chip, Text, Toggle, useTheme } from '@xatu/ui';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import {
  Bell,
  FileText,
  Globe,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  UserCog,
} from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { SimplePage } from '../src/components/SimplePage';
import { Card, Divider, IconBubble } from '../src/components/varor';
import { useBuyerLocation } from '../src/features/discovery/useBuyerLocation';
import { useAutoFollow, useWeeklyDigest } from '../src/features/engagement/api';
import { useServerFlag } from '../src/features/flags/api';
import { type PushSetup, registerForPush } from '../src/features/notifications/push';
import { type AppearanceChoice, useAppearance } from '../src/lib/appearance';
import { useSession } from '../src/store/session';

/** Language, appearance, notifications and legal pages. */
export default function SettingsScreen() {
  const autoFollow = useAutoFollow();
  const digestOn = useServerFlag('weekly_digest');
  const location = useBuyerLocation();
  const digest = useWeeklyDigest(location.point);
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const chooseLanguage = useSession((s) => s.chooseLanguage);
  const appearance = useAppearance();
  const [push, setPush] = useState<PushSetup | null>(null);
  useEffect(() => {
    void registerForPush(false).then(setPush);
  }, []);

  return (
    <SimplePage title={t('v.settings.title')} subtitle={t('v.settings.subtitle')}>
      <Section icon={<Globe size={20} color={theme.colors.brand} />} title={t('profile.language')}>
        <View style={{ flexDirection: 'row', gap: theme.space[2] }} accessibilityRole="radiogroup">
          {(['en', 'ta'] as Language[]).map((lang) => (
            <Chip
              key={lang}
              accessibilityRole="radio"
              style={{ flex: 1, justifyContent: 'center' }}
              label={t(`language.${lang}`)}
              selected={lang === language}
              onPress={() => void chooseLanguage(lang)}
            />
          ))}
        </View>
      </Section>

      <Section
        icon={<Moon size={20} color={theme.colors.brand} />}
        title={t('v.settings.appearance')}
      >
        <View style={{ flexDirection: 'row', gap: theme.space[2] }} accessibilityRole="radiogroup">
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
              style={{ flex: 1, justifyContent: 'center' }}
              label={t(`v.settings.${c}`)}
              selected={appearance.choice === c}
              icon={(col) => <Icon size={16} color={col} />}
              onPress={() => appearance.set(c)}
            />
          ))}
        </View>
      </Section>

      <Section
        icon={<Bell size={20} color={theme.colors.brand} />}
        title={t('notifications.title')}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
          <View style={{ flex: 1 }}>
            <Text variant="label">{t('v.settings.orderUpdates')}</Text>
            <Text variant="caption" color="inkMuted">
              {push === 'denied' ? t('notifications.offBody') : t('v.settings.orderUpdatesBody')}
            </Text>
          </View>
          <Toggle
            value={push === 'registered'}
            onChange={() =>
              push === 'denied'
                ? void Linking.openSettings()
                : void registerForPush(true).then(setPush)
            }
            accessibilityLabel={t('v.settings.orderUpdates')}
          />
        </View>
        {autoFollow.available ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
            <View style={{ flex: 1 }}>
              <Text variant="label">{t('prefs.autoFollow')}</Text>
              <Text variant="caption" color="inkMuted">
                {t('prefs.autoFollowBody')}
              </Text>
            </View>
            <Toggle
              value={autoFollow.enabled}
              onChange={autoFollow.toggle}
              accessibilityLabel={t('prefs.autoFollow')}
            />
          </View>
        ) : null}
        {digestOn && digest.available ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}>
            <View style={{ flex: 1 }}>
              <Text variant="label">{t('prefs.digest')}</Text>
              <Text variant="caption" color="inkMuted">
                {digest.needsLocation ? t('prefs.digestNeedsLocation') : t('prefs.digestBody')}
              </Text>
            </View>
            <Toggle
              value={digest.enabled}
              onChange={() =>
                digest.needsLocation ? router.push('/location' as never) : digest.toggle()
              }
              accessibilityLabel={t('prefs.digest')}
            />
          </View>
        ) : null}
      </Section>

      <Card style={{ padding: 0, gap: 0 }}>
        <LinkRow
          icon={<FileText size={18} color={theme.colors.brand} />}
          label={t('v.settings.terms')}
          onPress={() => router.push('/legal/terms' as never)}
        />
        <Divider />
        <LinkRow
          icon={<ShieldCheck size={18} color={theme.colors.brand} />}
          label={t('v.settings.privacy')}
          onPress={() => router.push('/legal/privacy' as never)}
        />
        <Divider />
        <LinkRow
          icon={<UserCog size={18} color={theme.colors.brand} />}
          label={t('v.settings.privacyChoices')}
          onPress={() => router.push('/privacy-choices' as never)}
        />
      </Card>
    </SimplePage>
  );
}

function Section({
  icon,
  title,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  return (
    <Card style={{ gap: theme.space[3] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
        {icon}
        <Text variant="heading">{title}</Text>
      </View>
      {children}
    </Card>
  );
}

function LinkRow({
  icon,
  label,
  onPress,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={onPress}
      style={{
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space[3],
        paddingHorizontal: theme.space[4],
      }}
    >
      <IconBubble size={36}>{icon}</IconBubble>
      <Text variant="label" style={{ flex: 1 }}>
        {label}
      </Text>
    </Pressable>
  );
}
