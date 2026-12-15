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
const mockThread = jest.fn();
jest.mock('../api', () => ({
  useOpenConversation: () => ({ mutateAsync: mockOpen, isPending: false }),
  useThread: () => mockThread(),
  useSendShopMessage: () => ({ mutate: jest.fn(), isPending: false, isError: false }),
  useBlock: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('../../media/useImageUpload', () => ({
  useImageUpload: () => ({ state: { step: 'idle' }, pick: jest.fn(), reset: jest.fn() }),
}));

const conv = (over: Partial<ConversationView> = {}): ConversationView => ({
  id: 'c1',
  shop: { handle: 'meena', businessName: 'Meena Clay', coverUrl: null },
  buyer: { displayName: 'Ravi' },
  me: 'buyer',
  lastMessage: null,
  unread: 0,
  blocked: false,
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
});
