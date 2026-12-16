import { validateSubtitleSegments } from '@gruenerator/shared';
import { useAuthStore } from '@gruenerator/shared/stores';
import * as Notifications from 'expo-notifications';
import { useState, useCallback, useRef, useEffect } from 'react';
import { Platform } from 'react-native';

import { reelApi } from '../services/reel';
import { useSubtitleEditorStore } from '../stores/subtitleEditorStore';

import type { ExportProgressResponse } from '../services/reel';

/**
 * Hinweis, dass der Export fertig ist. Nur mit Erlaubnis: ohne sie wirft iOS
 * `UNErrorDomain 2003`, und das unbehandelte Versprechen landete in GlitchTip.
 * Der Hinweis ist Komfort, der Export ist auch ohne ihn fertig.
 */
async function notifyExportDone(): Promise<void> {
  try {
    const { granted } = await Notifications.getPermissionsAsync();
    if (!granted) return;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Export fertig',
        body: 'Dein Video wurde erfolgreich exportiert.',
      },
      trigger: null,
    });
  } catch {
    // Best effort, siehe oben.
  }
}

export type ExportStatus = 'idle' | 'saving' | 'exporting' | 'downloading' | 'complete' | 'error';

interface ExportState {
  status: ExportStatus;
  progress: number;
  videoUri: string | null;
  error: string | null;
  /** Correlates the message with the backend log line, for support. */
  errorId: string | null;
}

const initialState: ExportState = {
  status: 'idle',
  progress: 0,
  videoUri: null,
  error: null,
  errorId: null,
};

export function useSubtitleExport(saveChanges: () => Promise<boolean>) {
  const [state, setState] = useState<ExportState>(initialState);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
      }
    };
  }, []);

  const reset = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
    setState(initialState);
  }, []);

  const startExport = useCallback(async () => {
    reset();
    setState({ ...initialState, status: 'saving' });

    if (Platform.OS === 'ios') {
      await Notifications.requestPermissionsAsync();
    }

    const saved = await saveChanges();
    if (!saved) {
      if (isMountedRef.current) {
        setState({ ...initialState, status: 'error', error: 'Speichern fehlgeschlagen' });
      }
      return;
    }

    if (!isMountedRef.current) return;

    const { uploadId, projectId, segments, stylePreference, heightPreference } =
      useSubtitleEditorStore.getState();

    if (!uploadId && !projectId) {
      setState({
        ...initialState,
        status: 'error',
        error: 'Kein Video zum Exportieren gefunden (weder Upload-ID noch Projekt-ID vorhanden)',
      });
      return;
    }

    if (segments.length === 0) {
      setState({
        ...initialState,
        status: 'error',
        error: 'Keine Untertitel zum Exportieren vorhanden',
      });
      return;
    }

    const validation = validateSubtitleSegments(segments);
    if (validation.allEmpty) {
      setState({
        ...initialState,
        status: 'error',
        error: 'Alle Untertitel sind leer — bitte füge Text hinzu, bevor du exportierst.',
      });
      return;
    }
    if (validation.issues.length > 0) {
      console.warn(
        '[useSubtitleExport] Exporting despite subtitle issues:',
        validation.issues.map((issue) => issue.message)
      );
    }

    setState((prev) => ({ ...prev, status: 'exporting', progress: 0 }));

    const subtitleData = segments.map((s) => ({
      startTime: s.startTime,
      endTime: s.endTime,
      text: s.text,
    }));

    const userId = useAuthStore.getState().user?.id ?? null;

    const runExport = async () => {
      const exportToken = await reelApi.exportVideo({
        uploadId,
        projectId,
        userId,
        subtitles: subtitleData,
        stylePreference,
        heightPreference,
      });

      if (!isMountedRef.current) return;

      const downloadResult = async () => {
        const videoUri = await reelApi.downloadExportedVideo(exportToken);
        if (isMountedRef.current) {
          setState({
            status: 'complete',
            progress: 100,
            videoUri,
            error: null,
            errorId: null,
          });
          void notifyExportDone();
        }
      };

      const pollOnce = async () => {
        const progressData: ExportProgressResponse = await reelApi.pollExportProgress(exportToken);

        if (!isMountedRef.current) return;

        if (progressData.status === 'exporting') {
          setState((prev) => ({ ...prev, progress: progressData.progress ?? 0 }));
        } else if (progressData.status === 'complete') {
          if (pollingRef.current) {
            clearInterval(pollingRef.current);
            pollingRef.current = null;
          }

          setState((prev) => ({ ...prev, status: 'downloading', progress: 100 }));

          await downloadResult().catch((downloadErr) => {
            // The cause used to die here: the screen said "Der Download ist
            // fehlgeschlagen" and nothing reached the log, so a plain 401 took a
            // device, a debug build and a throwaway probe to identify.
            console.error('[SubtitleExport] Download fehlgeschlagen:', downloadErr);
            if (isMountedRef.current) {
              setState({
                status: 'error',
                progress: 0,
                videoUri: null,
                error: 'Der Download ist fehlgeschlagen.',
                errorId: null,
              });
            }
          });
        } else if (progressData.status === 'error') {
          if (pollingRef.current) {
            clearInterval(pollingRef.current);
            pollingRef.current = null;
          }
          if (isMountedRef.current) {
            setState({
              status: 'error',
              progress: 0,
              videoUri: null,
              error: progressData.error || 'Der Export ist fehlgeschlagen.',
              errorId: progressData.errorId ?? null,
            });
          }
        }
      };

      const pollFn = () =>
        pollOnce().catch(() => {
          // Polling errors are transient — keep trying
        });

      void pollFn();
      pollingRef.current = setInterval(() => void pollFn(), 2000);
    };

    await runExport().catch((err) => {
      if (isMountedRef.current) {
        setState({
          status: 'error',
          progress: 0,
          videoUri: null,
          error: err instanceof Error ? err.message : 'Der Export ist fehlgeschlagen.',
          errorId: null,
        });
      }
    });
  }, [saveChanges, reset]);

  return {
    ...state,
    startExport,
    reset,
  };
}
