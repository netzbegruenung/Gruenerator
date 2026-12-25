import {
  type TranscribeStreamEvent,
  type TranscriptionSegment,
  type VoiceErrorResponse,
} from '@gruenerator/contracts';
import { announce } from '@gruenerator/ui';
import { useCallback, useRef, useState } from 'react';

import { describeHttpFailure, uploadAudio } from '../../../utils/audioUpload';
import { useDesktopNotify } from '../../../utils/desktopNotification';
import { platformFetch } from '../../../utils/platformFetch';
import { isVideoUpload } from '../utils/mediaType';

// Re-exported so feature code keeps a local import path while the shape stays
// owned by the contract schema.
export type { TranscriptionSegment };

export interface TranscriptionState {
  status: 'idle' | 'uploading' | 'extracting' | 'transcribing' | 'done' | 'error';
  progress: number;
  text: string;
  segments: TranscriptionSegment[];
  hasTimestamps: boolean;
  speakerMap: Record<string, string>;
  error: string | null;
}

export type TranscriptionResult = Pick<
  TranscriptionState,
  'text' | 'segments' | 'hasTimestamps' | 'speakerMap'
>;

export interface TranscriptionOptions {
  diarize: boolean;
  timestamps: boolean;
  language: string;
  /** Öko-Modus: the server transcribes with GreenPT first, Voxtral as failover. */
  ecoMode: boolean;
}

const INITIAL_STATE: TranscriptionState = {
  status: 'idle',
  progress: 0,
  text: '',
  segments: [],
  hasTimestamps: false,
  speakerMap: {},
  error: null,
};

const CONNECTION_LOST_MESSAGE =
  'Die Verbindung zum Server ist während der Verarbeitung abgebrochen. Bitte versuche es erneut. Bei sehr langen Aufnahmen hilft es, sie vorher in kürzere Teile zu schneiden.';

interface SSECallbacks {
  onExtractionStart: () => void;
  onExtractionProgress: (percent: number, timemark: string) => void;
  onExtractionComplete: () => void;
  onTranscriptionStart: () => void;
  onDelta: (text: string) => void;
  onDone: (data: {
    text: string;
    segments?: TranscriptionSegment[] | null;
    hasTimestamps?: boolean | null;
    speakerMap?: Record<string, string> | null;
  }) => void;
}

/**
 * Returns whether a `done` event actually arrived. The caller needs to know:
 * a stream that ends without one (backend crash, proxy timeout, dropped
 * connection) is a failure, not an empty success.
 */
async function parseSSEStream(response: Response, callbacks: SSECallbacks): Promise<boolean> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let sawDone = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const events = buffer.split('\n\n');
    buffer = events.pop()!;

    for (const event of events) {
      if (!event.trim()) continue;
      const dataLine = event.split('\n').find((l) => l.startsWith('data: '));
      if (!dataLine) continue;

      // Only the JSON.parse is guarded: one malformed frame should be skipped,
      // not turned into a total failure of an otherwise healthy stream.
      let data: TranscribeStreamEvent;
      try {
        data = JSON.parse(dataLine.slice(6)) as TranscribeStreamEvent;
      } catch {
        continue;
      }

      switch (data.type) {
        case 'extraction_start':
          callbacks.onExtractionStart();
          break;
        case 'extraction_progress':
          callbacks.onExtractionProgress(data.percent ?? 0, data.timemark ?? '');
          break;
        case 'extraction_complete':
          callbacks.onExtractionComplete();
          break;
        case 'transcription_start':
          callbacks.onTranscriptionStart();
          break;
        case 'text.delta':
          callbacks.onDelta(data.text);
          break;
        case 'done':
          sawDone = true;
          callbacks.onDone({
            text: data.text ?? '',
            segments: data.segments,
            hasTimestamps: data.hasTimestamps,
            speakerMap: data.speakerMap,
          });
          break;
        case 'error':
          throw new Error(data.text ?? 'Streaming-Fehler');
        case 'heartbeat':
          break;
      }
    }
  }

  return sawDone;
}

export function useTranscription() {
  const notifyDesktop = useDesktopNotify();
  const [state, setState] = useState<TranscriptionState>(INITIAL_STATE);
  const abortRef = useRef<AbortController | null>(null);

  const transcribe = useCallback(
    async (file: File, options: TranscriptionOptions): Promise<TranscriptionResult | null> => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const isVideo = isVideoUpload(file);

      try {
        setState({ ...INITIAL_STATE, status: 'uploading' });

        const uploadId = await uploadAudio(
          file,
          (percent) => setState((s) => ({ ...s, progress: percent })),
          controller.signal
        );

        setState((s) => ({
          ...s,
          status: isVideo ? 'extracting' : 'transcribing',
          progress: 0,
        }));

        const response = await platformFetch('/api/voice/transcribe-upload/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            uploadId,
            language: options.language,
            diarize: options.diarize,
            timestamps: options.timestamps,
            eco: options.ecoMode,
          }),
          credentials: 'include',
          signal: controller.signal,
        });

        if (!response.ok) {
          const err = (await response.json().catch(() => ({}))) as Partial<VoiceErrorResponse>;
          throw new Error(err.error ?? describeHttpFailure(response.status, 'start'));
        }

        let fullText = '';
        let result: TranscriptionResult | null = null;

        const sawDone = await parseSSEStream(response, {
          onExtractionStart: () => {
            setState((s) => ({ ...s, status: 'extracting', progress: 0 }));
          },
          onExtractionProgress: (percent) => {
            setState((s) => ({ ...s, status: 'extracting', progress: percent }));
          },
          onExtractionComplete: () => {
            setState((s) => ({ ...s, status: 'transcribing', progress: 0 }));
          },
          onTranscriptionStart: () => {
            setState((s) => ({ ...s, status: 'transcribing', progress: 0 }));
          },
          onDelta: (text) => {
            fullText += text;
            setState((s) => ({ ...s, text: fullText }));
          },
          onDone: (data) => {
            fullText = data.text || fullText;
            result = {
              text: fullText,
              segments: data.segments ?? [],
              hasTimestamps: data.hasTimestamps ?? false,
              speakerMap: data.speakerMap ?? {},
            };
            setState({ ...result, status: 'done', progress: 100, error: null });
            // Spoken here, not from the page's status: restore() also sets 'done'.
            announce('Transkription fertig', 'polite');
          },
        });

        // Without this guard a stream that ended early was reported as a
        // successful, empty transcription: the full result UI over no text.
        if (!sawDone) {
          throw new Error(CONNECTION_LOST_MESSAGE);
        }
        notifyDesktop('transcription');
        return result;
      } catch (err) {
        if (controller.signal.aborted) return null;
        // fetch and the stream reader reject with a bare TypeError ("Failed to
        // fetch", "network error") when the connection drops.
        const message =
          err instanceof TypeError
            ? CONNECTION_LOST_MESSAGE
            : err instanceof Error
              ? err.message
              : 'Unbekannter Fehler';
        setState((s) => ({ ...s, status: 'error', error: message }));
        return null;
      }
    },
    [notifyDesktop]
  );

  const reset = useCallback(() => {
    abortRef.current?.abort();
    setState(INITIAL_STATE);
  }, []);

  /** Put a previously persisted result back on screen without re-transcribing. */
  const restore = useCallback((value: TranscriptionResult) => {
    abortRef.current?.abort();
    setState({ ...INITIAL_STATE, ...value, status: 'done', progress: 100 });
  }, []);

  return { state, transcribe, reset, restore };
}
