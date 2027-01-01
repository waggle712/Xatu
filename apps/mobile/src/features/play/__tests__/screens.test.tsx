import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { FeedItem } from '@xatu/shared';
import { ThemeProvider } from '@xatu/ui';
import type { ReactNode } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { track } from '../../../lib/analytics';
import '../../../lib/i18n';
import { clearQueryCache, fileStorage, queryClient } from '../../../lib/queryClient';
import { todayInIndia } from '../../season/calendar';
import { EMPTY, hint, kolamOf, reach } from '../kolam';
import { KolamScreen } from '../KolamScreen';
import { PickScreen } from '../PickScreen';
import { rememberKolam } from '../played';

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
jest.mock('../../discovery/visuals', () => ({ MakerRow: () => null }));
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
  jest.useFakeTimers();
  jest.mocked(track).mockClear();
  mockItems = Array.from({ length: 16 }, (_, i) => item(i));
});
afterEach(() => {
  queryClient.clear();
  jest.useRealTimers();
});

it('draws the whole kolam dot by dot without sliding, then shows what makers sell', async () => {
  await show(<KolamScreen />);
  const kolam = kolamOf(todayInIndia());
  const tap = (dot: number) =>
    fireEvent(screen.getByRole('button', { name: `Dot ${dot + 1}` }), 'accessibilityTap');
  let drawing = reach(kolam, EMPTY, 0);
  await tap(0);
  for (let i = 0; i < kolam.lines.length; i++) {
    expect(screen.queryByText('tile p0')).toBeNull();
    const next = hint(kolam, drawing)!;
    drawing = reach(kolam, drawing, next);
    await tap(next);
  }
  expect(screen.getByText('Beautiful. Your kolam is complete.')).toBeTruthy();
  expect(screen.getByText('tile p0')).toBeTruthy();
  expect(track).toHaveBeenCalledWith('play_finished', { game: 'kolam' });
  expect(await screen.findByText('You have drawn 1 kolam on this phone.')).toBeTruthy();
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

it('forgets the drawn kolams when the person signs out', async () => {
  const saved = jest.spyOn(fileStorage, 'setItem');
  const removed = jest.spyOn(fileStorage, 'removeItem');
  await rememberKolam('2027-01-01');
  const key = saved.mock.calls.find(([, value]) => String(value).includes('2027-01-01'))?.[0];
  expect(key).toBeTruthy();
  await clearQueryCache();
  expect(removed).toHaveBeenCalledWith(key);
});
