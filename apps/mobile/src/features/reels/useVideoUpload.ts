import {
  type MediaAsset,
  type MediaPurpose,
  type ReelsConfig,
  type UploadTicket,
  VIDEO_CONTENT_TYPE,
} from '@xatu/shared';
import {
  createUploadTask,
  deleteAsync,
  FileSystemUploadType,
  getInfoAsync,
} from 'expo-file-system/legacy';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { getThumbnailAsync } from 'expo-video-thumbnails';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getVideoMetaData, Video } from 'react-native-compressor';
import { apiRequest, NetworkError } from '../../lib/api';
import { track } from '../../lib/analytics';

export type VideoUploadState =
  'idle' | 'checking' | 'compressing' | 'uploading' | 'ready' | 'error';
/**
 * too_long / too_short / too_large / not_video: this file can't be used, pick another one.
 * failed: a network or server problem; retry() sends the same file again.
 */
export type VideoUploadError = 'too_long' | 'too_short' | 'too_large' | 'not_video' | 'failed';

/** What the phone sends: 1280 px on the long side at 2 Mbps keeps a 90 s reel near 25 MB. */
export const REEL_COMPRESSION = {
  compressionMethod: 'manual',
  maxSize: 1280,
  bitrate: 2_000_000,
  // Never send the clip's GPS location or capture details.
  preserveMetadata: false,
} as const;

/** The cover is taken at 0.5 s; the seller may pick one of these other moments instead. */
const COVER_FIRST_MS = 500;
/** Video takes the worker longer than a photo; give it up to 5 minutes before saying so. */
const POLL_MS = 2_000;
const POLL_LIMIT = 150;
/** A ticket this close to expiring is not reused for a retry. */
const TICKET_MARGIN_MS = 60_000;
/**
 * A raw clip this many times the upload limit won't compress below it: refuse it before spending
 * minutes compressing on a low-end phone.
 */
const RAW_SIZE_FACTOR = 8;

/** One file to send, kept between attempts so a retry resumes where it stopped. */
interface Part {
  purpose: Extract<MediaPurpose, 'reel_video' | 'reel_cover'>;
  uri: string;
  byteSize: number;
  contentType: typeof VIDEO_CONTENT_TYPE | 'image/jpeg';
  ticket: UploadTicket | null;
  /** The bytes reached storage; only the API still has to be told and to finish processing. */
  sent: boolean;
  mediaId: string | null;
}

interface VideoPart extends Part {
  source: 'camera' | 'library';
}

class Refused extends Error {
  constructor(readonly reason: VideoUploadError) {
    super(reason);
  }
}

const REASONS: readonly string[] = ['too_long', 'too_short', 'too_large', 'not_video'];
/** The only server rejection a retry can fix (the worker gave up after its own retries). */
const RETRYABLE_REJECT = 'processing_failed';

/**
 * What the phone shows for a server rejection. Anything but a processing failure is about the
 * file itself (not a video, a cover frame the server can't read, ...): sending it again can't
 * succeed, so the seller is asked for another video instead of offered a retry.
 */
function rejectError(reason: string): VideoUploadError {
  if (REASONS.includes(reason)) return reason as VideoUploadError;
  return reason === RETRYABLE_REJECT ? 'failed' : 'not_video';
}

/**
 * A seller's reel video: pick (camera, limited to the config length, or library) → check the
 * length → compress on the phone → upload the video and a cover frame → wait until the server
 * has processed both. The compressed file and the upload tickets stay in memory, so retry()
 * after a failed or interrupted upload resends without picking or compressing again. If the app
 * is killed the seller starts again (no background upload in this release).
 */
