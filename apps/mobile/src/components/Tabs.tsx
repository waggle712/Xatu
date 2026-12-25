import { Text, useTheme } from '@xatu/ui';
import { Pressable, ScrollView, View } from 'react-native';

/** Tabs across the page, the open one underlined. They scroll sideways when words are long. */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: K; label: string; count?: number }[];
  value: K;
  onChange: (k: K) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.line }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        contentContainerStyle={{ paddingHorizontal: theme.space[4], gap: theme.space[5] }}
      >
        {tabs.map((tab) => {
          const on = tab.key === value;
          return (
            <Pressable
              key={tab.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={tab.count ? `${tab.label}, ${tab.count}` : tab.label}
              onPress={() => onChange(tab.key)}
              style={{
                minHeight: 48,
                minWidth: 48,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                borderBottomWidth: 3,
                borderBottomColor: on ? theme.colors.brand : 'transparent',
              }}
            >
              <Text weight={on ? 700 : 500} color={on ? 'ink' : 'inkMuted'}>
                {tab.label}
              </Text>
              {tab.count ? (
                <Text variant="caption" weight={600} color={on ? 'ink' : 'inkMuted'}>
                  {String(tab.count)}
                </Text>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}
