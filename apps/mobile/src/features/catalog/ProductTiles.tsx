import { Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { Check } from 'lucide-react-native';
import { FlatList, Pressable, View } from 'react-native';

export interface TileProduct {
  id: string;
  title: string;
  imageUrl: string | null;
}

const TILE = 104;

/**
 * The maker's own products as a row of small photos to choose from. Chosen ones carry a tick, or
 * their number when `numbered` (the same number as their dot on a photo).
 */
export function ProductTiles({
  products,
  chosen,
  active,
  full,
  numbered = false,
  onPress,
}: {
  products: TileProduct[];
  chosen: string[];
  /** The one being placed on the photo now. */
  active?: string | null;
  /** No more can be added; chosen ones still answer. */
  full: boolean;
  numbered?: boolean;
  onPress: (id: string) => void;
}) {
  const theme = useTheme();
  const c = theme.colors;
  return (
    <FlatList
      horizontal
      data={products}
      keyExtractor={(p) => p.id}
      extraData={[chosen, active, full]}
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ marginHorizontal: -theme.space[4] }}
      contentContainerStyle={{ gap: theme.space[3], paddingHorizontal: theme.space[4] }}
      renderItem={({ item }) => {
        const place = chosen.indexOf(item.id);
        const selected = place >= 0;
        const off = !selected && full;
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={item.title}
            accessibilityState={{ selected, disabled: off }}
            disabled={off}
            onPress={() => onPress(item.id)}
            style={({ pressed }) => ({
              width: TILE,
              gap: theme.space[1],
              opacity: off ? 0.4 : pressed ? 0.8 : 1,
            })}
          >
            <View
              style={{
                width: TILE,
                height: TILE,
                borderRadius: theme.radius.sm,
                overflow: 'hidden',
                backgroundColor: c.surfaceWarm,
              }}
            >
              {item.imageUrl ? (
                <Image
                  source={{ uri: item.imageUrl }}
                  style={{ width: '100%', height: '100%' }}
                  contentFit="cover"
                  accessible={false}
                />
              ) : null}
              {selected ? (
                <>
                  <View
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: theme.radius.sm,
                      borderWidth: active === item.id ? 4 : 2,
                      borderColor: c.brand,
                    }}
                  />
                  <View
                    style={{
                      position: 'absolute',
                      top: 6,
                      right: 6,
                      width: 26,
                      height: 26,
                      borderRadius: 13,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: c.marigold,
                    }}
                  >
                    {numbered ? (
                      <Text
                        variant="caption"
                        weight={700}
                        color="onMarigold"
                        maxFontSizeMultiplier={1.2}
                      >
                        {place + 1}
                      </Text>
                    ) : (
                      <Check size={16} strokeWidth={3} color={c.onMarigold} />
                    )}
                  </View>
                </>
              ) : null}
            </View>
            <Text variant="caption" weight={selected ? 600 : 400} numberOfLines={2}>
              {item.title}
            </Text>
          </Pressable>
        );
      }}
    />
  );
}
