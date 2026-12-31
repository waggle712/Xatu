import { render, screen, within } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import { gridSize, ProductTile, type TileProduct } from '../ProductTile';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('../../../components/XImage', () => ({ XImage: () => null }));
jest.mock('../../../components/varor', () => {
  const { Text, View } = jest.requireActual('react-native');
  return {
    Press: View,
    RatingPill: () => null,
    Tag: ({ label }: { label: string }) => <Text>{label}</Text>,
  };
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

async function open(inStock: boolean, more: Partial<TileProduct> = {}) {
  await i18n.changeLanguage('en');
  await render(
    <ThemeProvider>
      <ProductTile item={{ ...item(inStock), ...more }} width={160} position={0} source="feed" />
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

it('says on the photo whether it is ready or made to order', async () => {
  await open(true, { madeToOrder: false });
  expect(within(screen.getByTestId('tile-photo')).getByText('In stock')).toBeTruthy();
  expect(screen.queryByText('Sold out')).toBeNull();
  await screen.unmount();
  await open(true, { madeToOrder: true });
  expect(within(screen.getByTestId('tile-photo')).getByText('Made to order')).toBeTruthy();
  expect(screen.getByLabelText(/Made to order/)).toBeTruthy();
  expect(screen.queryByText('In stock')).toBeNull();
});

it('says nothing about stock when the list does not tell', async () => {
  await open(true);
  expect(screen.queryByText('In stock')).toBeNull();
  expect(screen.queryByText('Made to order')).toBeNull();
  expect(screen.queryByText('Sold out')).toBeNull();
});

it('says how long it takes to make and how far away the maker is', async () => {
  await open(true, { madeToOrder: true, leadTimeDays: 2, distanceKm: 2.5 });
  expect(screen.getByText('Ready in 2 days, 2.5 km')).toBeTruthy();
  expect(screen.getByLabelText(/Ready in 2 days, 2.5 km/)).toBeTruthy();
});

it('does not guess the days when the server does not send them', async () => {
  await open(true, { madeToOrder: true, distanceKm: 0.4 });
  expect(screen.getByText('under 1 km')).toBeTruthy();
  expect(screen.queryByText(/Ready in/)).toBeNull();
});

it('says nothing about making for a ready or a sold-out product', async () => {
  await open(true, { madeToOrder: false, distanceKm: 3 });
  expect(screen.getByText('3 km')).toBeTruthy();
  await screen.unmount();
  await open(false, { madeToOrder: true, leadTimeDays: 2 });
  expect(screen.queryByText(/Ready in/)).toBeNull();
});

describe('how many products stand in a row', () => {
  // The room between Home's side margins on a common phone.
  const PHONE = 379;

  it('is three on Home and two in the other lists', () => {
    expect(gridSize(PHONE, true).columns).toBe(3);
    expect(gridSize(PHONE).columns).toBe(2);
  });

  it('never makes the row wider than the page', () => {
    for (const width of [288, 328, PHONE, 688]) {
      for (const dense of [true, false]) {
        const { columns, tile, gap } = gridSize(width, dense);
        expect(columns * tile + (columns - 1) * gap).toBeLessThanOrEqual(width);
      }
    }
  });

  it('goes back to two for large text and very small phones', () => {
    expect(gridSize(PHONE, true, 1.5).columns).toBe(2);
    expect(gridSize(288, true).columns).toBe(2);
  });
});
