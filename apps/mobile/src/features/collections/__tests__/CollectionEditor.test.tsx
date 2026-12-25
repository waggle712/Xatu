import type { CollectionSellerView } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { fireEvent, render } from '@testing-library/react-native';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { CollectionEditorScreen } from '../CollectionEditor';

const image = (id: string) => ({
  id,
  width: 800,
  height: 1000,
  blurhash: 'L00000fQfQfQfQfQfQfQfQfQfQfQ',
  urls: {
    thumb: `https://x/${id}-t.jpg`,
    card: `https://x/${id}-c.jpg`,
    full: `https://x/${id}.jpg`,
  },
});
const mockProduct = (id: string, title: string, over = {}) => ({
  id,
  title,
  titleTa: null,
  fromPricePaise: 10000,
  photo: null,
  status: 'active',
  moderationStatus: 'live',
  ...over,
});
const mockProducts = [
  mockProduct('p1', 'Mango Jam'),
  mockProduct('p2', 'Soap'),
  mockProduct('p3', 'Draft', { status: 'draft' }),
];
const mockSave = jest.fn();
let mockMine: CollectionSellerView[] = [];
let mockUpload: unknown = { step: 'idle' };

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn(), push: jest.fn() },
}));
jest.mock('../../../lib/network', () => ({ useIsOnline: () => true }));
jest.mock('../../catalog/api', () => ({
  useMyProducts: () => ({ data: mockProducts, isPending: false, isError: false }),
}));
jest.mock('../../media/useImageUpload', () => ({
  useImageUpload: () => ({ state: mockUpload, pick: jest.fn(), retry: jest.fn() }),
}));
jest.mock('../api', () => ({
  useMyCollections: () => ({ data: mockMine, isPending: false, isError: false }),
  useSaveCollection: () => ({ mutate: mockSave, isPending: false, isError: false }),
}));

const open = (id: string | null) =>
  render(
    <ThemeProvider>
      <CollectionEditorScreen id={id} />
    </ThemeProvider>,
  );
const at = (x: number, y: number) => ({ nativeEvent: { locationX: x, locationY: y } });

beforeEach(async () => {
  mockSave.mockClear();
  mockMine = [];
  mockUpload = { step: 'ready', asset: { id: 'media-1', image: image('photo') }, uri: 'file://a' };
  useSession.setState({ language: 'en' });
  await i18n.changeLanguage('en');
});

test('a new photo: products get their dots one after the other and are sent as shares', async () => {
  const s = await open(null);
  expect(s.queryByLabelText('Draft')).toBeNull();
  await fireEvent.press(s.getByLabelText('Mango Jam'));
  // Jest's window is 750 wide: 718 for the photo, 898 high.
  await fireEvent.press(s.getByTestId('dot-photo'), at(359, 449));
  await fireEvent.press(s.getByLabelText('Soap'));
  await fireEvent.press(s.getByTestId('dot-photo'), at(5000, -20));
  await fireEvent.changeText(s.getByLabelText('Name of the photo'), '  For the kitchen ');
  await fireEvent.press(s.getByLabelText('Send for checking'));
  expect(mockSave).toHaveBeenCalledTimes(1);
  expect(mockSave.mock.calls[0][0]).toEqual({
    photoId: 'media-1',
    titleEn: 'For the kitchen',
    titleTa: null,
    bodyEn: '',
    bodyTa: null,
    categoryId: null,
    products: [
      { productId: 'p1', x: 0.5, y: 0.5 },
      { productId: 'p2', x: 1, y: 0 },
    ],
  });
});

test('nothing is sent with one product, or without a photo', async () => {
  const s = await open(null);
  await fireEvent.press(s.getByLabelText('Mango Jam'));
  await fireEvent.changeText(s.getByLabelText('Name of the photo'), 'For the kitchen');
  s.getByText('Choose at least two products.');
  await fireEvent.press(s.getByLabelText('Send for checking'));
  expect(mockSave).not.toHaveBeenCalled();
});

test('a saved photo keeps its picture: products can be taken out, the photo is not sent', async () => {
  mockMine = [
    {
      id: 'c1',
      titleEn: 'Home things',
      titleTa: null,
      bodyEn: '',
      bodyTa: null,
      photo: image('saved'),
      category: null,
      categoryId: 'cat-1',
      shop: null,
      status: 'live',
      heldReason: null,
      createdAt: '2026-12-26T00:00:00.000Z',
      products: ['p1', 'p2', 'gone'].map((id, i) => ({
        id,
        title: `Item ${i + 1}`,
        titleTa: null,
        imageUrl: null,
        visible: id !== 'gone',
        x: 0.2,
        y: 0.1 * i,
      })),
    },
  ];
  mockUpload = { step: 'idle' };
  const s = await open('c1');
  expect(s.queryByText('Take a photo')).toBeNull();
  await fireEvent.press(s.getByLabelText('Dot 3, Item 3'));
  await fireEvent.press(s.getByLabelText('Take out, Item 3'));
  await fireEvent.press(s.getByLabelText('Save changes'));
  const sent = mockSave.mock.calls[0][0];
  expect(sent).not.toHaveProperty('photoId');
  expect(sent.categoryId).toBe('cat-1');
  expect(sent.products).toEqual([
    { productId: 'p1', x: 0.2, y: 0 },
    { productId: 'p2', x: 0.2, y: 0.1 },
  ]);
});
