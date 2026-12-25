import { Text, useTheme } from '@xatu/ui';
import type { ReactElement, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  type RefreshControlProps,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BottomBar } from './BottomBar';
import { BrandHeader, PageInset } from './varor';

/** Inner page: header row that stays, scrolling body, optional action bar at the bottom. */
export function SimplePage({
  title,
  subtitle,
  right,
  below,
  footer,
  flush = false,
  refreshControl,
  children,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  /** Stays under the title while the page scrolls: steps or tabs. */
  below?: ReactNode;
  footer?: ReactNode;
  /** The page is made of bands that touch both sides of the screen. */
  flush?: boolean;
  /** Pull to refresh, for pages that change while they are open. */
  refreshControl?: ReactElement<RefreshControlProps>;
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
        // Lifts the action bar above the keyboard; without a bar the page scrolls the box into view.
        behavior={footer && Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={{ paddingHorizontal: theme.space[4] }}>
          <BrandHeader title={title} right={right} />
          {below}
        </View>
        <ScrollView
          automaticallyAdjustKeyboardInsets={!footer}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={refreshControl}
          contentContainerStyle={{
            flexGrow: 1,
            paddingHorizontal: flush ? 0 : theme.space[4],
            paddingTop: flush ? 0 : theme.space[1],
            paddingBottom: theme.space[8],
            gap: flush ? theme.space[2] : theme.space[4],
          }}
        >
          {subtitle ? (
            <Text
              color="inkMuted"
              style={
                flush
                  ? { paddingHorizontal: theme.space[4], paddingBottom: theme.space[2] }
                  : undefined
              }
            >
              {subtitle}
            </Text>
          ) : null}
          <PageInset.Provider value={flush ? 0 : theme.space[4]}>{children}</PageInset.Provider>
        </ScrollView>
        {footer ? <BottomBar>{footer}</BottomBar> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
