import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { BuyerPreferences } from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import { useSession } from '../../store/session';

/** Auto-follow after a first completed order (prompt 24). */
export function useAutoFollow() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const qc = useQueryClient();
  const prefs = useQuery({
    queryKey: ['prefs'],
    enabled: signedIn,
    queryFn: () => apiRequest<BuyerPreferences>('/me/preferences'),
  });
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      apiRequest<BuyerPreferences>('/me/preferences/auto-follow', {
        method: 'PUT',
        body: { enabled },
      }),
    onSuccess: (p) => qc.setQueryData(['prefs'], p),
  });
  const enabled = prefs.data?.autoFollowMakers ?? true;
  return {
    available: !!prefs.data,
    enabled,
    toggle: () => set.mutate(!enabled),
  };
}
