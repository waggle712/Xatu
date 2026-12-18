import type { Language } from '@xatu/shared';
import { Button, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ArrowRight, BadgeCheck, Check, Phone, Smartphone, Star, Store } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Pressable,
  ScrollView,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Skyline, VarorLogo } from '../../src/components/varor';
import { DEMO_IMAGES, type DemoImageKey } from '../../src/demo/images';
import { readSecure, writeSecure } from '../../src/lib/secure';
import { useSession } from '../../src/store/session';

const SLIDES: { key: string; image: DemoImageKey }[] = [
  { key: 'one', image: 'i-still-life-1' },
  { key: 'two', image: 'i-still-life-2' },
  { key: 'three', image: 'i-still-life-3' },
];

/** First launch: three intro slides. After that: the welcome page with language and sign-in. */
export default function Welcome() {
  const [stage, setStage] = useState<'checking' | 'intro' | 'welcome'>('checking');
  useEffect(() => {
    void readSecure('onboarded').then((v) => setStage(v ? 'welcome' : 'intro'));
  }, []);
  if (stage === 'checking') return null;
  if (stage === 'intro')
    return (
      <Intro
        onDone={() => {
          void writeSecure('onboarded', '1');
          setStage('welcome');
        }}
      />
    );
  return <WelcomePage />;
}

function Intro({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const language = useSession((s) => s.language);
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [index, setIndex] = useState(0);
  const last = index === SLIDES.length - 1;
  const onEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) =>
    setIndex(Math.round(e.nativeEvent.contentOffset.x / width));
  const next = () => {
    if (last) return onDone();
    ref.current?.scrollTo({ x: (index + 1) * width, animated: !reduced });
    setIndex(index + 1);
  };

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'flex-end',
          paddingHorizontal: theme.space[4],
        }}
      >
        {!last ? (
          <Pressable
            accessibilityRole="button"
            onPress={onDone}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: theme.space[2] }}
          >
            <Text variant="label" color="inkMuted">
              {t('v.intro.skip')}
            </Text>
          </Pressable>
        ) : (
          <View style={{ height: 48 }} />
        )}
      </View>
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onEnd}
        style={{ flex: 1 }}
      >
        {SLIDES.map((s, i) => (
          <View
            key={s.key}
            style={{ width, paddingHorizontal: theme.space[6], alignItems: 'center' }}
          >
            <VarorLogo height={i === 0 ? 150 : 96} />
            <Animated.View
              entering={reduced ? undefined : FadeInDown.delay(150)}
              style={{ alignItems: 'center', gap: theme.space[2], marginTop: theme.space[4] }}
            >
              <Text
                variant="display"
                color="brand"
                style={{
                  textAlign: 'center',
                  // Tamil words are long: a smaller size keeps each word on one line.
                  fontSize: language === 'ta' ? 28 : 34,
                  lineHeight: language === 'ta' ? 38 : 40,
                }}
                accessibilityRole="header"
              >
                {t(`v.intro.${s.key}.title`)}
              </Text>
              <Text variant="title" color="brandFill" style={{ textAlign: 'center' }}>
                {t(`v.intro.${s.key}.ta`)}
              </Text>
              <View
                style={{
                  width: 40,
                  height: 3,
                  borderRadius: 2,
                  backgroundColor: theme.colors.coral,
                  marginVertical: theme.space[1],
                }}
              />
              <Text color="inkMuted" style={{ textAlign: 'center' }}>
                {t(`v.intro.${s.key}.body`)}
              </Text>
            </Animated.View>
            <Image
              source={DEMO_IMAGES[s.image]}
              style={{
                width: width - 32,
                flex: 1,
                minHeight: 160,
                marginTop: theme.space[4],
                borderRadius: 28,
              }}
              contentFit="cover"
              accessible={false}
            />
          </View>
        ))}
      </ScrollView>
      <View style={{ padding: theme.space[4], gap: theme.space[4] }}>
        <View
          style={{ flexDirection: 'row', justifyContent: 'center', gap: 8 }}
          accessibilityElementsHidden
        >
          {SLIDES.map((s, i) => (
            <View
              key={s.key}
              style={{
                width: i === index ? 22 : 8,
                height: 8,
                borderRadius: 4,
                backgroundColor: i === index ? theme.colors.brand : theme.colors.taupe,
              }}
            />
          ))}
        </View>
        <Button
          label={last ? t('v.intro.start') : t('v.intro.next')}
          trailingIcon={<ArrowRight size={22} color={theme.colors.onMarigold} />}
          onPress={next}
        />
      </View>
    </SafeAreaView>
  );
}

