import { useQuery } from '@tanstack/react-query';
import { flagDefault, type FlagKey, type FlagsView } from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import { useSession } from '../../store/session';

/**
 * Server flags (prompts 23–30): the API decides, the staff console changes them. Until the
 * answer arrives (or offline) each flag is at its default: features off, kill switches on.
 */
export function useServerFlags() {
  const signedIn = useSession((s) => !!s.user);
  return useQuery({
    queryKey: ['flags', signedIn],
    queryFn: () => apiRequest<FlagsView>(signedIn ? '/me/flags' : '/flags', { auth: signedIn }),
    staleTime: 60_000,
  });
}

export function useServerFlag(key: FlagKey): boolean {
  const { data } = useServerFlags();
  return data?.[key] ?? flagDefault(key);
}
