import type { INCIDENT_SERVICES, IncidentSeverity } from '@xatu/shared';

export const SERVICES: Record<(typeof INCIDENT_SERVICES)[number], string> = {
  app: 'Phone app',
  api: 'API',
  database: 'Database',
  payments: 'Payments',
  sign_in: 'Sign-in',
  deployment: 'Deployment',
  infrastructure: 'Servers and network',
};
export const SEVERITIES: Record<IncidentSeverity, string> = {
  sev1: 'SEV-1: nobody can use it, or money or data is at risk',
  sev2: 'SEV-2: an important part does not work',
  sev3: 'SEV-3: some people are affected, there is a way around',
  sev4: 'SEV-4: small, nobody is stopped',
};
