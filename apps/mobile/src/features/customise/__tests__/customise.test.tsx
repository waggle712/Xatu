import { act, fireEvent, render } from '@testing-library/react-native';
import type { CustomisationView, CustomiseSettings, PublicProduct } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { Alert, type AlertButton } from 'react-native';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { BuyerRequestScreen } from '../BuyerRequestScreen';
import { CustomiseForm } from '../CustomiseForm';
import { MakerRequestScreen } from '../MakerRequestScreen';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: () => true },
}));
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});
jest.mock('../../../components/XImage', () => ({ XImage: () => null }));
let mockUpload: object = { step: 'idle' };
jest.mock('../../media/useImageUpload', () => ({
  useImageUpload: () => ({ state: mockUpload, pick: jest.fn(), reset: jest.fn() }),
}));
jest.mock('../../catalog/parts', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    Stepper: ({ label, value, onChange }: never) => {
      const p = { label, value, onChange } as unknown as {
        label: string;
        value: number;
        onChange: (n: number) => void;
      };
      return <Text onPress={() => p.onChange(p.value + 1)}>{`${p.label} ${p.value}`}</Text>;
    },
    UploadProgress: () => null,
  };
});
jest.mock('../../customs/api', () => ({
  dayFromToday: (n: number) => `2027-01-${String(n).padStart(2, '0')}`,
}));
const mockCart = jest.fn();
const mockOrdering = jest.fn(() => true);
jest.mock('../../orders/api', () => ({
  useCart: () => mockCart(),
  useCheckoutEnabled: () => mockOrdering(),
}));
const mockOne = jest.fn();
const mockMutate = { create: jest.fn(), accept: jest.fn(), offer: jest.fn(), other: jest.fn() };
jest.mock('../api', () => {
  const step = (name: 'create' | 'accept' | 'offer' | 'other') => () => ({
    mutate: mockMutate[name],
    reset: jest.fn(),
    isPending: false,
    isError: false,
  });
  return {
    useCustomisation: () => mockOne(),
    useCreateCustomisation: step('create'),
    useAcceptOffer: step('accept'),
    useOffer: step('offer'),
    useAsk: step('other'),
    useDecline: step('other'),
    useReply: step('other'),
    useCancelCustomisation: step('other'),
  };
});

const settings: CustomiseSettings = {
  enabled: true,
  description: null,
  options: [
    {
      id: 'c',
      kind: 'colour',
      label: null,
      required: true,
      choices: [
        { id: 'red', label: 'Red', extraPaise: 0 },
        { id: 'gold', label: 'Gold', extraPaise: 5_000 },
      ],
    },
  ],
  text: { label: 'Name to engrave', maxLength: 20, required: true, extraPaise: 2_000 },
  photo: 'off',
  allowNote: true,
  feePaise: 1_000,
  minDays: 4,
  maxDays: 8,
  restrictions: 'No logos',
};
const product = {
  id: 'p1',
  title: 'Clay lamp',
  titleTa: null,
  photos: [],
  variants: [{ id: 'v1', label: null, labelTa: null, pricePaise: 15_000, stock: 0 }],
  maker: { businessName: 'Test Clay Studio' },
} as unknown as PublicProduct;

const view = (over: Partial<CustomisationView> = {}): CustomisationView => ({
  id: 'r1',
  status: 'requested',
  product: { id: 'p1', title: 'Clay lamp', titleTa: null, photo: null },
  shop: { handle: 'test', businessName: 'Test Clay Studio', areaName: null },
  buyerName: 'Kavya',
  quantity: 1,
  lines: [{ kind: 'colour', label: null, value: 'Gold', extraPaise: 5_000 }],
  note: null,
  photoUrl: null,
  neededBy: null,
  estimatePaise: 23_000,
  minDays: 4,
  maxDays: 8,
  offer: null,
  declineReason: null,
  messages: [],
  expiresAt: null,
  orderId: null,
  createdAt: '2026-12-23T05:00:00.000Z',
  ...over,
});
const offered = (over: Partial<CustomisationView> = {}) =>
  view({
    status: 'offered',
    offer: { pricePaise: 26_000, days: 6, note: null, changed: true },
    ...over,
  });
const show = (ui: ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);

