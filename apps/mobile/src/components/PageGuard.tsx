import { Button, useTheme } from '@xatu/ui';
import { router } from 'expo-router';
import { Component, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Sentry } from '../lib/sentry';
import { EmptyState } from './States';

/**
 * A fault while drawing a page stays on that page: it says so and offers another try, and the
 * rest of the app keeps working. Without this the whole app closes. The fault is reported.
 */
export class PageGuard extends Component<
  {
    children: ReactNode;
    /** Offer the way to Home (pages without the bottom menu). */ home?: boolean;
  },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: { componentStack?: string | null }) {
    Sentry.captureException(error, {
      contexts: { react: { componentStack: info.componentStack ?? '' } },
    });
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return <FaultPage home={this.props.home} onRetry={() => this.setState({ failed: false })} />;
  }
}

function FaultPage({ home, onRetry }: { home?: boolean; onRetry: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.surface }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}>
        <EmptyState
          art="error"
          live
          title={t('states.faultTitle')}
          body={t('states.faultBody')}
          action={
            <View style={{ gap: theme.space[2] }}>
              <Button label={t('states.retry')} onPress={onRetry} />
              {home ? (
                <Button
                  variant="secondary"
                  label={t('states.goHome')}
                  onPress={() => router.dismissTo('/home')}
                />
              ) : null}
            </View>
          }
        />
      </ScrollView>
    </SafeAreaView>
  );
}

/** `screenLayout` for a navigator: each of its pages gets its own guard. */
export const guardedPage = ({ children }: { children: ReactElement }) => (
  <PageGuard home>{children}</PageGuard>
);
export const guardedTab = ({ children }: { children: ReactElement }) => (
  <PageGuard>{children}</PageGuard>
);
