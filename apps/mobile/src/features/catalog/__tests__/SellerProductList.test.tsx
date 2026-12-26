import { render } from '@testing-library/react-native';
import type { SellerProductCard } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import { SellerProductList } from '../ProductLists';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});

const card = (over: Partial<SellerProductCard>) =>
  ({
    id: 'p1',
    title: 'Banana jam',
    titleTa: null,
    status: 'draft',
    photo: null,
    fromPricePaise: 0,
    hasOptions: false,
    totalStock: 0,
    madeToOrder: false,
    ...over,
  }) as unknown as SellerProductCard;
const show = (p: SellerProductCard) =>
  render(
    <ThemeProvider>
      <SellerProductList products={[p]} />
    </ThemeProvider>,
  );

beforeEach(() => i18n.changeLanguage('en'));

describe('the maker’s product list', () => {
  it('does not call a draft without a price sold out', async () => {
    const s = await show(card({}));
    expect(s.queryByText(i18n.t('catalog.soldOut'), { exact: false })).toBeNull();
  });

  it('says sold out for a priced product with nothing left', async () => {
    const s = await show(card({ status: 'active', fromPricePaise: 15000 }));
    expect(s.getByText(i18n.t('catalog.soldOut'), { exact: false })).toBeTruthy();
  });
});
