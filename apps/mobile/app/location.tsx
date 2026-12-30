import { Button, Text, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Check, MapPin, Navigation } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BagArt } from '../src/components/BagArt';
import { BottomBar } from '../src/components/BottomBar';
import { BrandHeader, Divider } from '../src/components/varor';
import { type AreaKey, AREAS, chooseArea } from '../src/features/discovery/area';
import { useBuyerLocation } from '../src/features/discovery/useBuyerLocation';

/**
 * Where to look for makers: around the phone (asked for once, with the reason), or an area picked
 * by hand. "Not now" keeps things as they are; Trichy when nothing was chosen.
 */
export default function LocationScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const location = useBuyerLocation();
  const [asking, setAsking] = useState(false);
  const denied = location.status === 'denied';
  const done = () => (router.canGoBack() ? router.back() : router.replace('/home'));
  const pick = (area: AreaKey) => {
    void chooseArea(area).catch(() => undefined);
    done();
  };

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
        <BagArt kind="pin" size={132} />
        <View style={{ gap: theme.space[2] }}>
          <Text variant="display" accessibilityRole="header">
            {t('v.location.title')}
          </Text>
          <Text color="inkMuted">{t('v.location.body')}</Text>
          <Text color="inkMuted">{t('v.location.why')}</Text>
        </View>
        <View style={{ gap: theme.space[2] }}>
          <Text variant="heading" accessibilityRole="header">
            {t('v.location.choose')}
          </Text>
          <View
            accessibilityRole="radiogroup"
            style={{
              borderRadius: theme.radius.md,
              borderWidth: 1,
              borderColor: theme.colors.line,
              backgroundColor: theme.colors.surfaceRaised,
              overflow: 'hidden',
            }}
          >
            {AREAS.map(({ key }, i) => {
              const on = location.area === key;
              return (
                <View key={key}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    onPress={() => pick(key)}
                    style={({ pressed }) => ({
                      minHeight: 56,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: theme.space[3],
                      paddingHorizontal: theme.space[4],
                      backgroundColor: on || pressed ? theme.colors.blush : 'transparent',
                    })}
                  >
                    <MapPin size={20} strokeWidth={2} color={theme.colors.brand} />
                    <Text weight={600} style={{ flex: 1 }}>
                      {t(`v.location.area.${key}`)}
                    </Text>
                    {on ? <Check size={20} strokeWidth={2.6} color={theme.colors.brand} /> : null}
                  </Pressable>
                </View>
              );
            })}
          </View>
        </View>
      </ScrollView>
      <BottomBar>
        {denied ? (
          <Text variant="label" weight={500} color="inkMuted">
            {t('feed.locationDenied')}
          </Text>
        ) : null}
        <Button
          label={t(denied ? 'v.location.settings' : 'v.location.allow')}
          icon={<Navigation size={20} color={theme.colors.onMarigold} />}
          loading={asking}
          onPress={async () => {
            if (denied) {
              void Linking.openSettings();
              return;
            }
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
