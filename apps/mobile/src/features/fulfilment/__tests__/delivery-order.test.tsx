import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import type { ReactNode } from 'react';
import SellerOrdersScreen from '../../../../app/shop/(tabs)/orders';
import i18n from '../../../lib/i18n';
import { shopKeys } from '../../shop/api';
import { useSellerAction } from '../api';
import { OrderTimeline, PickupCodeCard } from '../parts';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
let mockParams: { tab?: string } = {};
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => mockParams,
}));
jest.mock('expo-audio', () => ({
  useAudioPlayer: () => ({ seekTo: jest.fn(), play: jest.fn() }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});
jest.mock('../../../components/States', () => ({
  EmptyState: () => null,
  ErrorState: () => null,
  LoadingState: () => null,
  OfflineBanner: () => null,
}));
jest.mock('../../../components/Toast', () => ({ toast: jest.fn() }));
jest.mock('../../notifications/push', () => ({ registerForPush: jest.fn() }));
jest.mock('../../../lib/analytics', () => ({ useFeatureFlag: () => true, track: jest.fn() }));
const mockRequest = jest.fn();
jest.mock('../../../lib/api', () => ({
  ...jest.requireActual('../../../lib/api'),
  apiRequest: (...args: unknown[]) => mockRequest(...args),
}));

let client: QueryClient;
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>
    <ThemeProvider>{children}</ThemeProvider>
  </QueryClientProvider>
);

const at = '2026-12-23T09:00:00.000Z';
const finished = (fulfilmentMode: 'pickup' | 'local_delivery') => ({
  status: 'completed' as const,
  fulfilmentMode,
  timeline: [
    { status: 'placed' as const, at },
    { status: 'completed' as const, at },
  ],
});

beforeEach(async () => {
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { gcTime: Infinity } },
  });
  mockRequest.mockReset().mockResolvedValue({ items: [] });
  mockParams = {};
  await i18n.changeLanguage('en');
});
afterEach(() => client.clear());

describe("the maker's order tabs", () => {
  beforeEach(() => {
    const shop = { id: 's1', status: 'active', businessName: 'Meena Clay' };
    client.setQueryData(shopKeys.mine, shop);
    mockRequest.mockImplementation((path: string) =>
      Promise.resolve(path === '/sellers/me' ? { shop } : { items: [] }),
    );
  });

  it('opens the tab it was asked for', async () => {
    mockParams = { tab: 'active' };
    await render(<SellerOrdersScreen />, { wrapper });
    expect(
      screen.getByRole('tab', { selected: true, name: i18n.t('sellerOrders.tabs.active') }),
    ).toBeTruthy();
  });

  it.each([undefined, 'nonsense'])('opens New for %s', async (tab) => {
    mockParams = { tab };
    await render(<SellerOrdersScreen />, { wrapper });
    expect(
      screen.getByRole('tab', { selected: true, name: i18n.t('sellerOrders.tabs.new') }),
    ).toBeTruthy();
  });
});

describe('words for an order that is brought to the buyer', () => {
  it.each(['en', 'ta'])('the last step and the code say delivery (%s)', async (lang) => {
    await i18n.changeLanguage(lang);
    await render(
      <>
        <OrderTimeline order={finished('local_delivery')} makerName={null} slotLabel={null} />
        <PickupCodeCard code="123456" makerName="Meena" mode="local_delivery" />
      </>,
      { wrapper },
    );
    expect(screen.getByText(i18n.t('fulfil.delivered'))).toBeTruthy();
    expect(screen.queryByText(i18n.t('fulfil.steps.completed'))).toBeNull();
    expect(screen.getByText(i18n.t('fulfil.deliveryCodeTitle'))).toBeTruthy();
    expect(screen.queryByText(i18n.t('fulfil.codeTitle'))).toBeNull();
  });

  it('a pickup order keeps the pickup words', async () => {
    await render(
      <>
        <OrderTimeline order={finished('pickup')} makerName={null} slotLabel={null} />
        <PickupCodeCard code="123456" makerName="Meena" mode="pickup" />
      </>,
      { wrapper },
    );
    expect(screen.getByText('Collected')).toBeTruthy();
    expect(screen.getByText('Your pickup code')).toBeTruthy();
  });
});

it('finishing an order makes the dashboard ask for the earnings again', async () => {
  client.setQueryData(shopKeys.earnings, { waiting: { netPaise: 1 }, onTheWayPaise: 0 });
  mockRequest.mockResolvedValue({ id: 'o1', status: 'completed' });
  const { result } = await renderHook(() => useSellerAction('o1'), { wrapper });
  await act(async () => result.current.mutate({ action: 'complete', code: '123456' }));
  await waitFor(() => expect(client.getQueryState(shopKeys.earnings)?.isInvalidated).toBe(true));
});
