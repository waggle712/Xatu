import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { FeedItem } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { track } from '../../../lib/analytics';
import '../../../lib/i18n';
import { clearQueryCache, fileStorage, queryClient } from '../../../lib/queryClient';
import { DYES, dyeOf } from '../dye';
import { garlandOf, swap } from '../garland';
import { EMPTY, hint, kolamOf, reach } from '../kolam';
import { lampsOf, wayToLight } from '../lamps';
import { PickScreen } from '../PickScreen';
import { rememberDay } from '../played';
import { PlayScreen } from '../PlayScreen';
import { after, best, shellsOf, TURNS } from '../shells';
import { THREADS, weaveOf } from '../weave';
import { dayAfter, GAMES, gameOf, lastWeek } from '../week';
import { isWhole, nextRing, turn, wheelOf } from '../wheel';

const item = (i: number) =>
  ({
    id: `p${i}`,
    title: `Product ${i}`,
    titleTa: null,
    fromPricePaise: 10_000,
    hasOptions: false,
    inStock: true,
    madeToOrder: false,
    photo: { id: `photo-${i}` },
    maker: { handle: `m${i % 3}`, businessName: `Maker ${i % 3}`, verified: false },
  }) as unknown as FeedItem;
let mockItems: FeedItem[] = [];

jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/XImage', () => ({ XImage: () => null }));
jest.mock('../../../components/SimplePage', () => ({
  SimplePage: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('../../discovery/useBuyerLocation', () => ({
  useBuyerLocation: () => ({ point: null, area: null }),
}));
jest.mock('../../discovery/visuals', () => ({
  MakerRow: () => null,
  Rail: ({ children }: { children: ReactNode }) => children,
}));
jest.mock('../../discovery/api', () => ({
  useFeed: () => ({ isPending: false, data: { pages: [{ items: mockItems, makers: [] }] } }),
}));
jest.mock('../../discovery/ProductTile', () => {
  const { Text } = jest.requireActual('react-native');
  return {
    TileGrid: ({ items }: { items: FeedItem[] }) =>
      items.map((i) => <Text key={i.id}>{`tile ${i.id}`}</Text>),
  };
});

const show = (page: ReactNode) =>
  render(
    <QueryClientProvider client={queryClient}>
      <GestureHandlerRootView>
        <ThemeProvider>{page}</ThemeProvider>
      </GestureHandlerRootView>
    </QueryClientProvider>,
  );
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2027-01-01T06:00:00Z') });
  jest.mocked(track).mockClear();
  mockItems = Array.from({ length: 16 }, (_, i) => item(i));
});
afterEach(() => {
  queryClient.clear();
  jest.useRealTimers();
});

const TODAY = '2027-01-01';
/** The last day on which a game was the game of the day. */
const dayOf = (game: string) => lastWeek(TODAY).find((d) => gameOf(d) === game)!;
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) => fireEvent.press(button(name));

/** Plays each game to its end with nothing but taps on things that have a name. */
const SOLVE: Record<(typeof GAMES)[number], (day: string) => Promise<void>> = {
  kolam: async (day) => {
    const kolam = kolamOf(day);
    const tap = (dot: number) => fireEvent(button(`Dot ${dot + 1}`), 'accessibilityTap');
    let drawing = reach(kolam, EMPTY, 0);
    await tap(0);
    for (let i = 0; i < kolam.lines.length; i++) {
      const next = hint(kolam, drawing)!;
      drawing = reach(kolam, drawing, next);
      await tap(next);
    }
  },
  lamps: async (day) => {
    const lamps = lampsOf(day);
    for (const i of wayToLight(lamps, lamps.start)!) await press(new RegExp(`^Lamp ${i + 1}, `));
  },
  shells: async (day) => {
    const game = shellsOf(day);
    let board = { cups: game.cups, won: 0 };
    for (let left = TURNS; left > 0 && board.won < game.goal; left--) {
      const { cup } = best(board, left);
      await press(new RegExp(`^Your cup ${cup! + 1}, `));
      await act(async () => jest.advanceTimersByTime(1000));
      board = after(board, cup!);
    }
  },
  dye: async (day) => {
    for (const [i, n] of dyeOf(day).entries()) {
      const name = DYES[i]!.replace(/^./, (c) => c.toUpperCase());
      for (let k = 0; k < n; k++) await press(`One measure of ${name}`);
    }
    await press('Dip the cloth');
  },
  garland: async (day) => {
    const garland = garlandOf(day);
    let order = garland.start;
    for (const [i, flower] of garland.answer.entries()) {
      const from = order.indexOf(flower);
      if (from === i || screen.queryByText('Every flower is in its place.')) continue;
      await press(new RegExp(`^Place ${i + 1}: `));
      await press(new RegExp(`^Place ${from + 1}: `));
      order = swap(order, i, from);
    }
  },
  weave: async (day) => {
    for (const [y, row] of weaveOf(day).entries())
      for (let x = 0; x < THREADS; x++)
        if ((row >> x) & 1) await press(`Row ${y + 1}, column ${x + 1}`);
  },
  wheel: async (day) => {
    const wheel = wheelOf(day);
    let now = wheel.start;
    while (!isWhole(now)) {
      const ring = nextRing(wheel, now)!;
      await press(['Outer ring', 'Middle ring', 'Inner ring'][ring]!);
      now = turn(now, wheel.moves[ring]!);
    }
  },
};
const DONE: Record<(typeof GAMES)[number], string> = {
  kolam: 'Beautiful. Your kolam is complete.',
  lamps: 'Every lamp is lit.',
  shells: 'Well played.',
  dye: 'That is the colour.',
  garland: 'Every flower is in its place.',
  weave: 'Your motif is woven.',
  wheel: 'It is whole again.',
};

