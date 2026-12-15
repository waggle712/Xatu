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

/** Friday "New near you this week" digest (prompt 25): opt-in, with the rounded point. */
export function useWeeklyDigest(point: { lat: number; lng: number } | null) {
  const signedIn = useSession((s) => s.status === 'signedIn');
  const qc = useQueryClient();
  const prefs = useQuery({
    queryKey: ['prefs'],
    enabled: signedIn,
    queryFn: () => apiRequest<BuyerPreferences>('/me/preferences'),
  });
  const set = useMutation({
    mutationFn: (enabled: boolean) =>
      apiRequest<BuyerPreferences>('/me/preferences/weekly-digest', {
        method: 'PUT',
        body: enabled && point ? { enabled, lat: point.lat, lng: point.lng } : { enabled: false },
      }),
    onSuccess: (p) => qc.setQueryData(['prefs'], p),
  });
  const enabled = prefs.data?.weeklyDigest ?? false;
  return {
    available: !!prefs.data,
    enabled,
    needsLocation: !enabled && !point,
    toggle: () => set.mutate(!enabled),
  };
}
