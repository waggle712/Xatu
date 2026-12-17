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
jest.mock('react-native-compressor', () => ({
  Video: { compress: (...a: unknown[]) => mockCompress(...a) },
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
jest.mock('expo-file-system/legacy', () => ({
  FileSystemUploadType: { BINARY_CONTENT: 0 },
  getInfoAsync: async (uri: string) => ({
    exists: true,
    size: uri.includes('huge') ? 50 * 1024 * 1024 : 4 * 1024 * 1024,
  }),
  createUploadTask: (...a: unknown[]) => {
    mockCreateUploadTask(...a);
    return { uploadAsync: () => mockUploadAsync() };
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
});
