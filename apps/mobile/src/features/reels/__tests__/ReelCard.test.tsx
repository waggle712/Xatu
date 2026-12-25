import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import { router } from 'expo-router';
import i18n from '../../../lib/i18n';
import { useSession } from '../../../store/session';
import { ReelCard } from '../ReelCard';
import { useReelSound } from '../sound';
import { reel } from './reelsTestUtils';

jest.mock('expo-video', () => jest.requireActual('./mockExpoVideo'));
jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: View };
});
jest.mock('expo-haptics', () => ({
  impactAsync: () => Promise.resolve(),
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true, replace: jest.fn() },
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('../../shopchat/AskSellerButton', () => ({ AskSellerButton: () => null }));
const mockFollow = jest.fn();
jest.mock('../../social/api', () => ({
  useSocialEnabled: () => true,
  useIsFollowing: () => false,
  useToggleFollow: () => ({ mutate: mockFollow }),
}));
jest.mock('../../shop/api', () => ({ useMyShop: () => ({ data: null }) }));
const mockLike = jest.fn();
jest.mock('../api', () => ({
  useReelLike: () => ({ mutate: mockLike }),
  postProductTap: () => Promise.resolve(),
}));

const card = (over: Partial<Parameters<typeof ReelCard>[0]> = {}) => (
  <ThemeProvider>
    <ReelCard
      reel={reel(1)}
      height={800}
      mountPlayer={false}
      playing={false}
      deviceId="device-1234"
      onTogglePause={jest.fn()}
      onPlayerError={jest.fn()}
      onCompleted={jest.fn()}
      onOpenProduct={jest.fn()}
      {...over}
    />
  </ThemeProvider>
);

beforeEach(async () => {
  jest.clearAllMocks();
  await i18n.changeLanguage('en');
  useSession.setState({ status: 'signedIn', user: { id: 'u1', name: 'Ravi' } as never });
});

describe('ReelCard', () => {
  it('the sound switch is shared by every reel', async () => {
    useReelSound.setState({ muted: false });
    await render(card());
    await fireEvent.press(screen.getByLabelText('Turn the sound off'));
    expect(useReelSound.getState().muted).toBe(true);
    expect(screen.getByLabelText('Turn the sound on')).toBeTruthy();
  });

  it('shows comments with their count only while they are switched on', async () => {
    const onOpenComments = jest.fn();
    const { rerender } = await render(card());
    expect(screen.queryByLabelText('Open the comments')).toBeNull();
    await rerender(card({ onOpenComments }));
    expect(screen.getByLabelText('2 comments')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Open the comments'));
    expect(onOpenComments).toHaveBeenCalled();
  });

  it('likes once on a double tap, and a second double tap does not unlike', async () => {
    await render(card());
    const area = screen.getByTestId('reel-tap-area');
    await fireEvent.press(area);
    await fireEvent.press(area);
    expect(mockLike).toHaveBeenCalledTimes(1);
    expect(mockLike).toHaveBeenCalledWith({ on: true }, expect.anything());
    await fireEvent.press(area);
    await fireEvent.press(area);
    expect(mockLike).toHaveBeenCalledTimes(1);
  });

  it('a single tap pauses instead of liking', async () => {
    jest.useFakeTimers();
    try {
      const onTogglePause = jest.fn();
      await render(card({ onTogglePause }));
      await fireEvent.press(screen.getByTestId('reel-tap-area'));
      await act(async () => {
        jest.advanceTimersByTime(400);
      });
      expect(onTogglePause).toHaveBeenCalledTimes(1);
      expect(mockLike).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('the heart button toggles the like', async () => {
    await render(card({ reel: reel(1, { liked: true, likes: 4 }) }));
    await fireEvent.press(screen.getByLabelText(i18n.t('reels.unlike')));
    expect(mockLike).toHaveBeenCalledWith({ on: false }, expect.anything());
  });

  it('signed out, liking opens sign-in', async () => {
    useSession.setState({ status: 'signedOut', user: null });
    await render(card());
    await fireEvent.press(screen.getByLabelText(i18n.t('reels.like')));
    expect(router.push).toHaveBeenCalledWith('/welcome');
    const area = screen.getByTestId('reel-tap-area');
    await fireEvent.press(area);
    await fireEvent.press(area);
    expect(mockLike).not.toHaveBeenCalled();
  });

  it('follows the shop with the reel as the source', async () => {
    await render(card());
    await fireEvent.press(screen.getByLabelText(i18n.t('social.followLabel', { name: 'Shop 1' })));
    expect(mockFollow).toHaveBeenCalledWith(
      { on: true, sourceReelId: reel(1).id },
      expect.anything(),
    );
  });

  it('opens the report screen for the reel', async () => {
    await render(card());
    await fireEvent.press(screen.getByLabelText(i18n.t('reels.report')));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/report',
      params: { reelId: reel(1).id },
    });
  });

  it('labels every overlay button', async () => {
    await render(card());
    for (const button of screen.getAllByRole('button')) {
      expect(button.props.accessibilityLabel).toBeTruthy();
    }
  });
});
