import { Text } from '@xatu/ui';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { BrandHeader } from './varor';

/** Back, the page's name and its actions, with an optional line under it. */
export function ScreenHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <View>
      <BrandHeader title={title} right={right} />
      {subtitle ? <Text color="inkMuted">{subtitle}</Text> : null}
    </View>
  );
}
