import type { ReelsConfig } from '@xatu/shared';
import { act, renderHook } from '@testing-library/react-native';
import { useVideoUpload } from '../useVideoUpload';

const mockApi = jest.fn();
jest.mock('../../../lib/api', () => {
  const actual = jest.requireActual('../../../lib/api');
  return { ...actual, apiRequest: (...a: unknown[]) => mockApi(...a) };
});

const mockLaunchCamera = jest.fn();
const mockLaunchLibrary = jest.fn();
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: async () => ({ granted: true }),
  requestMediaLibraryPermissionsAsync: async () => ({ granted: true }),
  launchCameraAsync: (...a: unknown[]) => mockLaunchCamera(...a),
  launchImageLibraryAsync: (...a: unknown[]) => mockLaunchLibrary(...a),
}));

const mockCompress = jest.fn();
const mockCancelCompression = jest.fn();
jest.mock('react-native-compressor', () => ({
  Video: {
    compress: (...a: unknown[]) => mockCompress(...a),
    cancelCompression: (...a: unknown[]) => mockCancelCompression(...a),
  },
  getVideoMetaData: jest.fn(async () => ({ duration: 20 })),
}));

const mockThumb = jest.fn();
jest.mock('expo-video-thumbnails', () => ({
  getThumbnailAsync: (...a: unknown[]) => mockThumb(...a),
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: {
    manipulate: (uri: string) => ({
      renderAsync: async () => ({
        saveAsync: async () => ({ uri: `${uri}.jpg`, width: 720, height: 1280 }),
      }),
    }),
  },
}));

const mockUploadAsync = jest.fn();
const mockCreateUploadTask = jest.fn();
const mockCancelUpload = jest.fn(async () => undefined);
const mockDelete = jest.fn(async (_uri: string, _opts?: unknown) => undefined);
const mockInfo = jest.fn();
jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  getInfoAsync: (uri: string) => mockInfo(uri),
  deleteAsync: (uri: string, opts?: unknown) => mockDelete(uri, opts),
  createUploadTask: (...a: unknown[]) => {
    mockCreateUploadTask(...a);
    return { uploadAsync: () => mockUploadAsync(), cancelAsync: mockCancelUpload };
  },
}));

const config: ReelsConfig = {
  minSeconds: 5,
  maxSeconds: 90,
  maxBytes: 40 * 1024 * 1024,
  maxProducts: 5,
  captionMax: 300,
  perDay: 10,
};

const ticket = (mediaId: string) => ({
  mediaId,
  uploadUrl: `https://storage.test/${mediaId}`,
  method: 'PUT',
  headers: {},
  expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
});
const ready = (id: string, purpose: string) => ({
  id,
  purpose,
  status: 'ready',
  rejectReason: null,
  image: null,
});

/** A working server: tickets per purpose, ready right after complete. */
function serverOk() {
  mockApi.mockImplementation(async (path: string, opts?: { body?: { purpose?: string } }) => {
    if (path === '/media/uploads') {
      return ticket(opts?.body?.purpose === 'reel_video' ? 'video-1' : 'cover-1');
    }
    const m = /^\/media\/([^/]+)/.exec(path);
    if (m) return ready(m[1]!, m[1]!.startsWith('video') ? 'reel_video' : 'reel_cover');
    throw new Error(`unexpected ${path}`);
  });
}

const clip = (seconds: number, uri = 'file:///clip.mp4') => ({
  canceled: false,
  assets: [{ uri, duration: seconds * 1000, type: 'video', width: 1080, height: 1920 }],
});

beforeEach(() => {
  jest.clearAllMocks();
  mockInfo.mockImplementation(async (uri: string) => ({
    exists: true,
    size: uri.includes('giant')
      ? config.maxBytes * 8 + 1
      : uri.includes('huge')
        ? 50 * 1024 * 1024
        : 4 * 1024 * 1024,
  }));
  mockCompress.mockImplementation(async (uri: string) => `${uri}.compressed.mp4`);
  mockThumb.mockImplementation(async (_uri: string, o: { time: number }) => ({
    uri: `file:///thumb-${o.time}.jpg`,
    width: 720,
    height: 1280,
  }));
  mockUploadAsync.mockResolvedValue({ status: 200 });
  serverOk();
});

