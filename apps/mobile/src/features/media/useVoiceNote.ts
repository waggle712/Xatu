import { AUDIO_CONTENT_TYPE, AUDIO_PURPOSES, type AudioPurpose } from '@xatu/shared';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useImageUpload } from './useImageUpload';

/**
 * Record a voice note (AAC .m4a) up to the purpose's limit (60 s for requests, 30 s for gifts),
 * then upload it the same way as photos. It stops by itself at the limit; the server checks the
 * real length again.
 */
export function useVoiceNote(purpose: AudioPurpose) {
  const maxMs = AUDIO_PURPOSES[purpose] * 1000;
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const rec = useAudioRecorderState(recorder, 250);
  const upload = useImageUpload(purpose, [1, 1]);
  const [denied, setDenied] = useState(false);
  const [lengthMs, setLengthMs] = useState(0);
  const stopping = useRef(false);

  const stop = useCallback(async () => {
    if (stopping.current || !recorder.isRecording) return;
    stopping.current = true;
    const ms = recorder.currentTime * 1000;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    stopping.current = false;
    setLengthMs(ms);
    if (recorder.uri) await upload.uploadFile(recorder.uri, AUDIO_CONTENT_TYPE);
  }, [recorder, upload]);

  const start = useCallback(async () => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setDenied(true);
      return;
    }
    setDenied(false);
    upload.reset();
    await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
  }, [recorder, upload]);

  // Stops at the limit.
  useEffect(() => {
    if (rec.isRecording && rec.durationMillis >= maxMs) void stop();
  }, [rec.isRecording, rec.durationMillis, maxMs, stop]);

  const clear = useCallback(() => {
    upload.reset();
    setLengthMs(0);
  }, [upload]);

  return {
    recording: rec.isRecording,
    elapsedMs: rec.isRecording ? rec.durationMillis : lengthMs,
    maxMs,
    denied,
    upload: upload.state,
    mediaId: upload.state.step === 'ready' ? upload.state.asset.id : null,
    localUri: recorder.uri,
    start,
    stop,
    retry: upload.retry,
    clear,
  };
}
