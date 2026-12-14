import { describe, expect, it } from 'vitest';
import { fakeM4a, mp4DurationMs, processAudio } from './audio-processor.js';

describe('processAudio', () => {
  it('reads the length from mvhd', () => {
    expect(mp4DurationMs(fakeM4a(42_500))).toBe(42_500);
  });
  it('accepts up to the limit (plus a second of slack)', () => {
    expect(processAudio(fakeM4a(60_900), 60)).toMatchObject({ ok: true, durationMs: 60_900 });
    expect(processAudio(fakeM4a(61_500), 60)).toEqual({ ok: false, reason: 'too_long' });
    expect(processAudio(fakeM4a(31_500), 30)).toEqual({ ok: false, reason: 'too_long' });
    expect(processAudio(fakeM4a(200), 60)).toEqual({ ok: false, reason: 'too_short' });
  });
  it('refuses anything that is not an MP4 audio file', () => {
    expect(processAudio(Buffer.from('not audio at all, not even close'), 60)).toEqual({
      ok: false,
      reason: 'not_audio',
    });
    const truncated = fakeM4a(10_000).subarray(0, 40);
    expect(processAudio(truncated, 60)).toEqual({ ok: false, reason: 'not_audio' });
  });
});
