import { type Theme } from '@xatu/ui';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { StyleSheet, View } from 'react-native';

/** iOS 26 and later draw real glass. Older iPhones and Android get the same shape in a deep tint. */
export const hasGlass = isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

/** Fills its parent with glass. Only the back: put what stands on it next to it, not inside. */
export function Glass({ theme, radius }: { theme: Theme; radius: number }) {
  const c = theme.colors;
  if (hasGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        colorScheme={theme.scheme}
        tintColor={c.glassTint}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius: radius }]}
      />
    );
  }
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        {
          borderRadius: radius,
          borderWidth: 1,
          borderColor: c.glassEdge,
          backgroundColor: c.glass,
          boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 22, color: c.glassShadow }],
        },
      ]}
    />
  );
}
