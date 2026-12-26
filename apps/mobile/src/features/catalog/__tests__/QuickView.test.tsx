import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { PublicProduct } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { ApiRequestError } from '../../../lib/api';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { ProductQuickView } from '../QuickView';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
jest.mock('expo-haptics', () => ({
  notificationAsync: () => Promise.resolve(),
  selectionAsync: () => Promise.resolve(),
  impactAsync: () => Promise.resolve(),
  NotificationFeedbackType: { Success: 'success' },
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../social/SocialButtons', () => ({ SaveButton: () => null }));
jest.mock('../../trust/api', () => ({ useProductReviews: () => ({ data: undefined }) }));
jest.mock('../../flags/api', () => ({ useServerFlag: () => false }));
const mockQuery = jest.fn();
jest.mock('../api', () => ({ usePublicProduct: () => mockQuery() }));
const mockSet = jest.fn();
const mockCart = jest.fn();
const mockOther = jest.fn();
jest.mock('../../orders/api', () => ({
  useCheckoutEnabled: () => true,
  useCart: () => ({ data: mockCart() }),
  useSetCartItem: () => ({ mutate: mockSet, isPending: false }),
  otherSellerOf: () => mockOther(),
}));

const product = {
  id: 'p1',
  title: 'Clay lamp',
  titleTa: 'களிமண் விளக்கு',
  photos: [],
  madeToOrder: false,
  leadTimeDays: null,
  variants: [
    { id: 'small', label: 'Small', labelTa: null, pricePaise: 25000, stock: 0 },
    { id: 'large', label: 'Large', labelTa: null, pricePaise: 45000, stock: 3 },
  ],
  maker: { handle: 'kala', businessName: 'Kala Crafts', verified: false, acceptingOrders: true },
} as unknown as PublicProduct;
const subject = {
  id: 'p1',
  title: 'Clay lamp',
  titleTa: null,
  imageUrl: null,
  priceFromPaise: '25000',
};
const onClose = jest.fn();
const open = () =>
  render(
    <ThemeProvider>
      <ProductQuickView subject={subject} source="reel" onClose={onClose} />
    </ThemeProvider>,
  );
const lastCall = () => mockSet.mock.calls.at(-1)!;

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  useSession.setState({ status: 'signedIn', language: 'en' });
  mockQuery.mockReturnValue({ data: product });
  mockCart.mockReturnValue({ lines: [] });
  mockOther.mockReturnValue(null);
});

describe('ProductQuickView', () => {
  it('starts on an option that can be bought and stays open after adding it', async () => {
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to bag' }));
    expect(lastCall()[0]).toEqual({ variantId: 'large', quantity: 1, replaceCart: false });
    expect(screen.queryByText('Added to your bag')).toBeNull();
    await act(async () => lastCall()[1].onSuccess());
    expect(screen.getByText('Added to your bag')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByText('View bag'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/bag');
  });

  it('a sold out option can be looked at but not bought', async () => {
    await open();
    await fireEvent.press(screen.getByText('Small'));
    expect(screen.queryByRole('button', { name: 'Add to bag' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Sold out' })).toBeDisabled();
  });

  it('adds to what is in the bag already', async () => {
    mockCart.mockReturnValue({ lines: [{ variantId: 'large', quantity: 2 }] });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to bag' }));
    expect(lastCall()[0]).toMatchObject({ quantity: 3 });
  });

  it('asks before it empties a bag from another maker', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockOther.mockReturnValue({ businessName: 'Priya’s Bakes' });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Add to bag' }));
    await act(async () => lastCall()[1].onError(new Error('other')));
    expect(mockSet).toHaveBeenCalledTimes(1);
    await act(async () =>
      alert.mock.calls[0]![2]!.find((b) => b.style === 'destructive')!.onPress!(),
    );
    expect(lastCall()[0]).toMatchObject({ replaceCart: true, quantity: 1 });
  });

  it('keeps one sheet from loading to the product (an iPhone drops a second one)', async () => {
    mockQuery.mockReturnValue({ data: undefined });
    const { rerender } = await open();
    const sheet = screen.getByTestId('quick-view');
    mockQuery.mockReturnValue({ data: product });
    await rerender(
      <ThemeProvider>
        <ProductQuickView subject={subject} source="reel" onClose={onClose} />
      </ThemeProvider>,
    );
    expect(screen.getByRole('button', { name: 'Add to bag' })).toBeTruthy();
    expect(screen.getByTestId('quick-view')).toBe(sheet);
  });

  it('closes first, then opens the full page, the bag or sign-in', async () => {
    const { unmount } = await open();
    await fireEvent.press(screen.getByText('View full details'));
    expect(onClose.mock.invocationCallOrder[0]!).toBeLessThan(
      (router.push as jest.Mock).mock.invocationCallOrder[0]!,
    );
    expect(router.push).toHaveBeenCalledWith('/p/p1');
    await unmount();

    useSession.setState({ status: 'signedOut' });
    await open();
    await fireEvent.press(screen.getByRole('button', { name: 'Buy now' }));
    expect(mockSet).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenLastCalledWith('/welcome');
  });

  it('shows what the reel knew while it loads, and says when the product is gone', async () => {
    mockQuery.mockReturnValue({ data: undefined, isError: false, error: null });
    const { unmount } = await open();
    expect(screen.getByText('Clay lamp')).toBeTruthy();
    expect(screen.getByText('from ₹250')).toBeTruthy();
    await unmount();
    mockQuery.mockReturnValue({
      data: undefined,
      isError: true,
      error: new ApiRequestError(404, 'product_not_found', 'gone'),
    });
    await open();
    expect(screen.queryByRole('button', { name: 'Add to bag' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });
});
