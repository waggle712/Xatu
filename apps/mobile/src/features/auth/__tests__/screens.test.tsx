import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import i18n from '../../../lib/i18n';
import PhoneScreen from '../../../../app/(auth)/phone';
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

import { setPendingVerification } from '../pending';

const wrap = (ui: React.ReactElement) => render(<ThemeProvider>{ui}</ThemeProvider>);

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
});

describe('phone screen', () => {
  it('offers WhatsApp first when it is on', async () => {
    mockMethods.mockReturnValue({ whatsapp: true });
    const s = await wrap(<PhoneScreen />);
    expect(s.getByText('Send code on WhatsApp')).toBeTruthy();
    expect(s.getByText('Get the code by SMS')).toBeTruthy();
  });
  it('keeps today’s button when WhatsApp is off', async () => {
    mockMethods.mockReturnValue({ whatsapp: false });
    const s = await wrap(<PhoneScreen />);
    expect(s.getByText('Send code')).toBeTruthy();
    expect(s.queryByText('Get the code by SMS')).toBeNull();
  });
});

describe('verify screen', () => {
  const confirm = jest.fn();
  beforeEach(() => {
    confirm.mockResolvedValue({ phoneProof: 'p' });
    mockCreateSession.mockRejectedValue(new Error('stop here'));
    setPendingVerification({
      phone: '+919876543210',
      verification: { channel: 'whatsapp', resendInSeconds: 30, confirm },
    });
  });

  it('fills all six boxes from a pasted code and confirms once', async () => {
    const s = await wrap(<VerifyScreen />);
    const input = s.getByLabelText('6-digit code', { includeHiddenElements: true });
    fireEvent.changeText(input, '123 456');
    await act(async () => undefined);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith('123456');
    for (const d of '123456') expect(s.getAllByText(d).length).toBeGreaterThan(0);
  });
});
