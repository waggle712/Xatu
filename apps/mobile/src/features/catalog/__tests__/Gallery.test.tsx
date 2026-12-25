import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { PublicProduct } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import type { Buy } from '../../orders/useBuy';
import { Gallery } from '../Gallery';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
jest.mock('../../social/SocialButtons', () => ({ SaveButton: () => null }));

const photo = (id: string) => ({
  id,
  width: 1000,
  height: 1000,
  blurhash: '',
  urls: { thumb: 't', card: 'c', full: 'f' },
});
const product = { id: 'p1', photos: [photo('a'), photo('b')] } as unknown as PublicProduct;
const add = jest.fn((added: () => void) => added());
const buy = {
  variant: { id: 'v', pricePaise: 45000 },
  optionLabel: () => 'Large',
  canBuy: true,
  adding: false,
  add,
} as unknown as Buy;
const open = (over: Partial<Buy> = {}) =>
  render(
    <ThemeProvider>
      <Gallery product={product} title="Clay lamp" width={400} buy={{ ...buy, ...over } as Buy} />
    </ThemeProvider>,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
});

test('a tap shows the photo full screen, with the price and the chosen option', async () => {
  await open();
  await fireEvent.press(screen.getByRole('imagebutton', { name: /Photo 2 of 2/ }));
  expect(screen.getByTestId('photo-viewer')).toBeTruthy();
  expect(screen.getByText('₹450, Large')).toBeTruthy();
});

test('adding from the full-screen photos says so there', async () => {
  await open();
  await fireEvent.press(screen.getByRole('imagebutton', { name: /Photo 1 of 2/ }));
  await fireEvent.press(screen.getByRole('button', { name: 'Add to bag' }));
  expect(add).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'Added to your bag' })).toBeTruthy();
});

test('something that cannot be bought has no add button', async () => {
  await open({ canBuy: false });
  await fireEvent.press(screen.getByRole('imagebutton', { name: /Photo 1 of 2/ }));
  expect(screen.queryByRole('button', { name: 'Add to bag' })).toBeNull();
});

test('closing goes back to the page', async () => {
  await open();
  await fireEvent.press(screen.getByRole('imagebutton', { name: /Photo 1 of 2/ }));
  await act(async () => {
    await fireEvent.press(screen.getByRole('button', { name: 'Close' }));
  });
  expect(screen.queryByTestId('photo-viewer')).toBeNull();
});
