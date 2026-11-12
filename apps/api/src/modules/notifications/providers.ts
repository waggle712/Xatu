import { Injectable, Logger } from '@nestjs/common';
import { env } from '../../config/env.js';

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
}
/** ok, or why not; `deadToken` = the app is gone from that phone (delete the token). */
export type PushResult = { ok: true } | { ok: false; error: string; deadToken?: boolean };

export interface PushProvider {
  send(messages: PushMessage[]): Promise<PushResult[]>;
}
export interface SmsProvider {
  send(phone: string, text: string): Promise<void>;
}
export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');
export const SMS_PROVIDER = Symbol('SMS_PROVIDER');

/** Expo's push service (HTTP v2). One request per batch of up to 100 messages. */
@Injectable()
export class ExpoPushProvider implements PushProvider {
  async send(messages: PushMessage[]): Promise<PushResult[]> {
    const res = await fetch(env.EXPO_PUSH_URL, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json',
        ...(env.EXPO_ACCESS_TOKEN ? { authorization: `Bearer ${env.EXPO_ACCESS_TOKEN}` } : {}),
      },
      body: JSON.stringify(
        messages.map((m) => ({ ...m, sound: 'default', priority: 'high', channelId: 'orders' })),
      ),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Expo push HTTP ${res.status}`);
    const json = (await res.json()) as {
      data?: { status: 'ok' | 'error'; message?: string; details?: { error?: string } }[];
    };
    return messages.map((_, i) => {
      const t = json.data?.[i];
      if (t?.status === 'ok') return { ok: true };
      const code = t?.details?.error ?? 'unknown';
      return { ok: false, error: code, deadToken: code === 'DeviceNotRegistered' };
    });
  }
}

/**
 * The SMS provider isn't chosen yet (decided 12 Nov 2026): this one only logs that an SMS would
 * go, never the number or the text. Swap in the real one behind SMS_PROVIDER.
 */
@Injectable()
export class FakeSmsProvider implements SmsProvider {
  private readonly logger = new Logger('FakeSms');
  async send(_phone: string, text: string): Promise<void> {
    this.logger.log(`SMS not sent (no provider yet), ${text.length} chars`);
  }
}
