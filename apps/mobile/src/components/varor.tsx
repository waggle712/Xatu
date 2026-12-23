import { Text, useTheme } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ArrowLeft, Star } from 'lucide-react-native';
import { type ReactNode, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AccessibilityInfo,
  Pressable,
  type PressableProps,
  type StyleProp,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, {
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import emblem from '../../assets/brand/emblem.png';
import emblemDark from '../../assets/brand/emblem-dark.png';
import wordmark from '../../assets/brand/wordmark.png';
import wordmarkDark from '../../assets/brand/wordmark-dark.png';
import { DEMO_IMAGES } from '../demo/images';

// ───────────────────────────── Brand ─────────────────────────────

const EMBLEM_RATIO = 289 / 217;
const WORDMARK_RATIO = 237 / 70;

/** The Varor logo: emblem above the wordmark ("stacked") or beside it ("row"). */
export function VarorLogo({
  layout = 'stacked',
  height = 96,
}: {
  layout?: 'stacked' | 'row' | 'emblem';
  /** Total height of the logo. */
  height?: number;
}) {
  const theme = useTheme();
  const dark = theme.scheme === 'dark';
  const e = dark ? emblemDark : emblem;
  const w = dark ? wordmarkDark : wordmark;
  if (layout === 'emblem') {
    return (
      <Image
        source={e}
        style={{ height, width: height * EMBLEM_RATIO }}
        contentFit="contain"
        accessibilityLabel="Varor"
      />
    );
  }
  if (layout === 'row') {
    return (
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel="Varor"
        style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
      >
        <Image source={e} style={{ height, width: height * EMBLEM_RATIO }} contentFit="contain" />
        <Image
          source={w}
          style={{ height: height * 0.52, width: height * 0.52 * WORDMARK_RATIO }}
          contentFit="contain"
        />
      </View>
    );
  }
  const eh = height * 0.62;
  const wh = height * 0.32;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Varor"
      style={{ alignItems: 'center' }}
    >
      <Image source={e} style={{ height: eh, width: eh * EMBLEM_RATIO }} contentFit="contain" />
      <Image
        source={w}
        style={{ height: wh, width: wh * WORDMARK_RATIO, marginTop: height * 0.04 }}
        contentFit="contain"
      />
    </View>
  );
}

/** Town skyline illustration that closes calm screens (auth, success, empty states). */
export function Skyline({
  height = 90,
  variant = 'green',
}: {
  height?: number;
  variant?: 'green' | 'line';
}) {
  const theme = useTheme();
  return (
    <Image
      source={variant === 'green' ? DEMO_IMAGES['i-skyline-green'] : DEMO_IMAGES['i-skyline-line']}
      style={{ height, width: '100%', opacity: theme.scheme === 'dark' ? 0.35 : 1 }}
      contentFit="cover"
      contentPosition="bottom"
      accessible={false}
    />
  );
}

// ───────────────────────────── Header ─────────────────────────────

/** Round 48dp icon button used in headers and over photos. */
export function IconButton({
  icon,
  label,
  onPress,
  overlay = false,
  badge,
}: {
  icon: ReactNode;
  label: string;
  onPress: () => void;
  overlay?: boolean;
  badge?: number;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 48,
        height: 48,
        borderRadius: 24,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: overlay ? theme.colors.surfaceRaised : 'transparent',
        transform: [{ scale: pressed ? 0.92 : 1 }],
        ...(overlay ? theme.shadowCard : null),
      })}
    >
      {icon}
      {badge ? (
        <View
          style={{
            position: 'absolute',
            top: 4,
            right: 2,
            minWidth: 20,
            height: 20,
            paddingHorizontal: 4,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.coral,
          }}
        >
          <Text
            variant="caption"
            maxFontSizeMultiplier={1.2}
            style={{ color: '#fff', fontSize: 11, lineHeight: 14 }}
          >
            {badge > 99 ? '99+' : String(badge)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

export function BackIcon() {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <IconButton
      label={t('a11y.back')}
      icon={<ArrowLeft size={24} strokeWidth={1.9} color={theme.colors.ink} />}
      // A page opened from a shared link may be the only screen; go home instead of nowhere.
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
    />
  );
}

/** Back on the left, the Varor logo in the middle, actions on the right. */
export function BrandHeader({
  right,
  back = true,
  left,
}: {
  right?: ReactNode;
  back?: boolean;
  left?: ReactNode;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 56 }}>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', marginLeft: -8 }}>
        {left ?? (back ? <BackIcon /> : null)}
      </View>
      <VarorLogo layout="row" height={40} />
      <View
        style={{
          flex: 1,
          flexDirection: 'row',
          justifyContent: 'flex-end',
          alignItems: 'center',
          marginRight: -8,
        }}
      >
        {right}
      </View>
    </View>
  );
}

