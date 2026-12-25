import type { BottomTabBarProps } from 'expo-router/tabs';
import { ClipboardList, House, type LucideIcon, Shapes, Store, Wallet } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { BottomNav } from '../../components/BottomNav';
import { useSellerOrders } from '../fulfilment/api';
import { useMyShop } from './api';

const TABS: { name: string; key: string; icon: LucideIcon }[] = [
  { name: 'index', key: 'home', icon: House },
  { name: 'orders', key: 'orders', icon: ClipboardList },
  { name: 'products', key: 'products', icon: Shapes },
  { name: 'earnings', key: 'earnings', icon: Wallet },
  { name: 'manage', key: 'shop', icon: Store },
];

/** The maker's own bottom navigation; orders waiting for a reply are counted on it. */
export function MakerTabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { t } = useTranslation();
  const shop = useMyShop();
  const fresh = useSellerOrders('new');
  // Without a shop there is nothing to move between, only the way to open one.
  if (!shop.data) return null;
  return (
    <BottomNav
      items={TABS.map(({ name, key, icon }) => ({
        key: name,
        label: t(`v.maker.tabs.${key}`),
        icon,
        fills: name === 'index',
        badge: name === 'orders' ? fresh.data?.length : undefined,
      }))}
      current={state.routes[state.index]?.name}
      onSelect={(name, focused) => {
        const route = state.routes.find((r) => r.name === name);
        if (!route) return;
        const event = emitter.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        });
        if (!focused && !event.defaultPrevented) navigateToTab(route.key);
      }}
    />
  );
}
