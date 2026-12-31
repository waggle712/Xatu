import { Appearance } from 'react-native';
import { create } from 'zustand';
import { readSecure, writeSecure } from './secure';

export type AppearanceChoice = 'system' | 'light' | 'dark';

const apply = (choice: AppearanceChoice) =>
  Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);

/**
 * Light on a new phone, even one in dark mode (owner, 31 Dec 2026). Dark, or following the phone,
 * only when the person chose it; remembered on this phone.
 */
export const useAppearance = create<{
  choice: AppearanceChoice;
  set: (c: AppearanceChoice) => void;
}>((set) => ({
  choice: 'light',
  set: (choice) => {
    apply(choice);
    set({ choice });
    void writeSecure('appearance', choice);
  },
}));

export async function restoreAppearance(): Promise<void> {
  const saved = (await readSecure('appearance')) as AppearanceChoice | null;
  const choice = saved === 'dark' || saved === 'system' ? saved : 'light';
  apply(choice);
  useAppearance.setState({ choice });
}
