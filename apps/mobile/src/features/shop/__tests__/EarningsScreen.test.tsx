import { fireEvent, render } from '@testing-library/react-native';
import type { SellerEarnings } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import { NetworkError } from '../../../lib/api';
import { EarningsScreen } from '../EarningsScreen';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});
const mockEarnings = jest.fn();
jest.mock('../api', () => ({
  useSellerEarnings: () => mockEarnings(),
  useMyShop: () => ({
    data: { id: 's1', status: 'active', businessName: 'Meena Clay' },
    isPending: false,
    isError: false,
    refetch: jest.fn(),
  }),
}));
const mockKyc = jest.fn();
jest.mock('../../trust/api', () => ({ useKyc: () => mockKyc() }));

const parts = {
  grossPaise: 50_000,
  commissionPaise: 5_000,
  commissionGstPaise: 900,
  tcsPaise: 250,
  tdsPaise: 50,
  netPaise: 43_800,
};
const data = (over: Partial<SellerEarnings> = {}): SellerEarnings => ({
  waiting: { orders: 1, ...parts },
  underReviewOrders: 0,
  onTheWayPaise: 10_000,
  paidPaise: 20_000,
  payoutsPaused: false,
  payouts: [],
  ...over,
});
const show = (over: Partial<SellerEarnings> = {}) => {
  mockEarnings.mockReturnValue({ data: data(over), isPending: false, refetch: jest.fn() });
  return render(
    <ThemeProvider>
      <EarningsScreen />
    </ThemeProvider>,
  );
};

describe('EarningsScreen', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
    mockKyc.mockReturnValue({ data: { status: 'approved' } });
  });

  it('leads with the net amount and shows every deduction', async () => {
    const s = await show();
    s.getByText('₹538'); // 438 waiting + 100 on the way, not the buyers' ₹500
    s.getByText('₹200 paid so far');
    s.getByLabelText('Buyers paid: ₹500');
    s.getByLabelText('GST on the fee: − ₹9');
    s.getByLabelText('You get: ₹438');
    s.getByText('No payouts yet');
  });

  it('opens a payout to show how it was worked out', async () => {
    const s = await show({
      waiting: { orders: 0, ...parts },
      payouts: [
        {
          id: 'p1',
          day: '2026-12-22',
          status: 'paid',
          orders: 2,
          ...parts,
          paidAt: '2026-12-23T05:00:00.000Z',
          reference: 'UTR777',
        },
      ],
    });
    s.getByText('Paid');
    expect(s.queryByLabelText('You get: ₹438')).toBeNull();
    await fireEvent.press(s.getByText('₹438'));
    s.getByLabelText('You get: ₹438');
    s.getByText('Bank reference UTR777');
  });

  it('says when payouts are paused, orders are being checked, or the ID check is missing', async () => {
    mockKyc.mockReturnValue({ data: { status: 'not_started' } });
    const s = await show({ payoutsPaused: true, underReviewOrders: 2 });
    s.getByText(/paused payouts/);
    s.getByText(/2 orders have a problem or refund/);
    s.getByText(/ID and bank check/);
  });

  it('shows the error with a retry when it cannot load', async () => {
    const refetch = jest.fn();
    mockEarnings.mockReturnValue({ isPending: false, error: new NetworkError('x'), refetch });
    const s = await render(
      <ThemeProvider>
        <EarningsScreen />
      </ThemeProvider>,
    );
    await fireEvent.press(s.getByText('Try again'));
    expect(refetch).toHaveBeenCalled();
  });
});
