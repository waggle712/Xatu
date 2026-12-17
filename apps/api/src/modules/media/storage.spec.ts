import { describe, expect, it } from 'vitest';
import { cacheControlFor, isPublicReelKey } from './storage.js';

describe('cacheControlFor (Ruling 28)', () => {
  it('caches public reel files for 5 minutes, so a takedown needs no CDN purge', () => {
    const key = 'media/reels/0190c1f2-0000-7000-8000-000000000001-AbC_12.mp4';
    expect(isPublicReelKey(key)).toBe(true);
    expect(cacheControlFor(key)).toBe('public, max-age=300');
    expect(cacheControlFor('media/reels/0190c1f2-0000-7000-8000-000000000001-x.jpg')).toBe(
      'public, max-age=300',
    );
  });

  it('keeps the 1-year immutable cache for every other public file', () => {
    expect(cacheControlFor('media/0190c1f2-0000-7000-8000-000000000001.jpg')).toBe(
      'public, max-age=31536000, immutable',
    );
    expect(isPublicReelKey('media/0190c1f2-0000-7000-8000-000000000001.jpg')).toBe(false);
  });

  it('never caches private files', () => {
    expect(cacheControlFor('private/0190c1f2-0000-7000-8000-000000000001.mp4')).toBe(
      'private, no-store',
    );
  });
});
