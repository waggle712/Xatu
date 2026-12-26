import type { Image } from '@xatu/shared';
import { type ColorToken, Text, useTheme } from '@xatu/ui';
import { View } from 'react-native';
import { XImage } from './XImage';

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => [...w][0]?.toUpperCase() ?? '')
    .join('');
}

const PAIRS: [ColorToken, ColorToken][] = [
  ['plum', 'onPlum'],
  ['midnightSoft', 'midnight'],
  ['coral', 'onCoral'],
  ['blush', 'brand'],
];

/** A shop keeps the same colours everywhere, so it can be told apart before it has a photo. */
export function makerColours(name: string): [ColorToken, ColorToken] {
  let sum = 0;
  for (const ch of name) sum = (sum + (ch.codePointAt(0) ?? 0)) % 997;
  return PAIRS[sum % PAIRS.length]!;
}

/** The maker's photo in a circle, or their initials on the shop's own colour. */
export function MakerAvatar({
  name,
  image,
  size = 44,
  square = false,
}: {
  name: string;
  image?: Image | null;
  size?: number;
  /** A cover photo reads better in a rounded square than cropped to a circle. */
  square?: boolean;
}) {
  const theme = useTheme();
  const [bg, fg] = makerColours(name);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: square ? theme.radius.sm : size / 2,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors[bg],
      }}
    >
      {image ? (
        <XImage
          image={image}
          aspectRatio={1}
          borderRadius={0}
          accessibilityLabel=""
          style={{ width: size }}
        />
      ) : (
        <Text
          variant="title"
          color={fg}
          maxFontSizeMultiplier={1}
          style={{ fontSize: size * 0.36, lineHeight: size * 0.5, letterSpacing: 0 }}
        >
          {initials(name)}
        </Text>
      )}
    </View>
  );
}
