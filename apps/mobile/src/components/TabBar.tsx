import { APP_NAME } from '@xatu/config/brand';
import type { BottomTabBarProps } from 'expo-router/tabs';
import {
  Clapperboard,
  Heart,
  House,
  type LucideIcon,
  Package,
  Search,
  UserRound,
} from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { useServerFlag } from '../features/flags/api';
import { BottomNav } from './BottomNav';

/**
 * Five places at most. While reels are open they take the third place and the wishlist is reached
 * from the heart at the top of Home and from Profile.
 */
export const visibleTabs = (reels: boolean) =>
  ['home', 'discover', reels ? 'reels' : 'wishlist', 'orders', 'profile'] as const;

const ICONS: Record<string, LucideIcon> = {
  home: House,
  discover: Search,
  reels: Clapperboard,
  wishlist: Heart,
  orders: Package,
  profile: UserRound,
};
const FILLS = new Set(['home', 'wishlist', 'profile']);

/** The buyer's bottom navigation. */
export function TabBar({ state, emitter, navigateToTab }: BottomTabBarProps) {
  const { t } = useTranslation();
  const reels = useServerFlag('reels');
  const names = visibleTabs(reels).filter((name) => state.routes.some((r) => r.name === name));
  return (
    <BottomNav
      items={names.map((name) => ({
        key: name,
        label: t(`tabs.${name}`, { app: APP_NAME }),
        icon: ICONS[name] ?? House,
        fills: FILLS.has(name),
      }))}
      current={state.routes[state.index]?.name}
      onDark={state.routes[state.index]?.name === 'reels'}
      onSelect={(name, focused) => {
        const route = state.routes.find((r) => r.name === name)!;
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