function WelcomePage() {
  const theme = useTheme();
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const language = useSession((s) => s.language);
  const chooseLanguage = useSession((s) => s.chooseLanguage);
  const trust = [
    {
      icon: BadgeCheck,
      title: t('v.welcome.trust1'),
      ta: 'எங்கள் குழுவால் சரிபார்க்கப்பட்ட தயாரிப்பாளர்கள்',
    },
    { icon: Smartphone, title: t('v.welcome.trust2'), ta: 'ஆப்பில் UPI மூலம் பாதுகாப்பாக பணம்' },
    { icon: Star, title: t('v.welcome.trust3'), ta: 'உண்மையான வாங்குபவர்களின் மதிப்புரைகள்' },
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1 }} bounces={false}>
        <View style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[2] }}>
          <View style={{ flexDirection: 'row' }}>
            <View
              style={{
                flex: 1,
                maxWidth: width * 0.54,
                gap: theme.space[2],
                paddingTop: theme.space[2],
                zIndex: 1,
              }}
            >
              <View style={{ alignSelf: 'flex-start' }}>
                <VarorLogo height={86} />
              </View>
              <Text
                variant="display"
                color="brand"
                accessibilityRole="header"
                style={{ fontSize: 30, lineHeight: 36 }}
              >
                {t('v.intro.one.title')}
              </Text>
              <Text variant="heading" color="brandFill">
                நம்ம ஊரு கைவண்ணம்
              </Text>
            </View>
            <Animated.View
              entering={reduced ? undefined : FadeIn.duration(700)}
              style={{
                position: 'absolute',
                right: -16,
                top: 24,
                width: width * 0.48,
                height: width * 0.62,
                borderTopLeftRadius: width * 0.3,
                borderBottomLeftRadius: width * 0.3,
                overflow: 'hidden',
                backgroundColor: theme.colors.sageSoft,
              }}
            >
              <Image
                source={DEMO_IMAGES['m-priya-portrait']}
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
                accessible={false}
              />
            </Animated.View>
          </View>
          <Text color="inkMuted" style={{ marginTop: theme.space[3], maxWidth: width * 0.5 }}>
            {t('v.welcome.body')}
          </Text>
        </View>

        <View
          style={{
            margin: theme.space[4],
            flexDirection: 'row',
            borderRadius: theme.radius.lg,
            backgroundColor: theme.colors.surfaceRaised,
            borderWidth: 1,
            borderColor: theme.colors.line,
          }}
        >
          {trust.map((x, i) => (
            <View
              key={x.title}
              style={{
                flex: 1,
                padding: theme.space[3],
                gap: 4,
                borderLeftWidth: i ? 1 : 0,
                borderLeftColor: theme.colors.line,
              }}
            >
              <x.icon size={22} color={theme.colors.brand} />
              <Text
                variant="caption"
                style={{ fontFamily: 'HindMadurai_600SemiBold', lineHeight: 16 }}
              >
                {x.title}
              </Text>
              {language === 'en' ? (
                <Text variant="caption" color="inkMuted" style={{ fontSize: 10, lineHeight: 13 }}>
                  {x.ta}
                </Text>
              ) : null}
            </View>
          ))}
        </View>

        <View style={{ paddingHorizontal: theme.space[4], gap: theme.space[3] }}>
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              columnGap: theme.space[2],
            }}
          >
            <Text variant="label">{t('welcome.chooseLanguage')}</Text>
            {language === 'en' ? (
              <Text variant="caption" color="inkMuted">
                மொழியைத் தேர்வு செய்யுங்கள்
              </Text>
            ) : null}
          </View>
          <View
            style={{ flexDirection: 'row', gap: theme.space[3] }}
            accessibilityRole="radiogroup"
          >
            {(['en', 'ta'] as Language[]).map((lang) => {
              const on = lang === language;
              return (
                <Pressable
                  key={lang}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  onPress={() => void chooseLanguage(lang)}
                  style={{
                    flex: 1,
                    minHeight: 48,
                    flexDirection: 'row',
                    gap: 6,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 999,
                    borderWidth: 1.5,
                    borderColor: theme.colors.brand,
                    backgroundColor: on ? theme.colors.marigold : 'transparent',
                  }}
                >
                  {on ? <Check size={16} color={theme.colors.onMarigold} /> : null}
                  <Text
                    variant="label"
                    style={{ color: on ? theme.colors.onMarigold : theme.colors.brand }}
                  >
                    {lang === 'en' ? 'English' : 'தமிழ் (Tamil)'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <Button
            label={t('welcome.continuePhone')}
            icon={<Phone size={20} color={theme.colors.onMarigold} />}
            trailingIcon={<ArrowRight size={22} color={theme.colors.onMarigold} />}
            onPress={() => router.push('/phone')}
          />
          <Button
            variant="secondary"
            label={t('welcome.maker')}
            icon={<Store size={20} color={theme.colors.brand} />}
            trailingIcon={<ArrowRight size={22} color={theme.colors.brand} />}
            onPress={() => router.push('/phone?maker=1' as never)}
          />
          <Text variant="caption" color="inkMuted" style={{ textAlign: 'center' }}>
            {t('welcome.otpNote')}
          </Text>
        </View>
        <View style={{ marginTop: 'auto', paddingTop: theme.space[4] }}>
          <Skyline height={100} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
