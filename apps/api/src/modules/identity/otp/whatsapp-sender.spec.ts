import { vi } from 'vitest';
import { FakeOtpSender, MetaCloudOtpSender, WhatsAppSendError } from './whatsapp-sender.js';

const config = {
  graphVersion: 'v23.0',
  phoneNumberId: '1234567890',
  accessToken: 'EAAG-secret-access-token',
  template: 'login_code',
};

const okResponse = () =>
  new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

describe('MetaCloudOtpSender', () => {
  it('sends the authentication template with the code in the body and the copy-code button', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    const sender = new MetaCloudOtpSender(config, fetchMock);
    expect(sender.real).toBe(true);

    await sender.send('+919876543210', '123456', 'ta');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://graph.facebook.com/v23.0/1234567890/messages');
    expect(init.method).toBe('POST');
    const headers = new Headers(init.headers);
    expect(headers.get('Authorization')).toBe('Bearer EAAG-secret-access-token');
    expect(headers.get('Content-Type')).toBe('application/json');
    expect(init.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.parse(init.body as string)).toEqual({
      messaging_product: 'whatsapp',
      to: '919876543210',
      type: 'template',
      template: {
        name: 'login_code',
        language: { code: 'ta' },
        components: [
          { type: 'body', parameters: [{ type: 'text', text: '123456' }] },
          {
            type: 'button',
            sub_type: 'url',
            index: '0',
            parameters: [{ type: 'text', text: '123456' }],
          },
        ],
      },
    });
  });

  it('uses the English template language when asked', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    await new MetaCloudOtpSender(config, fetchMock).send('+919876543210', '654321', 'en');
    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.template.language).toEqual({ code: 'en' });
  });

  it('times out after 10 seconds', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    const fetchMock = vi.fn().mockResolvedValue(okResponse());
    await new MetaCloudOtpSender(config, fetchMock).send('+919876543210', '123456', 'ta');
    expect(timeout).toHaveBeenCalledWith(10_000);
    timeout.mockRestore();
  });

  it('a non-2xx response throws WhatsAppSendError without the code, the token or the body', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { message: 'Bad parameter 123456', code: 131008, type: 'OAuthException' },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const err = await new MetaCloudOtpSender(config, fetchMock)
      .send('+919876543210', '123456', 'ta')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WhatsAppSendError);
    const text = `${(err as Error).message} ${String((err as Error).stack)}`;
    expect(text).toContain('400');
    expect(text).toContain('131008');
    expect(text).not.toContain('123456');
    expect(text).not.toContain(config.accessToken);
    expect(text).not.toContain('Bad parameter');
  });

  it('a timeout throws WhatsAppSendError without the code or the token', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(
        new DOMException(`The operation timed out (${config.accessToken} 123456)`, 'TimeoutError'),
      );
    const err = await new MetaCloudOtpSender(config, fetchMock)
      .send('+919876543210', '123456', 'ta')
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WhatsAppSendError);
    expect((err as Error).message).toMatch(/timed out/i);
    expect((err as Error).message).not.toContain('123456');
    expect((err as Error).message).not.toContain(config.accessToken);
  });

  it('a network failure throws WhatsAppSendError', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('fetch failed'));
    await expect(
      new MetaCloudOtpSender(config, fetchMock).send('+919876543210', '123456', 'ta'),
    ).rejects.toBeInstanceOf(WhatsAppSendError);
  });
});

describe('FakeOtpSender', () => {
  it('keeps the last code per phone and is not a real sender', async () => {
    const fake = new FakeOtpSender();
    expect(fake.real).toBe(false);
    await fake.send('+919876543210', '111111', 'ta');
    await fake.send('+919876543210', '222222', 'en');
    expect(fake.lastCode('+919876543210')).toBe('222222');
    expect(fake.lastCode('+919999999999')).toBeUndefined();
  });

  it('fails while down, still remembering the code it could not deliver', async () => {
    const fake = new FakeOtpSender();
    fake.down = true;
    await expect(fake.send('+919876543210', '333333', 'ta')).rejects.toBeInstanceOf(
      WhatsAppSendError,
    );
    expect(fake.lastCode('+919876543210')).toBe('333333');
  });
});
