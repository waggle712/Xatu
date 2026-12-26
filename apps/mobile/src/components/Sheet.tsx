import { Text, useTheme } from '@xatu/ui';
import { ChevronLeft, X } from 'lucide-react-native';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { useTranslation } from 'react-i18next';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from './varor';

const SPRING = { damping: 30, stiffness: 320, mass: 0.9 };
/** Pulled this far down (share of the panel), or thrown this fast, it closes. */
const CLOSE_SHARE = 0.28;
const CLOSE_SPEED = 900;

type Scroll = {
  gesture: ReturnType<typeof Gesture.Native>;
  onScroll: ReturnType<typeof useAnimatedScrollHandler>;
};
const SheetScroll = createContext<Scroll | null>(null);

const CloseSheet = createContext<(then?: () => void) => void>((then) => then?.());
/** Slides the sheet around this away, then runs `then` (for example opening the next page). */
export const useCloseSheet = () => useContext(CloseSheet);

interface BodyProps {
  title: string;
  body?: string;
  /** Shows a back arrow: a page inside the sheet goes back to the sheet's first page. */
  onBack?: () => void;
  /** One small thing to do from the header, such as Reset. */
  action?: ReactNode;
  /** Takes the place of the header, edge to edge (a photo). It must hold its own close button. */
  hero?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * A panel from the bottom of the screen, over whatever the person was looking at. It follows the
 * finger down and closes with a pull, the back key, the X or a tap outside. With reduced motion
 * it appears and goes at once.
 */
export function Sheet({
  onClose,
  testID,
  ...body
}: BodyProps & { onClose: () => void; testID?: string }) {
  return (
    <SheetFrame onClose={onClose} testID={testID} tall={!!body.hero}>
      <SheetBody {...body} />
    </SheetFrame>
  );
}

/**
 * The panel by itself, for a sheet whose content is swapped while it is open (loading, then the
 * product). Swap the `SheetBody` inside one frame, never the whole sheet: an iPhone refuses to open
 * a second one while the first is still opening, and nothing would show.
 */
export function SheetFrame({
  onClose,
  tall = false,
  children,
  testID,
}: {
  onClose: () => void;
  /** A little more height, for a sheet that starts with a photo. */
  tall?: boolean;
  children: ReactNode;
  testID?: string;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduced = useReducedMotion();

  const panel = useSharedValue(windowHeight);
  const y = useSharedValue(reduced ? 0 : windowHeight);
  const scrolled = useSharedValue(0);
  const from = useSharedValue(0);

  useEffect(() => {
    y.value = reduced ? 0 : withSpring(0, SPRING);
  }, [y, reduced]);

  const closing = useRef(false);
  const after = useRef<(() => void) | undefined>(undefined);
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  }, [onClose]);
  const finish = useCallback(() => {
    latest.current();
    after.current?.();
  }, []);
  const close = useCallback(
    (then?: () => void) => {
      if (closing.current) return;
      closing.current = true;
      after.current = then;
      if (reduced) {
        finish();
        return;
      }
      y.value = withTiming(
        panel.value,
        { duration: 210, easing: Easing.in(Easing.quad) },
        (done) => {
          if (done) runOnJS(finish)();
        },
      );
    },
    [finish, panel, reduced, y],
  );
  const dismiss = useCallback(() => close(), [close]);

  const onScroll = useAnimatedScrollHandler((e) => {
    scrolled.value = e.contentOffset.y;
  });
  const drag = useMemo(() => {
    const scroll = Gesture.Native();
    const pan = Gesture.Pan()
      .activeOffsetY([-1000, 10])
      .failOffsetX([-16, 16])
      .simultaneousWithExternalGesture(scroll)
      .onStart((e) => {
        from.value = e.translationY;
      })
      .onUpdate((e) => {
        // While the content is scrolled, the finger scrolls it; the pull starts at its top.
        if (scrolled.value > 0) from.value = e.translationY;
        y.value = Math.max(0, e.translationY - from.value);
      })
      .onEnd((e) => {
        const pulled = y.value > panel.value * CLOSE_SHARE;
        const thrown = y.value > 0 && e.velocityY > CLOSE_SPEED;
        if (pulled || thrown) runOnJS(dismiss)();
        else y.value = withSpring(0, SPRING);
      });
    return { scroll, pan };
  }, [dismiss, from, panel, scrolled, y]);