/** Big serif page title with an optional muted subtitle. */
export function PageTitle({
  title,
  subtitle,
  trailing,
}: {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
}) {
  const theme = useTheme();
  return (
    <View style={{ gap: theme.space[1] }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space[2] }}>
        <Text variant="display" accessibilityRole="header" style={{ flexShrink: 1 }}>
          {title}
        </Text>
        {trailing}
      </View>
      {subtitle ? <Text color="inkMuted">{subtitle}</Text> : null}
    </View>
  );
}

/** Section heading with an optional "See all" style action. */
export function SectionTitle({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        // Large text: the action drops below the title instead of squeezing it to one letter a line.
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: theme.space[2],
      }}
    >
      <Text variant="title" accessibilityRole="header" style={{ flexShrink: 1 }}>
        {title}
      </Text>
      {action && onAction ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          hitSlop={8}
          style={{ minHeight: 48, justifyContent: 'center' }}
        >
          <Text variant="label" color="brand">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ───────────────────────────── Surfaces ─────────────────────────────

/** Raised cream card with a hairline and soft green shadow. */
export function Card({
  children,
  style,
  tone = 'raised',
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'raised' | 'sage' | 'warm' | 'coral';
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const bg =
    tone === 'sage'
      ? c.sageSoft
      : tone === 'warm'
        ? c.surfaceWarm
        : tone === 'coral'
          ? c.coralSoft
          : c.surfaceRaised;
  const base: ViewStyle = {
    backgroundColor: bg,
    borderRadius: theme.radius.lg,
    borderWidth: tone === 'raised' ? 1 : 0,
    borderColor: c.line,
    padding: theme.space[4],
    gap: theme.space[3],
  };
  if (onPress) {
    return (
      <Press
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={[base, style]}
      >
        {children}
      </Press>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

/** Round soft-tinted icon holder. */
export function IconBubble({
  children,
  size = 48,
  tone = 'sage',
}: {
  children: ReactNode;
  size?: number;
  tone?: 'sage' | 'coral' | 'warm' | 'gold';
}) {
  const theme = useTheme();
  const c = theme.colors;
  const bg =
    tone === 'coral'
      ? c.coralSoft
      : tone === 'warm'
        ? c.surfaceWarm
        : tone === 'gold'
          ? '#FBEBC4'
          : c.sageSoft;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {children}
    </View>
  );
}

/** ★ 4.8 (124) on a cream pill, for photos. */
export function RatingPill({
  rating,
  count,
  overlay = true,
}: {
  rating: number;
  count?: number;
  overlay?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${rating.toFixed(1)} stars${count ? `, ${count} reviews` : ''}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: theme.radius.pill,
        backgroundColor: overlay ? theme.colors.surfaceRaised : theme.colors.sageSoft,
      }}
    >
      <Star size={13} color={theme.colors.brand} fill={theme.colors.brand} />
      <Text
        variant="caption"
        maxFontSizeMultiplier={1.4}
        style={{ fontFamily: 'HindMadurai_600SemiBold' }}
      >
        {rating.toFixed(1)}
        {count !== undefined ? ` (${count.toLocaleString('en-IN')})` : ''}
      </Text>
    </View>
  );
}

/** Small tinted tag (e.g. "Same day delivery", "25% fresh"). */
export function Tag({
  label,
  icon,
  tone = 'sage',
}: {
  label: string;
  icon?: ReactNode;
  tone?: 'sage' | 'coral' | 'brand' | 'warm';
}) {
  const theme = useTheme();
  const c = theme.colors;
  const bg =
    tone === 'coral'
      ? c.coralSoft
      : tone === 'brand'
        ? c.marigold
        : tone === 'warm'
          ? c.surfaceWarm
          : c.sageSoft;
  const fg = tone === 'coral' ? c.critical : tone === 'brand' ? c.onMarigold : c.brand;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: theme.radius.pill,
        backgroundColor: bg,
      }}
    >
      {icon}
      <Text
        variant="caption"
        maxFontSizeMultiplier={1.4}
        style={{ color: fg, fontFamily: 'HindMadurai_600SemiBold' }}
      >
        {label}
      </Text>
    </View>
  );
}

