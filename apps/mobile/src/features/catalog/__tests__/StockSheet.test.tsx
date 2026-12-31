import { act, fireEvent, render } from '@testing-library/react-native';
import type { SellerProductCard } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { ApiRequestError } from '../../../lib/api';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { StockSheet } from '../StockSheet';

const mockSave = jest.fn();
const mockRefetch = jest.fn();
let mockStock = 3;
const mockProduct = () => ({
  id: 'p1',
  variants: [
    { id: 'v1', label: null, labelTa: null, attributes: {}, pricePaise: 100, stock: mockStock },
  ],
});
jest.mock('../api', () => ({
  useSetStock: () => ({ mutateAsync: mockSave }),
  useSellerProduct: () => ({ data: mockProduct(), isError: false, refetch: mockRefetch }),
}));
jest.mock('../../../components/Sheet', () => {
  const { View } = jest.requireActual('react-native');
  return { Sheet: View };
});

const card = { id: 'p1', title: 'Clay pot', titleTa: null } as unknown as SellerProductCard;
const show = async () => {
  const s = await render(
    <ThemeProvider>
      <StockSheet product={card} onClose={jest.fn()} />
    </ThemeProvider>,
  );
  await act(async () => undefined);
  return s;
};
const pause = () => act(async () => void (await jest.advanceTimersByTimeAsync(600)));
const more = () => `${i18n.t('catalog.details.more')}, ${i18n.t('catalog.details.stock')}`;

beforeEach(async () => {
  jest.useFakeTimers();
  mockStock = 3;
  mockSave.mockReset().mockResolvedValue({});
  mockRefetch.mockReset().mockImplementation(async () => ({ data: mockProduct() }));
  useSession.setState({ language: 'en' });
  await i18n.changeLanguage('en');
});
afterEach(() => jest.useRealTimers());

describe('changing stock from the list', () => {
  it('saves quick taps once, against the number the maker saw', async () => {
    const s = await show();
    await fireEvent.press(s.getByLabelText(more()));
    await fireEvent.press(s.getByLabelText(more()));
    expect(mockSave).not.toHaveBeenCalled();
    await pause();
    expect(mockSave.mock.calls).toEqual([[{ variantId: 'v1', stock: 5, stockBefore: 3 }]]);
    expect(s.getByText(i18n.t('catalog.save.saved'))).toBeTruthy();
  });

  it('marks it sold out in one tap, and saves even if the sheet is closed at once', async () => {
    const s = await show();
    await fireEvent.press(s.getByText(i18n.t('catalog.stock.none')));
    await s.unmount();
    expect(mockSave).toHaveBeenCalledWith({ variantId: 'v1', stock: 0, stockBefore: 3 });
    await pause();
    expect(mockSave).toHaveBeenCalledTimes(1);
  });

  it('shows the real number when one was sold meanwhile, and changes nothing', async () => {
    const s = await show();
    mockSave.mockRejectedValueOnce(new ApiRequestError(409, 'stock_changed', 'x'));
    await fireEvent.press(s.getByLabelText(more()));
    mockStock = 2;
    await pause();
    expect(s.getByText(i18n.t('errors.codes.stock_changed'))).toBeTruthy();
    expect(s.getByText('2')).toBeTruthy();
    expect(mockSave).toHaveBeenCalledTimes(1);
    // The next change starts from the real number.
    await fireEvent.press(s.getByLabelText(more()));
    await pause();
    expect(mockSave).toHaveBeenLastCalledWith({ variantId: 'v1', stock: 3, stockBefore: 2 });
  });
});
