import { Appearance } from 'react-native';
import { create } from 'zustand';
import { readSecure, writeSecure } from './secure';

export type AppearanceChoice = 'system' | 'light' | 'dark';

const apply = (choice: AppearanceChoice) =>
  Appearance.setColorScheme(choice === 'system' ? 'unspecified' : choice);

/** Light, dark, or follow the phone. Remembered on this phone. */
export const useAppearance = create<{
  choice: AppearanceChoice;
  set: (c: AppearanceChoice) => void;
}>((set) => ({
  choice: 'system',
  set: (choice) => {
    apply(choice);
    set({ choice });
    void writeSecure('appearance', choice);
  },
}));

export async function restoreAppearance(): Promise<void> {
  const saved = (await readSecure('appearance')) as AppearanceChoice | null;
  if (saved === 'light' || saved === 'dark') {
    apply(saved);
    useAppearance.setState({ choice: saved });
  }
}
