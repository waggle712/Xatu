import type { Language } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Check, Languages } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from '../../src/components/BottomBar';
import { LightStatusBar } from '../../src/components/LightStatusBar';
import { VarorLogo } from '../../src/components/varor';
import { XImage } from '../../src/components/XImage';
import { askSignIn } from '../../src/features/auth/afterSignIn';
import { useProductTitle } from '../../src/features/catalog/useProductTitle';
import { useHome } from '../../src/features/discovery/api';
import { Intro } from '../../src/features/onboarding/Intro';
import { LanguageStep } from '../../src/features/onboarding/LanguageStep';
import { track, useFeatureFlag } from '../../src/lib/analytics';
import { readSecure, writeSecure } from '../../src/lib/secure';
import { useCheckoutEnabled } from '../../src/features/orders/api';
import { useSession } from '../../src/store/session';

/**
 * Signed out. On a new phone: the language, then the four introduction pages, once. After that,
 * always the sign-in page.
 */
export default function Welcome() {
  // Asked for while the language and the introduction are on screen: the welcome page shows a
  // photo from it, and Home opens with it after signing in.
  useHome(null);
  const [stage, setStage] = useState<'checking' | 'language' | 'intro' | 'welcome'>('checking');
  useEffect(() => {
    void Promise.all([readSecure('onboarded'), readSecure('language')]).then(([seen, language]) =>
      setStage(seen ? 'welcome' : language ? 'intro' : 'language'),
    );
  }, []);
  if (stage === 'checking') return null;
  if (stage === 'language') return <LanguageStep onDone={() => setStage('intro')} />;
  if (stage === 'intro') {
    return (
      <Intro
        onDone={() => {
          void writeSecure('onboarded', '1');
          setStage('welcome');
        }}
      />
    );
  }
  return <WelcomePage />;
}

function WelcomePage() {
  const theme = useTheme();
  const ordering = useCheckoutEnabled();
  const canBrowse = useFeatureFlag('guest_browsing');
  const browse = useSession((s) => s.browse);
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  const chooseLanguage = useSession((s) => s.chooseLanguage);
  const other: Language = language === 'ta' ? 'en' : 'ta';
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const title = useProductTitle();
  // Something really on sale now. Without internet there is none, and the logo takes its place.
  const products = useHome(null).data?.sections.flatMap((s) => s.items) ?? [];
  const shown = height >= 640 ? products.find((p) => p.photo) : undefined;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.plum }}>
      <LightStatusBar />
      <SafeAreaView edges={['top']} style={{ flex: 1 }}>
        <View style={{ alignItems: 'flex-end', paddingHorizontal: theme.space[4] }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('v.languageStep.change')}
            onPress={() => void chooseLanguage(other)}
            style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8 }}
          >
            <Languages size={20} strokeWidth={1.9} color={theme.colors.onPlum} />
            <Text variant="label" color="onPlum">
              {other === 'ta' ? 'தமிழ்' : 'English'}
            </Text>
          </Pressable>
        </View>
        <ScrollView
          contentContainerStyle={{
            flexGrow: 1,
            justifyContent: 'space-evenly',
            paddingHorizontal: theme.space[4],
            paddingBottom: theme.space[5],
            gap: theme.space[5],
          }}
          alwaysBounceVertical={false}
        >
          <View style={{ alignItems: 'flex-start' }}>
            {shown ? (
              <VarorLogo layout="row" height={52} onDark />
            ) : (
              <VarorLogo height={150} onDark />
            )}
          </View>
          {shown ? (
            <Animated.View
              entering={reduced ? undefined : FadeIn.duration(250)}
              style={{ gap: theme.space[2] }}
            >
              <XImage
                image={shown.photo}
                accessibilityLabel={title(shown)}
                borderRadius={theme.radius.lg}
                style={{ aspectRatio: undefined, height: Math.min(height * 0.25, 240) }}
              />
              <Text variant="caption" color="onPlum" numberOfLines={1}>
                {`${title(shown)}, ${shown.maker.businessName}`}
              </Text>
            </Animated.View>
          ) : null}
          <View style={{ gap: theme.space[4] }}>
            <Text variant="hero" color="onPlum" accessibilityRole="header">
              {t('v.welcome.title')}
            </Text>
            <View style={{ gap: theme.space[2] }}>
              {(['trust1', ordering ? 'trust2' : 'trust2Soon', 'trust3'] as const).map((k) => (
                <View
                  key={k}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[3] }}
                >
                  <Check size={20} strokeWidth={2.4} color={theme.colors.coral} />
                  <Text color="onPlum" style={{ flex: 1 }}>
                    {t(`v.welcome.${k}`)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
      <BottomBar>
        <Button label={t('welcome.continuePhone')} onPress={() => askSignIn()} />
        {canBrowse ? (
          <Button
            variant="secondary"
            label={t('v.guest.browse')}
            onPress={() => {
              track('guest_started', {});
              browse();
            }}
          />
        ) : null}
        <Button
          variant="secondary"
          label={t('v.welcome.maker')}
          onPress={() => askSignIn({ reason: 'shop', path: '/shop/new' })}
        />
        <Text variant="caption" color="inkMuted" style={{ textAlign: 'center' }}>
          {t('welcome.otpNote')}
        </Text>
      </BottomBar>
    </View>
  );
}
