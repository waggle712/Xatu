import type { PublicProduct } from '@xatu/shared';
import { useTheme } from '@xatu/ui';
import { Pressable, ScrollView } from 'react-native';
import { XImage } from '../../components/XImage';

/** Small photos to jump to. Screen readers use the big photos, which read out one by one. */
export function PhotoStrip({
  photos,
  index,
  onPick,
  onPhoto = false,
}: {
  photos: PublicProduct['photos'];
  index: number;
  onPick: (index: number) => void;
  /** On a dark photo page instead of a white one. */
  onPhoto?: boolean;
}) {
  const theme = useTheme();
  const ring = onPhoto ? theme.colors.onPhoto : theme.colors.brand;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: theme.space[2], paddingHorizontal: theme.space[4] }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {photos.map((photo, i) => (
        <Pressable
          key={photo.id}
          testID={`photo-thumb-${i}`}
          onPress={() => onPick(i)}
          style={{
            width: 58,
            padding: 2,
            borderRadius: 10,
            borderWidth: 2,
            borderColor: i === index ? ring : 'transparent',
          }}
        >
          <XImage image={photo} aspectRatio={1} borderRadius={6} accessibilityLabel="" />
        </Pressable>
      ))}
    </ScrollView>
  );
}
