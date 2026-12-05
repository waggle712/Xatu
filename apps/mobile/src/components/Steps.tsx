import { Text, useTheme } from '@xatu/ui';
import { Check } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

/** Bag ✓ — Details — Pay — Done. */
export function Steps({ current }: { current: 0 | 1 | 2 | 3 }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const labels = [t('v.steps.bag'), t('v.steps.details'), t('v.steps.pay'), t('v.steps.done')];
  return (
    <View
      accessible
      accessibilityLabel={t('v.steps.a11y', {
        n: current + 1,
        count: labels.length,
        step: labels[current],
      })}
      style={{ flexDirection: 'row', alignItems: 'flex-start' }}
    >
      {labels.map((label, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <View key={label} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' }}>
              <View
                style={{
                  flex: 1,
                  height: 2,
                  backgroundColor:
                    i === 0 ? 'transparent' : i <= current ? theme.colors.brand : theme.colors.line,
                }}
              />
              <View
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: done || on ? theme.colors.marigold : theme.colors.surfaceRaised,
                  borderWidth: done || on ? 0 : 1.5,
                  borderColor: theme.colors.taupe,
                }}
              >
                {done ? (
                  <Check size={16} strokeWidth={3} color={theme.colors.onMarigold} />
                ) : (
                  <Text
                    variant="caption"
                    style={{
                      color: on ? theme.colors.onMarigold : theme.colors.inkMuted,
                      fontFamily: 'HindMadurai_600SemiBold',
                    }}
                  >
                    {String(i + 1)}
                  </Text>
                )}
              </View>
              <View
                style={{
                  flex: 1,
                  height: 2,
                  backgroundColor:
                    i === labels.length - 1
                      ? 'transparent'
                      : i < current
                        ? theme.colors.brand
                        : theme.colors.line,
                }}
              />
            </View>
            <Text
              variant="caption"
              maxFontSizeMultiplier={1.3}
              color={on ? 'brand' : 'inkMuted'}
              style={{ fontFamily: on ? 'HindMadurai_600SemiBold' : undefined }}
            >
              {label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}
