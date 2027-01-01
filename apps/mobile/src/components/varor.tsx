import { APP_NAME } from '@xatu/config/brand';
import { Text, useTheme, VarorMark, VarorWord } from '@xatu/ui';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { ArrowLeft, Star } from 'lucide-react-native';
import { type ComponentProps, type ReactNode, useEffect, createContext, useContext } from 'react';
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
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

// ───────────────────────────── Brand ─────────────────────────────

/** The Varor logo: crane above the name ("stacked"), beside it ("row"), or the crane alone. */
export function VarorLogo({
  layout = 'stacked',
  height = 96,
  onDark,
}: {
  layout?: 'stacked' | 'row' | 'emblem';
  /** Total height of the logo. */
  height?: number;
  /** On a dark green panel or a photograph. */
  onDark?: boolean;
}) {
  const row = layout === 'row';
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={APP_NAME}
      style={{
        flexDirection: row ? 'row' : 'column',
        alignItems: 'center',
        gap: row ? height * 0.12 : height * 0.08,
      }}
    >
      <VarorMark
        height={layout === 'emblem' ? height : row ? height : height * 0.68}
        onDark={onDark}
      />
      {layout === 'emblem' ? null : (
        <VarorWord height={row ? height * 0.42 : height * 0.24} onDark={onDark} />
      )}
    </View>
  );
}

// ───────────────────────────── Header ─────────────────────────────

/** 48dp icon button for headers; `overlay` puts it on a white disc over a photo. */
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
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: overlay ? 40 : 48,
          height: overlay ? 40 : 48,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: overlay ? theme.colors.surfaceRaised : 'transparent',
        }}
      >
        {icon}
      </View>
      {badge ? (
        <View
          style={{
            position: 'absolute',
            top: 3,
            right: 1,
            minWidth: 20,
            height: 20,
            paddingHorizontal: 5,
            borderRadius: 10,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.coral,
          }}
        >
          <Text
            variant="caption"
            weight={700}
            color="onCoral"
            maxFontSizeMultiplier={1.2}
            style={{ lineHeight: 15 }}
          >
            {badge > 99 ? '99+' : String(badge)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A small button on top of a photo or video: white outline, or filled while it is on. */
export function PhotoPill({
  label,
  accessibilityLabel,
  icon,
  on = false,
  solid = on,
  busy = false,
  onPress,
}: {
  label: string;
  accessibilityLabel?: string;
  icon?: ReactNode;
  on?: boolean;
  /** Filled white: the one main button on a photo. */
  solid?: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: on, busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => ({ paddingVertical: 6, opacity: pressed || busy ? 0.6 : 1 })}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          minHeight: 36,
          paddingHorizontal: 14,
          borderRadius: 18,
          borderWidth: 1.25,
          borderColor: theme.colors.onPhoto,
          backgroundColor: solid ? theme.colors.onPhoto : theme.colors.scrim,
        }}
      >
        {icon}
        <Text
          variant="caption"
          weight={700}
          maxFontSizeMultiplier={1.6}
          style={{ color: solid ? theme.colors.photoBlack : theme.colors.onPhoto }}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

export function BackIcon({ overlay }: { overlay?: boolean } = {}) {
  const theme = useTheme();
  const { t } = useTranslation();
  return (
    <IconButton
      label={t('a11y.back')}
      overlay={overlay}
      icon={<ArrowLeft size={24} strokeWidth={2} color={theme.colors.ink} />}
      // A page opened from a shared link may be the only screen; go home instead of nowhere.
      onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
    />
  );
}

/** One row at the top of every inner page: back, the page's name, its actions. */
export function BrandHeader({
  title,
  right,
  back = true,
  left,
}: {
  title?: string;
  right?: ReactNode;
  back?: boolean;
  left?: ReactNode;
}) {
  const theme = useTheme();
  const leading = left ?? (back ? <BackIcon /> : null);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 56,
        marginLeft: leading ? -12 : 0,
        marginRight: right ? -12 : 0,
        gap: theme.space[1],
      }}
    >
      {leading}
      {title ? (
        <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </Text>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {right}
    </View>
  );
}

/** The name of a tab's main page, with an optional line under it. */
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
      <View
        style={{
          flexDirection: 'row',
          // Large text: the button drops below the title instead of breaking its word.
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: theme.space[2],
        }}
      >
        <Text variant="display" accessibilityRole="header" style={{ flexGrow: 1, flexShrink: 1 }}>
          {title}
        </Text>
        {trailing}
      </View>
      {subtitle ? <Text color="inkMuted">{subtitle}</Text> : null}
    </View>
  );
}

