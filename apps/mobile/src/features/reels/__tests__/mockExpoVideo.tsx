/**
 * A stand-in for expo-video in Jest: `jest.mock('expo-video', () => jest.requireActual('./mockExpoVideo'))`.
 * Counts players that are mounted right now (and the most ever at once), and lets a test emit
 * player events.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';

type Listener = (payload?: unknown) => void;

export type MockPlayer = {
  source: unknown;
  playing: boolean;
  loop: boolean;
  muted: boolean;
  currentTime: number;
  duration: number;
  timeUpdateEventInterval: number;
  released: boolean;
  play: jest.Mock;
  pause: jest.Mock;
  addListener: (event: string, cb: Listener) => { remove: () => void };
  emit: (event: string, payload?: unknown) => void;
};

export const players = {
  live: new Set<MockPlayer>(),
  all: [] as MockPlayer[],
  maxLive: 0,
  /** When true, play() and pause() report playingChange at once (the video is loaded). */
  autoEvents: true,
  reset() {
    this.live.clear();
    this.all = [];
    this.maxLive = 0;
    this.autoEvents = true;
  },
  /** The mounted player for a video url. */
  of(url: string): MockPlayer | undefined {
    return [...this.live].find((p) => p.source === url);
  },
  playing(): MockPlayer[] {
    return [...this.live].filter((p) => p.playing);
  },
};

function makePlayer(source: unknown): MockPlayer {
  const listeners: Record<string, Set<Listener>> = {};
  const p: MockPlayer = {
    source,
    playing: false,
    loop: false,
    muted: false,
    currentTime: 0,
    duration: 15,
    timeUpdateEventInterval: 0,
    released: false,
    play: jest.fn(() => {
      const was = p.playing;
      p.playing = true;
      if (players.autoEvents && !was) p.emit('playingChange', { isPlaying: true });
    }),
    pause: jest.fn(() => {
      const was = p.playing;
      p.playing = false;
      if (players.autoEvents && was) p.emit('playingChange', { isPlaying: false });
    }),
    addListener: (event, cb) => {
      (listeners[event] ??= new Set()).add(cb);
      return { remove: () => listeners[event]?.delete(cb) };
    },
    emit: (event, payload) => listeners[event]?.forEach((cb) => cb(payload)),
  };
  return p;
}

export function useVideoPlayer(source: unknown, setup?: (p: MockPlayer) => void): MockPlayer {
  const [player] = useState(() => {
    const p = makePlayer(source);
    setup?.(p);
    return p;
  });
  useEffect(() => {
    players.live.add(player);
    players.all.push(player);
    players.maxLive = Math.max(players.maxLive, players.live.size);
    return () => {
      player.released = true;
      player.playing = false;
      players.live.delete(player);
    };
  }, [player]);
  return player;
}

export function VideoView(props: { player: MockPlayer; testID?: string }) {
  return <View testID={props.testID ?? 'video-view'} />;
}
