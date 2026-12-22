import { act, fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import DeleteAccountScreen from '../../../../app/delete-account';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));
jest.mock('../../../components/SimplePage', () => ({
  SimplePage: ({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) => {
    const { View } = jest.requireActual('react-native');
    return (
      <View>
        {children}
        {footer}
      </View>
    );
  },
}));
jest.mock('../../../components/States', () => ({
  ErrorState: () => null,
  LoadingState: () => null,
}));
jest.mock('../../../components/TextField', () => ({
  TextField: ({ value, onChangeText }: { value: string; onChangeText: (v: string) => void }) => {
    const { TextInput } = jest.requireActual('react-native');
    return <TextInput accessibilityLabel="code" value={value} onChangeText={onChangeText} />;
  },
}));
jest.mock('../../../components/varor', () => ({
  Card: ({ children }: { children: React.ReactNode }) => {
    const { View } = jest.requireActual('react-native');
    return <View>{children}</View>;
  },
}));
const mockRequestDeletion = jest.fn();
jest.mock('../../privacy/api', () => ({
  requestDeletion: (...a: unknown[]) => mockRequestDeletion(...a),
  useDeletionStatus: () => ({ data: { blockers: [] }, isPending: false, refetch: jest.fn() }),
  useLegalInfo: () => ({ data: { retentionYears: 8 } }),
}));
jest.mock('../../privacy/scheduled', () => ({ setScheduledDeletion: jest.fn() }));
const mockTrack = jest.fn();
jest.mock('../../../lib/analytics', () => ({ track: (...a: unknown[]) => mockTrack(...a) }));
jest.mock('../methods', () => ({ useAuthMethods: () => ({ whatsapp: true }) }));
const mockSend = jest.fn();
jest.mock('../phone-auth', () => ({
  ...jest.requireActual('../phone-auth'),
  sendVerificationCode: (...a: unknown[]) => mockSend(...a),
  signOutOfFirebase: jest.fn(),
}));

import { WhatsAppUnavailableError } from '../phone-auth';

describe('delete account: WhatsApp code with SMS switch', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await i18n.changeLanguage('en');
    useSession.setState({ user: { phone: '+919876543210' } as never, language: 'en' });
  });
  afterEach(() => jest.useRealTimers());

  it('offers SMS after 30 s, sends it once, and confirms with the SMS code', async () => {
    jest.useFakeTimers();
    const waConfirm = jest.fn();
    const smsConfirm = jest.fn().mockResolvedValue({ firebaseIdToken: 'tok' });
    mockSend
      .mockResolvedValueOnce({ channel: 'whatsapp', resendInSeconds: 30, confirm: waConfirm })
      .mockResolvedValueOnce({ channel: 'sms', resendInSeconds: 30, confirm: smsConfirm });
    mockRequestDeletion.mockResolvedValue({ dueAt: '2027-01-20T00:00:00Z' });
    const s = await render(
      <ThemeProvider>
        <DeleteAccountScreen />
      </ThemeProvider>,
    );
    await fireEvent.press(s.getByText(/Send code|send/i));
    await act(async () => undefined);
    expect(mockSend).toHaveBeenNthCalledWith(1, '+919876543210', 'whatsapp', 'en');
    expect(s.queryByText("Didn't get it? Send by SMS instead")).toBeNull();
    for (let i = 0; i < 30; i++) await act(async () => jest.advanceTimersByTime(1000));
    const link = s.getByText("Didn't get it? Send by SMS instead");
    await fireEvent.press(link);
    await fireEvent.press(link);
    await act(async () => undefined);
    expect(mockSend).toHaveBeenCalledTimes(2);
    expect(mockSend).toHaveBeenNthCalledWith(2, '+919876543210', 'sms', 'en');
    expect(mockTrack).toHaveBeenCalledWith('otp_sms_fallback', { reason: 'user_choice' });
    await fireEvent.changeText(s.getByLabelText('code'), '654321');
    await fireEvent.press(s.getByText(i18n.t('v.privacy.delete.confirm')));
    await act(async () => undefined);
    expect(smsConfirm).toHaveBeenCalledWith('654321');
    expect(waConfirm).not.toHaveBeenCalled();
    expect(mockRequestDeletion).toHaveBeenCalledWith({ firebaseIdToken: 'tok' });
  });

  it('says so when WhatsApp was unavailable and an SMS went instead', async () => {
    mockSend
      .mockRejectedValueOnce(new WhatsAppUnavailableError('off'))
      .mockResolvedValueOnce({ channel: 'sms', resendInSeconds: 30, confirm: jest.fn() });
    const s = await render(
      <ThemeProvider>
        <DeleteAccountScreen />
      </ThemeProvider>,
    );
    await fireEvent.press(s.getByText(/Send code|send/i));
    await act(async () => undefined);
    expect(s.getByText("WhatsApp isn't available right now, so we sent an SMS.")).toBeTruthy();
  });
});