  const scroll = useMemo(() => ({ gesture: drag.scroll, onScroll }), [drag.scroll, onScroll]);

  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const backdrop = useAnimatedStyle(() => ({
    opacity: interpolate(y.value, [0, Math.max(1, panel.value)], [1, 0], 'clamp'),
  }));

  return (
    <Modal
      testID={testID}
      visible
      transparent
      animationType="none"
      onRequestClose={dismiss}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <CloseSheet.Provider value={close}>
          <KeyboardAvoidingView
            style={{ flex: 1, justifyContent: 'flex-end' }}
            behavior={Platform.OS === 'web' ? undefined : 'padding'}
          >
            {/* Tapping outside leaves too; the X is what screen readers use. */}
            <Animated.View
              style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.scrim }, backdrop]}
            >
              <Pressable
                testID="sheet-backdrop"
                accessible={false}
                importantForAccessibility="no"
                onPress={dismiss}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>
            <GestureDetector gesture={drag.pan}>
              <Animated.View
                accessibilityViewIsModal
                onLayout={(e) => {
                  panel.value = e.nativeEvent.layout.height;
                }}
                style={[
                  {
                    maxHeight: tall ? '92%' : '88%',
                    overflow: 'hidden',
                    backgroundColor: theme.colors.surfaceRaised,
                    borderTopLeftRadius: theme.radius.xl,
                    borderTopRightRadius: theme.radius.xl,
                    paddingBottom: Math.max(insets.bottom, theme.space[4]),
                  },
                  panelStyle,
                ]}
              >
                <SheetScroll.Provider value={scroll}>{children}</SheetScroll.Provider>
              </Animated.View>
            </GestureDetector>
          </KeyboardAvoidingView>
        </CloseSheet.Provider>
      </GestureHandlerRootView>
    </Modal>
  );
}

/** What a sheet holds: its header or photo, the part that scrolls, and the buttons under it. */
export function SheetBody({ title, body, onBack, action, hero, footer, children }: BodyProps) {
  const theme = useTheme();
  const { t } = useTranslation();
  const close = useCloseSheet();
  const scroll = useContext(SheetScroll);
  if (!scroll) throw new Error('SheetBody belongs inside a SheetFrame');
  return (
    <>
      {hero ? null : (
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <Handle />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: 52,
              marginRight: -12,
              marginLeft: onBack ? -12 : 0,
            }}
          >
            {onBack ? (
              <IconButton
                label={t('a11y.back')}
                icon={<ChevronLeft size={26} strokeWidth={2} color={theme.colors.ink} />}
                onPress={onBack}
              />
            ) : null}
            <Text variant="title" accessibilityRole="header" style={{ flex: 1 }}>
              {title}
            </Text>
            {action}
            <IconButton
              label={t('v.close')}
              icon={<X size={24} strokeWidth={2} color={theme.colors.ink} />}
              onPress={() => close()}
            />
          </View>
        </View>
      )}
      <GestureDetector gesture={scroll.gesture}>
        <Animated.ScrollView
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={{ paddingBottom: theme.space[4] }}
          bounces={false}
          overScrollMode="never"
          onScroll={scroll.onScroll}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
        >
          {hero}
          <View style={{ gap: theme.space[3], paddingHorizontal: theme.space[4] }}>
            {body ? <Text color="inkMuted">{body}</Text> : null}
            {children}
          </View>
        </Animated.ScrollView>
      </GestureDetector>
      {footer ? (
        <View style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[2] }}>
          {footer}
        </View>
      ) : null}
    </>
  );
}

/** The short bar that says "pull me down". `overlay` for on top of a photo. */
export function Handle({ overlay }: { overlay?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        alignSelf: 'center',
        width: 40,
        height: 4,
        marginTop: theme.space[2],
        marginBottom: theme.space[1],
        borderRadius: 2,
        backgroundColor: overlay ? theme.colors.surfaceRaised : theme.colors.line,
      }}
    />
  );
}
