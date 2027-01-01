import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { createRef } from 'react';
import { useLaunch } from '../../../lib/launch';
import { players } from '../../reels/__tests__/mockExpoVideo';
import { bannerHeight, HomeAnimation, type HomeAnimationHandle } from '../HomeAnimation';

const mockFocused = jest.fn(() => true);
const mockStill = jest.fn(() => false);
const mockNavigate = jest.fn();
const mockLanguage = jest.fn(() => 'en');
jest.mock('../../../../assets/home/stork-en.mp4', () => ({ __esModule: true, default: 'film-en' }));
jest.mock('../../../../assets/home/stork-ta.mp4', () => ({ __esModule: true, default: 'film-ta' }));
jest.mock('../../../store/session', () => ({
  useSession: (pick: (s: { language: string }) => unknown) => pick({ language: mockLanguage() }),
}));
jest.mock('expo-video', () => jest.requireActual('../../reels/__tests__/mockExpoVideo'));
jest.mock('expo-image', () => {
  const { View } = jest.requireActual('react-native');
  return { Image: () => <View testID="still" /> };
});
jest.mock('expo-router', () => ({
  router: { navigate: (to: string) => mockNavigate(to) },
  useIsFocused: () => mockFocused(),
}));
jest.mock('../../../lib/network', () => ({ useAppActive: () => true }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => mockStill() }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../../components/varor', () => {
  const { Pressable } = jest.requireActual('react-native');
  return { Press: Pressable };
});

const player = () => players.all[players.all.length - 1]!;

describe('bannerHeight', () => {
  it('stays small on every phone, so the first prices are on the same screen', () => {
    expect(bannerHeight(379, 914)).toBe(165);
    expect(bannerHeight(328, 640)).toBe(128);
    expect(bannerHeight(688, 1280)).toBe(200);
  });

  it('is never so tall that the bird or the letter is cut off', () => {
    expect(bannerHeight(180, 914)).toBe(110);
  });
});

describe('HomeAnimation', () => {
  beforeEach(() => {
    mockFocused.mockReturnValue(true);
    mockStill.mockReturnValue(false);
    mockNavigate.mockClear();
    mockLanguage.mockReturnValue('en');
    players.all.length = 0;
  });

  it('plays without sound, starts over, and opens Explore', async () => {
    await render(<HomeAnimation width={360} height={160} />);
    expect(player().playing).toBe(true);
    expect(player().muted).toBe(true);
    expect(player().loop).toBe(true);
    await fireEvent.press(screen.getByRole('button'));
    expect(mockNavigate).toHaveBeenCalledWith('/discover');
  });

  it('opens only once the launch moment is gone: opening it earlier held the first page up', async () => {
    useLaunch.setState({ covered: true });
    await render(<HomeAnimation width={360} height={160} />);
    expect(players.all).toHaveLength(0);
    await act(async () => useLaunch.setState({ covered: false }));
    expect(player().playing).toBe(true);
  });

  it('rests when scrolled away and goes on when it is back', async () => {
    const ref = createRef<HomeAnimationHandle>();
    const { toJSON } = await render(<HomeAnimation ref={ref} width={360} height={160} />);
    expect(toJSON()).toBeTruthy();
    await fireEvent(screen.getByRole('button').parent!, 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 226 } },
    });
    await act(async () => ref.current!.scrolled(400));
    expect(player().playing).toBe(false);
    await act(async () => ref.current!.scrolled(0));
    expect(player().playing).toBe(true);
  });

  it('keeps the shape of the film, so the bird is never stretched', async () => {
    await render(<HomeAnimation width={360} height={160} />);
    expect(screen.getByTestId('film', { includeHiddenElements: true })).toHaveStyle({
      height: 160,
      width: 412,
    });
  });

  it('has its own film in Tamil', async () => {
    await render(<HomeAnimation width={360} height={160} />);
    expect(player().source).toBe('film-en');
    mockLanguage.mockReturnValue('ta');
    await render(<HomeAnimation width={360} height={160} />);
    expect(player().source).toBe('film-ta');
  });

  it('rests while another page is open', async () => {
    mockFocused.mockReturnValue(false);
    await render(<HomeAnimation width={360} height={160} />);
    expect(player().playing).toBe(false);
  });

  it('shows one still picture when the phone asks for less movement', async () => {
    mockStill.mockReturnValue(true);
    await render(<HomeAnimation width={360} height={160} />);
    expect(screen.getByTestId('still')).toBeTruthy();
    expect(players.all).toHaveLength(0);
  });
});