describe('customise this product', () => {
  let alert: jest.SpyInstance;
  const press = async (label: string) => {
    const buttons = alert.mock.calls.at(-1)![2] as AlertButton[];
    await act(async () => buttons.find((b) => b.text === label)!.onPress!());
  };
  beforeEach(async () => {
    jest.clearAllMocks();
    mockUpload = { step: 'idle' };
    await i18n.changeLanguage('en');
    useSession.setState({ language: 'en' });
    alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockCart.mockReturnValue({ data: { lines: [] } });
  });

  it('adds up the choices, says what is missing, and sends only after the review', async () => {
    const s = await show(
      <CustomiseForm product={product} settings={settings} onPriceChanged={jest.fn()} />,
    );
    s.getByText('No logos');
    s.getByText('Still needed: Colour, Name to engrave');
    s.getByLabelText('Estimated price: ₹160'); // 150 + 10 fee
    await fireEvent.press(s.getByText('Gold, +₹50'));
    await fireEvent.changeText(s.getByLabelText(/Name to engrave/), 'Kavya');
    await fireEvent.press(s.getByText('How many 1'));
    s.getByLabelText('Estimated price: ₹460'); // (150 + 10 + 50 + 20) × 2
    s.getByText('Ready in about 4–8 days after you pay');
    expect(s.queryByText(/Still needed/)).toBeNull();

    await fireEvent.press(s.getByText('Check your request'));
    expect(mockMutate.create).not.toHaveBeenCalled();
    s.getByLabelText('Name to engrave: Kavya');
    s.getByText('You pay nothing now.');
    await fireEvent.press(s.getByText('Send to the maker'));
    expect(mockMutate.create.mock.calls[0][0].input).toEqual({
      productId: 'p1',
      variantId: 'v1',
      quantity: 2,
      choices: { c: 'gold' },
      text: 'Kavya',
      expectedTotalPaise: 46_000,
    });
  });

  it('shows the photo the buyer picked, in the form and in the review', async () => {
    // A buyer's photo is private: the server sends no public picture for it.
    mockUpload = {
      step: 'ready',
      asset: { id: 'm1', purpose: 'request_photo', status: 'ready', image: null },
      uri: 'file:///picked.jpg',
    };
    const s = await show(
      <CustomiseForm
        product={product}
        settings={{ ...settings, photo: 'optional' }}
        onPriceChanged={jest.fn()}
      />,
    );
    expect(s.getByLabelText('A photo to copy from').props.source).toEqual({
      uri: 'file:///picked.jpg',
    });
    await fireEvent.press(s.getByText('Gold, +₹50'));
    await fireEvent.changeText(s.getByLabelText(/Name to engrave/), 'Kavya');
    await fireEvent.press(s.getByText('30 days'));
    await fireEvent.press(s.getByText('Check your request'));
    s.getByText('Needed by 30 Jan');
    s.getByLabelText('A photo to copy from');
    await fireEvent.press(s.getByText('Send to the maker'));
    expect(mockMutate.create.mock.calls[0][0].input).toMatchObject({ photoId: 'm1' });
  });

  it('lets the buyer pay only after confirming the price the maker sent', async () => {
    mockOne.mockReturnValue({ data: offered(), refetch: jest.fn() });
    mockCart.mockReturnValue({ data: { lines: [{}] } });
    const s = await show(<BuyerRequestScreen id="r1" />);
    s.getByText('The estimate was ₹230');
    await fireEvent.press(s.getByText('Accept and pay ₹260'));
    expect(mockMutate.accept).not.toHaveBeenCalled();
    expect(alert.mock.calls[0][1]).toContain('Other items in your bag will be removed.');
    await press('Go to payment');
    const [sent, then] = mockMutate.accept.mock.calls[0];
    expect(sent.offer).toEqual({ pricePaise: 26_000, days: 6 });
    then.onSuccess({ variantId: 'v9', orderId: null });
    expect(router.push).toHaveBeenLastCalledWith('/checkout');
    then.onSuccess({ variantId: null, orderId: 'o1' });
    expect(router.push).toHaveBeenLastCalledWith('/order/o1');
  });

  it('while ordering is off, says so in place of a pay button that could only fail', async () => {
    mockOrdering.mockReturnValueOnce(false);
    mockOne.mockReturnValue({ data: offered(), refetch: jest.fn() });
    const s = await show(<BuyerRequestScreen id="r1" />);
    s.getByText('The estimate was ₹230');
    s.getByText('You can order in the app soon. Until then, ask the maker in a message.');
    expect(s.queryByText(/pay ₹/)).toBeNull();
  });

  it('offers no payment while the maker is still deciding, or after it is ordered', async () => {
    mockOne.mockReturnValue({ data: view(), refetch: jest.fn() });
    const waiting = await show(<BuyerRequestScreen id="r1" />);
    waiting.getByText('With the maker');
    expect(waiting.queryByText(/pay ₹/)).toBeNull();
    mockOne.mockReturnValue({
      data: offered({ status: 'ordered', orderId: 'o1' }),
      refetch: jest.fn(),
    });
    const paid = await show(<BuyerRequestScreen id="r1" />);
    expect(paid.queryByText(/pay ₹/)).toBeNull();
    expect(paid.queryByText('Cancel this request')).toBeNull();
    await fireEvent.press(paid.getByText('View your order'));
    expect(router.push).toHaveBeenLastCalledWith('/order/o1');
  });

  it('shows the maker what was asked, and approves or changes the price', async () => {
    mockOne.mockReturnValue({ data: view(), refetch: jest.fn() });
    const s = await show(<MakerRequestScreen id="r1" />);
    s.getByLabelText('Colour: Gold');
    await fireEvent.press(s.getByText('Approve at ₹230'));
    expect(mockMutate.offer.mock.calls[0][0].body).toEqual({ pricePaise: 23_000, days: 8 });
    await fireEvent.changeText(s.getByLabelText('Your price for everything'), '275.50');
    await fireEvent.press(s.getByText('Send new price: ₹275.50'));
    expect(mockMutate.offer.mock.calls[1][0].body.pricePaise).toBe(27_550);
    await fireEvent.changeText(s.getByLabelText('Your price for everything'), 'abc');
    expect(s.queryByText(/Approve at|Send new price/)).toBeNull();
  });

  it('says no only with a reason', async () => {
    mockOne.mockReturnValue({ data: view(), refetch: jest.fn() });
    const s = await show(<MakerRequestScreen id="r1" />);
    await fireEvent.press(s.getByText("Can't make it"));
    await fireEvent.press(s.getByText('Say no to this request'));
    expect(mockMutate.other).not.toHaveBeenCalled();
    await fireEvent.changeText(s.getByLabelText('Tell the buyer why'), ' No gold paint now ');
    await fireEvent.press(s.getByText('Say no to this request'));
    expect(mockMutate.other.mock.calls[0][0]).toEqual({ body: { reason: 'No gold paint now' } });
  });
});
