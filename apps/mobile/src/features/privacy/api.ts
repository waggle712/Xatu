import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type ConsentDecision,
  type ConsentPurpose,
  type ConsentState,
  consentVersion,
  type DeletionScheduled,
  type DeletionStatus,
  type LegalInfo,
  REQUIRED_CONSENTS,
} from '@xatu/shared';
import { apiRequest } from '../../lib/api';
import type { PhoneCredential } from '../auth/phone-auth';
import { writeSecure } from '../../lib/secure';
import { useSession } from '../../store/session';

export const privacyKeys = {
  consents: ['privacy', 'consents'] as const,
  deletion: ['privacy', 'deletion'] as const,
  legalInfo: ['privacy', 'legal-info'] as const,
};

/** Company name, address and retention period for the legal texts (public). */
export function useLegalInfo() {
  return useQuery({
    queryKey: privacyKeys.legalInfo,
    staleTime: 3600_000,
    queryFn: () => apiRequest<LegalInfo>('/legal/info', { auth: false }),
  });
}

export function useConsents() {
  const signedIn = useSession((s) => s.status === 'signedIn');
  return useQuery({
    queryKey: privacyKeys.consents,
    enabled: signedIn,
    queryFn: () => apiRequest<ConsentState[]>('/me/consents'),
  });
}

/** True only when the person has turned this optional purpose on. */
export function useConsentGranted(purpose: ConsentPurpose): boolean {
  return useConsents().data?.find((c) => c.purpose === purpose)?.granted ?? false;
}

/** Decisions use the version of the text shipped in this app. */
export const decision = (purpose: ConsentPurpose, granted: boolean): ConsentDecision => ({
  purpose,
  granted,
  version: consentVersion(purpose),
});

/**
 * Gives or withdraws consent. When the required ones are now accepted, the cached user is
 * updated so the consent screen gives way to the app.
 */
export function useDecideConsents() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (decisions: ConsentDecision[]) =>
      apiRequest<ConsentState[]>('/me/consents', { method: 'POST', body: { decisions } }),
    onSuccess: async (states) => {
      qc.setQueryData(privacyKeys.consents, states);
      const { user } = useSession.getState();
      // Only the required documents gate the app (same rule as the API's hasRequiredConsents).
      const consentRequired = states.some(
        (s) => REQUIRED_CONSENTS.includes(s.purpose) && s.needsAction,
      );
      if (user && user.consentRequired !== consentRequired) {
        const next = { ...user, consentRequired };
        useSession.setState({ user: next });
        await writeSecure('user', JSON.stringify(next));
      }
    },
  });
}

export function useDeletionStatus() {
  return useQuery({
    queryKey: privacyKeys.deletion,
    queryFn: () => apiRequest<DeletionStatus>('/me/deletion'),
  });
}

export function requestDeletion(credential: PhoneCredential): Promise<DeletionScheduled> {
  return apiRequest<DeletionScheduled>('/me/deletion', {
    method: 'POST',
    body: credential,
  });
}

/** Everything the API holds about me, as JSON text. */
export async function downloadMyData(): Promise<string> {
  const data = await apiRequest<unknown>('/me/export');
  return JSON.stringify(data, null, 2);
}
