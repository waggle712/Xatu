import { Tabs } from 'expo-router';
import { TabBar } from '../../src/components/TabBar';
import { useServerFlag } from '../../src/features/flags/api';

export default function TabsLayout() {
  const reels = useServerFlag('reels');
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      <Tabs.Screen name="home" />
      <Tabs.Screen name="discover" />
      {/* Hidden (and not reachable as a tab) while the reels flag is off. */}
      <Tabs.Screen name="reels" options={reels ? {} : { href: null }} />
      <Tabs.Screen name="create" />
      <Tabs.Screen name="wishlist" />
      <Tabs.Screen name="profile" />
    </Tabs>
  );
}
