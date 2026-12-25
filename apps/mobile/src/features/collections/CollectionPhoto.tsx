import { type CollectionView, formatPaise } from '@xatu/shared';
import { Text, useTheme } from '@xatu/ui';
import { Image } from 'expo-image';
import { ChevronRight } from 'lucide-react-native';
import { type ReactNode, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { XImage } from '../../components/XImage';
import { useSession } from '../../store/session';

type Product = CollectionView['products'][number];
type Placed = Product & { x: number; y: number };

const DOT = 48;

/**
 * A photo with a dot on each product in it. A dot opens a small label (picture, name, price); the
 * label opens the product. Places are shares of the photo, so the photo is never cropped: a dot
 * sits on the same thing on every screen.
 */
export function CollectionPhoto({
  collection,
  width,
  onProduct,
  onPhoto,
  children,
}: {
  collection: CollectionView;
  width: number;
  onProduct: (product: Product) => void;
  /** Tapping the photo itself; without it, that only closes an open label. */
  onPhoto?: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const language = useSession((s) => s.language);
  const [open, setOpen] = useState<string | null>(null);
  const height = photoHeight(collection, width);
  const placed = collection.products.filter((p): p is Placed => p.x !== null && p.y !== null);
  const label = placed.find((p) => p.id === open);
  const title = collectionTitle(collection, language);
  return (
    <View style={{ width, height }}>
      <Pressable
        accessibilityRole={onPhoto ? 'link' : 'image'}
        accessibilityLabel={
          onPhoto
            ? `${title}, ${t('v.home.makerProducts', { count: collection.products.length })}`
            : title
        }
        onPress={() => (open ? setOpen(null) : onPhoto?.())}
      >
        <XImage
          image={collection.photo}
          aspectRatio={width / height}
          borderRadius={0}
          accessibilityLabel=""
        />
      </Pressable>
      {children}
      {placed.map((p, i) => (
        <Dot
          key={p.id}
          index={i}
          left={p.x * width}
          top={p.y * height}
          open={open === p.id}
          name={(language === 'ta' && p.titleTa) || p.title}
          price={formatPaise(Number(p.priceFromPaise))}
          onPress={() => setOpen(open === p.id ? null : p.id)}
        />
      ))}
      {label ? (
        <Label
          key={label.id}
          product={label}
          width={width}
          height={height}
          onPress={() => {
            setOpen(null);
            onProduct(label);
          }}
        />
      ) : null}
    </View>
  );
}

export const collectionTitle = (c: CollectionView, language: string) =>
  (language === 'ta' && c.titleTa) || c.titleEn;

/** The photo's own shape. */
const photoHeight = (c: CollectionView, width: number) =>
  Math.round(width * (c.photo.height / c.photo.width));

function Dot({
  index,
  left,
  top,
  open,
  name,
  price,
  onPress,
}: {
  index: number;
  left: number;
  top: number;
  open: boolean;
  name: string;
  price: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const size = useSharedValue(reduced ? 1 : 0);
  // One after the other, once, so the eye finds them.
  useEffect(() => {
    size.value = withDelay(250 + index * 110, withSpring(1, { damping: 13, stiffness: 200 }));
  }, [index, size]);
  const grow = useAnimatedStyle(() => ({ transform: [{ scale: size.value }] }));
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${price}`}
      accessibilityState={{ expanded: open }}
      onPress={onPress}
      style={{
        position: 'absolute',
        left: left - DOT / 2,
        top: top - DOT / 2,
        width: DOT,
        height: DOT,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Animated.View
        style={[
          {
            width: 26,
            height: 26,
            borderRadius: 13,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: open ? theme.colors.brandFill : theme.colors.scrim,
            borderWidth: 2,
            borderColor: theme.colors.onPhoto,
          },
          grow,
        ]}
      >
        <View
          style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.onPhoto }}
        />
      </Animated.View>
    </Pressable>
  );
}

const LABEL_HEIGHT = 60;

/** Beside its dot, on the side with more room, and always inside the photo. */
function Label({
  product,
  width,
  height,
  onPress,
}: {
  product: Placed;
  width: number;
  height: number;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const language = useSession((s) => s.language);
  const reduced = useReducedMotion();
  const shown = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    shown.value = withSpring(1, { damping: 18, stiffness: 240 });
  }, [shown]);
  const toRight = product.x <= 0.5;
  const slide = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateX: (1 - shown.value) * (toRight ? -14 : 14) }],
  }));
  const x = product.x * width;
  const room = (toRight ? width - x : x) - 18 - 8;
  const name = (language === 'ta' && product.titleTa) || product.title;
  const price = formatPaise(Number(product.priceFromPaise));
  const top = Math.max(
    8,
    Math.min(height - LABEL_HEIGHT - 8, product.y * height - LABEL_HEIGHT / 2),
  );
  return (
    <Animated.View
      style={[
        { position: 'absolute', top, maxWidth: Math.min(room, 240) },
        toRight ? { left: x + 18 } : { right: width - x + 18 },
        slide,
      ]}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('collections.see', { name, price })}
        onPress={onPress}
        style={({ pressed }) => ({
          minHeight: LABEL_HEIGHT,
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[2],
          padding: 6,
          paddingRight: theme.space[2],
          borderRadius: theme.radius.sm,
          backgroundColor: theme.colors.surfaceRaised,
          opacity: pressed ? 0.85 : 1,
        })}
      >
        {product.imageUrl ? (
          <Image
            source={{ uri: product.imageUrl }}
            style={{ width: 48, height: 48, borderRadius: 6 }}
            contentFit="cover"
            accessible={false}
          />
        ) : null}
        <View style={{ flexShrink: 1 }}>
          <Text variant="caption" weight={600} numberOfLines={2} maxFontSizeMultiplier={1.3}>
            {name}
          </Text>
          <Text variant="label" weight={700} maxFontSizeMultiplier={1.3}>
            {price}
          </Text>
        </View>
        <ChevronRight size={18} strokeWidth={2.2} color={theme.colors.ink} />
      </Pressable>
    </Animated.View>
  );
}
