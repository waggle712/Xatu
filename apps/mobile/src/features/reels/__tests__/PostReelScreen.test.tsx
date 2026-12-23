import { fireEvent, render } from '@testing-library/react-native';
import type { ReelsConfig } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import { PostReelScreen } from '../PostReelScreen';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));
jest.mock('../../../components/varor', () => {
  const { Text, View } = jest.requireActual('react-native');
  return {
    Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    PageTitle: ({ title }: { title: string }) => <Text>{title}</Text>,
  };
});
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
const mockFlag = jest.fn();
jest.mock('../../flags/api', () => ({ useServerFlag: () => mockFlag() }));
const mockShop = jest.fn();
jest.mock('../../shop/api', () => ({ useMyShop: () => mockShop() }));
const mockProducts = jest.fn();
jest.mock('../../catalog/api', () => ({ useMyProducts: () => mockProducts() }));

const config: ReelsConfig = {
  minSeconds: 5,
  maxSeconds: 90,
  maxBytes: 40 * 1024 * 1024,
  maxProducts: 5,
  captionMax: 300,
  perDay: 10,
};
const mockConfig = jest.fn();
const mockMutate = jest.fn();
let mockPosted: { status: string } | undefined;
jest.mock('../api', () => ({
  useReelsConfig: () => mockConfig(),
  useCreateReel: () => ({
    mutate: mockMutate,
    isPending: false,
    isError: false,
    isSuccess: !!mockPosted,
    data: mockPosted,
    reset: jest.fn(),
  }),
}));
const mockUpload = jest.fn();
jest.mock('../useVideoUpload', () => ({ useVideoUpload: () => mockUpload() }));

const upload = (over: Record<string, unknown> = {}) => ({
  state: 'idle',
  progress: 0,
  error: null,
  denied: false,
  videoId: null,
  coverId: null,
  covers: [],
  coverIndex: 0,
  pick: jest.fn(),
  retry: jest.fn(),
  reset: jest.fn(),
  chooseCover: jest.fn(),
  ...over,
});
const readyUpload = () =>
  upload({
    state: 'ready',
    videoId: 'video-1',
    coverId: 'cover-1',
    covers: ['file:///a.jpg', 'file:///b.jpg', 'file:///c.jpg'],
  });

const products = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    title: `Product ${i + 1}`,
    status: 'active',
    moderationStatus: 'live',
    photo: null,
  }));

const wrap = () =>
  render(
    <ThemeProvider>
      <PostReelScreen />
    </ThemeProvider>,
  );
const postButton = (s: Awaited<ReturnType<typeof wrap>>) =>
  s.getByLabelText(i18n.t('reels.post.submit'));

beforeEach(async () => {
  jest.clearAllMocks();
  mockPosted = undefined;
  await i18n.changeLanguage('en');
  mockFlag.mockReturnValue(true);
  mockShop.mockReturnValue({ data: { status: 'active' }, isPending: false, isError: false });
  mockConfig.mockReturnValue({ data: config, isPending: false, isError: false });
  mockProducts.mockReturnValue({
    data: products(7),
    isPending: false,
    isError: false,
    refetch: jest.fn(),
  });
  mockUpload.mockReturnValue(upload());
});

