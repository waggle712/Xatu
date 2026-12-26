import type { Image } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import { XImage } from '../../components/XImage';

export interface Marked {
  id: string;
  title: string;
  x: number | null;
  y: number | null;
}

const TOUCH = 48;
const share = (v: number) => Math.min(1, Math.max(0, Math.round(v * 1000) / 1000));

/** The photo, to press where a product is. Each dot has its product's number and can be moved. */
export function DotPlacer({
  photo,
  width,
  items,
  active,
  onActive,
  onPlace,
}: {
  photo: Image;
  width: number;
  items: Marked[];
  active: string | null;
  onActive: (id: string) => void;
  onPlace: (x: number, y: number) => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const c = theme.colors;
  const height = Math.round(width * (photo.height / photo.width));
  const current = items.find((i) => i.id === active);
  return (
    <View style={{ width, height }}>
      <Pressable
        testID="dot-photo"
        accessibilityRole="button"
        accessibilityLabel={
          current ? t('collections.edit.tap', { name: current.title }) : t('collections.edit.photo')
        }
        disabled={!current}
        onPress={(e) =>
          onPlace(share(e.nativeEvent.locationX / width), share(e.nativeEvent.locationY / height))
        }
      >
        <View pointerEvents="none">
          <XImage
            image={photo}
            aspectRatio={width / height}
            borderRadius={theme.radius.sm}
            accessibilityLabel=""
          />
        </View>
      </Pressable>
      {items.map((item, i) =>
        item.x === null || item.y === null ? null : (
          <Pressable
            key={item.id}
            accessibilityRole="button"
            accessibilityLabel={t('collections.edit.dot', { n: i + 1, name: item.title })}
            accessibilityState={{ selected: item.id === active }}
            onPress={() => onActive(item.id)}
            style={{
              position: 'absolute',
              left: item.x * width - TOUCH / 2,
              top: item.y * height - TOUCH / 2,
              width: TOUCH,
              height: TOUCH,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View
              style={{
                width: 30,
                height: 30,
                borderRadius: 15,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: c.onPhoto,
                backgroundColor: item.id === active ? c.marigold : c.scrim,
              }}
            >
              <Text
                variant="caption"
                weight={700}
                color={item.id === active ? 'onMarigold' : 'onPhoto'}
                maxFontSizeMultiplier={1.2}
              >
                {i + 1}
              </Text>
            </View>
          </Pressable>
        ),
      )}
    </View>
  );
}
