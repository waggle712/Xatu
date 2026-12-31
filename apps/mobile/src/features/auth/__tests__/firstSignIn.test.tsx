import { act, fireEvent, render } from '@testing-library/react-native';
import { type AuthSession, consentVersion } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import YourNameScreen from '../../../../app/your-name';
import { ApiRequestError, NetworkError } from '../../../lib/api';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { askSignIn, decideAfterSignIn, forgetPurpose, takeNextRoute } from '../afterSignIn';
import { signInAgreed } from '../api';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  router: {
    push: (r: string) => mockPush(r),
    replace: (r: string) => mockReplace(r),
    back: () => mockBack(),
  },
}));
jest.mock('../../notifications/push', () => ({ unregisterPush: jest.fn() }));
jest.mock('../phone-auth', () => ({ signOutOfFirebase: jest.fn() }));
const mockUpdate = jest.fn();
jest.mock('../../privacy/session', () => ({ updateMe: (c: unknown) => mockUpdate(c) }));
const mockRequest = jest.fn();
jest.mock('../../../lib/api', () => ({
  ...jest.requireActual('../../../lib/api'),
  apiRequest: (...a: unknown[]) => mockRequest(...a),
}));

const session = (isNewUser: boolean, name: string | null = null) =>
  ({ isNewUser, user: { name } }) as AuthSession;
const route = () => {
  const all: string[] = [];
  for (let r = takeNextRoute(); r; r = takeNextRoute()) all.push(r);
  return all;
};

beforeEach(async () => {
  jest.clearAllMocks();
  forgetPurpose();
  useSession.setState({ guest: false });
  await i18n.changeLanguage('en');
});

describe('After signing in', () => {
  it('asks a new person for a name, then the location, once', () => {
    decideAfterSignIn(session(true));
    expect(route()).toEqual(['/your-name', '/location']);
    expect(route()).toEqual([]);
  });

  it('asks nothing of someone who was here before, with or without a name', () => {
    decideAfterSignIn(session(false));
    expect(route()).toEqual([]);
    decideAfterSignIn(session(false, 'Meena'));
    expect(route()).toEqual([]);
  });

  it('takes someone who wants to sell to opening a shop', () => {
    askSignIn({ reason: 'shop', path: '/shop/new' });
    expect(mockPush).toHaveBeenCalledWith('/phone');
    decideAfterSignIn(session(true));
    expect(route()).toEqual(['/your-name', '/shop/new']);
    decideAfterSignIn(session(true));
    expect(route()).toEqual(['/your-name', '/location']);
  });

  it('does not show the location page to someone who was already looking around', () => {
    useSession.setState({ guest: true });
    askSignIn();
    decideAfterSignIn(session(true));
    expect(route()).toEqual(['/your-name']);
  });

  it('forgets what was asked half an hour ago, and when another sign-in starts', () => {
    askSignIn({ reason: 'shop', path: '/shop/new' });
    decideAfterSignIn(session(false), Date.now() + 31 * 60_000);
    expect(route()).toEqual([]);
    askSignIn({ reason: 'shop', path: '/shop/new' });
    askSignIn();
    decideAfterSignIn(session(false));
    expect(route()).toEqual([]);
  });
});

describe('The terms, accepted once', () => {
  const input = { firebaseIdToken: 't', language: 'en' as const };

  it('are sent with the sign-in, with the version that was shown', async () => {
    mockRequest.mockResolvedValue(session(true));
    await signInAgreed(input);
    expect(mockRequest).toHaveBeenCalledTimes(1);
    expect((mockRequest.mock.calls[0]![1] as { body: unknown }).body).toEqual({
      ...input,
      consents: [
        { purpose: 'terms', granted: true, version: consentVersion('terms') },
        { purpose: 'privacy', granted: true, version: consentVersion('privacy') },
      ],
    });
  });

  it('are asked again after sign-in when the server has a newer text than this app', async () => {
    mockRequest
      .mockRejectedValueOnce(new ApiRequestError(409, 'consent_version_outdated', 'New'))
      .mockResolvedValueOnce(session(true));
    await expect(signInAgreed(input)).resolves.toEqual(session(true));
    expect((mockRequest.mock.calls[1]![1] as { body: unknown }).body).toEqual(input);
  });

  it('never try twice for any other problem', async () => {
    mockRequest.mockRejectedValue(new ApiRequestError(401, 'invalid_firebase_token', 'No'));
    await expect(signInAgreed(input)).rejects.toMatchObject({ code: 'invalid_firebase_token' });
    expect(mockRequest).toHaveBeenCalledTimes(1);
  });
});

describe('The name page', () => {
  const open = () =>
    render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 390, height: 844 },
          insets: { top: 0, left: 0, right: 0, bottom: 0 },
        }}
      >
        <ThemeProvider>
          <YourNameScreen />
        </ThemeProvider>
      </SafeAreaProvider>,
    );

  it('saves the name and goes on', async () => {
    decideAfterSignIn(session(true));
    takeNextRoute();
    mockUpdate.mockResolvedValue({});
    const s = await open();
    await fireEvent.changeText(s.getByLabelText('Your name'), ' மீனா ');
    await fireEvent.press(s.getByText('Continue'));
    await act(async () => undefined);
    expect(mockUpdate).toHaveBeenCalledWith({ name: 'மீனா' });
    expect(mockReplace).toHaveBeenCalledWith('/location');
  });

  it('says what is wrong with a phone number, and keeps the name when the internet is gone', async () => {
    const s = await open();
    const box = s.getByLabelText('Your name');
    await fireEvent.changeText(box, '9844');
    await fireEvent.press(s.getByText('Continue'));
    expect(s.getByText(i18n.t('v.profile.nameInvalid'))).toBeTruthy();
    expect(mockUpdate).not.toHaveBeenCalled();
    mockUpdate.mockRejectedValue(new NetworkError('off'));
    await fireEvent.changeText(box, 'Meena');
    await fireEvent.press(s.getByText('Continue'));
    await act(async () => undefined);
    expect(s.getByText(i18n.t('errors.network', { app: 'Varor' }))).toBeTruthy();
    expect(s.getByLabelText('Your name').props.value).toBe('Meena');
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('can be left for later', async () => {
    const s = await open();
    await fireEvent.press(s.getByText('Not now'));
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(mockBack).toHaveBeenCalled();
  });
});
