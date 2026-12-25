import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReelView } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { ProductStrip } from '../ProductStrip';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
const mockTap = jest.fn((..._a: unknown[]) => Promise.resolve());
jest.mock('../api', () => ({ postProductTap: (...a: unknown[]) => mockTap(...a) }));

const REEL = '00000000-0000-4000-8000-000000000001';
const product = (over: Partial<ReelView['products'][number]> = {}) => ({
  id: '00000000-0000-4000-8000-0000000000aa',
  title: 'Clay diya set',
  titleTa: 'களிமண் விளக்கு',
  priceFromPaise: '45000',
  imageUrl: null,
  rating: { average: 4.6, count: 38 },
  ...over,
});
const wrap = (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  useSession.setState({ language: 'en' });
});

describe('ProductStrip', () => {
  it('is hidden when the reel has no products', async () => {
    await wrap(<ProductStrip reelId={REEL} products={[]} deviceId="device-1234" />);
    expect(screen.queryByTestId('product-strip')).toBeNull();
  });

  it('shows the title, price and rating', async () => {
    await wrap(<ProductStrip reelId={REEL} products={[product()]} deviceId="device-1234" />);
    expect(screen.getByText('Clay diya set')).toBeTruthy();
    expect(screen.getByText('★ 4.6 (38)')).toBeTruthy();
    expect(screen.getByText(/450/)).toBeTruthy();
  });

  it('hides the rating when there is none yet', async () => {
    await wrap(
      <ProductStrip
        reelId={REEL}
        products={[product({ rating: { average: null, count: 0 } })]}
        deviceId="device-1234"
      />,
    );
    expect(screen.queryByText(/★/)).toBeNull();
  });

  it('uses the Tamil title in Tamil', async () => {
    useSession.setState({ language: 'ta' });
    await i18n.changeLanguage('ta');
    await wrap(<ProductStrip reelId={REEL} products={[product()]} deviceId="device-1234" />);
    expect(screen.getByText('களிமண் விளக்கு')).toBeTruthy();
  });

  it('posts the tap before opening the product', async () => {
    await wrap(<ProductStrip reelId={REEL} products={[product()]} deviceId="device-1234" />);
    await fireEvent.press(screen.getByText('Clay diya set'));
    expect(mockTap).toHaveBeenCalledWith(REEL, product().id, 'device-1234');
    expect(router.push).toHaveBeenCalledWith(`/p/${product().id}`);
    expect(mockTap.mock.invocationCallOrder[0]!).toBeLessThan(
      (router.push as jest.Mock).mock.invocationCallOrder[0]!,
    );
  });
});
