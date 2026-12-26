import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@xatu/ui';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import { fireGestureHandler, getByGestureTestId } from 'react-native-gesture-handler/jest-utils';
import { BottomNav, type NavItem, placeAt } from '../BottomNav';
import { navAfterScroll, navBottom } from '../floatingNav';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-haptics', () => ({ selectionAsync: () => Promise.resolve() }));

const Icon = (() => null) as never;
const items: NavItem[] = ['home', 'discover', 'reels', 'orders', 'profile'].map((key) => ({
  key,
  label: `the ${key}`,
  icon: Icon,
  badge: key === 'orders' ? 3 : undefined,
}));
const onSelect = jest.fn();
const show = (current = 'home') =>
  render(
    <GestureHandlerRootView>
      <ThemeProvider>
        <BottomNav items={items} current={current} onSelect={onSelect} />
      </ThemeProvider>
    </GestureHandlerRootView>,
  );

beforeEach(() => jest.clearAllMocks());

describe('the floating menu', () => {
  it('names every place, says which is open and how many wait', async () => {
    const s = await show();
    expect(s.getAllByRole('tab')).toHaveLength(5);
    expect(s.getByLabelText('the home').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(s.getByLabelText('the orders, 3')).toBeTruthy();
  });

  it('opens a place on a tap', async () => {
    const s = await show();
    await fireEvent.press(s.getByLabelText('the reels'));
    expect(onSelect).toHaveBeenCalledWith('reels', false);
  });

  it('opens the place under the finger when a slide ends, and only then', async () => {
    await show();
    const slide = getByGestureTestId('nav-slide');
    fireGestureHandler(slide, [
      { state: State.BEGAN, x: 30 },
      { state: State.ACTIVE, x: 40 },
      { x: 300 },
      { x: 5000 },
      { state: State.END, x: 5000 },
    ]);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith('profile', false);
  });

  it('does nothing when the slide ends where it began, or is taken away', async () => {
    await show();
    const slide = getByGestureTestId('nav-slide');
    fireGestureHandler(slide, [
      { state: State.BEGAN, x: 30 },
      { state: State.ACTIVE, x: 40 },
      { x: 400 },
      { x: 30 },
      { state: State.END, x: 30 },
    ]);
    fireGestureHandler(slide, [
      { state: State.BEGAN, x: 30 },
      { state: State.ACTIVE, x: 40 },
      { x: 5000 },
      { state: State.CANCELLED, x: 5000 },
    ]);
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('placeAt', () => {
  it('is whole in the middle of a place and stays inside the menu', () => {
    expect(placeAt(5 + 35, 360, 5)).toBe(0);
    expect(placeAt(5 + 70 * 2.5, 360, 5)).toBe(2);
    expect(placeAt(5 + 70 * 2, 360, 5)).toBe(1.5);
    expect(placeAt(-50, 360, 5)).toBe(0);
    expect(placeAt(900, 360, 5)).toBe(4);
  });
});

describe('navAfterScroll', () => {
  const go = (ys: number[], end = 2000) =>
    ys.reduce((s, y) => navAfterScroll(s, y, end), { small: false, turn: 0 });

  it('gets small on the way down, also when read slowly', () => {
    expect(go([10, 20]).small).toBe(false);
    expect(go([5, 10, 15, 20, 25, 30]).small).toBe(true);
  });

  it('opens on the way up and at the top', () => {
    expect(go([100, 500, 490]).small).toBe(true);
    expect(go([100, 500, 490, 470]).small).toBe(false);
    expect(go([100, 12, 0]).small).toBe(false);
  });

  it('does not open when the page springs back at its end', () => {
    expect(go([100, 1990, 2060, 2030, 2000]).small).toBe(true);
  });

  it('stays open on a page too short to scroll', () => {
    expect(go([3, 0, -20, 0], 0).small).toBe(false);
  });
});

it('stands clear of the phone’s own buttons', () => {
  expect(navBottom(34, 'ios')).toBe(20);
  expect(navBottom(0, 'ios')).toBe(12);
  expect(navBottom(48, 'android')).toBe(56);
  expect(navBottom(0, 'android')).toBe(12);
});
