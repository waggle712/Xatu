import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ReelSellerView, ReelsConfig } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { Alert } from 'react-native';
import i18n from '../../../lib/i18n';
import { MyReels } from '../MyReels';
import { ApiRequestError } from '../../../lib/api';
import { reel } from './reelsTestUtils';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return {
    SafeAreaView: View,
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});
jest.mock('../../../components/varor', () => {
  const { Text, View } = jest.requireActual('react-native');
  return {
    Card: ({ children }: { children: React.ReactNode }) => <View>{children}</View>,
    PageTitle: ({ title }: { title: string }) => <Text>{title}</Text>,
    Tag: ({ label }: { label: string }) => <Text>{label}</Text>,
  };
});
const mockFlag = jest.fn();
jest.mock('../../flags/api', () => ({ useServerFlag: () => mockFlag() }));
const mockShop = jest.fn();
jest.mock('../../shop/api', () => ({ useMyShop: () => mockShop() }));
jest.mock('../../catalog/api', () => ({
  useMyProducts: () => ({ data: [], isPending: false, isError: false, refetch: jest.fn() }),
}));
const mockOnline = jest.fn(() => true);
jest.mock('../../../lib/network', () => ({ useIsOnline: () => mockOnline() }));

const config: ReelsConfig = {
  minSeconds: 5,
  maxSeconds: 90,
  maxBytes: 1,
  maxProducts: 5,
  captionMax: 300,
  perDay: 10,
};
const mockList = jest.fn();
const mockUpdate = jest.fn();
const mockDelete = jest.fn();
jest.mock('../api', () => ({
  useReelsConfig: () => ({ data: config, isPending: false, isError: false }),
  useMyReels: () => mockList(),
  useUpdateReel: () => ({ mutate: mockUpdate, isPending: false, isError: false }),
  useDeleteReel: () => ({ mutate: mockDelete, isPending: false }),
}));

const mine = (n: number, over: Partial<ReelSellerView> = {}): ReelSellerView => ({
  ...reel(n),
  status: 'live',
  heldReason: null,
  stats: { views: 120 + n, likes: 7, productTaps: 3, follows: 2, chats: 1 },
  ...over,
});
const list = (items: ReelSellerView[], over: Record<string, unknown> = {}) => ({
  data: { pages: [{ items, nextCursor: null }] },
  isPending: false,
  isError: false,
  hasNextPage: false,
  isFetchingNextPage: false,
  fetchNextPage: jest.fn(),
  refetch: jest.fn().mockResolvedValue(undefined),
  ...over,
});
const wrap = () =>
  render(
    <ThemeProvider>
      <MyReels />
    </ThemeProvider>,
  );

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  mockFlag.mockReturnValue(true);
  mockOnline.mockReturnValue(true);
  mockShop.mockReturnValue({ data: { status: 'active' }, isPending: false, isError: false });
});

