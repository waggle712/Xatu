/**
 * Voice notes (prompts 26 and 28): the phone records AAC in an MP4 container (.m4a). We don't
 * transcode; we check it really is an MP4 audio file and read its length from the `mvhd` box,
 * so a "60 second" limit can't be dodged by the client.
 */
export type AudioResult =
  | { ok: true; body: Buffer; contentType: 'audio/mp4'; durationMs: number }
  | { ok: false; reason: 'not_audio' | 'too_long' | 'too_short' };

const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'udta']);

/** Walks top-level boxes (and into moov) to find mvhd; returns its duration in ms. */
export function mp4DurationMs(buf: Buffer): number | null {
  const walk = (start: number, end: number, depth: number): number | null => {
    let at = start;
    while (at + 8 <= end) {
      let size = buf.readUInt32BE(at);
      const type = buf.toString('latin1', at + 4, at + 8);
      let header = 8;
      if (size === 1) {
        if (at + 16 > end) return null;
        const big = buf.readBigUInt64BE(at + 8);
        if (big > BigInt(end - at)) return null;
        size = Number(big);
        header = 16;
      } else if (size === 0) {
        size = end - at;
      }
      if (size < header || at + size > end) return null;
      if (type === 'mvhd') {
        const v = buf.readUInt8(at + header);
        const body = at + header + 4;
        if (v === 1) {
          if (body + 28 > at + size) return null;
          const timescale = buf.readUInt32BE(body + 16);
          const duration = Number(buf.readBigUInt64BE(body + 20));
          return timescale > 0 ? Math.round((duration * 1000) / timescale) : null;
        }
        if (body + 16 > at + size) return null;
        const timescale = buf.readUInt32BE(body + 8);
        const duration = buf.readUInt32BE(body + 12);
        return timescale > 0 ? Math.round((duration * 1000) / timescale) : null;
      }
      if (CONTAINERS.has(type) && depth < 4) {
        const found = walk(at + header, at + size, depth + 1);
        if (found !== null) return found;
      }
      at += size;
    }
    return null;
  };
  return walk(0, buf.length, 0);
}

export function processAudio(input: Buffer, maxSeconds: number): AudioResult {
  if (input.length < 16 || input.toString('latin1', 4, 8) !== 'ftyp') {
    return { ok: false, reason: 'not_audio' };
  }
  const brand = input.toString('latin1', 8, 12);
  if (!['M4A ', 'mp42', 'isom', 'mp41', 'iso2', 'M4B '].includes(brand)) {
    return { ok: false, reason: 'not_audio' };
  }
  const durationMs = mp4DurationMs(input);
  if (durationMs === null) return { ok: false, reason: 'not_audio' };
  if (durationMs < 500) return { ok: false, reason: 'too_short' };
  // One second of slack for the recorder's own rounding.
  if (durationMs > (maxSeconds + 1) * 1000) return { ok: false, reason: 'too_long' };
  return { ok: true, body: input, contentType: 'audio/mp4', durationMs };
}

/** A minimal valid .m4a header for tests: ftyp + moov/mvhd with the given length. */
export function fakeM4a(durationMs: number): Buffer {
  const ftyp = Buffer.alloc(20);
  ftyp.writeUInt32BE(20, 0);
  ftyp.write('ftypM4A ', 4, 'latin1');
  ftyp.writeUInt32BE(0, 12);
  ftyp.write('M4A ', 16, 'latin1');
  const mvhd = Buffer.alloc(8 + 100);
  mvhd.writeUInt32BE(108, 0);
  mvhd.write('mvhd', 4, 'latin1');
  mvhd.writeUInt8(0, 8);
  mvhd.writeUInt32BE(1000, 8 + 4 + 8); // timescale
  mvhd.writeUInt32BE(durationMs, 8 + 4 + 12);
  const moov = Buffer.alloc(8);
  moov.writeUInt32BE(8 + mvhd.length, 0);
  moov.write('moov', 4, 'latin1');
  return Buffer.concat([ftyp, moov, mvhd, Buffer.alloc(64)]);
}
