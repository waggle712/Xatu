import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { mp4DurationMs } from './audio-processor.js';
import { processVideo } from './video-processor.js';

const fixture = (name: string): Buffer =>
  readFileSync(fileURLToPath(new URL(`../../../test/fixtures/video/${name}`, import.meta.url)));

const limits = { minMs: 5_000, maxMs: 91_000, maxBytes: 40 * 1024 * 1024 };
const LOCATION = Buffer.from('©xyz', 'latin1');

/** Builds one box: 32-bit size, 4-character type, then the parts. */
function box(type: string, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  const header = Buffer.alloc(8);
  header.writeUInt32BE(8 + body.length, 0);
  header.write(type, 4, 'latin1');
  return Buffer.concat([header, body]);
}
const ftyp = () => box('ftyp', Buffer.from('isom\0\0\0\0isomavc1', 'latin1'));
function mvhd(durationMs: number): Buffer {
  const b = Buffer.alloc(100);
  b.writeUInt32BE(1000, 12); // timescale
  b.writeUInt32BE(durationMs, 16);
  return box('mvhd', b);
}
function tkhd(width: number, height: number, rotate90 = false): Buffer {
  const b = Buffer.alloc(84);
  const m = 40; // matrix a b u c d v x y w
  b.writeInt32BE(rotate90 ? 0 : 0x10000, m);
  b.writeInt32BE(rotate90 ? 0x10000 : 0, m + 4);
  b.writeInt32BE(rotate90 ? -0x10000 : 0, m + 12);
  b.writeInt32BE(rotate90 ? 0 : 0x10000, m + 16);
  b.writeUInt32BE(0x40000000, m + 32);
  b.writeUInt32BE(width * 0x10000, 76);
  b.writeUInt32BE(height * 0x10000, 80);
  return box('tkhd', b);
}
function hdlr(handler: string): Buffer {
  const b = Buffer.alloc(25);
  b.write(handler, 8, 'latin1');
  return box('hdlr', b);
}
const mdat = () => box('mdat', Buffer.alloc(64, 7));

