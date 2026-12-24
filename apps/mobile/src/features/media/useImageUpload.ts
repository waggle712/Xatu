import type { MediaAsset, MediaPurpose, UploadTicket } from '@xatu/shared';
import { createUploadTask, FileSystemUploadType, getInfoAsync } from 'expo-file-system/legacy';
import { DEMO_MODE } from '../../demo/config';
import { demoRegisterUpload } from '../../demo/server';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useCallback, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { track } from '../../lib/analytics';
import { fitWithin } from './prepare';

export type UploadState =
  | { step: 'idle' }
  | { step: 'preparing' }
  | { step: 'uploading'; progress: number }
  | { step: 'processing' }
  /** `uri` is the picked file on this phone: private photos have no public address to show. */
  | { step: 'ready'; asset: MediaAsset; uri: string }
  | {
      step: 'failed';
      reason: 'permission' | 'network' | 'rejected' | 'timeout' | 'unknown';
      rejectReason?: string;
    };

interface Prepared {
  uri: string;
  byteSize: number;
  capturedInApp: boolean;
  /** Photos are JPEG after compression; voice notes are .m4a (prompts 26 and 28). */
  contentType: 'image/jpeg' | 'audio/mp4';
}

type FailReason = Extract<UploadState, { step: 'failed' }>['reason'];

const POLL_MS = 1_000;
const POLL_LIMIT = 90;

/**
 * Pick (library or camera, with crop) → compress on the phone → signed PUT straight to storage
 * with progress → tell the API → wait until the worker marks it ready. retry() resumes after a
 * failure without asking the person to pick the photo again.
 */
export function useImageUpload(purpose: MediaPurpose, aspect: [number, number]) {
  const [state, setState] = useState<UploadState>({ step: 'idle' });
  const prepared = useRef<Prepared | null>(null);
  const cancelled = useRef(false);

  const send = useCallback(
    async (file: Prepared, isRetry: boolean): Promise<MediaAsset | null> => {
      const startedAt = Date.now();
      const fail = (reason: FailReason, rejectReason?: string) => {
        setState({ step: 'failed', reason, rejectReason });
        track('media_upload_failed', {
          purpose,
          reason,
          ...(rejectReason ? { reject_reason: rejectReason.slice(0, 40) } : {}),
        });
      };
      track('media_upload_started', {
        purpose,
        source:
          file.contentType === 'audio/mp4' ? 'recorder' : file.capturedInApp ? 'camera' : 'library',
        retry: isRetry,
      });
      try {
        setState({ step: 'uploading', progress: 0 });
        const ticket = await apiRequest<UploadTicket>('/media/uploads', {
          method: 'POST',
          body: {
            purpose,
            contentType: file.contentType,
            byteSize: file.byteSize,
            ...(file.contentType === 'image/jpeg' ? { capturedInApp: file.capturedInApp } : {}),
          },
        });
        // Demo builds keep the photo on the phone: nothing is uploaded anywhere.
        if (DEMO_MODE) {
          setState({ step: 'uploading', progress: 1 });
          demoRegisterUpload(ticket.mediaId, file.uri);
        }
        const task = DEMO_MODE
          ? null
          : createUploadTask(
              ticket.uploadUrl,
              file.uri,
              {
                httpMethod: 'PUT',
                uploadType: FileSystemUploadType.BINARY_CONTENT,
                headers: ticket.headers,
              },
              ({ totalBytesSent, totalBytesExpectedToSend }) => {
                if (totalBytesExpectedToSend > 0)
                  setState({
                    step: 'uploading',
                    progress: totalBytesSent / totalBytesExpectedToSend,
                  });
              },
            );
        if (task) {
          const result = await task.uploadAsync();
          if (!result || result.status < 200 || result.status >= 300)
            throw new Error(`Upload failed (${result?.status ?? 'no response'})`);
        }

        setState({ step: 'processing' });
        let asset = await apiRequest<MediaAsset>(`/media/${ticket.mediaId}/complete`, {
          method: 'POST',
        });
        for (let i = 0; asset.status === 'pending' || asset.status === 'processing'; i++) {
          if (cancelled.current) return null;
          if (i >= POLL_LIMIT) {
            fail('timeout');
            return null;
          }
          await new Promise((r) => setTimeout(r, POLL_MS));
          asset = await apiRequest<MediaAsset>(`/media/${ticket.mediaId}`);
        }
        if (asset.status === 'rejected') {
          fail('rejected', asset.rejectReason ?? undefined);
          return null;
        }
        setState({ step: 'ready', asset, uri: file.uri });
        track('media_upload_succeeded', {
          purpose,
          media_id: asset.id,
          byte_size: file.byteSize,
          duration_ms: Date.now() - startedAt,
        });
        return asset;
      } catch (err) {
        fail(err instanceof Error && /network|failed/i.test(err.message) ? 'network' : 'unknown');
        return null;
      }
    },
    [purpose],
  );

  const pick = useCallback(
    async (source: 'library' | 'camera'): Promise<MediaAsset | null> => {
      cancelled.current = false;
      const perm =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setState({ step: 'failed', reason: 'permission' });
        track('media_upload_failed', { purpose, reason: 'permission' });
        return null;
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect,
        quality: 1,
        exif: false,
      };
      const picked =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync(options);
      const image = picked.canceled ? undefined : picked.assets[0];
      if (!image) return null;

      setState({ step: 'preparing' });
      // Compress on the phone: smaller uploads on weak 4G, and the server never needs more than 2048px.
      const context = ImageManipulator.manipulate(image.uri);
      const size = fitWithin(image.width, image.height);
      if (size) context.resize(size);
      const rendered = await (
        await context.renderAsync()
      ).saveAsync({ compress: 0.82, format: SaveFormat.JPEG });
      const info = await getInfoAsync(rendered.uri);
      if (!info.exists) {
        setState({ step: 'failed', reason: 'unknown' });
        return null;
      }
      prepared.current = {
        uri: rendered.uri,
        byteSize: info.size,
        capturedInApp: source === 'camera',
        contentType: 'image/jpeg',
      };
      return send(prepared.current, false);
    },
    [aspect, purpose, send],
  );

  const retry = useCallback(
    async () => (prepared.current ? send(prepared.current, true) : null),
    [send],
  );
  const reset = useCallback(() => {
    cancelled.current = true;
    prepared.current = null;
    setState({ step: 'idle' });
  }, []);

  /** Uploads a file already on the phone (a recorded voice note). */
  const uploadFile = useCallback(
    async (uri: string, contentType: 'audio/mp4'): Promise<MediaAsset | null> => {
      cancelled.current = false;
      const info = await getInfoAsync(uri);
      if (!info.exists) {
        setState({ step: 'failed', reason: 'unknown' });
        return null;
      }
      prepared.current = { uri, byteSize: info.size, capturedInApp: true, contentType };
      return send(prepared.current, false);
    },
    [send],
  );

  /** The picked file on this phone, for a preview right after `pick`. */
  const localUri = useCallback(() => prepared.current?.uri ?? null, []);

  return { state, pick, retry, reset, uploadFile, localUri };
}
