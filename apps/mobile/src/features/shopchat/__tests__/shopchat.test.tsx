import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import type { ConversationView, ShopMessageView } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { AskSellerButton } from '../AskSellerButton';
import { Thread } from '../Thread';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../../shop/api', () => ({ useMyShop: () => ({ data: null }) }));
jest.mock('../../../components/varor', () => {
  const { Pressable } = jest.requireActual('react-native');
  return {
    IconButton: ({ label, onPress }: { label: string; onPress: () => void }) => (
      <Pressable accessibilityLabel={label} onPress={onPress} />
    ),
    BackIcon: () => null,
  };
});
const mockFlag = jest.fn();
jest.mock('../../flags/api', () => ({ useServerFlag: () => mockFlag() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));
const mockOpen = jest.fn();
const mockBlock = jest.fn();
const mockBlockState = jest.fn(() => ({ isError: false }));
const mockEarlier = jest.fn();
const mockThread = jest.fn();
jest.mock('../api', () => ({
  useOpenConversation: () => ({ mutateAsync: mockOpen, isPending: false }),
  useThread: () => mockThread(),
  useSendShopMessage: () => ({ mutate: jest.fn(), isPending: false, isError: false }),
  useBlock: () => ({ mutate: mockBlock, isPending: false, ...mockBlockState() }),
  fetchEarlier: (...a: unknown[]) => mockEarlier(...a),
  MESSAGE_PAGE: 100,
}));
jest.mock('../../media/useImageUpload', () => ({
  useImageUpload: () => ({ state: { step: 'idle' }, pick: jest.fn(), reset: jest.fn() }),
}));

const conv = (over: Partial<ConversationView> = {}): ConversationView => ({
  id: 'c1',
  shop: { handle: 'meena', businessName: 'Meena Clay', coverUrl: null },
  buyer: { displayName: 'Ravi', deleted: false },
  me: 'buyer',
  lastMessage: null,
  unread: 0,
  blocked: false,
  blockedByMe: false,
  canSend: true,
  context: null,
  ...over,
});
const msg = (over: Partial<ShopMessageView> = {}): ShopMessageView => ({
  id: 'm1',
  from: 'buyer',
  body: 'Hello',
  photos: [],
  createdAt: '2026-12-15T05:00:00.000Z',
  ...over,
});
const wrap = (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);
const ready = (conversation: ConversationView, items: ShopMessageView[]) =>
  mockThread.mockReturnValue({
    isPending: false,
    isError: false,
    data: { items, conversation },
    refetch: jest.fn(),
  });

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  mockFlag.mockReturnValue(true);
  useSession.setState({ user: { id: 'u1', name: 'Ravi' } as never });
});

describe('AskSellerButton', () => {
  it('is hidden when the shop_chat flag is off', async () => {
    mockFlag.mockReturnValue(false);
    const s = await wrap(<AskSellerButton shopHandle="meena" />);
    expect(s.queryByLabelText(i18n.t('shopChat.ask'))).toBeNull();
  });

  it('sends a signed-out person to sign-in without calling the API', async () => {
    useSession.setState({ user: null });
    const s = await wrap(<AskSellerButton shopHandle="meena" />);
    await fireEvent.press(s.getByLabelText(i18n.t('shopChat.ask')));
    expect(mockOpen).not.toHaveBeenCalled();
    expect(router.push).toHaveBeenCalledWith('/welcome');
  });

  it('opens the conversation once even on a double tap, then goes to the thread', async () => {
    let resolve!: (v: ConversationView) => void;
    mockOpen.mockReturnValue(new Promise<ConversationView>((r) => (resolve = r)));
    const s = await wrap(
      <AskSellerButton shopHandle="meena" context={{ type: 'product', id: 'p1' }} />,
    );
    const button = s.getByLabelText(i18n.t('shopChat.ask'));
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(mockOpen).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledWith({
      shopHandle: 'meena',
      context: { type: 'product', id: 'p1' },
    });
    resolve(conv());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/messages/c1'));
  });
});

