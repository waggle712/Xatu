import { fireEvent, render, screen } from '@testing-library/react-native';
import type { CollectionView } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import { CollectionPhoto } from '../CollectionPhoto';

jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});

const product = (id: string, title: string, x: number | null) => ({
  id,
  title,
  titleTa: null,
  priceFromPaise: '35000',
  hasOptions: false,
  imageUrl: null,
  shopName: 'Kala Crafts',
  x,
  y: x,
});
const collection = {
  id: 'c1',
  titleEn: 'A corner to read in',
  titleTa: null,
  photo: {
    id: 'm1',
    width: 1200,
    height: 900,
    blurhash: '',
    urls: { thumb: 't', card: 'c', full: 'f' },
  },
  products: [product('p1', 'Lamp', 0.2), product('p2', 'Cushion', 0.8), product('p3', 'Rug', null)],
} as unknown as CollectionView;

beforeEach(() => i18n.changeLanguage('en'));

test('a dot opens a label, and the label opens the product', async () => {
  const onProduct = jest.fn();
  await render(
    <ThemeProvider>
      <CollectionPhoto collection={collection} width={400} onProduct={onProduct} />
    </ThemeProvider>,
  );
  // A product without a place in the photo has no dot.
  expect(screen.queryByLabelText('Rug, ₹350')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Lamp, ₹350'));
  expect(onProduct).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText('See Lamp, ₹350'));
  expect(onProduct).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }));
});

test('one label at a time; the photo closes it before it opens the page', async () => {
  const onPhoto = jest.fn();
  await render(
    <ThemeProvider>
      <CollectionPhoto
        collection={collection}
        width={400}
        onProduct={() => undefined}
        onPhoto={onPhoto}
      />
    </ThemeProvider>,
  );
  await fireEvent.press(screen.getByLabelText('Lamp, ₹350'));
  await fireEvent.press(screen.getByLabelText('Cushion, ₹350'));
  expect(screen.queryByLabelText('See Lamp, ₹350')).toBeNull();
  const photo = screen.getByLabelText('A corner to read in, 3 products');
  await fireEvent.press(photo);
  expect(onPhoto).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('See Cushion, ₹350')).toBeNull();
  await fireEvent.press(photo);
  expect(onPhoto).toHaveBeenCalled();
});