describe('useVideoUpload', () => {
  it('records with the camera limited to the config length', async () => {
    mockLaunchCamera.mockResolvedValue(clip(30));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('camera'));
    expect(mockLaunchCamera).toHaveBeenCalledWith(
      expect.objectContaining({ mediaTypes: ['videos'], videoMaxDuration: config.maxSeconds }),
    );
  });

  it('refuses a clip longer than the limit without uploading', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(config.maxSeconds + 1));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    expect(result.current.state).toBe('error');
    expect(result.current.error).toBe('too_long');
    expect(mockCompress).not.toHaveBeenCalled();
    expect(mockApi).not.toHaveBeenCalled();
    expect(mockCreateUploadTask).not.toHaveBeenCalled();
  });

  it('refuses a clip shorter than the minimum', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(4));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    expect(result.current.error).toBe('too_short');
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('follows the config, not fixed numbers', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(40));
    const { result } = await renderHook(() => useVideoUpload({ ...config, maxSeconds: 30 }));
    await act(() => result.current.pick('library'));
    expect(result.current.error).toBe('too_long');
  });

  it('compresses, uploads the video and the cover, then is ready', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));

    expect(mockCompress).toHaveBeenCalledTimes(1);
    expect(mockCompress).toHaveBeenCalledWith(
      'file:///clip.mp4',
      expect.objectContaining({ maxSize: 1280, bitrate: 2_000_000 }),
      expect.any(Function),
    );
    // The cover is taken from the compressed file, first at 0.5 s; three frames offered.
    expect(mockThumb).toHaveBeenCalledWith(
      'file:///clip.mp4.compressed.mp4',
      expect.objectContaining({ time: 500 }),
    );
    expect(result.current.covers).toHaveLength(3);

    const purposes = mockApi.mock.calls
      .filter(([p]) => p === '/media/uploads')
      .map(([, o]) => (o as { body: { purpose: string; contentType: string } }).body);
    expect(purposes).toEqual([
      expect.objectContaining({ purpose: 'reel_video', contentType: 'video/mp4' }),
      expect.objectContaining({ purpose: 'reel_cover', contentType: 'image/jpeg' }),
    ]);
    expect(mockCreateUploadTask).toHaveBeenCalledTimes(2);
    expect(result.current.state).toBe('ready');
    expect(result.current.videoId).toBe('video-1');
    expect(result.current.coverId).toBe('cover-1');
    expect(result.current.error).toBeNull();
  });

  it('refuses a compressed file over the size limit', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20, 'file:///huge.mp4'));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    expect(result.current.error).toBe('too_large');
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('after an upload failure, retry() uploads again without picking or compressing again', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20));
    mockUploadAsync.mockResolvedValueOnce({ status: 500 });
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    expect(result.current.state).toBe('error');
    expect(result.current.error).toBe('failed');

    await act(async () => result.current.retry());
    expect(result.current.state).toBe('ready');
    expect(result.current.videoId).toBe('video-1');
    expect(mockLaunchLibrary).toHaveBeenCalledTimes(1);
    expect(mockCompress).toHaveBeenCalledTimes(1);
    // The video was sent twice (failed, then the retry); the cover once.
    expect(mockCreateUploadTask).toHaveBeenCalledTimes(3);
    // The unexpired upload ticket is reused rather than asking for a new one.
    expect(mockApi.mock.calls.filter(([p]) => p === '/media/uploads')).toHaveLength(2);
  });

  it('shows the server reason when the worker rejects the video', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20));
    mockApi.mockImplementation(async (path: string, opts?: { body?: { purpose?: string } }) => {
      if (path === '/media/uploads')
        return ticket(opts?.body?.purpose === 'reel_video' ? 'video-1' : 'cover-1');
      return { ...ready('video-1', 'reel_video'), status: 'rejected', rejectReason: 'too_long' };
    });
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    expect(result.current.error).toBe('too_long');
  });

  it.each(['not_video', 'unreadable', 'not_an_image', 'type_mismatch', 'too_small'])(
    'a rejection that a retry cannot fix (%s) asks for another video, not a retry',
    async (reason) => {
      mockLaunchLibrary.mockResolvedValue(clip(20));
      mockApi.mockImplementation(async (path: string, opts?: { body?: { purpose?: string } }) => {
        if (path === '/media/uploads')
          return ticket(opts?.body?.purpose === 'reel_video' ? 'video-1' : 'cover-1');
        return { ...ready('video-1', 'reel_video'), status: 'rejected', rejectReason: reason };
      });
      const { result } = await renderHook(() => useVideoUpload(config));
      await act(() => result.current.pick('library'));
      expect(result.current.state).toBe('error');
      expect(result.current.error).toBe('not_video');
    },
  );

  it('a processing failure on the server can be retried', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20));
    mockApi.mockImplementation(async (path: string, opts?: { body?: { purpose?: string } }) => {
      if (path === '/media/uploads')
        return ticket(opts?.body?.purpose === 'reel_video' ? 'video-1' : 'cover-1');
      return {
        ...ready('video-1', 'reel_video'),
        status: 'rejected',
        rejectReason: 'processing_failed',
      };
    });
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    expect(result.current.error).toBe('failed');
  });

  it('choosing another cover frame uploads only the new cover', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    mockApi.mockClear();
    mockCreateUploadTask.mockClear();
    await act(async () => result.current.chooseCover(2));
    expect(result.current.coverIndex).toBe(2);
    expect(mockCreateUploadTask).toHaveBeenCalledTimes(1);
    const bodies = mockApi.mock.calls
      .filter(([p]) => p === '/media/uploads')
      .map(([, o]) => (o as { body: { purpose: string } }).body.purpose);
    expect(bodies).toEqual(['reel_cover']);
    expect(result.current.state).toBe('ready');
  });

  it('refuses a raw clip far over the limit before compressing', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20, 'file:///giant.mp4'));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    expect(result.current.error).toBe('too_large');
    expect(mockCompress).not.toHaveBeenCalled();
    expect(mockApi).not.toHaveBeenCalled();
  });

  it('deletes its temporary files on reset', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    expect(mockDelete).not.toHaveBeenCalled();
    await act(async () => result.current.reset());
    const deleted = mockDelete.mock.calls.map(([uri]) => uri);
    expect(deleted).toEqual(
      expect.arrayContaining([
        'file:///clip.mp4.compressed.mp4',
        'file:///thumb-500.jpg',
        'file:///thumb-8000.jpg',
        'file:///thumb-16000.jpg',
        'file:///thumb-500.jpg.jpg',
      ]),
    );
    // Never the seller's own picked clip.
    expect(deleted).not.toContain('file:///clip.mp4');
    for (const [, opts] of mockDelete.mock.calls) expect(opts).toEqual({ idempotent: true });
    expect(result.current.state).toBe('idle');
  });

  it('deletes the previous files when a new video is picked, and all files on unmount', async () => {
    mockLaunchLibrary
      .mockResolvedValueOnce(clip(20))
      .mockResolvedValueOnce(clip(20, 'file:///b.mp4'));
    const { result, unmount } = await renderHook(() => useVideoUpload(config));
    await act(() => result.current.pick('library'));
    await act(() => result.current.pick('library'));
    expect(mockDelete).toHaveBeenCalledWith('file:///clip.mp4.compressed.mp4', {
      idempotent: true,
    });
    expect(mockDelete).not.toHaveBeenCalledWith('file:///b.mp4.compressed.mp4', expect.anything());
    await unmount();
    expect(mockDelete).toHaveBeenCalledWith('file:///b.mp4.compressed.mp4', { idempotent: true });
  });

  it('cancels compression on reset, and a stale run does not free the new run', async () => {
    const pending: ((uri: string) => void)[] = [];
    mockCompress.mockImplementation(
      (uri: string, o: { getCancellationId: (id: string) => void }) => {
        o.getCancellationId(`cancel-${uri}`);
        return new Promise<string>((resolve) =>
          pending.push(() => resolve(`${uri}.compressed.mp4`)),
        );
      },
    );
    mockLaunchLibrary
      .mockResolvedValueOnce(clip(20, 'file:///a.mp4'))
      .mockResolvedValueOnce(clip(20, 'file:///b.mp4'));
    const { result } = await renderHook(() => useVideoUpload(config));

    let first!: Promise<void>;
    await act(async () => {
      first = result.current.pick('library');
    });
    expect(result.current.state).toBe('compressing');
    await act(async () => result.current.reset());
    expect(mockCancelCompression).toHaveBeenCalledWith('cancel-file:///a.mp4');

    let second!: Promise<void>;
    await act(async () => {
      second = result.current.pick('library');
    });
    expect(result.current.state).toBe('compressing');
    // The old run ends now; its finally must not mark the hook as free.
    await act(async () => {
      pending[0]!('');
      await first;
    });
    expect(mockDelete).toHaveBeenCalledWith('file:///a.mp4.compressed.mp4', { idempotent: true });
    await act(() => result.current.pick('library'));
    expect(mockLaunchLibrary).toHaveBeenCalledTimes(2);

    await act(async () => {
      pending[1]!('');
      await second;
    });
    expect(result.current.state).toBe('ready');
  });

  it('cancels an upload in progress on reset', async () => {
    mockLaunchLibrary.mockResolvedValue(clip(20));
    mockUploadAsync.mockReturnValue(new Promise(() => undefined));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(async () => {
      void result.current.pick('library');
    });
    expect(result.current.state).toBe('uploading');
    await act(async () => result.current.reset());
    expect(mockCancelUpload).toHaveBeenCalled();
  });

  it('a double tap opens only one picker', async () => {
    let open!: (v: unknown) => void;
    mockLaunchLibrary.mockReturnValue(new Promise((r) => (open = r)));
    const { result } = await renderHook(() => useVideoUpload(config));
    await act(async () => {
      void result.current.pick('library');
      void result.current.pick('library');
    });
    expect(mockLaunchLibrary).toHaveBeenCalledTimes(1);
    await act(async () => open({ canceled: true, assets: [] }));
    // After a cancelled picker the next tap works again.
    mockLaunchLibrary.mockResolvedValue({ canceled: true, assets: [] });
    await act(() => result.current.pick('library'));
    expect(mockLaunchLibrary).toHaveBeenCalledTimes(2);
  });
});