export function Divider() {
  const theme = useTheme();
  return <View style={{ height: 1, backgroundColor: theme.colors.line }} />;
}

// ───────────────────────────── Motion ─────────────────────────────

/** Pressable with a gentle press-in scale and a light haptic tick. */
export function Press({
  children,
  style,
  onPress,
  haptic = true,
  ...rest
}: Omit<PressableProps, 'style' | 'children'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
}) {
  const scale = useSharedValue(1);
  const reduced = useReducedMotion();
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Pressable
      {...rest}
      onPressIn={() => {
        if (!reduced) scale.value = withTiming(0.97, { duration: 90 });
      }}
      onPressOut={() => {
        scale.value = withSpring(1, { damping: 14, stiffness: 260 });
      }}
      onPress={(e) => {
        if (haptic) void Haptics.selectionAsync().catch(() => undefined);
        onPress?.(e);
      }}
    >
      <Animated.View style={[style, animated]}>{children}</Animated.View>
    </Pressable>
  );
}

/** Content rising into place, staggered by index. Off with reduced motion. */
export function Rise({
  children,
  index = 0,
  style,
}: {
  children: ReactNode;
  index?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      entering={
        reduced
          ? undefined
          : FadeInDown.duration(380)
              .delay(Math.min(index, 8) * 60)
              .springify()
              .damping(18)
      }
      style={style}
    >
      {children}
    </Animated.View>
  );
}

/** Scale "pop" for hearts and success ticks. */
export function usePop() {
  const scale = useSharedValue(1);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const pop = () => {
    scale.value = withSequence(
      withSpring(1.3, { damping: 6, stiffness: 400 }),
      withSpring(1, { damping: 10 }),
    );
  };
  return { style, pop };
}

/** Announces a short message to screen readers. */
export function useAnnounce(message: string | null) {
  useEffect(() => {
    if (message) AccessibilityInfo.announceForAccessibility(message);
  }, [message]);
}

/** Light shimmer block for skeletons. */
export function Skeleton({
  height,
  width = '100%',
  radius = 12,
}: {
  height: number;
  width?: number | `${number}%`;
  radius?: number;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const o = useSharedValue(0.55);
  useEffect(() => {
    if (reduced) return;
    o.value = withSequence(withTiming(1, { duration: 700 }), withTiming(0.55, { duration: 700 }));
    const id = setInterval(() => {
      o.value = withSequence(withTiming(1, { duration: 700 }), withTiming(0.55, { duration: 700 }));
    }, 1400);
    return () => clearInterval(id);
  }, [o, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return (
    <Animated.View
      style={[
        { height, width, borderRadius: radius, backgroundColor: theme.colors.surfaceWarm },
        style,
      ]}
    />
  );
}