describe('MyReels', () => {
  it('shows status chips, held reasons and stats', async () => {
    mockList.mockReturnValue(
      list([
        mine(1),
        mine(2, { status: 'held', heldReason: 'auto_hidden_reports' }),
        mine(3, { status: 'held', heldReason: 'held_after_report' }),
        mine(4, { status: 'held', heldReason: 'Music not allowed' }),
        mine(5, { status: 'processing' }),
      ]),
    );
    const s = await wrap();
    expect(s.getByText(i18n.t('reels.mine.status.live'))).toBeTruthy();
    expect(s.getByText(i18n.t('reels.mine.status.processing'))).toBeTruthy();
    expect(s.getAllByText(i18n.t('reels.mine.status.held'))).toHaveLength(3);
    expect(s.getByText(i18n.t('reels.mine.reason.auto_hidden_reports'))).toBeTruthy();
    expect(s.getByText(i18n.t('reels.mine.reason.held_after_report'))).toBeTruthy();
    expect(s.getByText('Music not allowed')).toBeTruthy();
    expect(s.getByText('121')).toBeTruthy();
  });

  it('shows the empty state', async () => {
    mockList.mockReturnValue(list([]));
    const s = await wrap();
    expect(s.getByText(i18n.t('reels.mine.empty'))).toBeTruthy();
  });

  it('shows an error with retry', async () => {
    const refetch = jest.fn();
    mockList.mockReturnValue({
      ...list([]),
      data: undefined,
      isError: true,
      error: new Error('x'),
      refetch,
    });
    const s = await wrap();
    await fireEvent.press(s.getByText(i18n.t('states.retry')));
    expect(refetch).toHaveBeenCalled();
  });

  it('loads more with nextCursor', async () => {
    const fetchNextPage = jest.fn();
    mockList.mockReturnValue(list([mine(1)], { hasNextPage: true, fetchNextPage }));
    const s = await wrap();
    await fireEvent.press(s.getByLabelText(i18n.t('reels.mine.loadMore')));
    expect(fetchNextPage).toHaveBeenCalled();
  });

  it('edits the caption and products from config limits', async () => {
    mockList.mockReturnValue(list([mine(1, { caption: 'Old' })]));
    const s = await wrap();
    await fireEvent.press(s.getByLabelText(i18n.t('reels.mine.edit')));
    const input = s.getByLabelText(i18n.t('reels.post.caption'));
    expect(input.props.maxLength).toBe(config.captionMax);
    await fireEvent.changeText(input, 'New caption');
    await fireEvent.press(s.getByLabelText(i18n.t('reels.mine.save')));
    expect(mockUpdate).toHaveBeenCalledWith(
      { id: mine(1).id, caption: 'New caption', productIds: [] },
      expect.anything(),
    );
  });

  it('asks before deleting, then removes the row on success', async () => {
    mockList.mockReturnValue(list([mine(1)]));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const s = await wrap();
    await fireEvent.press(s.getByLabelText(i18n.t('reels.mine.delete')));
    expect(mockDelete).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2]!;
    buttons.find((b) => b.style === 'destructive')!.onPress!();
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(mine(1).id, expect.anything()));
  });

  it('says reels are closed when the flag is off', async () => {
    mockFlag.mockReturnValue(false);
    mockList.mockReturnValue(list([]));
    const s = await wrap();
    expect(s.getByText(i18n.t('reels.post.unavailable'))).toBeTruthy();
  });

  it('shows an inline error with retry when the next page fails, and retries that page', async () => {
    const fetchNextPage = jest.fn();
    mockList.mockReturnValue(
      list([mine(1)], { isError: true, error: new Error('x'), hasNextPage: true, fetchNextPage }),
    );
    const s = await wrap();
    expect(s.getByText('Reel 1')).toBeTruthy();
    expect(s.queryByLabelText(i18n.t('reels.mine.loadMore'))).toBeNull();
    await fireEvent.press(s.getByLabelText(i18n.t('reels.mine.moreFailedRetry')));
    expect(fetchNextPage).toHaveBeenCalled();
  });

  it('restarts from page 1 when the cursor has expired', async () => {
    const restart = jest.fn();
    const fetchNextPage = jest.fn();
    mockList.mockReturnValue(
      list([mine(1)], {
        isError: true,
        error: new ApiRequestError(400, 'invalid_cursor', 'old'),
        hasNextPage: true,
        fetchNextPage,
        restart,
      }),
    );
    const s = await wrap();
    await fireEvent.press(s.getByLabelText(i18n.t('reels.mine.moreFailedRetry')));
    expect(restart).toHaveBeenCalled();
    expect(fetchNextPage).not.toHaveBeenCalled();
  });

  it('does not delete-alert when the reel is already gone (404)', async () => {
    mockList.mockReturnValue(list([mine(1)]));
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    mockDelete.mockImplementation((_id, o: { onError: (e: unknown) => void }) =>
      o.onError(new ApiRequestError(404, 'reel_not_found', 'gone')),
    );
    const s = await wrap();
    await fireEvent.press(s.getByLabelText(i18n.t('reels.mine.delete')));
    alert.mock.calls[0]![2]!.find((b) => b.style === 'destructive')!.onPress!();
    expect(alert).toHaveBeenCalledTimes(1);
  });
});
