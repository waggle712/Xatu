import { fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import type { Refine } from '../api';
import { FilterSheet } from '../FilterSheet';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-haptics', () => ({ selectionAsync: () => Promise.resolve() }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../shop/api', () => ({
  useCategories: () => ({
    data: [
      { slug: 'plants', nameEn: 'Plants', nameTa: 'செடிகள்' },
      { slug: 'cakes', nameEn: 'Cakes', nameTa: 'கேக்' },
    ],
  }),
}));

const onChange = jest.fn();
const show = (value: Refine = {}, fixedCategory = false) =>
  render(
    <ThemeProvider>
      <FilterSheet
        value={value}
        onChange={onChange}
        onClose={() => undefined}
        fixedCategory={fixedCategory}
      />
    </ThemeProvider>,
  );

beforeEach(async () => {
  onChange.mockClear();
  useSession.setState({ language: 'en' });
  await i18n.changeLanguage('en');
});

test('nothing changes until "Show products", then all choices go together', async () => {
  await show({ sort: 'newest' });
  await fireEvent.press(screen.getByText('Within 5 km'));
  await fireEvent.press(screen.getByText('Made to order'));
  await fireEvent.changeText(screen.getByLabelText('To', { exact: true }), '500');
  expect(onChange).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByText('Show products'));
  expect(onChange).toHaveBeenCalledWith(
    expect.objectContaining({
      sort: 'newest',
      radiusKm: 5,
      making: 'to_order',
      maxPaise: 50_000,
    }),
  );
});

test('a category is chosen on its own page of the sheet', async () => {
  await show();
  await fireEvent.press(screen.getByLabelText('Category, All categories'));
  await fireEvent.press(screen.getByText('Plants'));
  await fireEvent.press(screen.getByText('Show products'));
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ category: 'plants' }));
});

test('Reset empties the draft and keeps the order; a category page offers no category', async () => {
  await show({ sort: 'rating', inStock: true, minRating: 4 }, true);
  expect(screen.queryByText('Category')).toBeNull();
  await fireEvent.press(screen.getByText('Reset all'));
  expect(screen.queryByText('Reset all')).toBeNull();
  await fireEvent.press(screen.getByText('Show products'));
  expect(onChange).toHaveBeenCalledWith({ sort: 'rating' });
});
