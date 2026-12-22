/**
 * Voice notes (prompts 26 and 28): the phone records AAC in an MP4 container (.m4a). We don't
 * transcode; we check it really is an MP4 audio file and read its length from the `mvhd` box,
 * so a "60 second" limit can't be dodged by the client.
 */
export type AudioResult =
  | { ok: true; body: Buffer; contentType: 'audio/mp4'; durationMs: number }
  | { ok: false; reason: 'not_audio' | 'too_long' | 'too_short' };

/** One MP4/QuickTime box: `start` is its first byte, `body` the first byte after its header. */
export interface Mp4Box {
  type: string;
  start: number;
  body: number;
  end: number;
}

/** More boxes than this side by side is not a real file; stop instead of allocating millions. */
const MAX_BOXES_PER_LEVEL = 4096;

/**
 * Reads the boxes laid out back to back in `buf[start, end)`. Every size is checked against the
 * bounds: size 0 means "to the end of the parent", size 1 means a 64-bit size follows, a size
 * smaller than its header or past the end stops the walk. `complete` is false when the walk
 * stopped early (truncated or malformed); `boxes` then holds the ones before the bad header.
 * Callers descend one level at a time and keep their own depth limit.
 */
export function mp4Boxes(
  buf: Buffer,
  start = 0,
  end = buf.length,
): { boxes: Mp4Box[]; complete: boolean } {
  const boxes: Mp4Box[] = [];
  const limit = Math.min(end, buf.length);
  let at = Math.max(0, start);
  while (at < limit) {
    if (at + 8 > limit || boxes.length >= MAX_BOXES_PER_LEVEL) return { boxes, complete: false };
    let size = buf.readUInt32BE(at);
    const type = buf.toString('latin1', at + 4, at + 8);
    let header = 8;
    if (size === 1) {
      if (at + 16 > limit) return { boxes, complete: false };
      const big = buf.readBigUInt64BE(at + 8);
      if (big > BigInt(limit - at)) return { boxes, complete: false };
      size = Number(big);
      header = 16;
    } else if (size === 0) {
      size = limit - at;
    }
    if (size < header || at + size > limit) return { boxes, complete: false };
    boxes.push({ type, start: at, body: at + header, end: at + size });
    at += size; // size >= 8, so the walk always moves forward
  }
  return { boxes, complete: true };
}

/**
 * The movie length from the mvhd that is a direct child of the file's moov. Only that one counts:
 * an mvhd anywhere else (say inside a udta placed before moov) is a decoy. Null if there is no
 * single moov with an mvhd.
 */
export function mp4DurationMs(buf: Buffer): number | null {
  const moovs = mp4Boxes(buf).boxes.filter((b) => b.type === 'moov');
  if (moovs.length !== 1) return null;
  const mvhd = mp4Boxes(buf, moovs[0]!.body, moovs[0]!.end).boxes.find((b) => b.type === 'mvhd');
  const timing = mvhd ? mp4HeaderTiming(buf, mvhd) : null;
  return timing ? Math.round((timing.duration * 1000) / timing.timescale) : null;
}

/**
 * Timescale and duration of an mvhd or mdhd box (same layout: version/flags, creation and
 * modification times, timescale, duration; 32-bit in version 0, 64-bit times in version 1).
 * Null when the box is too short or the timescale is 0.
 */
export function mp4HeaderTiming(
  buf: Buffer,
  box: Mp4Box,
): { timescale: number; duration: number } | null {
  if (box.body + 4 > box.end) return null;
  const v = buf.readUInt8(box.body);
  const body = box.body + 4;
  let timescale: number;
  let duration: number;
  if (v === 1) {
    if (body + 28 > box.end) return null;
    timescale = buf.readUInt32BE(body + 16);
    duration = Number(buf.readBigUInt64BE(body + 20));
  } else {
    if (body + 16 > box.end) return null;
    timescale = buf.readUInt32BE(body + 8);
    duration = buf.readUInt32BE(body + 12);
  }
  return timescale > 0 ? { timescale, duration } : null;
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
