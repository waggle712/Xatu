import { renderHook } from '@testing-library/react-native';
import { visibleTabs } from '../../../components/TabBar';
import { useFulfilmentEnabled } from '../../fulfilment/api';
import { useNotificationsEnabled } from '../../notifications/api';
import { useCheckoutEnabled } from '../api';

let mockServer: string[] = [];
let mockBuild: string[] = [];
jest.mock('../../flags/api', () => ({ useServerFlag: (k: string) => mockServer.includes(k) }));
jest.mock('../../../lib/analytics', () => ({
  useFeatureFlag: (k: string) => mockBuild.includes(k),
  track: jest.fn(),
}));

const all = async () => {
  const { result } = await renderHook(() => ({
    checkout: useCheckoutEnabled(),
    maker: useFulfilmentEnabled(),
    alerts: useNotificationsEnabled(),
  }));
  return result.current;
};

describe('ordering opens from the server', () => {
  beforeEach(() => {
    mockServer = [];
    // What a store build has without any analytics key.
    mockBuild = ['catalog', 'discovery', 'social', 'seller_onboarding'];
  });

  it('a store build starts with no bag, checkout or maker orders', async () => {
    expect(await all()).toEqual({ checkout: false, maker: false, alerts: false });
  });

  it('shop chat brings the notifications inbox without opening orders', async () => {
    mockServer = ['shop_chat'];
    expect(await all()).toEqual({ checkout: false, maker: false, alerts: true });
  });

  it('online_orders opens buying and the maker side in the same build', async () => {
    mockServer = ['online_orders'];
    expect(await all()).toEqual({ checkout: true, maker: true, alerts: true });
  });
});

describe('the buyer tabs', () => {
  it('have an Orders place only once people can order', () => {
    expect(visibleTabs(true, true)).toEqual(['home', 'discover', 'reels', 'orders', 'profile']);
    expect(visibleTabs(true, false)).toEqual(['home', 'discover', 'reels', 'wishlist', 'profile']);
    expect(visibleTabs(false, false)).toEqual(['home', 'discover', 'wishlist', 'profile']);
  });
});
