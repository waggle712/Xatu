import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { AuthSession, ConversationView, Me, ShopMessageView } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import { NetworkError } from '../../../lib/api';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { decideAfterSignIn, takeNextRoute } from '../../auth/afterSignIn';
import { AskSellerButton } from '../AskSellerButton';
import { chatBoxes, clearChatBoxes } from '../outbox';
import { Thread } from '../Thread';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../../shop/api', () => ({ useMyShop: () => ({ data: null }) }));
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
const mockSend = jest.fn();
jest.mock('../api', () => ({
  useOpenConversation: () => ({ mutateAsync: mockOpen, isPending: false }),
  useThread: () => mockThread(),
  useSendShopMessage: () => ({ mutate: mockSend, isPending: false, isError: false }),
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
const mockProduct = jest.fn();
jest.mock('../../catalog/api', () => ({ usePublicProduct: () => mockProduct() }));
jest.mock('../../../components/XImage', () => ({ XImage: () => null }));
const pot = {
  id: 'p1',
  title: 'Clay pot',
  titleTa: 'மண் பானை',
  madeToOrder: false,
  leadTimeDays: null,
  variants: [{ pricePaise: 25_000, stock: 3 }],
  photos: [],
};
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
  await clearChatBoxes();
  await i18n.changeLanguage('en');
  mockFlag.mockReturnValue(true);
  useSession.setState({ language: 'en', user: { id: 'u1', name: 'Ravi' } as never });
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
    expect(router.push).toHaveBeenCalledWith('/phone');
  });

  it('opens the chat by itself once that person has signed in, and only once', async () => {
    useSession.setState({ user: null });
    mockOpen.mockResolvedValue(conv());
    const s = await wrap(
      <>
        <AskSellerButton shopHandle="meena" context={{ type: 'product', id: 'p1' }} />
        <AskSellerButton shopHandle="meena" context={{ type: 'product', id: 'p1' }} />
        <AskSellerButton shopHandle="ravi" />
      </>,
    );
    await fireEvent.press(s.getAllByLabelText(i18n.t('shopChat.ask'))[0]!);
    const me = { id: 'u1', name: 'Asha' };
    await act(async () => {
      decideAfterSignIn({ isNewUser: false, user: me } as AuthSession);
      useSession.setState({ user: me as Me });
      expect(takeNextRoute()).toBeNull();
    });
    expect(mockOpen).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledWith({
      shopHandle: 'meena',
      context: { type: 'product', id: 'p1' },
    });
    expect(router.push).toHaveBeenLastCalledWith('/messages/c1');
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

describe('What a chat is about', () => {
  const about = conv({ context: { type: 'product', id: 'p1' } });

  it('shows the product itself to the shop too, and opens it', async () => {
    mockProduct.mockReturnValue({ isPending: false, data: pot });
    ready({ ...about, me: 'seller' }, [msg()]);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getByText('Clay pot')).toBeTruthy();
    await fireEvent.press(s.getByLabelText('Clay pot, ₹250, In stock'));
    expect(router.push).toHaveBeenCalledWith('/p/p1');
  });

  it('says how long a made-to-order product takes', async () => {
    mockProduct.mockReturnValue({
      isPending: false,
      data: { ...pot, madeToOrder: true, leadTimeDays: 2 },
    });
    ready(about, []);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getByText('Made to order, ready in 2 days')).toBeTruthy();
  });

  it('keeps the plain line when the product is gone', async () => {
    mockProduct.mockReturnValue({ isPending: false, data: undefined });
    ready(about, []);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getByText(i18n.t('shopChat.aboutProduct'))).toBeTruthy();
  });
});

describe('Quick questions', () => {
  const first = 'Is this available?';

  it('puts the words in the box and leaves sending to the buyer', async () => {
    ready(conv(), []);
    const s = await wrap(<Thread conversationId="c1" />);
    await fireEvent.press(s.getByText(first));
    expect(s.getByLabelText(i18n.t('chat.placeholder')).props.value).toBe(first);
    expect(mockSend).not.toHaveBeenCalled();
    expect(s.queryByText('Can I pick it up?')).toBeNull();
    await fireEvent.press(s.getByLabelText(i18n.t('chat.send')));
    expect(mockSend.mock.calls[0]![0]).toMatchObject({ body: first });
  });

  it('are only for a buyer who has not written yet', async () => {
    ready(conv({ me: 'seller' }), []);
    const shop = await wrap(<Thread conversationId="c1" />);
    expect(shop.queryByText(first)).toBeNull();
    await shop.unmount();
    ready(conv(), [msg()]);
    const later = await wrap(<Thread conversationId="c1" />);
    expect(later.queryByText(first)).toBeNull();
  });
});

