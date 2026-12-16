import { type Mp4Box, mp4Boxes, mp4DurationMs } from './audio-processor.js';

/**
 * Seller reels: the phone compresses to an H.264/AAC MP4 before upload. We don't transcode; we
 * check the file really is an MP4 with a video track, read its length (mvhd) and picture size
 * (the video track's tkhd), and wipe metadata boxes that can carry a GPS location. The client's
 * content type and file name are never trusted.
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
const CONTAINERS = new Set([
  'moov',
  'trak',
  'mdia',
  'minf',
  'stbl',
  'edts',
  'dinf',
  'mvex',
  'moof',
  'traf',
]);
/** Metadata boxes: QuickTime/iTunes tags, ©xyz and loci locations, mdta keys, XMP. */
const METADATA = new Set(['udta', 'meta']);
/** Adobe XMP packet stored as a uuid box (can hold GPS). Other uuid boxes are left alone. */
const XMP_UUID = Buffer.from('be7acfcb97a942e89c71999491e3afac', 'hex');
const MAX_DEPTH = 8;

export function processVideo(input: Buffer, limits: VideoLimits): VideoResult {
  if (input.length > limits.maxBytes) return { ok: false, reason: 'too_large' };

  const top = mp4Boxes(input);
  if (!top.complete || top.boxes[0]?.type !== 'ftyp') return { ok: false, reason: 'not_video' };
  const moov = top.boxes.find((b) => b.type === 'moov');
  if (!moov || !top.boxes.some((b) => b.type === 'mdat')) return { ok: false, reason: 'not_video' };

  const size = videoTrackSize(input, moov);
  if (!size) return { ok: false, reason: 'not_video' };

  const durationMs = mp4DurationMs(input);
  if (durationMs === null) return { ok: false, reason: 'not_video' };
  if (durationMs < limits.minMs) return { ok: false, reason: 'too_short' };
  if (durationMs > limits.maxMs) return { ok: false, reason: 'too_long' };

  const body = Buffer.from(input); // never modify the caller's buffer
  if (!wipeMetadata(body, top.boxes, 0)) return { ok: false, reason: 'not_video' };
  return { ok: true, body, contentType: 'video/mp4', durationMs, ...size };
}

/** Picture size of the first trak whose mdia/hdlr says `vide`, or null if there is none. */
function videoTrackSize(buf: Buffer, moov: Mp4Box): { width: number; height: number } | null {
  const children = mp4Boxes(buf, moov.body, moov.end);
  if (!children.complete) return null;
  for (const trak of children.boxes) {
    if (trak.type !== 'trak') continue;
    const parts = mp4Boxes(buf, trak.body, trak.end);
    if (!parts.complete) return null;
    const mdia = parts.boxes.find((b) => b.type === 'mdia');
    const tkhd = parts.boxes.find((b) => b.type === 'tkhd');
    if (!mdia || !tkhd) continue;
    const media = mp4Boxes(buf, mdia.body, mdia.end);
    if (!media.complete) return null;
    const hdlr = media.boxes.find((b) => b.type === 'hdlr');
    if (!hdlr || handlerType(buf, hdlr) !== 'vide') continue;
    const size = trackSize(buf, tkhd);
    return size && size.width > 0 && size.height > 0 ? size : null;
  }
  return null;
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
 * Turns every udta / meta / XMP box (top level and anywhere under moov or moof) into a `free`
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
