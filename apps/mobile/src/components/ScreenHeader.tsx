import { Text } from '@xatu/ui';
import { View } from 'react-native';
import { BackIcon } from './varor';

export function ScreenHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ gap: 4 }}>
      <View style={{ marginLeft: -8 }}>
        <BackIcon />
      </View>
      <Text variant="display" accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? <Text color="inkMuted">{subtitle}</Text> : null}
    </View>
  );
}
