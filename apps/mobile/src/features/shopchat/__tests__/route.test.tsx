import { render } from '@testing-library/react-native';
import i18n from '../../../lib/i18n';
import MessageThreadScreen from '../../../../app/messages/[id]';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('../../../components/varor', () => ({ BackIcon: () => null }));
const mockId = jest.fn();
jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
  useLocalSearchParams: () => ({ id: mockId() }),
}));
jest.mock('../../flags/api', () => ({ useServerFlag: () => true }));
const mockRequest = jest.fn();
jest.mock('../../../lib/api', () => ({ apiRequest: (...a: unknown[]) => mockRequest(...a) }));
const mockThread = jest.fn();
jest.mock('../Thread', () => ({
  Thread: (p: { conversationId: string }) => {
    mockThread(p.conversationId);
    return null;
  },
}));

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('messages/[id] route', () => {
  it('shows not-found and makes no request for an id that is not a uuid', async () => {
    mockId.mockReturnValue('../../orders/x');
    const s = await render(<MessageThreadScreen />);
    expect(s.getByText(i18n.t('shopChat.goneTitle'))).toBeTruthy();
    expect(mockThread).not.toHaveBeenCalled();
    expect(mockRequest).not.toHaveBeenCalled();
  });

  it('opens the thread for a real uuid', async () => {
    mockId.mockReturnValue('0192f9a0-1234-7abc-8def-0123456789ab');
    await render(<MessageThreadScreen />);
    expect(mockThread).toHaveBeenCalledWith('0192f9a0-1234-7abc-8def-0123456789ab');
  });
});
