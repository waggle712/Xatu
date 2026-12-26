/* global jest */
/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock runs before any import */
// No test looks at an icon, and the icon library ships only as ES modules.
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));

// The gesture library's own stand-in for its native side.
require('react-native-gesture-handler/jestSetup');

// Animations have no native side in tests. The stand-in that ships with Reanimated 4.7 does not
// load outside a phone, so this one shows every animation at its end.
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const { FlatList, Image, ScrollView, Text, View } = require('react-native');
  const settle = (value, _options, done) => {
    if (done) done(true);
    return value;
  };
  const easing = () => (n) => n;
  return {
    __esModule: true,
    default: {
      View,
      Text,
      Image,
      ScrollView,
      FlatList,
      createAnimatedComponent: (Component) => Component,
    },
    cancelAnimation: () => undefined,
    Easing: new Proxy({}, { get: () => easing }),
    interpolate: (_value, _from, to) => to[to.length - 1],
    interpolateColor: (_value, _from, to) => to[to.length - 1],
    runOnJS: (fn) => fn,
    runOnUI: (fn) => fn,
    useAnimatedProps: (fn) => fn(),
    useAnimatedRef: () => React.useRef(null),
    useAnimatedScrollHandler: () => () => undefined,
    useAnimatedStyle: (fn) => fn(),
    // The gesture library asks for these when Reanimated is there.
    useEvent: () => () => undefined,
    setGestureState: () => undefined,
    useDerivedValue: (fn) => ({ value: fn() }),
    useReducedMotion: () => true,
    useSharedValue: (value) => React.useRef({ value }).current,
    withDelay: (_ms, value) => value,
    withRepeat: (value) => value,
    withSequence: (...values) => values[values.length - 1],
    withSpring: settle,
    withTiming: settle,
  };
});

// The glass has a native side only; tests see the plain shape.
jest.mock('expo-glass-effect', () => ({
  GlassView: require('react-native').View,
  isGlassEffectAPIAvailable: () => false,
  isLiquidGlassAvailable: () => false,
}));
