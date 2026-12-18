import { type Mp4Box, mp4Boxes, mp4HeaderTiming } from './audio-processor.js';

/**
 * Seller reels: the phone compresses to an H.264/AAC MP4 before upload. We don't transcode; we
 * check the file really is an MP4 with an H.264 video track, read its length (the longest of
 * mvhd, every mdhd and the video sample table) and picture size (the video track's tkhd), and
 * wipe metadata boxes that can carry a GPS location. The client's content type and file name are
 * never trusted.
 */
export type VideoResult =
  | {
      ok: true;
      body: Buffer;
      contentType: 'video/mp4';
      durationMs: number;
      width: number;
      height: number;
    }
  | { ok: false; reason: 'not_video' | 'too_long' | 'too_short' | 'too_large' };

export interface VideoLimits {
  minMs: number;
  maxMs: number;
  maxBytes: number;
}

/** Boxes whose children may hold udta/meta. Sample data (mdat) is never walked. */
const CONTAINERS = new Set(['moov', 'trak', 'mdia', 'minf', 'stbl', 'edts', 'dinf']);
/** Metadata boxes: QuickTime/iTunes tags, ©xyz and loci locations, mdta keys, XMP. */
const METADATA = new Set(['udta', 'meta']);
/** Adobe XMP packet stored as a uuid box (can hold GPS). Other uuid boxes are left alone. */
const XMP_UUID = Buffer.from('be7acfcb97a942e89c71999491e3afac', 'hex');
const MAX_DEPTH = 8;
/**
 * Fragmented MP4: samples live in moof fragments that moov doesn't describe, so moov's length
 * would not bound the playback. The phone never sends one; refuse it (with mvex in moov).
 */
const FRAGMENT_BOXES = new Set(['moof', 'sidx', 'ssix', 'mfra']);

/**
 * Checks a reel upload and wipes its metadata IN PLACE: the caller hands over the buffer (the
 * worker never reuses it), so a 40 MB file is not copied a second time. On a refusal the buffer
 * may be partly wiped.
 */
export function processVideo(input: Buffer, limits: VideoLimits): VideoResult {
  if (input.length > limits.maxBytes) return { ok: false, reason: 'too_large' };

  const top = mp4Boxes(input);
  if (!top.complete || top.boxes[0]?.type !== 'ftyp') return { ok: false, reason: 'not_video' };
  const moovs = top.boxes.filter((b) => b.type === 'moov');
  if (
    moovs.length !== 1 ||
    !top.boxes.some((b) => b.type === 'mdat') ||
    top.boxes.some((b) => FRAGMENT_BOXES.has(b.type))
  ) {
    return { ok: false, reason: 'not_video' };
  }

  const movie = readMovie(input, moovs[0]!);
  if (!movie) return { ok: false, reason: 'not_video' };
  const { durationMs, width, height } = movie;
  if (durationMs < limits.minMs) return { ok: false, reason: 'too_short' };
  if (durationMs > limits.maxMs) return { ok: false, reason: 'too_long' };

  if (!wipeMetadata(input, top.boxes, 0)) return { ok: false, reason: 'not_video' };
  return { ok: true, body: input, contentType: 'video/mp4', durationMs, width, height };
}

/** H.264 sample entries (the phone always sends H.264). */
const H264 = new Set(['avc1', 'avc3']);

/**
 * Reads the movie: picture size of the first video track, and a length that cannot be
 * understated. A file could lie in mvhd while its tracks play longer, so the length is the
 * longest of moov/mvhd, every track's mdia/mdhd, and every track's sample table (stts).
 * Null when the file has no H.264 video track, a video track in another codec, or any of those
 * boxes is missing or malformed.
 */
function readMovie(
  buf: Buffer,
  moov: Mp4Box,
): { width: number; height: number; durationMs: number } | null {
  const children = mp4Boxes(buf, moov.body, moov.end);
  if (!children.complete || children.boxes.some((b) => b.type === 'mvex')) return null;
  const mvhd = children.boxes.find((b) => b.type === 'mvhd');
  const movieTiming = mvhd ? mp4HeaderTiming(buf, mvhd) : null;
  if (!movieTiming) return null;
  let durationMs = toMs(movieTiming.duration, movieTiming.timescale);
  let size: { width: number; height: number } | null = null;

  for (const trak of children.boxes) {
    if (trak.type !== 'trak') continue;
    const parts = mp4Boxes(buf, trak.body, trak.end);
    if (!parts.complete) return null;
    const mdia = parts.boxes.find((b) => b.type === 'mdia');
    const tkhd = parts.boxes.find((b) => b.type === 'tkhd');
    if (!mdia || !tkhd) return null;
    const media = mp4Boxes(buf, mdia.body, mdia.end);
    if (!media.complete) return null;
    const mdhd = media.boxes.find((b) => b.type === 'mdhd');
    const timing = mdhd ? mp4HeaderTiming(buf, mdhd) : null;
    if (!timing) return null;
    durationMs = Math.max(durationMs, toMs(timing.duration, timing.timescale));

    // Every track's samples count, so a long audio track can't hide under a short video.
    const stbl = sampleTable(buf, media.boxes);
    const stts = stbl?.find((b) => b.type === 'stts');
    if (stts) {
      const ticks = sttsTotal(buf, stts);
      if (ticks === null) return null;
      durationMs = Math.max(durationMs, toMs(ticks, timing.timescale));
    }

    const hdlr = media.boxes.find((b) => b.type === 'hdlr');
    if (!hdlr || handlerType(buf, hdlr) !== 'vide') continue;
    // A video track: one sample description, H.264, and a sample table.
    const stsd = stbl?.find((b) => b.type === 'stsd');
    if (!stsd || !stts || !H264.has(sampleEntryType(buf, stsd) ?? '')) return null;
    if (!size) {
      size = trackSize(buf, tkhd);
      if (!size || size.width <= 0 || size.height <= 0) return null;
    }
  }
  return size ? { ...size, durationMs } : null;
}

