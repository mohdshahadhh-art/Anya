import { useCallback, useEffect, useRef, useState } from 'react';

import { APP_CONFIG } from '@/config/constants';
import { attemptSessionRefresh } from '@/services/apiClient';

function pickAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined') return undefined;
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/ogg;codecs=opus',
    'audio/mp4',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

async function transcribeAudioBlob(blob: Blob): Promise<string> {
  const mime = (blob.type || 'audio/webm').split(';')[0];
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') ? 'm4a' : 'webm';

  const send = () => {
    const form = new FormData();
    form.append('file', blob, `voice.${ext}`);
    return fetch(`${APP_CONFIG.apiBaseUrl}/api/v1/voice/transcribe`, {
      method: 'POST',
      credentials: 'include',
      body: form,
    });
  };

  let response = await send();
  if (response.status === 401 && (await attemptSessionRefresh())) {
    response = await send();
  }

  if (!response.ok) {
    let message = `Transcription failed (${response.status})`;
    try {
      const json = (await response.json()) as { error?: { message?: string } };
      if (json.error?.message) message = json.error.message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  const data = (await response.json()) as { text: string };
  return (data.text || '').trim();
}

/**
 * Cross-browser microphone recording (MediaRecorder) transcribed server-side
 * by Google Gemini — avoids Web Speech API `network` failures in Brave/Chromium.
 */
export function useVoiceInput(options: {
  onFinalTranscript: (text: string) => void;
  onError?: (message: string) => void;
}) {
  const isSupported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof MediaRecorder !== 'undefined';

  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const cancelledRef = useRef(false);
  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const cleanupMedia = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    recorderRef.current = null;
    setElapsedSeconds(0);
    setIsListening(false);
  }, []);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    chunksRef.current = [];
    cleanupMedia();
  }, [cleanupMedia]);

  const stop = useCallback(() => {
    cancelledRef.current = false;
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      cleanupMedia();
    }
  }, [cleanupMedia]);

  const start = useCallback(async () => {
    if (!isSupported) {
      callbacksRef.current.onError?.(
        'Microphone recording is not available in this browser.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const mimeType = pickAudioMimeType();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const wasCancelled = cancelledRef.current;
        const recordedType = recorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: recordedType });
        chunksRef.current = [];
        cleanupMedia();

        if (wasCancelled || blob.size < 256) {
          if (!wasCancelled) {
            callbacksRef.current.onError?.('Recording was too short. Hold/speak a bit longer.');
          }
          return;
        }

        setIsTranscribing(true);
        void transcribeAudioBlob(blob)
          .then((transcript) => {
            if (transcript) {
              callbacksRef.current.onFinalTranscript(transcript);
            } else {
              callbacksRef.current.onError?.('No speech detected in the recording.');
            }
          })
          .catch((err) => {
            callbacksRef.current.onError?.(
              (err as Error).message || 'Could not transcribe voice recording.'
            );
          })
          .finally(() => {
            setIsTranscribing(false);
          });
      };

      recorderRef.current = recorder;
      recorder.start();
      setIsListening(true);
      setElapsedSeconds(0);
      timerRef.current = window.setInterval(() => {
        setElapsedSeconds((prev) => {
          if (prev + 1 >= 120) {
            // Auto-stop at 2 minutes to stay well under payload limits
            recorder.stop();
          }
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      cleanupMedia();
      const name = (err as DOMException)?.name;
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        callbacksRef.current.onError?.(
          'Microphone permission denied. Allow mic access in your browser settings.'
        );
      } else if (name === 'NotFoundError') {
        callbacksRef.current.onError?.('No microphone was found on this device.');
      } else {
        callbacksRef.current.onError?.('Could not start microphone recording.');
      }
    }
  }, [cleanupMedia, isSupported]);

  const toggle = useCallback(() => {
    if (isTranscribing) return;
    if (isListening) stop();
    else void start();
  }, [isListening, isTranscribing, start, stop]);

  useEffect(() => () => cancel(), [cancel]);

  return {
    isSupported,
    isListening,
    isTranscribing,
    elapsedSeconds,
    start,
    stop,
    cancel,
    toggle,
  };
}
