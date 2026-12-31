import { z } from 'zod';

export const appPlatformSchema = z.enum(['android', 'ios']);
export type AppPlatform = z.infer<typeof appPlatformSchema>;

/**
 * The newest build people can install, set on the server. An app with a lower build number says
 * that an update is there. 0 = say nothing.
 */
export type LatestApp = { build: number; storeUrl: string | null };
