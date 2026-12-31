import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { AuthSession, Me } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import ProfileScreen from '../../../../app/(tabs)/profile';
import WishlistScreen from '../../../../app/(tabs)/wishlist';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { decideAfterSignIn, forgetPurpose, takeNextRoute } from '../../auth/afterSignIn';
import { FollowButton, ReportLink, SaveButton } from '../SocialButtons';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), navigate: jest.fn(), canGoBack: () => true },
  useIsFocused: () => true,
}));
jest.mock('../../auth/api', () => ({ logout: jest.fn() }));
jest.mock('../../flags/api', () => ({ useServerFlag: () => false }));
jest.mock('../../shop/api', () => ({ useMyShop: () => ({ data: undefined, isSuccess: false }) }));
const mockSave = jest.fn();
const mockFollow = jest.fn();
const mockSaved = jest.fn();
jest.mock('../api', () => ({
  useSocialEnabled: () => true,
  useIsSaved: () => mockSaved(),
  useIsFollowing: () => false,
  useToggleSave: () => ({ mutate: mockSave }),
  useToggleFollow: () => ({ mutate: mockFollow }),
}));

const wrap = (ui: ReactElement) =>
  render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 0, left: 0, right: 0, bottom: 0 },
      }}
    >
      <ThemeProvider>{ui}</ThemeProvider>
    </SafeAreaProvider>,
  );
const signIn = () =>
  act(async () => {
    const user = { id: 'u1', name: 'Asha' } as Me;
    decideAfterSignIn({ isNewUser: false, user } as AuthSession);
    useSession.setState({ status: 'signedIn', user });
    takeNextRoute();
  });

beforeEach(async () => {
  jest.clearAllMocks();
  mockSaved.mockReturnValue(false);
  forgetPurpose();
  useSession.setState({ status: 'signedOut', user: null, guest: true });
  await i18n.changeLanguage('en');
});

describe('A guest', () => {
  it('taps a heart, signs in, and the product is saved', async () => {
    await wrap(<SaveButton productId="p1" title="Clay lamp" source="product" />);
    const heart = screen.getByRole('button');
    await fireEvent.press(heart);
    expect(router.push).toHaveBeenCalledWith('/phone');
    expect(mockSave).not.toHaveBeenCalled();
    // Saved long ago with this account: it must stay saved, not be taken off.
    mockSaved.mockReturnValue(true);
    await signIn();
    expect(mockSave).toHaveBeenCalledTimes(1);
    expect(mockSave).toHaveBeenCalledWith({ on: true }, expect.anything());
  });

  it('follows the shop after signing in', async () => {
    await wrap(<FollowButton handle="meena" businessName="Meena Clay" />);
    await fireEvent.press(screen.getByRole('button'));
    expect(mockFollow).not.toHaveBeenCalled();
    await signIn();
    expect(mockFollow).toHaveBeenCalledWith({ on: true }, expect.anything());
  });

  it('lands on the report page after signing in', async () => {
    await wrap(<ReportLink target={{ type: 'product', id: 'p1' }} />);
    await fireEvent.press(screen.getByRole('button'));
    expect(router.push).toHaveBeenCalledWith('/phone');
    decideAfterSignIn({ isNewUser: false, user: { name: 'Asha' } } as AuthSession);
    expect(takeNextRoute()).toBe('/report?productId=p1');
  });

  it('is invited to sign in on Wishlist, in both languages', async () => {
    await wrap(<WishlistScreen />);
    expect(screen.getByText('Your wishlist is waiting')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(router.push).toHaveBeenCalledWith('/phone');
    await act(async () => void (await i18n.changeLanguage('ta')));
    expect(screen.getByText(i18n.t('v.guest.wishlistTitle'))).toBeTruthy();
    expect(screen.queryByText('Your wishlist is waiting')).toBeNull();
  });

  it('sees sign-in, selling, settings and help on Profile, and nothing about an account', async () => {
    await wrap(<ProfileScreen />);
    for (const text of ['Guest', 'Sign in', 'Settings', i18n.t('v.help.title')])
      expect(screen.getByText(text)).toBeTruthy();
    for (const key of ['profile.signOut', 'v.settings.privacyChoices', 'social.followingTitle'])
      expect(screen.queryByText(i18n.t(key))).toBeNull();
  });
});