describe('Thread', () => {
  it('says which day the messages are from, once a day', async () => {
    const at = (daysAgo: number) => new Date(Date.now() - daysAgo * 86_400_000).toISOString();
    ready(conv(), [
      msg({ id: 'm1', createdAt: at(1) }),
      msg({ id: 'm2', createdAt: at(0) }),
      msg({ id: 'm3', createdAt: at(0) }),
    ]);
    const s = await wrap(<Thread conversationId="c1" />);
    expect(s.getAllByText('Yesterday')).toHaveLength(1);
    expect(s.getAllByText('Today')).toHaveLength(1);
  });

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

  it('keeps what is written when the person leaves and comes back', async () => {
    ready(conv(), [msg()]);
    const s = await wrap(<Thread conversationId="c1" />);
    await fireEvent.changeText(s.getByLabelText(i18n.t('chat.placeholder')), 'Half a thought');
    await s.unmount();
    const again = await wrap(<Thread conversationId="c1" />);
    expect(again.getByLabelText(i18n.t('chat.placeholder')).props.value).toBe('Half a thought');
    await again.unmount();
    const other = await wrap(<Thread conversationId="c2" />);
    expect(other.getByLabelText(i18n.t('chat.placeholder')).props.value).toBe('');
  });

  it('empties the box at once, shows the message as on its way, and sends it once', async () => {
    ready(conv(), [msg()]);
    const s = await wrap(<Thread conversationId="c1" />);
    await fireEvent.changeText(
      s.getByLabelText(i18n.t('chat.placeholder')),
      'Call 9844123456 today',
    );
    const button = s.getByLabelText(i18n.t('chat.send'));
    await fireEvent.press(button);
    await fireEvent.press(button);
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(s.getByLabelText(i18n.t('chat.placeholder')).props.value).toBe('');
    expect(s.getByText(i18n.t('shopChat.sending'))).toBeTruthy();
    // The number is hidden from the start, as it will be stored.
    expect(s.queryByText(/9844123456/)).toBeNull();
  });

  it('says a message was not sent and why, and tries again or throws it away', async () => {
    ready(conv(), [msg()]);
    const s = await wrap(<Thread conversationId="c1" />);
    await fireEvent.changeText(s.getByLabelText(i18n.t('chat.placeholder')), 'Hello?');
    await fireEvent.press(s.getByLabelText(i18n.t('chat.send')));
    const sent = mockSend.mock.calls[0]![0] as { id: string; key: string };
    await act(async () => chatBoxes.failed('c1', sent.id, new NetworkError('off'), false));
    expect(s.getByText(i18n.t('shopChat.notSent'))).toBeTruthy();
    expect(s.getByText(i18n.t('errors.network', { app: 'Varor' }))).toBeTruthy();
    await fireEvent.press(s.getByText(i18n.t('shopChat.tryAgain')));
    expect(mockSend.mock.calls[1]![0]).toMatchObject({ body: 'Hello?', key: sent.key });
    await act(async () => chatBoxes.failed('c1', sent.id, new NetworkError('off'), false));
    await fireEvent.press(s.getByText(i18n.t('shopChat.discard')));
    expect(s.queryByText('Hello?')).toBeNull();
  });

  it('gives the room to the messages while the keyboard is open on a small phone', async () => {
    ready(conv(), [msg({ id: 'm1' })]);
    const s = await wrap(<Thread conversationId="c1" />);
    const page = s.getByTestId('chat-page');
    const room = (height: number) =>
      fireEvent(page, 'layout', { nativeEvent: { layout: { height } } });
    const notes = () =>
      ['shopChat.paymentsNotice', 'shopChat.maskNote'].filter((k) => s.queryByText(i18n.t(k)))
        .length;
    await room(600);
    expect(notes()).toBe(2);
    await room(300);
    expect(notes()).toBe(0);
    await room(600);
    expect(notes()).toBe(2);
    // A tall page keeps them (the test phone has double-size text, so tall is over 800).
    await room(1400);
    await room(900);
    expect(notes()).toBe(2);
  });

  it('offers the way back to the newest message only while reading older ones', async () => {
    const items = [msg({ id: 'm1' }), msg({ id: 'm2', from: 'seller', body: 'Hi' })];
    ready(conv(), items);
    const s = await wrap(<Thread conversationId="c1" />);
    const list = s.getByTestId('messages');
    const toNewest = i18n.t('shopChat.toNewest');
    expect(s.queryByLabelText(toNewest)).toBeNull();
    await fireEvent(list, 'layout', { nativeEvent: { layout: { height: 600 } } });
    await fireEvent(list, 'contentSizeChange', 400, 2000);
    await fireEvent(list, 'scrollBeginDrag');
    await fireEvent.scroll(list, {
      nativeEvent: {
        contentOffset: { y: 300 },
        contentSize: { height: 2000 },
        layoutMeasurement: { height: 600 },
      },
    });
    expect(s.getByLabelText(toNewest)).toBeTruthy();
    ready(conv(), [...items, msg({ id: 'm3', from: 'seller', body: 'Are you there?' })]);
    await s.rerender(
      <ThemeProvider>
        <Thread conversationId="c1" />
      </ThemeProvider>,
    );
    await fireEvent.press(s.getByLabelText(i18n.t('shopChat.newMessage')));
    expect(s.queryByLabelText(i18n.t('shopChat.newMessage'))).toBeNull();
    expect(s.queryByLabelText(toNewest)).toBeNull();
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
