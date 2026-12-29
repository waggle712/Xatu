import { useTheme } from '@xatu/ui';
import type { ReactElement, ReactNode } from 'react';
import { type RefreshControlProps, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardRoom } from './KeyboardRoom';
import { useNavScroll, useNavSpace } from './floatingNav';
import { PageInset } from './varor';

/** Page shell: safe area, 16px side margin, keyboard-aware scrolling. */
export function Screen({
  children,
  edges = ['top'],
  refreshControl,
}: {
  children: ReactNode;
  edges?: ('top' | 'bottom')[];
  /** Pull to refresh, for pages that change while they are open. */
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  const theme = useTheme();
  const space = useNavSpace();
  const navScroll = useNavScroll();
  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: theme.colors.surface }]}>
      <KeyboardRoom scrolls>
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { padding: theme.space[4], paddingBottom: theme.space[4] + space, gap: theme.space[6] },
          ]}
          {...navScroll}
          // iOS: also scrolls the focused box above the keyboard, even one that has just appeared.
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="always"
          keyboardDismissMode="on-drag"
          refreshControl={refreshControl}
        >
          <PageInset.Provider value={theme.space[4]}>
            <View style={{ gap: theme.space[4], flexGrow: 1 }}>{children}</View>
          </PageInset.Provider>
        </ScrollView>
      </KeyboardRoom>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1 },
});