it.each(GAMES)('can be finished with taps alone, then shows what makers sell: %s', async (game) => {
  const day = dayOf(game);
  await show(<PlayScreen asked={day} />);
  expect(track).toHaveBeenCalledWith('play_started', { game });
  expect(screen.queryByText('tile p0')).toBeNull();
  await SOLVE[game](day);
  expect(screen.getByText(DONE[game])).toBeTruthy();
  expect(screen.getByText('tile p0')).toBeTruthy();
  expect(track).toHaveBeenCalledWith('play_finished', { game });
  expect(await screen.findByText('You have finished 1 game on this phone.')).toBeTruthy();
  // Playing it again is not a second one.
  await press('Play it again');
  expect(screen.queryByText(DONE[game])).toBeNull();
  expect(screen.getByText('You have finished 1 game on this phone.')).toBeTruthy();
});

it.each(GAMES.filter((g) => g !== 'shells' && g !== 'dye'))(
  'gets everyone to the end who keeps asking for help: %s',
  async (game) => {
    await show(<PlayScreen asked={dayOf(game)} />);
    for (let i = 0; i < 60 && !screen.queryByText(DONE[game]); i++) {
      await press('Help me');
      // Help changes the board itself, or it names what to touch next.
      const said = screen.queryByText(/^Try the marked one: /)?.props.children as string;
      if (!said) continue;
      const next = button(new RegExp(`^${said.slice(20, -1)}(,|$)`));
      if (game === 'kolam') await fireEvent(next, 'accessibilityTap');
      else await fireEvent.press(next);
    }
    expect(screen.getByText(DONE[game])).toBeTruthy();
  },
);

it('opens the game of today, names tomorrow, and keeps the last seven days open', async () => {
  await show(<PlayScreen asked="2020-02-02" />);
  expect(track).toHaveBeenCalledWith('play_started', { game: 'garland' });
  expect(screen.getByText('Tomorrow: Weave the motif')).toBeTruthy();
  expect(gameOf(dayAfter(TODAY))).toBe('weave');
  await press('31 Dec, Match the cloth');
  expect(track).toHaveBeenCalledWith('play_started', { game: 'dye' });
  expect(screen.getByText('Match this')).toBeTruthy();
});

it('takes a move back', async () => {
  const day = dayOf('lamps');
  await show(<PlayScreen asked={day} />);
  const lit = () => screen.queryByText(/ lamps are lit$/)?.props.children as string | undefined;
  expect(button('Take one back').props.accessibilityState).toMatchObject({ disabled: true });
  await press(/^Lamp 1, /);
  expect(lit()).toBeTruthy();
  await press('Take one back');
  expect(lit()).toBeUndefined();
});

it('shows two at a time and ends with exactly what was chosen', async () => {
  await show(<PickScreen />);
  const chosen: string[] = [];
  for (let round = 1; round <= 6; round++) {
    const two = screen.getAllByRole('button', { name: /^Choose: / });
    expect(two).toHaveLength(2);
    chosen.push(/Product (\d+)/.exec(two[round % 2]!.props.accessibilityLabel as string)![1]!);
    await fireEvent.press(two[round % 2]!);
    // A second tap while the heart is shown changes nothing.
    await fireEvent.press(two[(round + 1) % 2]!);
    await act(async () => jest.advanceTimersByTime(500));
  }
  const tiles = screen.getAllByText(/^tile /).map((x) => String(x.props.children));
  expect(tiles).toEqual(chosen.map((i) => `tile p${i}`));
  expect(track).toHaveBeenCalledWith('play_finished', { game: 'pick' });
  await fireEvent.press(screen.getByRole('button', { name: 'Play again' }));
  expect(screen.getAllByRole('button', { name: /^Choose: / })).toHaveLength(2);
});

it('says so when there is too little on sale for a game', async () => {
  mockItems = mockItems.slice(0, 4);
  await show(<PickScreen />);
  expect(screen.getByText('Not enough products yet')).toBeTruthy();
});

it('forgets the finished games when the person signs out', async () => {
  const saved = jest.spyOn(fileStorage, 'setItem');
  const removed = jest.spyOn(fileStorage, 'removeItem');
  await rememberDay('2027-01-01');
  const key = saved.mock.calls.find(([, value]) => String(value).includes('2027-01-01'))?.[0];
  expect(key).toBeTruthy();
  await clearQueryCache();
  expect(removed).toHaveBeenCalledWith(key);
});
