import { create } from 'zustand';

/**
 * Sound for reels, one switch for all of them: turning it off on one keeps the next ones quiet
 * too, until the app is closed.
 */
export const useReelSound = create<{ muted: boolean; toggle: () => void }>((set) => ({
  muted: false,
  toggle: () => set((s) => ({ muted: !s.muted })),
}));
