import type { KycView, MyShop, SellerProductCard } from '@xatu/shared';
import { fireEvent, render } from '@testing-library/react-native';
import i18n from '../../../lib/i18n';
import ShopPreviewScreen from '../../../../app/shop/preview';
import { ReviewAnswer } from '../ReviewAnswer';
import { SetupList } from '../SetupList';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
const mockPush = jest.fn();
const mockDismissTo = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    push: (...a: unknown[]) => mockPush(...a),
    dismissTo: (...a: unknown[]) => mockDismissTo(...a),
  },
}));
jest.mock('../../../components/States', () => ({
  OfflineBanner: () => null,
  ErrorState: () => null,
  LoadingState: () => null,
}));
jest.mock('../../../components/XImage', () => ({ XImage: () => null }));
jest.mock('../../../components/SimplePage', () => ({ SimplePage: () => null }));
jest.mock('../../../components/PhotoPage', () => ({
  PhotoPage: (p: { children: unknown; footer: unknown }) => [p.children, p.footer],
}));
jest.mock('../../../components/BottomBar', () => ({
  BottomBar: (p: { children: unknown }) => p.children,
}));
jest.mock('../../../lib/analytics', () => ({ useFeatureFlag: () => true, track: jest.fn() }));
jest.mock('../../../lib/useRefreshByUser', () => ({ useRefreshByUser: () => ({}) }));
const mockStart = jest.fn();
jest.mock('../../catalog/ProductLists', () => ({ startNewProduct: () => mockStart() }));
let mockProducts: SellerProductCard[] | undefined;
jest.mock('../../catalog/api', () => ({ useMyProducts: () => ({ data: mockProducts }) }));
let mockKyc: Partial<KycView> | undefined;
jest.mock('../../trust/api', () => ({ useKyc: () => ({ data: mockKyc }) }));
let mockShop: MyShop;
const mockSubmit = jest.fn();
jest.mock('../api', () => ({
  useMyShop: () => ({ data: mockShop, refetch: jest.fn() }),
  useCategories: () => ({
    data: [{ id: 'c1', slug: 'clay', nameEn: 'Terracotta', nameTa: 'சுடுமண்' }],
  }),
  useShopAction: () => ({ mutate: mockSubmit, isPending: false, error: null }),
}));
jest.mock('../../discovery/ProductTile', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    TileGrid: (p: { items: { id: string; title: string }[]; source: string }) =>
      p.items.map((i) => <Text key={i.id}>{`${i.title} ${p.source}`}</Text>),
  };
});

const shop = (over: Partial<MyShop> = {}): MyShop => ({
  id: 's1',
  handle: 'meena',
  businessName: 'Meena Clay',
  categoryId: 'c1',
  storyEn: 'I shape every lamp by hand.',
  storyTa: null,
  areaName: 'Srirangam',
  city: 'Trichy',
  pincode: '620006',
  location: { lat: 10.8, lng: 78.7 },
  pickupAddressLine: '4 South Street',
  pickupLandmark: null,
  openingHours: { mon: [{ open: '09:00', close: '18:00' }] } as MyShop['openingHours'],
  pickupAvailable: true,
  localDelivery: false,
  localDeliveryFeePaise: 0,
  cover: null,
  status: 'draft',
  verified: false,
  missingForSubmit: [],
  ...over,
});
const product = (over: Partial<SellerProductCard> = {}): SellerProductCard => ({
  id: 'p1',
  title: 'Clay lamp',
  titleTa: null,
  fromPricePaise: 12_000,
  hasOptions: false,
  inStock: true,
  madeToOrder: false,
  photo: {
    id: 'f',
    width: 1,
    height: 1,
    blurhash: '',
    urls: { thumb: 't', card: 'c', full: 'f' },
  },
  status: 'draft',
  moderationStatus: 'pending',
  totalStock: 1,
  ...over,
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockProducts = [];
  mockKyc = { status: 'not_started' };
  mockShop = shop();
  await i18n.changeLanguage('en');
});