/** Section heading with an optional "See all" action. */
export function SectionTitle({
  title,
  subtitle,
  action,
  onAction,
}: {
  title: string;
  subtitle?: string;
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
      {/* The whole row, not the width of the words: Android can measure them a hair too narrow. */}
      <View style={{ flexShrink: 1, flexGrow: 1, gap: 2 }}>
        <Text variant="title" accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="label" weight={400} color="inkMuted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {action && onAction ? (
        <Pressable
          accessibilityRole="button"
          // Several rows say "See all": say which one.
          accessibilityLabel={`${action}, ${title}`}
          onPress={onAction}
          hitSlop={8}
          style={{ minHeight: 48, justifyContent: 'center' }}
        >
          <Text variant="label" color="brand" style={{ textDecorationLine: 'underline' }}>
            {action}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

// ───────────────────────────── Surfaces ─────────────────────────────

/**
 * A full-width band on the Glimmer page, for pages that are read from top to bottom. Products, menus
 * and lists are white cards on the page instead (docs/design/varor-design-language.md).
 */
export function Band({
  children,
  tone = 'raised',
  style,
}: {
  children: ReactNode;
  tone?: 'raised' | 'plain' | 'dark' | 'moss' | 'rosy';
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const bg = {
    raised: c.surfaceRaised,
    plain: 'transparent',
    dark: c.plum,
    moss: c.blush,
    rosy: c.coralSoft,
  }[tone];
  return (
    <View
      style={[{ backgroundColor: bg, paddingVertical: theme.space[5], gap: theme.space[3] }, style]}
    >
      {children}
    </View>
  );
}

/** A band with side margins: the usual container for text, rows and controls. */
export function Block({ style, ...band }: ComponentProps<typeof Band>) {
  const theme = useTheme();
  return (
    <Band {...band} style={[{ paddingHorizontal: theme.space[4], gap: theme.space[3] }, style]} />
  );
}

/**
 * The side margin of the page around it. A Card uses it to reach both edges of the screen, so
 * every page is built from the same full-width bands instead of stacks of floating boxes.
 */
export const PageInset = createContext(0);

/** Related facts or controls on one band. */
export function Card({
  children,
  style,
  tone = 'raised',
  onPress,
  accessibilityLabel,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  tone?: 'raised' | 'sage' | 'warm' | 'coral' | 'midnight';
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const bg = {
    raised: c.surfaceRaised,
    sage: c.sageSoft,
    warm: c.surfaceWarm,
    coral: c.coralSoft,
    midnight: c.midnightSoft,
  }[tone];
  const inset = useContext(PageInset);
  const base: ViewStyle = {
    backgroundColor: bg,
    marginHorizontal: -inset,
    borderRadius: inset ? 0 : theme.radius.md,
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

/** Soft-tinted holder for an icon at the start of a row. */
export function IconBubble({
  children,
  size = 44,
  tone = 'sage',
}: {
  children: ReactNode;
  size?: number;
  tone?: 'sage' | 'coral' | 'warm' | 'gold' | 'midnight';
}) {
  const theme = useTheme();
  const c = theme.colors;
  const bg = {
    sage: c.sageSoft,
    coral: c.coralSoft,
    warm: c.surface,
    gold: c.surfaceWarm,
    midnight: c.midnightSoft,
  }[tone];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: theme.radius.md,
        backgroundColor: bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {children}
    </View>
  );
}

/** ★ 4.8 (124). `overlay` puts it on white, for photos. */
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
  const { t } = useTranslation();
  return (
    <View
      accessible
      accessibilityLabel={t('a11y.rating', { rating: rating.toFixed(1), count: count ?? 0 })}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 3,
        paddingHorizontal: overlay ? 6 : 0,
        paddingVertical: overlay ? 2 : 0,
        borderRadius: 6,
        backgroundColor: overlay ? theme.colors.surfaceRaised : 'transparent',
      }}
    >
      <Star size={12} color={theme.colors.brand} fill={theme.colors.brand} />
      <Text variant="caption" weight={700} maxFontSizeMultiplier={1.4}>
        {rating.toFixed(1)}
      </Text>
      {count !== undefined ? (
        <Text variant="caption" color="inkMuted" maxFontSizeMultiplier={1.4}>
          ({count.toLocaleString('en-IN')})
        </Text>
      ) : null}
    </View>
  );
}

/** Small tinted tag (a status, a fact about a product). */
export function Tag({
  label,
  icon,
  tone = 'sage',
}: {
  label: string;
  icon?: ReactNode;
  tone?: 'sage' | 'coral' | 'brand' | 'warm' | 'midnight' | 'critical';
}) {
  const theme = useTheme();
  const c = theme.colors;
  const [bg, fg] = {
    sage: [c.sageSoft, c.sage],
    coral: [c.coralSoft, c.ink],
    brand: [c.marigold, c.onMarigold],
    warm: [c.surfaceWarm, c.ink],
    midnight: [c.midnightSoft, c.midnight],
    critical: [c.coralSoft, c.critical],
  }[tone];
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        alignSelf: 'flex-start',
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 6,
        backgroundColor: bg,
      }}
    >
      {icon}
      <Text variant="caption" weight={600} maxFontSizeMultiplier={1.4} style={{ color: fg }}>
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
//
// Motion only answers something the person did (a press, a save, adding to the bag) or shows that
// something is loading. Content never slides or fades in by itself.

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
        if (!reduced) scale.value = withTiming(0.98, { duration: 80 });
      }}
      onPressOut={() => {
        scale.value = withTiming(1, { duration: 140, easing: Easing.out(Easing.quad) });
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

/** Scale "pop" for hearts and success ticks. */
export function usePop() {
  const scale = useSharedValue(1);
  const reduced = useReducedMotion();
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const pop = () => {
    if (reduced) return;
    scale.value = withSequence(
      withTiming(1.25, { duration: 110 }),
      withSpring(1, { damping: 12, stiffness: 260 }),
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

/** Placeholder block shaped like what is loading. */
export function Skeleton({
  height,
  width = '100%',
  radius = 8,
}: {
  height: number;
  width?: number | `${number}%`;
  radius?: number;
}) {
  const theme = useTheme();
  const reduced = useReducedMotion();
  const o = useSharedValue(1);
  useEffect(() => {
    if (!reduced) o.value = withRepeat(withTiming(0.5, { duration: 800 }), -1, true);
    return () => cancelAnimation(o);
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
