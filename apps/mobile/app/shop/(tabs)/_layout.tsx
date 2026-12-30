import { Tabs } from 'expo-router';
import { FloatingNavProvider } from '../../../src/components/floatingNav';
import { guardedTab } from '../../../src/components/PageGuard';
import { useFulfilmentEnabled } from '../../../src/features/fulfilment/api';
import { MakerTabBar } from '../../../src/features/shop/MakerTabBar';

/** The maker's side has its own navigation: buying and selling are two different jobs. */
export default function MakerTabsLayout() {
  const orders = useFulfilmentEnabled();
  return (
    <FloatingNavProvider>
      <Tabs
        screenLayout={guardedTab}
        screenOptions={{ headerShown: false }}
        tabBar={(props) => <MakerTabBar {...props} />}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen name="orders" options={orders ? {} : { href: null }} />
        <Tabs.Screen name="products" />
        <Tabs.Screen name="earnings" options={orders ? {} : { href: null }} />
        <Tabs.Screen name="manage" />
      </Tabs>
    </FloatingNavProvider>
  );
}
