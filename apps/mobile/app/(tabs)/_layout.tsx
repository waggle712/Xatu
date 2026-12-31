import { Tabs } from 'expo-router';
import { FloatingNavProvider } from '../../src/components/floatingNav';
import { guardedTab } from '../../src/components/PageGuard';
import { TabBar } from '../../src/components/TabBar';
import { useServerFlag } from '../../src/features/flags/api';
import { useCheckoutEnabled } from '../../src/features/orders/api';

export default function TabsLayout() {
  const reels = useServerFlag('reels');
  const ordering = useCheckoutEnabled();
  return (
    <FloatingNavProvider>
      <Tabs
        screenLayout={guardedTab}
        screenOptions={{ headerShown: false }}
        tabBar={(props) => <TabBar {...props} />}
      >
        <Tabs.Screen name="home" />
        <Tabs.Screen name="discover" />
        {/* Hidden (and not reachable as a tab) while the reels flag is off. */}
        <Tabs.Screen name="reels" options={reels ? {} : { href: null }} />
        <Tabs.Screen name="wishlist" />
        <Tabs.Screen name="orders" options={ordering ? {} : { href: null }} />
        <Tabs.Screen name="profile" />
        {/* "Sell": opened from Home and Profile, so it keeps the bar but has no place on it. */}
        <Tabs.Screen name="create" />
      </Tabs>
    </FloatingNavProvider>
  );
}