describe('Thread', () => {
  it('shows the blocked text and disables the composer when canSend is false', async () => {
    ready(conv({ blocked: true, canSend: false }), [msg()]);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getByText(i18n.t('shopChat.blocked'))).toBeTruthy();
    expect(s.queryByLabelText(i18n.t('chat.placeholder'))).toBeNull();
  });

  it('shows a placeholder for a removed message', async () => {
    ready(conv(), [msg({ removed: true, body: '' })]);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getByText(i18n.t('v.privacy.messageRemoved'))).toBeTruthy();
  });

  it('always shows the payments-only-through-the-app notice', async () => {
    ready(conv(), []);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getByText(i18n.t('shopChat.paymentsNotice'))).toBeTruthy();
  });

  it('lets a shop reply but has no way to start a conversation', async () => {
    ready(conv({ me: 'seller' }), [msg()]);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getByLabelText(i18n.t('chat.placeholder'))).toBeTruthy();
  });

  it('offers Block (not Unblock) when only the other side blocked', async () => {
    ready(conv({ blocked: true, blockedByMe: false, canSend: false }), []);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.queryByLabelText(i18n.t('shopChat.unblock'))).toBeNull();
    expect(s.getByLabelText(i18n.t('shopChat.block'))).toBeTruthy();
    expect(s.getByText(i18n.t('shopChat.blocked'))).toBeTruthy();
  });

  it('offers Unblock, and lifts the block straight away, when I blocked', async () => {
    ready(conv({ blocked: true, blockedByMe: true, canSend: false }), []);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.queryByLabelText(i18n.t('shopChat.block'))).toBeNull();
    await fireEvent.press(s.getByLabelText(i18n.t('shopChat.unblock')));
    expect(mockBlock).toHaveBeenCalledWith(false);
  });

  it('shows an error when blocking fails', async () => {
    mockBlockState.mockReturnValue({ isError: true });
    ready(conv(), []);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getByText(i18n.t('shopChat.blockFailed'))).toBeTruthy();
    mockBlockState.mockReturnValue({ isError: false });
  });

  it('words a deleted or unnamed buyer in the app language, not the server', async () => {
    ready(conv({ me: 'seller', buyer: { displayName: null, deleted: true } }), []);
    const a = await wrap(<Thread conversationId="c1" />);
    expect(a.getByText(i18n.t('shopChat.deletedBuyer'))).toBeTruthy();
    ready(conv({ me: 'seller', buyer: { displayName: null, deleted: false } }), []);
    const b = await wrap(<Thread conversationId="c1" />);
    expect(b.getByText(i18n.t('shopChat.buyerFallback'))).toBeTruthy();
  });

  it('asks before blocking', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    ready(conv(), []);
    const s = await wrap(<Thread conversationId="c1" />);
    await fireEvent.press(s.getByLabelText(i18n.t('shopChat.block')));
    expect(alert).toHaveBeenCalled();
    expect(mockBlock).not.toHaveBeenCalled();
  });

  it('loads earlier messages with the oldest id as `before`, and hides the button when done', async () => {
    const page = Array.from({ length: 100 }, (_, i) =>
      msg({ id: `m${String(i + 100)}`, body: `late ${i}` }),
    );
    ready(conv(), page);
    mockEarlier.mockResolvedValue([msg({ id: 'm001', body: 'ancient' })]);
    const s = await wrap(<Thread conversationId="c1" />);
    await fireEvent.press(s.getByLabelText(i18n.t('shopChat.loadEarlier')));
    await waitFor(() => expect(s.getByText('ancient')).toBeTruthy());
    expect(mockEarlier).toHaveBeenCalledWith('c1', 'm100');
    expect(s.queryByLabelText(i18n.t('shopChat.loadEarlier'))).toBeNull();
  });

  it('does not offer earlier messages for a short thread', async () => {
    ready(conv(), [msg()]);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.queryByLabelText(i18n.t('shopChat.loadEarlier'))).toBeNull();
  });

  it('keeps every loaded message, in order, when the polled page slides after Load earlier', async () => {
    const id = (n: number) => `m${String(n).padStart(3, '0')}`;
    const mk = (from: number, to: number) =>
      Array.from({ length: to - from + 1 }, (_, i) =>
        msg({ id: id(from + i), body: `b${id(from + i)}` }),
      );
    ready(conv(), mk(100, 199));
    mockEarlier.mockResolvedValue(mk(0, 99));
    const s = await wrap(<Thread conversationId="c1" />);
    await fireEvent.press(s.getByLabelText(i18n.t('shopChat.loadEarlier')));
    await waitFor(() => expect(s.getByText('bm000')).toBeTruthy());
    // A new message arrives: the polled latest page is now m101..m200.
    ready(conv(), mk(101, 200));
    await s.rerender(
      <ThemeProvider>
        <Thread conversationId="c1" />
      </ThemeProvider>,
    );
    const shown = s.getAllByText(/^bm\d{3}$/).map((n) => n.props.children as string);
    expect(shown).toHaveLength(201);
    expect(shown).toEqual(Array.from({ length: 201 }, (_, i) => `b${id(i)}`));
  });

  it('shows none of conversation A when the screen is reused for conversation B', async () => {
    ready(conv({ id: 'a' }), [msg({ id: 'm1', body: 'from A' })]);
    const s = await wrap(<Thread conversationId="a" />);
    expect(s.getByText('from A')).toBeTruthy();
    ready(conv({ id: 'b' }), [msg({ id: 'm2', body: 'from B' })]);
    await s.rerender(
      <ThemeProvider>
        <Thread conversationId="b" />
      </ThemeProvider>,
    );
    expect(s.queryByText('from A')).toBeNull();
    expect(s.getByText('from B')).toBeTruthy();
  });
});