export function useVideoUpload(config: ReelsConfig) {
  const [state, setState] = useState<VideoUploadState>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<VideoUploadError | null>(null);
  const [denied, setDenied] = useState(false);
  const [videoId, setVideoId] = useState<string | null>(null);
  const [coverId, setCoverId] = useState<string | null>(null);
  const [fileUri, setFileUri] = useState<string | null>(null);
  const [covers, setCovers] = useState<string[]>([]);
  const [coverIndex, setCoverIndex] = useState(0);

  const video = useRef<VideoPart | null>(null);
  const cover = useRef<Part | null>(null);
  const frames = useRef<string[]>([]);
  const chosenFrame = useRef(0);
  const busy = useRef(false);
  /** Bumped by every new pick and reset (and on unmount): older runs stop quietly. */
  const run = useRef(0);
  /** Files this run made in the cache (compressed video, frames, covers): deleted when done. */
  const temp = useRef<string[]>([]);
  const compression = useRef<string | null>(null);
  const uploadTask = useRef<{ cancelAsync: () => Promise<void> } | null>(null);

  /** Stops the current run (compression, upload, polling) and deletes its files. No state. */
  const abort = useCallback(() => {
    run.current += 1;
    busy.current = false;
    if (compression.current) {
      try {
        Video.cancelCompression(compression.current);
      } catch {
        // Already finished.
      }
      compression.current = null;
    }
    if (uploadTask.current) {
      void uploadTask.current.cancelAsync().catch(() => undefined);
      uploadTask.current = null;
    }
    const files = temp.current;
    temp.current = [];
    for (const uri of files) void deleteAsync(uri, { idempotent: true }).catch(() => undefined);
  }, []);

  useEffect(() => abort, [abort]);

  const fail = useCallback(
    (reason: VideoUploadError, cause: 'rejected' | 'network' | 'timeout' | 'unknown') => {
      setError(reason);
      setState('error');
      track('media_upload_failed', {
        purpose: 'reel_video',
        reason: cause,
        ...(cause === 'rejected' ? { reject_reason: reason } : {}),
      });
    },
    [],
  );

  /** Ticket → PUT with progress → complete → poll until ready. Throws on any failure. */
  const send = useCallback(
    async (part: Part, current: number, onProgress?: (p: number) => void): Promise<void> => {
      const fresh =
        part.ticket && Date.parse(part.ticket.expiresAt) - Date.now() > TICKET_MARGIN_MS;
      if (!part.sent && !fresh) {
        part.ticket = await apiRequest<UploadTicket>('/media/uploads', {
          method: 'POST',
          body: { purpose: part.purpose, contentType: part.contentType, byteSize: part.byteSize },
        });
      }
      const ticket = part.ticket!;
      if (!part.sent) {
        const task = createUploadTask(
          ticket.uploadUrl,
          part.uri,
          {
            httpMethod: 'PUT',
            uploadType: FileSystemUploadType.BINARY_CONTENT,
            headers: ticket.headers,
          },
          ({ totalBytesSent, totalBytesExpectedToSend }) => {
            if (onProgress && totalBytesExpectedToSend > 0 && run.current === current)
              onProgress(totalBytesSent / totalBytesExpectedToSend);
          },
        );
        uploadTask.current = task;
        const result = await task.uploadAsync().finally(() => {
          if (uploadTask.current === task) uploadTask.current = null;
        });
        if (run.current !== current) throw new Error('cancelled');
        if (!result || result.status < 200 || result.status >= 300)
          throw new Error(`Upload failed (${result?.status ?? 'no response'})`);
        part.sent = true;
      }
      let asset = await apiRequest<MediaAsset>(`/media/${ticket.mediaId}/complete`, {
        method: 'POST',
      });
      for (let i = 0; asset.status === 'pending' || asset.status === 'processing'; i++) {
        if (run.current !== current) throw new Error('cancelled');
        if (i >= POLL_LIMIT) throw new Error('timeout');
        await new Promise((r) => setTimeout(r, POLL_MS));
        asset = await apiRequest<MediaAsset>(`/media/${ticket.mediaId}`);
      }
      if (asset.status === 'rejected') {
        // A refused file can't be sent again: the next attempt needs a new ticket.
        part.ticket = null;
        part.sent = false;
        throw new Refused(rejectError(asset.rejectReason ?? RETRYABLE_REJECT));
      }
      part.mediaId = asset.id;
    },
    [],
  );

  /** Makes the chosen frame a JPEG cover (once per frame choice). */
  const prepareCover = useCallback(async (): Promise<Part> => {
    if (cover.current) return cover.current;
    const frame = frames.current[chosenFrame.current] ?? frames.current[0];
    if (!frame) throw new Error('no cover');
    const saved = await (
      await ImageManipulator.manipulate(frame).renderAsync()
    ).saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
    temp.current.push(saved.uri);
    const info = await getInfoAsync(saved.uri);
    if (!info.exists) throw new Error('cover missing');
    cover.current = {
      purpose: 'reel_cover',
      uri: saved.uri,
      byteSize: info.size,
      contentType: 'image/jpeg',
      ticket: null,
      sent: false,
      mediaId: null,
    };
    return cover.current;
  }, []);

  /** Sends whatever is not done yet: the video, then the cover. */
  const uploadAll = useCallback(
    async (isRetry: boolean) => {
      const v = video.current;
      if (!v || busy.current) return;
      busy.current = true;
      const current = run.current;
      const startedAt = Date.now();
      track('media_upload_started', { purpose: 'reel_video', source: v.source, retry: isRetry });
      setError(null);
      setState('uploading');
      try {
        if (!v.mediaId) {
          setProgress(0);
          await send(v, current, setProgress);
        }
        if (run.current !== current) return;
        setVideoId(v.mediaId);
        setProgress(1);
        const c = await prepareCover();
        if (!c.mediaId) await send(c, current);
        if (run.current !== current) return;
        setCoverId(c.mediaId);
        setState('ready');
        track('media_upload_succeeded', {
          purpose: 'reel_video',
          media_id: v.mediaId!,
          byte_size: v.byteSize,
          duration_ms: Date.now() - startedAt,
        });
      } catch (err) {
        if (run.current !== current) return;
        if (err instanceof Refused) fail(err.reason, 'rejected');
        else if (err instanceof NetworkError || /network|failed/i.test(String(err)))
          fail('failed', 'network');
        else fail('failed', String(err).includes('timeout') ? 'timeout' : 'unknown');
      } finally {
        // A newer run (after reset or a new pick) owns busy now.
        if (run.current === current) busy.current = false;
      }
    },
    [fail, prepareCover, send],
  );

  const clear = useCallback(() => {
    abort();
    video.current = null;
    cover.current = null;
    frames.current = [];
    chosenFrame.current = 0;
    setVideoId(null);
    setCoverId(null);
    setFileUri(null);
    setCovers([]);
    setCoverIndex(0);
    setProgress(0);
    setError(null);
    setDenied(false);
  }, [abort]);

  const pick = useCallback(
    async (source: 'camera' | 'library'): Promise<void> => {
      // Busy from the first tap, so a double tap can't open two pickers.
      if (busy.current) return;
      busy.current = true;
      const before = run.current;
      let asset: ImagePicker.ImagePickerAsset | undefined;
      try {
        const perm =
          source === 'camera'
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          clear();
          setDenied(true);
          setState('idle');
          return;
        }
        const options: ImagePicker.ImagePickerOptions = {
          mediaTypes: ['videos'],
          // No trimming in this release: a long library clip is refused with a message.
          allowsEditing: false,
          videoMaxDuration: config.maxSeconds,
          quality: 1,
          exif: false,
        };
        const picked =
          source === 'camera'
            ? await ImagePicker.launchCameraAsync(options)
            : await ImagePicker.launchImageLibraryAsync(options);
        asset = picked.canceled ? undefined : picked.assets[0];
      } catch {
        asset = undefined;
      } finally {
        // Nothing picked: the earlier video (if any) stays as it was.
        if (!asset && run.current === before) busy.current = false;
      }
      if (!asset) return;

      clear();
      const current = run.current;
      busy.current = true;
      setState('checking');
      try {
        const ms = asset.duration ?? ((await getVideoMetaData(asset.uri)).duration ?? 0) * 1000;
        // The camera may stop a fraction past the limit; the server allows up to one more second.
        if (Math.round(ms / 1000) > config.maxSeconds) {
          fail('too_long', 'rejected');
          return;
        }
        if (ms < config.minSeconds * 1000) {
          fail('too_short', 'rejected');
          return;
        }

        const raw = await getInfoAsync(asset.uri).catch(() => null);
        if (raw?.exists && raw.size > config.maxBytes * RAW_SIZE_FACTOR) {
          fail('too_large', 'rejected');
          return;
        }

        setState('compressing');
        const compressed = await Video.compress(
          asset.uri,
          {
            ...REEL_COMPRESSION,
            getCancellationId: (id) => {
              if (run.current === current) compression.current = id;
            },
          },
          (p) => {
            if (run.current === current) setProgress(p);
          },
        );
        if (run.current !== current) {
          void deleteAsync(compressed, { idempotent: true }).catch(() => undefined);
          return;
        }
        compression.current = null;
        temp.current.push(compressed);
        const info = await getInfoAsync(compressed);
        if (!info.exists) throw new Error('compressed file missing');
        if (info.size > config.maxBytes) {
          fail('too_large', 'rejected');
          return;
        }

        const times = [COVER_FIRST_MS, Math.round(ms * 0.4), Math.round(ms * 0.8)];
        const shots: string[] = [];
        for (const time of times) {
          try {
            const shot = (await getThumbnailAsync(compressed, { time, quality: 0.8 })).uri;
            temp.current.push(shot);
            shots.push(shot);
          } catch {
            // A frame that can't be read is just not offered.
          }
        }
        if (shots.length === 0) throw new Error('no cover frame');
        if (run.current !== current) return;
        frames.current = shots;
        setCovers(shots);
        setFileUri(compressed);
        video.current = {
          purpose: 'reel_video',
          uri: compressed,
          byteSize: info.size,
          contentType: VIDEO_CONTENT_TYPE,
          ticket: null,
          sent: false,
          mediaId: null,
          source,
        };
      } catch {
        if (run.current === current) fail('failed', 'unknown');
        return;
      } finally {
        if (run.current === current) busy.current = false;
      }
      await uploadAll(false);
    },
    [clear, config.maxBytes, config.maxSeconds, config.minSeconds, fail, uploadAll],
  );

  /** Uses another of the offered frames as the cover; only the cover is uploaded again. */
  const chooseCover = useCallback(
    async (index: number): Promise<void> => {
      if (busy.current || index === chosenFrame.current || !frames.current[index]) return;
      chosenFrame.current = index;
      cover.current = null;
      setCoverIndex(index);
      setCoverId(null);
      await uploadAll(false);
    },
    [uploadAll],
  );

  const retry = useCallback(() => uploadAll(true), [uploadAll]);

  const reset = useCallback(() => {
    clear();
    setState('idle');
  }, [clear]);

  return {
    pick,
    state,
    progress,
    error,
    /** The camera or photo library permission was refused. */
    denied,
    videoId,
    coverId,
    /** The video on this phone, to watch before it is posted. */
    fileUri,
    covers,
    coverIndex,
    chooseCover,
    retry,
    reset,
  };
}