describe('PostReelScreen', () => {
  it('says reels are not open when the flag is off', async () => {
    mockFlag.mockReturnValue(false);
    const s = await wrap();
    expect(s.getByText(i18n.t('reels.post.unavailable'))).toBeTruthy();
    expect(s.queryByLabelText(i18n.t('reels.post.submit'))).toBeNull();
  });

  it('keeps Post disabled until the video and cover are ready', async () => {
    mockUpload.mockReturnValue(upload({ state: 'uploading', progress: 0.4 }));
    const s = await wrap();
    expect(postButton(s).props.accessibilityState.disabled).toBe(true);
  });

  it('allows posting with no products once ready', async () => {
    mockUpload.mockReturnValue(readyUpload());
    const s = await wrap();
    expect(postButton(s).props.accessibilityState.disabled).toBe(false);
    await fireEvent.press(postButton(s));
    expect(mockMutate).toHaveBeenCalledWith(
      { videoId: 'video-1', coverId: 'cover-1', caption: '', productIds: [] },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
  });

  it('deletes the temporary video files after a successful post', async () => {
    const u = readyUpload();
    mockUpload.mockReturnValue(u);
    mockMutate.mockImplementation((_input, opts: { onSuccess: () => void }) => opts.onSuccess());
    const s = await wrap();
    await fireEvent.press(postButton(s));
    expect(u.reset).toHaveBeenCalled();
  });

  it('says buyers can see the reel once it is live, and never promises a check first', async () => {
    mockUpload.mockReturnValue(readyUpload());
    mockPosted = { status: 'live' };
    const s = await wrap();
    expect(s.getByText(/Buyers can see it now/)).toBeTruthy();
    expect(s.queryByText(/before buyers see it/)).toBeNull();
  });

  it('says the reel comes in a few minutes while the server still prepares it', async () => {
    mockUpload.mockReturnValue(readyUpload());
    mockPosted = { status: 'processing' };
    const s = await wrap();
    expect(s.getByText(/in a few minutes/)).toBeTruthy();
    expect(s.queryByText(/can see it now/)).toBeNull();
  });

  it(`lets the seller tag at most config.maxProducts products`, async () => {
    mockUpload.mockReturnValue(readyUpload());
    const s = await wrap();
    for (let i = 1; i <= 7; i++) await fireEvent.press(s.getByLabelText(`Product ${i}`));
    const selected = products(7).filter(
      (p) => s.getByLabelText(p.title).props.accessibilityState?.selected,
    );
    expect(selected).toHaveLength(config.maxProducts);
    expect(
      s.getByText(i18n.t('reels.post.productsCount', { count: 5, max: config.maxProducts })),
    ).toBeTruthy();
    await fireEvent.press(postButton(s));
    expect(mockMutate.mock.calls[0][0].productIds).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
  });

  it('counts the caption against config.captionMax', async () => {
    mockUpload.mockReturnValue(readyUpload());
    const s = await wrap();
    expect(
      s.getByText(i18n.t('reels.post.captionCount', { count: 0, max: config.captionMax })),
    ).toBeTruthy();
    const input = s.getByLabelText(i18n.t('reels.post.caption'));
    expect(input.props.maxLength).toBe(config.captionMax);
    await fireEvent.changeText(input, 'Fresh diyas');
    expect(
      s.getByText(i18n.t('reels.post.captionCount', { count: 11, max: config.captionMax })),
    ).toBeTruthy();
  });

  it('shows the too-long message with the limit from config', async () => {
    mockUpload.mockReturnValue(upload({ state: 'error', error: 'too_long' }));
    const s = await wrap();
    expect(s.getByText(i18n.t('reels.tooLong', { max: config.maxSeconds }))).toBeTruthy();
  });

  it('a file that is not a usable video offers another video, never a retry', async () => {
    const u = upload({ state: 'error', error: 'not_video' });
    mockUpload.mockReturnValue(u);
    const s = await wrap();
    expect(s.getByText(i18n.t('reels.notVideo'))).toBeTruthy();
    expect(s.queryByLabelText(i18n.t('states.retry'))).toBeNull();
    await fireEvent.press(s.getByLabelText(i18n.t('reels.post.anotherVideo')));
    expect(u.reset).toHaveBeenCalled();
  });

  it('offers retry after a failed upload', async () => {
    const u = upload({ state: 'error', error: 'failed' });
    mockUpload.mockReturnValue(u);
    const s = await wrap();
    await fireEvent.press(s.getByLabelText(i18n.t('states.retry')));
    expect(u.retry).toHaveBeenCalled();
  });

  it('posting still works when the product list fails to load', async () => {
    mockUpload.mockReturnValue(readyUpload());
    mockProducts.mockReturnValue({
      data: undefined,
      isPending: false,
      isError: true,
      error: new Error('x'),
      refetch: jest.fn(),
    });
    const s = await wrap();
    expect(postButton(s).props.accessibilityState.disabled).toBe(false);
  });
});
