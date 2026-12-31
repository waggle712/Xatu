import { render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import type { ComponentType } from 'react';
import { Text } from 'react-native';
import i18n from '../../../lib/i18n';
import type * as Gate from '../OrderingGate';
import { whileOrdering } from '../OrderingGate';

let mockBuyers = false;
let mockMakers = false;
let mockPending = false;
jest.mock('../api', () => ({
  ...jest.requireActual('../api'),
  useCheckoutEnabled: () => mockBuyers,
}));
jest.mock('../../fulfilment/api', () => ({
  ...jest.requireActual('../../fulfilment/api'),
  useFulfilmentEnabled: () => mockMakers,
}));
jest.mock('../../flags/api', () => ({
  useServerFlags: () => ({ isPending: mockPending }),
  useServerFlag: () => false,
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true },
  useLocalSearchParams: () => ({ id: 'o1' }),
  useFocusEffect: () => undefined,
}));

const mockGate = jest.fn();
jest.mock('../OrderingGate', () => {
  const actual = jest.requireActual<typeof Gate>('../OrderingGate');
  return {
    whileOrdering: (page: ComponentType<object>, options?: { maker?: boolean }) => {
      mockGate(page.name, options?.maker ?? false);
      return actual.whileOrdering(page, options);
    },
  };
});

const show = (Page: ComponentType<object>) =>
  render(
    <ThemeProvider>
      <Page />
    </ThemeProvider>,
  );
const shut = () => i18n.t('states.notOpenTitle');

beforeEach(async () => {
  mockBuyers = mockMakers = mockPending = false;
  await i18n.changeLanguage('en');
});

/* eslint-disable @typescript-eslint/no-require-imports -- each page is loaded by its own path */
const PAGES: [string, () => { default: ComponentType<object> }, string, boolean][] = [
  ['addresses', () => require('../../../../app/addresses'), 'AddressesScreen', false],
  ['address-new', () => require('../../../../app/address-new'), 'AddressScreen', false],
  ['review', () => require('../../../../app/review'), 'ReviewScreen', false],
  ['together/new', () => require('../../../../app/together/new'), 'NewGroupScreen', false],
  ['dispute/[id]', () => require('../../../../app/dispute/[id]'), 'DisputeScreen', false],
  ['shop/order/[id]', () => require('../../../../app/shop/order/[id]'), 'SellerOrderScreen', true],
  ['shop/earnings', () => require('../../../../app/shop/(tabs)/earnings'), 'EarningsScreen', true],
];
/* eslint-enable @typescript-eslint/no-require-imports */

describe('pages that need orders', () => {
  it.each(PAGES)('%s stays shut while ordering is off', async (_path, load, name, maker) => {
    const page = load().default;
    expect(mockGate).toHaveBeenCalledWith(name, maker);
    const s = await show(page);
    expect(s.getByText(shut())).toBeTruthy();
  });

  it('opens each kind of page with its own switch', async () => {
    const Page = () => <Text>inside</Text>;
    const Buyer = whileOrdering(Page);
    const Maker = whileOrdering(Page, { maker: true });
    mockBuyers = true;
    const buyer = await show(Buyer);
    expect(buyer.getByText('inside')).toBeTruthy();
    await buyer.unmount();
    const closed = await show(Maker);
    expect(closed.queryByText('inside')).toBeNull();
    await closed.unmount();
    mockMakers = true;
    const maker = await show(Maker);
    expect(maker.getByText('inside')).toBeTruthy();
  });

  it('does not say "not open" before the switch has been read', async () => {
    mockPending = true;
    const s = await show(whileOrdering(() => <Text>inside</Text>));
    expect(s.queryByText(shut())).toBeNull();
    expect(s.queryByText('inside')).toBeNull();
  });
});
