import { Injectable, Logger } from '@nestjs/common';
import { env } from '../../../config/env.js';

export type OtpLanguage = 'ta' | 'en';

/** Sends a login code on WhatsApp. Swapped for the fake in development and tests. */
export abstract class WhatsAppOtpSender {
  /** Throws WhatsAppSendError when the message could not be handed to WhatsApp. */
  abstract send(phoneE164: string, code: string, language: OtpLanguage): Promise<void>;
  /** False for the fake: in production a fake sender means WhatsApp is unavailable. */
  abstract readonly real: boolean;
}

/** A send failed. The message never holds the code, the token or the provider's response body. */
export class WhatsAppSendError extends Error {
  override readonly name = 'WhatsAppSendError';
}

export interface MetaCloudConfig {
  /** e.g. v23.0 */
  graphVersion: string;
  phoneNumberId: string;
  accessToken: string;
  /** Name of the approved Authentication template with a copy-code button. */
  template: string;
}

const SEND_TIMEOUT_MS = 10_000;

/**
 * Meta WhatsApp Cloud API. Sends the Authentication template: the code fills the body and the
 * copy-code button (an Authentication template's button is a URL button with the code as its
 * parameter).
 */
export class MetaCloudOtpSender extends WhatsAppOtpSender {
  readonly real = true;

  constructor(
    private readonly config: MetaCloudConfig,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    super();
  }

  async send(phoneE164: string, code: string, language: OtpLanguage): Promise<void> {
    const { graphVersion, phoneNumberId, accessToken, template } = this.config;
    const url = `https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`;
    const body = {
      messaging_product: 'whatsapp',
      to: phoneE164.replace(/^\+/, ''),
      type: 'template',
      template: {
        name: template,
        language: { code: language },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: code }] },
          {
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: code }],
          },
        ],
      },
    };

    let res: Response;
    try {
      res = await this.fetchImpl(url, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
      });
    } catch (err) {
      // The cause is dropped on purpose: its text is not ours to vouch for.
      const timedOut = err instanceof Error && err.name === 'TimeoutError';
      throw new WhatsAppSendError(
        timedOut ? 'WhatsApp send timed out after 10 s' : 'WhatsApp send failed: network error',
      );
    }
    if (!res.ok) {
      // Only Meta's numeric error code: the body can echo the template parameters (the code).
      const metaCode = await res
        .json()
        .then((j: unknown) => (j as { error?: { code?: unknown } })?.error?.code)
        .catch(() => undefined);
      const suffix = typeof metaCode === 'number' ? ` (Meta error ${metaCode})` : '';
      throw new WhatsAppSendError(`WhatsApp send failed: HTTP ${res.status}${suffix}`);
    }
  }
}

/**
 * Development and test sender: sends nothing and remembers the last code per phone. Outside
 * production it logs the code so the login flow can be tried locally. `down` makes sends fail
 * (the code is still remembered, so tests can prove it never works).
 */
@Injectable()
export class FakeOtpSender extends WhatsAppOtpSender {
  readonly real = false;
  down = false;
  /** Every send attempt, without the code. */
  readonly sent: { phone: string; language: OtpLanguage }[] = [];
  private readonly codes = new Map<string, string>();
  private readonly logger = new Logger('FakeOtpSender');

  async send(phoneE164: string, code: string, language: OtpLanguage): Promise<void> {
    this.codes.set(phoneE164, code);
    if (this.down) throw new WhatsAppSendError('WhatsApp send failed: fake sender is down');
    this.sent.push({ phone: phoneE164, language });
    if (env.NODE_ENV !== 'production') {
      this.logger.log(`WhatsApp code for ${phoneE164}: ${code}`);
    }
  }

  lastCode(phoneE164: string): string | undefined {
    return this.codes.get(phoneE164);
  }
}

/** The configured sender: Meta when WHATSAPP_PROVIDER=meta (env checks its settings), else fake. */
export function createWhatsAppOtpSender(): WhatsAppOtpSender {
  if (env.WHATSAPP_PROVIDER === 'meta') {
    return new MetaCloudOtpSender({
      graphVersion: env.WHATSAPP_GRAPH_VERSION,
      phoneNumberId: env.WHATSAPP_PHONE_NUMBER_ID,
      accessToken: env.WHATSAPP_ACCESS_TOKEN,
      template: env.WHATSAPP_OTP_TEMPLATE,
    });
  }
  return new FakeOtpSender();
}
