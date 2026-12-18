import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ShopMessageView } from '@xatu/shared';
import { ConversationTranscript } from './conversation-transcript';

const msg = (over: Partial<ShopMessageView>): ShopMessageView => ({
  id: 'm',
  from: 'buyer',
  body: '',
  photos: [],
  createdAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

describe('ConversationTranscript', () => {
  it('shows the viewing-is-logged notice', () => {
    expect(renderToStaticMarkup(<ConversationTranscript messages={[]} />)).toContain(
      'Viewing is logged',
    );
  });

  it('renders messages oldest first with buyer and seller labels', () => {
    const html = renderToStaticMarkup(
      <ConversationTranscript
        messages={[
          msg({
            id: '2',
            from: 'seller',
            body: 'second reply',
            createdAt: '2026-12-01T11:00:00.000Z',
          }),
          msg({ id: '1', from: 'buyer', body: 'first question' }),
        ]}
      />,
    );
    expect(html.indexOf('first question')).toBeGreaterThan(-1);
    expect(html.indexOf('first question')).toBeLessThan(html.indexOf('second reply'));
    expect(html).toContain('Buyer');
    expect(html).toContain('Seller');
  });

  it('renders bodies as plain text, not markup or links', () => {
    const html = renderToStaticMarkup(
      <ConversationTranscript
        messages={[msg({ body: '<img src=x onerror=alert(1)> pay me at https://evil.test' })]}
      />,
    );
    expect(html).toContain('&lt;img src=x');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('<a ');
  });

  it('shows photos from the signed urls and a placeholder for removed senders', () => {
    const html = renderToStaticMarkup(
      <ConversationTranscript
        messages={[
          msg({
            id: '1',
            photos: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                width: 10,
                height: 10,
                blurhash: 'x',
                urls: {
                  thumb: 'https://cdn.test/t',
                  card: 'https://cdn.test/c',
                  full: 'https://cdn.test/f',
                },
              },
            ],
          }),
          msg({ id: '2', from: 'seller', removed: true, createdAt: '2026-12-01T12:00:00.000Z' }),
        ]}
      />,
    );
    expect(html).toContain('https://cdn.test/c');
    expect(html).toContain('Account deleted');
  });

  it('says so when there are no messages', () => {
    expect(renderToStaticMarkup(<ConversationTranscript messages={[]} />)).toContain('No messages');
  });
});
