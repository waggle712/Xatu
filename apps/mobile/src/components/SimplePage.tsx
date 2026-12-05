import { useTheme } from '@xatu/ui';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BrandHeader, PageTitle } from './varor';

/** Branded page: header with logo, big title, scrolling body, optional sticky footer. */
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
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <BrandHeader right={right} />
        </View>
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{
            padding: theme.space[4],
            paddingBottom: (footer ? 110 : 32) + insets.bottom,
            gap: theme.space[4],
          }}
        >
          <PageTitle title={title} subtitle={subtitle} />
          {children}
        </ScrollView>
        {footer ? (
          <View
            style={{
              paddingHorizontal: theme.space[4],
              paddingTop: theme.space[3],
              paddingBottom: insets.bottom + theme.space[3],
              backgroundColor: theme.colors.surfaceRaised,
              borderTopWidth: 1,
              borderTopColor: theme.colors.line,
            }}
          >
            {footer}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
