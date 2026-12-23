import { render, screen, within } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import { ProductTile, type TileProduct } from '../ProductTile';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../../components/XImage', () => ({ XImage: () => null }));
jest.mock('../../../components/varor', () => {
  const { View } = jest.requireActual('react-native');
  return { Press: View, RatingPill: () => null };
});
jest.mock('../../../lib/analytics', () => ({ useFeatureFlag: () => true, track: jest.fn() }));
jest.mock('../../social/SocialButtons', () => ({ SaveButton: () => null }));
jest.mock('../../orders/api', () => ({ useCheckoutEnabled: () => true }));
jest.mock('../../orders/parts', () => ({ useQuickAdd: () => ({ pending: null, add: jest.fn() }) }));

const item = (inStock: boolean) =>
  ({
    id: 'p1',
    title: 'Clay pot',
    titleTa: null,
    fromPricePaise: 25_000,
    hasOptions: true,
    inStock,
    photo: null,
    maker: { handle: 'm', businessName: 'Test Clay Studio', verified: true },
  }) satisfies TileProduct;

async function open(inStock: boolean) {
  await i18n.changeLanguage('en');
  await render(
    <ThemeProvider>
      <ProductTile item={item(inStock)} width={160} position={0} source="feed" />
    </ThemeProvider>,
  );
}

it('"Sold out" sits on the photo, not over the maker\'s name', async () => {
  await open(false);
  const photo = within(screen.getByTestId('tile-photo'));
  expect(photo.getByText('Sold out')).toBeTruthy();
  expect(photo.queryByText(/Test Clay Studio/)).toBeNull();
  expect(screen.getByText(/Test Clay Studio/)).toBeTruthy();
});

it('says nothing about stock while it can be bought', async () => {
  await open(true);
  expect(screen.queryByText('Sold out')).toBeNull();
});
