import { useQuery } from '@tanstack/react-query';
import { fileStorage, queryClient } from '../../lib/queryClient';

const KEY = 'play-days';
const listKey = ['play-days'] as const;

/** The days the game of the day was finished. Only on this phone, gone at sign-out. */
async function read(): Promise<string[]> {
  try {
    const list: unknown = JSON.parse((await fileStorage.getItem(KEY)) ?? '[]');
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export async function rememberDay(day: string): Promise<void> {
  const next = [...new Set([...(await read()), day])];
  await fileStorage.setItem(KEY, JSON.stringify(next)).catch(() => undefined);
  queryClient.setQueryData(listKey, next);
}

export function usePlayedDays(): string[] {
  const { data } = useQuery({
    queryKey: listKey,
    queryFn: read,
    staleTime: Number.POSITIVE_INFINITY,
  });
  return data ?? [];
}
