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

const mockTrack = jest.fn();
jest.mock('../../../lib/analytics', () => ({
  track: (...a: unknown[]) => mockTrack(...a),
}));
const mockMethods = jest.fn();
jest.mock('../methods', () => ({ useAuthMethods: () => mockMethods() }));
const mockSend = jest.fn();
jest.mock('../phone-auth', () => ({
  ...jest.requireActual('../phone-auth'),
  sendVerificationCode: (...a: unknown[]) => mockSend(...a),
}));
const mockCreateSession = jest.fn();
jest.mock('../api', () => ({ signInAgreed: (...a: unknown[]) => mockCreateSession(...a) }));

import { getPendingVerification, setPendingVerification } from '../pending';
import { WhatsAppUnavailableError } from '../phone-auth';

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

describe('phone screen consent', () => {
  it('starts unticked, and Enter sends nothing until the terms are ticked', async () => {
    mockMethods.mockReturnValue({ whatsapp: false });
    mockSend.mockReturnValue(new Promise(() => undefined));
    const s = await wrap(<PhoneScreen />);
    expect(s.getByRole('checkbox').props.accessibilityState).toEqual({ checked: false });
    expect(s.getByText(/^I am 18 or older and I accept the terms/)).toBeTruthy();
    const input = s.getByLabelText('Mobile number');
    await fireEvent.changeText(input, '9876543210');
    await fireEvent(input, 'submitEditing');
    await act(async () => undefined);
    expect(mockSend).not.toHaveBeenCalled();
    expect(s.getByText('Tick the box to agree before we send the code.')).toBeTruthy();
    await fireEvent.press(s.getByRole('checkbox'));
    expect(s.queryByText('Tick the box to agree before we send the code.')).toBeNull();
    await fireEvent(input, 'submitEditing');
    await act(async () => undefined);
    expect(mockSend).toHaveBeenCalledTimes(1);
  });
});

describe('phone screen fallback', () => {
  it('sends an SMS and marks the pending verification when WhatsApp is unavailable', async () => {
    mockMethods.mockReturnValue({ whatsapp: true });
    const smsPending = { channel: 'sms', resendInSeconds: 30, confirm: jest.fn() };
    mockSend
      .mockRejectedValueOnce(new WhatsAppUnavailableError('off'))
      .mockResolvedValueOnce(smsPending);
    const s = await wrap(<PhoneScreen />);
    await fireEvent.press(s.getByRole('checkbox'));
    await fireEvent.changeText(s.getByLabelText('Mobile number'), '9876543210');
    await fireEvent.press(s.getByText('Send code on WhatsApp'));
    await act(async () => undefined);
    expect(mockSend).toHaveBeenNthCalledWith(1, '+919876543210', 'whatsapp', expect.any(String));
    expect(mockSend).toHaveBeenNthCalledWith(2, '+919876543210', 'sms', expect.any(String));
    expect(getPendingVerification()?.fellBack).toBe(true);
    expect(mockTrack).toHaveBeenCalledWith('otp_sms_fallback', { reason: 'whatsapp_unavailable' });
  });

  it('ignores a second submit from the keyboard while sending', async () => {
    mockMethods.mockReturnValue({ whatsapp: true });
    mockSend.mockReturnValue(new Promise(() => undefined));
    const s = await wrap(<PhoneScreen />);
    await fireEvent.press(s.getByRole('checkbox'));
    const input = s.getByLabelText('Mobile number');
    await fireEvent.changeText(input, '9876543210');
    await fireEvent(input, 'submitEditing');
    await fireEvent(input, 'submitEditing');
    await act(async () => undefined);
    expect(mockSend).toHaveBeenCalledTimes(1);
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
    await fireEvent.changeText(input, '123 456');
    await act(async () => undefined);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith('123456');
    for (const d of '123456') expect(s.getAllByText(d).length).toBeGreaterThan(0);
  });

  it('confirms once when two full codes arrive before a re-render', async () => {
    confirm.mockReturnValue(new Promise(() => undefined));
    const s = await wrap(<VerifyScreen />);
    const input = s.getByLabelText('6-digit code', { includeHiddenElements: true });
    await fireEvent.changeText(input, '123456');
    await fireEvent.changeText(input, '123456');
    await act(async () => undefined);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('shows the fell-back note ahead of the dev hint', async () => {
    setPendingVerification({
      phone: '+919876543210',
      fellBack: true,
      verification: { channel: 'sms', resendInSeconds: 30, confirm },
    });
    const s = await wrap(<VerifyScreen />);
    expect(s.getByText("WhatsApp isn't available right now, so we sent an SMS.")).toBeTruthy();
  });

  it('sends the SMS once on a double press, then confirms with the SMS pending', async () => {
    jest.useFakeTimers();
    try {
      const smsConfirm = jest.fn().mockResolvedValue({ firebaseIdToken: 't' });
      let release!: (v: unknown) => void;
      mockSend.mockReturnValue(
        new Promise((r) => {
          release = r;
        }),
      );
      const s = await wrap(<VerifyScreen />);
      for (let i = 0; i < 30; i++) await act(async () => jest.advanceTimersByTime(1000));
      const link = s.getByText("Didn't get it? Send by SMS instead");
      await fireEvent.press(link);
      await fireEvent.press(link);
      await act(async () => release({ channel: 'sms', resendInSeconds: 30, confirm: smsConfirm }));
      expect(mockSend).toHaveBeenCalledTimes(1);
      expect(s.queryByText("Didn't get it? Send by SMS instead")).toBeNull();
      expect(s.getByText('Resend code in 00:30')).toBeTruthy();
      await fireEvent.changeText(
        s.getByLabelText('6-digit code', { includeHiddenElements: true }),
        '654321',
      );
      await act(async () => undefined);
      expect(smsConfirm).toHaveBeenCalledWith('654321');
      expect(confirm).not.toHaveBeenCalled();
      expect(mockTrack).toHaveBeenCalledWith('otp_sms_fallback', { reason: 'user_choice' });
    } finally {
      jest.useRealTimers();
    }
  });
});