describe('the steps', () => {
  it('counts five, and starts the first product from here', async () => {
    const s = await render(<SetupList shop={mockShop} />);
    expect(s.getByText('3 of 5 steps done')).toBeTruthy();
    await fireEvent.press(s.getByLabelText('Your first product, still to do'));
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it('opens the product already started instead of a second one', async () => {
    mockProducts = [product({ title: null, photo: null, fromPricePaise: 0 })];
    const s = await render(<SetupList shop={mockShop} />);
    await fireEvent.press(s.getByLabelText('Your first product, still to do'));
    expect(mockPush).toHaveBeenCalledWith('/shop/product/p1');
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('leads to the look at the shop, and to sending it once everything is there', async () => {
    const s = await render(<SetupList shop={mockShop} />);
    expect(s.getByText(i18n.t('v.maker.look'))).toBeTruthy();
    mockProducts = [product()];
    mockKyc = { status: 'submitted' };
    await s.rerender(<SetupList shop={shop()} />);
    await fireEvent.press(s.getByText(i18n.t('v.maker.lookAndSend')));
    expect(mockPush).toHaveBeenCalledWith('/shop/preview');
  });
});

describe('the preview', () => {
  it('shows the shop as buyers will see it, without the exact address', async () => {
    mockProducts = [product(), product({ id: 'p2', title: 'Half made', photo: null })];
    const s = await render(<ShopPreviewScreen />);
    expect(s.getByText('Meena Clay')).toBeTruthy();
    expect(s.getByText('Terracotta, Srirangam')).toBeTruthy();
    expect(s.getByText('I shape every lamp by hand.')).toBeTruthy();
    expect(s.getByText('Clay lamp preview')).toBeTruthy();
    expect(s.queryByText(/Half made/)).toBeNull();
    expect(s.queryByText(/4 South Street/)).toBeNull();
  });

  it('cannot be sent while a step is left, and says which', async () => {
    mockProducts = [product()];
    const s = await render(<ShopPreviewScreen />);
    expect(s.getByText('Still needed: Details for our check')).toBeTruthy();
    await fireEvent.press(s.getByText('Send for review'));
    expect(mockSubmit).not.toHaveBeenCalled();
  });

  it('sends the shop and goes back to it', async () => {
    mockProducts = [product()];
    mockKyc = { status: 'submitted' };
    const s = await render(<ShopPreviewScreen />);
    await fireEvent.press(s.getByText('Send for review'));
    expect(mockSubmit).toHaveBeenCalledTimes(1);
    mockSubmit.mock.calls[0][1].onSuccess();
    expect(mockDismissTo).toHaveBeenCalledWith('/shop');
  });

  it('has nothing to send once the shop is under review', async () => {
    mockShop = shop({ status: 'kyc_pending' });
    const s = await render(<ShopPreviewScreen />);
    expect(s.queryByText('Send for review')).toBeNull();
  });
});

describe('what staff answered', () => {
  const kyc = (over: Partial<KycView>) => ({ status: 'rejected', ...over }) as KycView;

  it('shows what to correct and where', async () => {
    const s = await render(
      <ReviewAnswer
        shop={shop({ status: 'kyc_pending' })}
        kyc={kyc({ rejectionReason: 'Add your FSSAI number' })}
      />,
    );
    expect(s.getByText('What to correct')).toBeTruthy();
    expect(s.getByText('Add your FSSAI number')).toBeTruthy();
    await fireEvent.press(s.getByText('Correct and send again'));
    expect(mockPush).toHaveBeenCalledWith('/shop/kyc');
  });

  it('says why a shop was refused, in Tamil too', async () => {
    await i18n.changeLanguage('ta');
    const s = await render(
      <ReviewAnswer shop={shop()} kyc={kyc({ refused: true, rejectionReason: 'Resold goods' })} />,
    );
    expect(s.getByText('ஏன் ஏற்கப்படவில்லை')).toBeTruthy();
    expect(s.getByText('Resold goods')).toBeTruthy();
    expect(s.queryByText('Correct and send again')).toBeNull();
  });

  it('says why a shop is suspended, and nothing about its check', async () => {
    const s = await render(
      <ReviewAnswer
        shop={shop({ status: 'suspended', suspensionReason: 'Photos of another shop' })}
        kyc={kyc({ rejectionReason: 'old' })}
      />,
    );
    expect(s.getByText('Photos of another shop')).toBeTruthy();
    expect(s.queryByText('old')).toBeNull();
    await fireEvent.press(s.getByText('Contact us'));
    expect(mockPush).toHaveBeenCalledWith('/help');
  });

  it('is empty when there is nothing to answer', async () => {
    const s = await render(<ReviewAnswer shop={shop()} kyc={{ status: 'submitted' } as KycView} />);
    expect(s.toJSON()).toBeNull();
  });
});
