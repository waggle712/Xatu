import { fireEvent, render, screen } from '@testing-library/react-native';
import type { SellerOrderView } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import SellerOrderScreen from '../../../../app/shop/order/[id]';
import i18n from '../../../lib/i18n';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn() },
  useLocalSearchParams: () => ({ id: 'o1' }),
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});
jest.mock('../../../components/ScreenHeader', () => ({ ScreenHeader: () => null }));
jest.mock('../../../components/Screen', () => {
  const { View } = jest.requireActual('react-native');
  return { Screen: View };
});
jest.mock('../../../components/States', () => ({
  EmptyState: () => null,
  ErrorState: () => null,
  LoadingState: () => null,
  OfflineBanner: () => null,
}));
jest.mock('../../../components/varor', () => ({ Tag: () => null }));
jest.mock('../../../components/Toast', () => ({ toast: jest.fn() }));
jest.mock('../../customise/parts', () => ({ AgreedCard: () => null }));
const mockAct = jest.fn();
let mockOrder: unknown;
jest.mock('../api', () => ({
  attemptsLeft: () => null,
  useSellerAction: () => ({ mutate: mockAct, isPending: false, isError: false, error: null }),
  useSellerOrder: () => ({ isPending: false, isError: false, error: null, data: mockOrder }),
}));

const order = (actions: SellerOrderView['actions']) =>
  ({
    id: 'o1',
    code: 'XT-AAAAAA',
    status: 'accepted',
    fulfilmentMode: 'pickup',
    items: [],
    subtotalPaise: 15_000,
    deliveryFeePaise: 0,
    totalPaise: 15_000,
    timeline: [],
    actions,
    pickupSlot: null,
    note: null,
    respondBy: null,
    createdAt: '2026-12-23T03:00:00.000Z',
  }) as unknown as SellerOrderView;

async function open(actions: SellerOrderView['actions']) {
  mockOrder = order(actions);
  await render(
    <ThemeProvider>
      <SellerOrderScreen />
    </ThemeProvider>,
  );
}
const tap = (key: string) =>
  fireEvent.press(screen.getAllByRole('button', { name: i18n.t(key) }).at(-1)!);

describe("the maker's order screen", () => {
  beforeEach(() => {
    mockAct.mockClear();
    void i18n.changeLanguage('en');
  });

  it('cancelling by mistake has a way out, and nothing is sent', async () => {
    await open(['cancel']);
    await tap('sellerOrder.cancel');
    for (const r of ['out_of_stock', 'damaged', 'cannot_make_in_time', 'other']) {
      expect(
        screen.getByRole('button', { name: i18n.t(`sellerOrder.cancelReasons.${r}`) }),
      ).toBeTruthy();
    }
    await tap('sellerOrder.keep');
    expect(mockAct).not.toHaveBeenCalled();
    expect(screen.queryByTestId('choice-sheet')).toBeNull();
  });

  it('the fourth reason can be chosen', async () => {
    await open(['cancel']);
    await tap('sellerOrder.cancel');
    await tap('sellerOrder.cancelReasons.other');
    expect(mockAct.mock.calls.map((c) => c[0])).toEqual([{ action: 'cancel', reason: 'other' }]);
  });

  it('saying no to a new order works the same way', async () => {
    await open(['accept', 'reject']);
    await tap('sellerOrder.reject');
    await tap('sellerOrder.keep');
    expect(mockAct).not.toHaveBeenCalled();
    await tap('sellerOrder.reject');
    await tap('sellerOrder.reasons.other');
    expect(mockAct.mock.calls.map((c) => c[0])).toEqual([{ action: 'reject', reason: 'other' }]);
  });
});