describe('processVideo', () => {
  it('accepts a 30 s clip: length from mvhd, size from the video track’s tkhd', () => {
    const input = fixture('clip-30s.mp4');
    const result = processVideo(input, limits);
    expect(result).toMatchObject({ ok: true, contentType: 'video/mp4', width: 64, height: 114 });
    if (!result.ok) throw new Error('expected ok');
    expect(Math.abs(result.durationMs - 30_000)).toBeLessThan(200);
    expect(result.body.length).toBe(input.length);
  });

  it('refuses clips that are too short or too long', () => {
    expect(processVideo(fixture('clip-3s.mp4'), limits)).toEqual({
      ok: false,
      reason: 'too_short',
    });
    expect(processVideo(fixture('clip-95s.mp4'), limits)).toEqual({
      ok: false,
      reason: 'too_long',
    });
  });

  it('refuses audio-only files and other files named .mp4', () => {
    expect(processVideo(fixture('audio-only.m4a'), limits)).toEqual({
      ok: false,
      reason: 'not_video',
    });
    expect(processVideo(fixture('jpeg-renamed.mp4'), limits)).toEqual({
      ok: false,
      reason: 'not_video',
    });
    expect(processVideo(Buffer.alloc(0), limits)).toEqual({ ok: false, reason: 'not_video' });
  });

  it('refuses files over the byte limit before parsing them', () => {
    const input = fixture('clip-30s.mp4');
    expect(processVideo(input, { ...limits, maxBytes: input.length - 1 })).toEqual({
      ok: false,
      reason: 'too_large',
    });
  });

  it('wipes the GPS location (moov/udta/©xyz) without moving anything', () => {
    const input = fixture('clip-30s-location.mp4');
    expect(input.includes(LOCATION)).toBe(true);
    expect(input.includes(Buffer.from('+10.7905'))).toBe(true);
    const copy = Buffer.from(input);
    const result = processVideo(input, limits);
    if (!result.ok) throw new Error(`expected ok, got ${result.reason}`);
    expect(result.body.includes(LOCATION)).toBe(false);
    expect(result.body.includes(Buffer.from('+10.7905'))).toBe(false);
    expect(result.body.includes(Buffer.from('camera'))).toBe(false); // trak/udta/name
    expect(result.body.length).toBe(input.length);
    expect(mp4DurationMs(result.body)).toBe(result.durationMs);
    expect(processVideo(result.body, limits)).toMatchObject({ ok: true, width: 64, height: 114 });
    // The sample data is untouched: everything after moov is byte-for-byte the same.
    const moovEnd = input.indexOf('moov') - 4 + input.readUInt32BE(input.indexOf('moov') - 4);
    expect(result.body.subarray(moovEnd).equals(input.subarray(moovEnd))).toBe(true);
    expect(input.equals(copy)).toBe(true); // the input buffer is not modified
  });

  it('wipes udta and meta wherever they sit: moov, trak and top level', () => {
    const secret = (tag: string) => Buffer.from(`SECRET-${tag}`, 'latin1');
    const input = Buffer.concat([
      ftyp(),
      box(
        'moov',
        mvhd(30_000),
        box(
          'trak',
          tkhd(0, 0),
          box('mdia', hdlr('soun')),
          box('meta', Buffer.alloc(4), secret('trak-meta')),
        ),
        box(
          'trak',
          tkhd(720, 1280),
          box('mdia', hdlr('vide'), box('udta', secret('mdia-udta'))),
          box('udta', box('©xyz', secret('trak-udta'))),
        ),
        box('meta', Buffer.alloc(4), box('hdlr', Buffer.alloc(25)), secret('moov-meta')),
        box('udta', box('©xyz', secret('moov-udta'))),
      ),
      box('udta', secret('top-udta')),
      mdat(),
    ]);
    const result = processVideo(input, limits);
    if (!result.ok) throw new Error(`expected ok, got ${result.reason}`);
    expect(result).toMatchObject({ width: 720, height: 1280, durationMs: 30_000 });
    expect(result.body.length).toBe(input.length);
    expect(result.body.includes(Buffer.from('SECRET'))).toBe(false);
    expect(result.body.includes(LOCATION)).toBe(false);
    expect(processVideo(result.body, limits)).toMatchObject({ ok: true, durationMs: 30_000 });
  });

  it('wipes an XMP uuid box and leaves other uuid boxes alone', () => {
    const xmpId = Buffer.from('be7acfcb97a942e89c71999491e3afac', 'hex');
    const otherId = Buffer.from('00112233445566778899aabbccddeeff', 'hex');
    const other = box('uuid', otherId, Buffer.from('keep-me'));
    const input = Buffer.concat([
      ftyp(),
      box('moov', mvhd(10_000), box('trak', tkhd(64, 64), box('mdia', hdlr('vide')))),
      box('uuid', xmpId, Buffer.from('SECRET-xmp')),
      other,
      mdat(),
    ]);
    const result = processVideo(input, limits);
    if (!result.ok) throw new Error(`expected ok, got ${result.reason}`);
    expect(result.body.includes(Buffer.from('SECRET-xmp'))).toBe(false);
    expect(result.body.includes(xmpId)).toBe(false);
    expect(result.body.includes(other)).toBe(true);
  });

  it('reports the display size of a portrait video stored with a 90° rotation', () => {
    const input = Buffer.concat([
      ftyp(),
      box('moov', mvhd(10_000), box('trak', tkhd(1280, 720, true), box('mdia', hdlr('vide')))),
      mdat(),
    ]);
    expect(processVideo(input, limits)).toMatchObject({ ok: true, width: 720, height: 1280 });
  });

  it('only counts a vide handler in trak/mdia/hdlr', () => {
    const fake = (inner: Buffer) =>
      Buffer.concat([ftyp(), box('moov', mvhd(10_000), inner), mdat()]);
    // Handler in minf (a data handler) or in moov/meta does not make a video track.
    const minf = box('trak', tkhd(64, 64), box('mdia', hdlr('soun'), box('minf', hdlr('vide'))));
    expect(processVideo(fake(minf), limits)).toEqual({ ok: false, reason: 'not_video' });
    const meta = box('meta', Buffer.alloc(4), hdlr('vide'));
    expect(processVideo(fake(meta), limits)).toEqual({ ok: false, reason: 'not_video' });
    // A video track with no picture size is broken.
    const empty = box('trak', tkhd(0, 0), box('mdia', hdlr('vide')));
    expect(processVideo(fake(empty), limits)).toEqual({ ok: false, reason: 'not_video' });
    // No mdat: nothing to play.
    const noMdat = Buffer.concat([
      ftyp(),
      box('moov', mvhd(10_000), box('trak', tkhd(64, 64), box('mdia', hdlr('vide')))),
    ]);
    expect(processVideo(noMdat, limits)).toEqual({ ok: false, reason: 'not_video' });
  });

  describe('hostile input never throws and is refused', () => {
    const notVideo = { ok: false, reason: 'not_video' };
    const valid = () => box('trak', tkhd(64, 64), box('mdia', hdlr('vide')));

    it('box sizes past the end, 64-bit sizes and zero sizes', () => {
      const past = Buffer.concat([ftyp(), box('moov', mvhd(10_000), valid()), mdat()]);
      past.writeUInt32BE(0x7fffffff, ftyp().length); // moov claims 2 GB
      expect(processVideo(past, limits)).toEqual(notVideo);

      const huge = Buffer.alloc(16);
      huge.writeUInt32BE(1, 0);
      huge.write('moov', 4, 'latin1');
      huge.writeBigUInt64BE(0xffffffffffffffffn, 8);
      expect(processVideo(Buffer.concat([ftyp(), huge]), limits)).toEqual(notVideo);

      const tooSmall = Buffer.alloc(16);
      tooSmall.writeUInt32BE(1, 0);
      tooSmall.write('moov', 4, 'latin1');
      tooSmall.writeBigUInt64BE(4n, 8); // smaller than its own header
      expect(processVideo(Buffer.concat([ftyp(), tooSmall, mdat()]), limits)).toEqual(notVideo);

      const sizeFour = Buffer.concat([ftyp(), box('moov', mvhd(10_000)), mdat()]);
      sizeFour.writeUInt32BE(4, ftyp().length); // size below the 8-byte header
      expect(processVideo(sizeFour, limits)).toEqual(notVideo);

      // size 0 = "to the end of the parent": a zero-size trak inside moov must not loop.
      const zero = Buffer.concat([ftyp(), box('moov', mvhd(10_000), Buffer.from('\0\0\0\0trak'))]);
      expect(processVideo(zero, limits)).toEqual(notVideo);

      // A valid file whose mdat runs to the end (size 0) is fine.
      const toEnd = Buffer.concat([
        ftyp(),
        box('moov', mvhd(10_000), valid()),
        Buffer.from('\0\0\0\0mdat'),
        Buffer.alloc(32),
      ]);
      expect(processVideo(toEnd, limits)).toMatchObject({ ok: true });
    });

    it('deep nesting and truncated tkhd / hdlr boxes', () => {
      let deep = valid();
      for (let i = 0; i < 2_000; i++) deep = box(i % 2 ? 'moov' : 'trak', deep);
      expect(processVideo(Buffer.concat([ftyp(), deep, mdat()]), limits)).toEqual(notVideo);

      let udta = box('©xyz', Buffer.from('SECRET'));
      for (let i = 0; i < 2_000; i++) udta = box('trak', udta);
      expect(() =>
        processVideo(Buffer.concat([ftyp(), box('moov', mvhd(10_000), udta), mdat()]), limits),
      ).not.toThrow();

      const shortTkhd = box('trak', box('tkhd', Buffer.alloc(10)), box('mdia', hdlr('vide')));
      const shortHdlr = box('trak', tkhd(64, 64), box('mdia', box('hdlr', Buffer.alloc(6))));
      for (const trak of [shortTkhd, shortHdlr]) {
        const file = Buffer.concat([ftyp(), box('moov', mvhd(10_000), trak), mdat()]);
        expect(processVideo(file, limits)).toEqual(notVideo);
      }
    });

    it('every truncation of a real clip', () => {
      const input = fixture('clip-30s.mp4');
      for (let cut = 0; cut < input.length; cut += cut < 4096 ? 1 : 97) {
        const result = processVideo(input.subarray(0, cut), limits);
        expect(result.ok).toBe(false);
      }
    });

    it('refuses a valid file whose metadata walk would go deeper than the limit', () => {
      let chain = box('udta', Buffer.from('SECRET-deep'));
      for (let i = 0; i < 20; i++) chain = box('trak', chain);
      const file = Buffer.concat([ftyp(), box('moov', mvhd(10_000), valid(), chain), mdat()]);
      expect(processVideo(file, limits)).toEqual(notVideo);
    });

    it('random byte changes in the header area', () => {
      const input = fixture('clip-30s-location.mp4');
      let seed = 42;
      const rand = () => ((seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31) / 2 ** 31) * 1;
      const headerEnd = input.indexOf('mdat');
      for (let round = 0; round < 2_000; round++) {
        const copy = Buffer.from(input);
        const flips = 1 + Math.floor(rand() * 4);
        for (let f = 0; f < flips; f++) {
          copy[Math.floor(rand() * headerEnd)] = Math.floor(rand() * 256);
        }
        expect(() => processVideo(copy, limits)).not.toThrow();
      }
    });
  });
});
