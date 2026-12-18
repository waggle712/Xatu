import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import VerifyScreen from '../../../../app/(auth)/verify';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  router: { push: (...a: unknown[]) => mockPush(...a), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({}),
  Redirect: () => null,
}));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
jest.mock('../../../components/varor', () => ({ BackIcon: () => null, VarorLogo: () => null }));
jest.mock('../../../components/Toast', () => ({ toast: jest.fn() }));
jest.mock('react-native-reanimated', () => {
  const { View } = jest.requireActual('react-native');
  return {
    __esModule: true,
    default: { View },
    useAnimatedStyle: () => ({}),
    useSharedValue: (v: number) => ({ value: v }),
    withSequence: () => 0,
    withTiming: () => 0,
  };
});

const mockMethods = jest.fn();
jest.mock('../methods', () => ({ useAuthMethods: () => mockMethods() }));
const mockSend = jest.fn();
jest.mock('../phone-auth', () => ({
  ...jest.requireActual('../phone-auth'),
  sendVerificationCode: (...a: unknown[]) => mockSend(...a),
}));
const mockCreateSession = jest.fn();
jest.mock('../api', () => ({ createSession: (...a: unknown[]) => mockCreateSession(...a) }));

import { getPendingVerification, setPendingVerification } from '../pending';

const wrap = (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('verify screen timers', () => {
  const confirm = jest.fn();
  beforeEach(() => {
    setPendingVerification({
      phone: '+919876543210',
      verification: { channel: 'whatsapp', resendInSeconds: 30, confirm },
    });
  });
  afterEach(() => jest.useRealTimers());

  it('shows "Send by SMS instead" only after 30 s, and sends by SMS', async () => {
    mockSend.mockResolvedValue({ channel: 'sms', resendInSeconds: 30, confirm: jest.fn() });
    jest.useFakeTimers();
    const s = await wrap(<VerifyScreen />);
    expect(s.queryByText("Didn't get it? Send by SMS instead")).toBeNull();
    for (let i = 0; i < 30; i++) await act(async () => jest.advanceTimersByTime(1000));
    await fireEvent.press(s.getByText("Didn't get it? Send by SMS instead"));
    await act(async () => undefined);
    expect(mockSend).toHaveBeenCalledWith('+919876543210', 'sms', expect.any(String));
    expect(getPendingVerification()?.verification.channel).toBe('sms');
  });
});
