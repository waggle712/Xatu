import { useTheme } from '@xatu/ui';
import type { ReactElement, ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  type RefreshControlProps,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

/** Page shell: Ivory surface, safe area, 16px side margin, keyboard-aware scrolling. */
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
  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: theme.colors.surface }]}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[styles.content, { padding: theme.space[4], gap: theme.space[6] }]}
          keyboardShouldPersistTaps="always"
          keyboardDismissMode="on-drag"
          refreshControl={refreshControl}
        >
          <View style={{ gap: theme.space[4], flexGrow: 1 }}>{children}</View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flexGrow: 1 },
});
