import { Tabs } from 'expo-router';
import { FloatingNavProvider } from '../../../src/components/floatingNav';
import { MakerTabBar } from '../../../src/features/shop/MakerTabBar';

/** The maker's side has its own navigation: buying and selling are two different jobs. */
export default function MakerTabsLayout() {
  return (
    <FloatingNavProvider>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <MakerTabBar {...props} />}>
        <Tabs.Screen name="index" />
        <Tabs.Screen name="orders" />
        <Tabs.Screen name="products" />
        <Tabs.Screen name="earnings" />
        <Tabs.Screen name="manage" />
      </Tabs>
    </FloatingNavProvider>
  );
}
