import { Text, useTheme } from '@xatu/ui';
import { CheckCircle2, Info } from 'lucide-react-native';
import { useEffect } from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';
import Animated, { FadeInUp, FadeOutDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NAV_HEIGHT, navBottom } from './floatingNav';
import { create } from 'zustand';

interface ToastState {
  message: string | null;
  action: { label: string; onPress: () => void } | null;
  tone: 'success' | 'info';
  key: number;
  show: (
    message: string,
    opts?: { action?: ToastState['action']; tone?: ToastState['tone'] },
  ) => void;
  hide: () => void;
}

export const useToast = create<ToastState>((set) => ({
  message: null,
  action: null,
  tone: 'success',
  key: 0,
  show: (message, opts) =>
    set((s) => ({
      message,
      action: opts?.action ?? null,
      tone: opts?.tone ?? 'success',
      key: s.key + 1,
    })),
  hide: () => set({ message: null, action: null }),
}));

export const toast = (message: string, opts?: Parameters<ToastState['show']>[1]) =>
  useToast.getState().show(message, opts);

/** One toast at a time, above the tab bar. Announced to screen readers. */
export function ToastHost() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { message, action, tone, key, hide } = useToast();
  useEffect(() => {
    if (!message) return;
    AccessibilityInfo.announceForAccessibility(message);
    const id = setTimeout(hide, action ? 4500 : 2600);
    return () => clearTimeout(id);
  }, [message, key, action, hide]);
  if (!message) return null;
  const Icon = tone === 'success' ? CheckCircle2 : Info;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: navBottom(insets.bottom) + NAV_HEIGHT + 12,
      }}
    >
      <Animated.View
        key={key}
        entering={reduced ? undefined : FadeInUp.duration(200)}
        exiting={reduced ? undefined : FadeOutDown.duration(180)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: theme.space[3],
          paddingLeft: theme.space[4],
          paddingRight: action ? theme.space[2] : theme.space[4],
          minHeight: 56,
          borderRadius: theme.radius.md,
          backgroundColor: theme.colors.marigold,
          ...theme.shadowCard,
          shadowOpacity: 0.25,
        }}
      >
        <Icon size={20} color={theme.colors.onMarigold} />
        <Text color="onMarigold" style={{ flex: 1 }}>
          {message}
        </Text>
        {action ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              hide();
              action.onPress();
            }}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: theme.space[3] }}
          >
            <Text
              variant="label"
              weight={700}
              color="onMarigold"
              style={{ textDecorationLine: 'underline' }}
            >
              {action.label}
            </Text>
          </Pressable>
        ) : null}
      </Animated.View>
    </View>
  );
}
