import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReelView } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import i18n from '../../../lib/i18n';
import { ReelRail } from '../ReelRail';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-haptics', () => ({
  selectionAsync: () => Promise.resolve(),
  impactAsync: () => Promise.resolve(),
  ImpactFeedbackStyle: { Light: 'light' },
}));

const reel = {
  id: 'r1',
  caption: 'Repotting day',
  coverUrl: 'c',
  shop: { businessName: 'Green Leaf', handle: 'green', verified: true },
  products: [{ id: 'p1', title: 'Money plant', titleTa: null, priceFromPaise: '19900' }],
} as unknown as ReelView;
const show = (reels: ReelView[], about?: string) =>
  render(
    <ThemeProvider>
      <ReelRail title="See it in a reel" reels={reels} about={about} />
    </ThemeProvider>,
  );

beforeEach(() => i18n.changeLanguage('en'));

test('a reel shows what is tagged in it and opens it', async () => {
  await show([reel]);
  expect(screen.getByText('from ₹199')).toBeTruthy();
  await fireEvent.press(
    screen.getByRole('link', { name: 'Play the reel with Money plant, by Green Leaf' }),
  );
  expect(router.push).toHaveBeenCalledWith('/reel/r1');
});

test('on a product’s own page it names that product, not the first one tagged', async () => {
  const jam = { id: 'p2', title: 'Mango jam', titleTa: null, priceFromPaise: '24000' };
  const two = { ...reel, products: [reel.products[0], jam] } as unknown as ReelView;
  await show([two], 'p2');
  expect(screen.getByText('Mango jam')).toBeTruthy();
  expect(screen.queryByText('Money plant')).toBeNull();
});

test('with no reels there is no heading either', async () => {
  await show([]);
  expect(screen.queryByText('See it in a reel')).toBeNull();
});
