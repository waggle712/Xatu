import { useQuery } from '@tanstack/react-query';
import type { AuthMethods } from '@xatu/shared';
import { apiRequest } from '../../lib/api';

/** Which ways of sending the login code are on. A failed lookup means SMS only. */
export function useAuthMethods(): AuthMethods {
  const { data } = useQuery({
    queryKey: ['auth-methods'],
    queryFn: () =>
      apiRequest<AuthMethods>('/auth/methods', { auth: false }).catch((): AuthMethods => ({
        whatsapp: false,
      })),
    staleTime: 5 * 60_000,
  });
  return data ?? { whatsapp: false };
}
