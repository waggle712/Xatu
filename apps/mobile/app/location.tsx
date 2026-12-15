import { Button, Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Navigation } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Animated, { FadeInUp, useReducedMotion, ZoomIn } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Skyline, VarorLogo } from '../src/components/varor';
import { DEMO_IMAGES } from '../src/demo/images';
import { useBuyerLocation } from '../src/features/discovery/useBuyerLocation';

/** "Find real makers near you": asks for location once; Not now keeps Trichy as the default. */
export default function LocationScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const reduced = useReducedMotion();
  const location = useBuyerLocation();
  const [asking, setAsking] = useState(false);
  const done = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          paddingHorizontal: theme.space[6],
          gap: theme.space[3],
          paddingTop: theme.space[6],
        }}
      >
        <VarorLogo height={96} />
        <Text variant="display" style={{ textAlign: 'center' }} accessibilityRole="header">
          {t('v.location.title')}
        </Text>
        <Text color="inkMuted" style={{ textAlign: 'center' }}>
          {t('v.location.body')}
        </Text>
        <Animated.View
          entering={reduced ? undefined : ZoomIn.springify().damping(14).delay(150)}
          style={{ flex: 1, width: '100%', justifyContent: 'center' }}
        >
          <Image
            source={DEMO_IMAGES['i-location']}
            style={{ width: '100%', aspectRatio: 745 / 520 }}
            contentFit="contain"
            accessible={false}
          />
        </Animated.View>
      </View>
      <Skyline height={70} />
      <Animated.View
        entering={reduced ? undefined : FadeInUp.delay(300)}
        style={{ padding: theme.space[4], gap: theme.space[3] }}
      >
        {location.status === 'denied' ? (
          <Text variant="caption" color="inkMuted" style={{ textAlign: 'center' }}>
            {t('feed.locationDenied')}
          </Text>
        ) : null}
        <Button
          label={t('v.location.allow')}
          icon={<Navigation size={20} color={theme.colors.onMarigold} />}
          loading={asking}
          disabled={location.status === 'denied'}
          onPress={async () => {
            setAsking(true);
            await location.request();
            setAsking(false);
            done();
          }}
        />
        <Button variant="secondary" label={t('v.location.notNow')} onPress={done} />
      </Animated.View>
    </SafeAreaView>
  );
}
