import type { FeedItem, NearbyMaker } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { AppleMaps, GoogleMaps } from 'expo-maps';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

const googleMapsConfigured =
  (Constants.expoConfig?.extra as { googleMapsConfigured?: boolean } | undefined)
    ?.googleMapsConfigured === true;
/** Android needs a Google Maps key; without one the Map toggle is hidden, never a blank map. */
export const mapAvailable =
  Platform.OS === 'ios' || (Platform.OS === 'android' && googleMapsConfigured);

/** Shops are placed to about 1 km, so anything closer just says "under 1 km". */
export function distanceText(km: number, t: TFunction): string {
  return km < 1 ? t('feed.kmNear') : t('feed.km', { km });
}

export function itemTitle(item: Pick<FeedItem, 'title' | 'titleTa'>, language: string): string {
  return language === 'ta' ? item.titleTa || item.title : item.title;
}

/** Makers on a map at their rounded public points (never the exact pickup spot). */
export function MakerMap({
  makers,
  origin,
}: {
  makers: NearbyMaker[];
  origin: { lat: number; lng: number };
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const camera = { coordinates: { latitude: origin.lat, longitude: origin.lng }, zoom: 11 };
  const markers = makers.map((m) => ({
    id: m.handle,
    title: m.businessName,
    coordinates: { latitude: m.location.lat, longitude: m.location.lng },
  }));
  const openShop = (event: { id?: string }) => {
    if (event.id) router.push(`/s/${event.id}`);
  };
  return (
    <View style={{ gap: theme.space[2] }}>
      <View
        style={{ height: 420, borderRadius: theme.radius.sm, overflow: 'hidden' }}
        accessibilityLabel={t('feed.mapLabel', { count: makers.length })}
      >
        {Platform.OS === 'ios' ? (
          <AppleMaps.View
            style={StyleSheet.absoluteFill}
            cameraPosition={camera}
            markers={markers.map((m) => ({ ...m, tintColor: theme.colors.brand }))}
            onMarkerClick={openShop}
          />
        ) : (
          <GoogleMaps.View
            style={StyleSheet.absoluteFill}
            cameraPosition={camera}
            markers={markers}
            onMarkerClick={openShop}
          />
        )}
      </View>
      <Text variant="caption" color="inkMuted">
        {t('feed.mapHint')}
      </Text>
    </View>
  );
}
