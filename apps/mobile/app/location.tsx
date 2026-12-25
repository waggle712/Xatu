import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Navigation } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BagArt } from '../src/components/BagArt';
import { BottomBar } from '../src/components/BottomBar';
import { BrandHeader } from '../src/components/varor';
import { useBuyerLocation } from '../src/features/discovery/useBuyerLocation';

/** "Find real makers near you": asks for location once; Not now keeps Trichy as the default. */
export default function LocationScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const location = useBuyerLocation();
  const [asking, setAsking] = useState(false);
  const done = () => (router.canGoBack() ? router.back() : router.replace('/home'));

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <View style={{ paddingHorizontal: theme.space[4] }}>
        <BrandHeader />
      </View>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          padding: theme.space[4],
          gap: theme.space[6],
        }}
        alwaysBounceVertical={false}
      >
        <BagArt kind="pin" size={200} />
        <View style={{ gap: theme.space[2] }}>
          <Text variant="display" accessibilityRole="header">
            {t('v.location.title')}
          </Text>
          <Text color="inkMuted">{t('v.location.body')}</Text>
        </View>
      </ScrollView>
      <BottomBar>
        {location.status === 'denied' ? (
          <Text variant="label" weight={500} color="inkMuted">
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
      </BottomBar>
    </SafeAreaView>
  );
}