/** Plain float maths: a huge or overflowing count becomes a huge length (too_long), never a throw. */
function toMs(ticks: number, timescale: number): number {
  return Math.round((ticks * 1000) / timescale);
}

/** mdia/minf/stbl children, or null if that path is missing or malformed. */
function sampleTable(buf: Buffer, mdiaChildren: Mp4Box[]): Mp4Box[] | null {
  const minf = mdiaChildren.find((b) => b.type === 'minf');
  if (!minf) return null;
  const media = mp4Boxes(buf, minf.body, minf.end);
  const stbl = media.complete ? media.boxes.find((b) => b.type === 'stbl') : undefined;
  if (!stbl) return null;
  const table = mp4Boxes(buf, stbl.body, stbl.end);
  return table.complete ? table.boxes : null;
}

/**
 * stsd: version/flags (4), entry_count (4), then sample entries. Returns the type of the only
 * entry; null when there are none or several (stsc could point samples at an unchecked one).
 */
function sampleEntryType(buf: Buffer, stsd: Mp4Box): string | null {
  if (stsd.body + 8 > stsd.end || buf.readUInt32BE(stsd.body + 4) !== 1) return null;
  const parsed = mp4Boxes(buf, stsd.body + 8, stsd.end);
  // Exactly one entry, and it must span to the end of stsd (no trailing bytes).
  if (!parsed.complete || parsed.boxes.length !== 1 || parsed.boxes[0]!.end !== stsd.end) {
    return null;
  }
  return parsed.boxes[0]!.type;
}

/**
 * stts: version/flags (4), entry_count (4), then (sample_count, sample_delta) pairs. Returns the
 * total in media timescale units; null if the declared entries don't fit in the box.
 */
function sttsTotal(buf: Buffer, stts: Mp4Box): number | null {
  if (stts.body + 8 > stts.end) return null;
  const count = buf.readUInt32BE(stts.body + 4);
  if (count > (stts.end - stts.body - 8) / 8) return null;
  let total = 0;
  for (let i = 0, at = stts.body + 8; i < count; i++, at += 8) {
    total += buf.readUInt32BE(at) * buf.readUInt32BE(at + 4);
  }
  return total;
}

/** hdlr: version/flags (4), pre_defined or QuickTime component type (4), handler type (4). */
function handlerType(buf: Buffer, hdlr: Mp4Box): string | null {
  if (hdlr.body + 12 > hdlr.end) return null;
  return buf.toString('latin1', hdlr.body + 8, hdlr.body + 12);
}

/**
 * tkhd width and height (16.16 fixed point). A phone video shot upright is often stored
 * landscape with a 90° matrix; then the display size is the swapped one.
 */
function trackSize(buf: Buffer, tkhd: Mp4Box): { width: number; height: number } | null {
  if (tkhd.body + 4 > tkhd.end) return null;
  const v1 = buf.readUInt8(tkhd.body) === 1;
  const matrix = tkhd.body + (v1 ? 52 : 40);
  const dims = tkhd.body + (v1 ? 88 : 76);
  if (dims + 8 > tkhd.end) return null;
  const width = Math.round(buf.readUInt32BE(dims) / 0x10000);
  const height = Math.round(buf.readUInt32BE(dims + 4) / 0x10000);
  const [a, b, c, d] = [0, 4, 12, 16].map((o) => buf.readInt32BE(matrix + o));
  const quarterTurn = a === 0 && d === 0 && b !== 0 && c !== 0;
  return quarterTurn ? { width: height, height: width } : { width, height };
}

/**
 * Turns every udta / meta / XMP box (top level and anywhere under moov) into a `free`
 * box of the same size with a zeroed payload, so no offset in the file changes and players skip
 * it. Returns false when the structure is malformed or nested too deep to be checked.
 */
function wipeMetadata(buf: Buffer, boxes: Mp4Box[], depth: number): boolean {
  for (const box of boxes) {
    const xmp =
      box.type === 'uuid' &&
      box.body + 16 <= box.end &&
      buf.subarray(box.body, box.body + 16).equals(XMP_UUID);
    if (METADATA.has(box.type) || xmp) {
      // A 64-bit header stays a 64-bit header; only the type and the payload change.
      buf.write('free', box.start + 4, 'latin1');
      buf.fill(0, box.body, box.end);
      continue;
    }
    if (!CONTAINERS.has(box.type)) continue;
    if (depth >= MAX_DEPTH) return false;
    const children = mp4Boxes(buf, box.body, box.end);
    if (!children.complete || !wipeMetadata(buf, children.boxes, depth + 1)) return false;
  }
  return true;
}
