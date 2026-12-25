import { Text, useTheme } from '@xatu/ui';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from './BottomBar';
import { BrandHeader } from './varor';

/** Inner page: header row that stays, scrolling body, optional action bar at the bottom. */
export function SimplePage({
  title,
  subtitle,
  right,
  footer,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const theme = useTheme();
  return (
    <SafeAreaView
      edges={footer ? ['top'] : ['top', 'bottom']}
      style={{ flex: 1, backgroundColor: theme.colors.surface }}
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <BrandHeader title={title} right={right} />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: theme.space[4],
            paddingTop: theme.space[1],
            paddingBottom: theme.space[8],
            gap: theme.space[4],
          }}
        >
          {subtitle ? <Text color="inkMuted">{subtitle}</Text> : null}
          {children}
        </ScrollView>
        {footer ? <BottomBar>{footer}</BottomBar> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
