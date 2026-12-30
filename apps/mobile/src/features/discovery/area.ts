import { TRICHY_CENTRE } from '@xatu/shared';
import { create } from 'zustand';
import { fileStorage } from '../../lib/queryClient';

/** Places with shops to show, for people who would rather not share where they are. */
export const AREAS = [
  { key: 'trichy', ...TRICHY_CENTRE },
  { key: 'thanjavur', lat: 10.79, lng: 79.14 },
] as const;
export type AreaKey = (typeof AREAS)[number]['key'];

const KEY = 'chosen-area';
const isArea = (x: unknown): x is AreaKey => AREAS.some((a) => a.key === x);

/** The area picked by hand. It stays on this phone; the server only sees the area's middle. */
export const useChosenArea = create<{ area: AreaKey | null }>(() => ({ area: null }));

let read: Promise<void> | null = null;
/** Reads the saved choice, once. A choice made in the meantime wins. */
export function loadArea(): Promise<void> {
  read ??= fileStorage
    .getItem(KEY)
    .then((saved) => {
      if (isArea(saved) && !useChosenArea.getState().area) useChosenArea.setState({ area: saved });
    })
    .catch(() => undefined);
  return read;
}

/** null: no longer an area, but where the phone is (or the default place). */
export async function chooseArea(area: AreaKey | null): Promise<void> {
  useChosenArea.setState({ area });
  await (area ? fileStorage.setItem(KEY, area) : fileStorage.removeItem(KEY));
}
