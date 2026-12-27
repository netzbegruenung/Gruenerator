import { Button, toast, useAnnouncement } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useMayUseTool } from '../../../config/adminToolsGate';
import { RecordingPill } from '../../meetings/components/RecordingPill';
import { evaluationPath, RECORD_PATH } from '../../meetings/paths';
import { submitRecording } from '../../meetings/recorder/submissions';
import { useIsOnRecordingPage } from '../../meetings/recorder/useIsOnRecordingPage';
import { meetingBridge, meetingError } from '../meetingBridge';
import { useMeetingSettingsStore } from '../stores/meetingSettingsStore';
import { useMeetingStore } from '../stores/meetingStore';

/** What this computer and this person may do. */
function useMeetingAccess() {
  const mayRecord = useMayUseTool('meetings');
  const [isSupported, setIsSupported] = useState(false);
  useEffect(() => void meetingBridge.isSupported().then(setIsSupported), []);
  return { isSupported, canRecord: isSupported && mayRecord };
}

type MeetingAccess = ReturnType<typeof useMeetingAccess>;

// Both hooks also switch off explicitly: the native side outlives a page reload.

/** Registers ⌃⌥⌘M for as long as the person may record, or somebody has to be able to stop. */
function useMeetingShortcut({ isSupported, canRecord }: MeetingAccess) {
  const isRunning = useMeetingStore((store) => store.phase !== 'idle');
  const isOn =
    useMeetingSettingsStore((settings) => settings.isShortcutOn) && (canRecord || isRunning);
  useEffect(() => {
    if (!isSupported) return;
    meetingBridge.setShortcut(isOn).then(
      () => useMeetingStore.setState({ shortcutError: null }),
      (error: unknown) => useMeetingStore.setState({ shortcutError: meetingError(error) })
    );
  }, [isSupported, isOn]);
}

/** Watches for calls in other programs. True while the question to record one is open. */
function useCallQuestion({ isSupported, canRecord }: MeetingAccess): [boolean, () => void] {
  const isOn = useMeetingSettingsStore((settings) => settings.asksInCalls) && canRecord;
  const [isAsking, setIsAsking] = useState(false);
  useEffect(() => {
    if (isSupported) void meetingBridge.watchCalls(isOn).catch(console.error);
  }, [isSupported, isOn]);
  useEffect(() => {
    // A call that is already being recorded needs no question, also not after the stop.
    const listening = meetingBridge.onCall((isActive) =>
      setIsAsking(isActive && useMeetingStore.getState().phase === 'idle')
    );
    const unsubscribe = useMeetingStore.subscribe(({ phase }) => {
      if (phase !== 'idle') setIsAsking(false);
    });
    return () => {
      unsubscribe();
      void listening.then((stopListening) => stopListening());
    };
  }, []);
  return [isAsking && isOn, () => setIsAsking(false)];
}

/** Opens the dialog when the shortcut asks for it, and says so when a recording ended on its own. */
function useNativeEvents() {
  const navigate = useNavigate();
  useEffect(() => {
    const listening = meetingBridge.onOpen(() => void navigate(RECORD_PATH));
    const unsubscribe = useMeetingStore.subscribe(({ phase, error }, previous) => {
      if (error && phase === 'idle' && previous.phase !== 'idle') {
        toast.error('Die Meeting-Aufnahme wurde beendet.', {
          description: error,
          duration: Infinity,
        });
      }
    });
    return () => {
      unsubscribe();
      void listening.then((stopListening) => stopListening());
    };
  }, [navigate]);
}

/** Sends a recording off that was stopped, by whichever button or key. Signed out, it waits. */
function useSubmitFinished({ canRecord }: MeetingAccess) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const finishedId = useMeetingStore((store) => (store.isDiscarding ? null : store.finishedId));
  useEffect(() => {
    if (!finishedId || !canRecord) return;
    const id = useMeetingStore.getState().takeFinished();
    if (!id) return;
    void submitRecording(queryClient, id, async () => {
      const recording = (await meetingBridge.unfinished()).find((candidate) => candidate.id === id);
      return recording ? { source: 'mac', ...recording } : null;
    });
    void navigate(evaluationPath(id));
  }, [finishedId, canRecord, navigate, queryClient]);
}

/** The Mac app's side of recording: shortcut, call question, running recording. Mounted once. */
export default function MeetingIndicator() {
  const navigate = useNavigate();
  const isOnRecordingPage = useIsOnRecordingPage();
  const setAsksInCalls = useMeetingSettingsStore((settings) => settings.setAsksInCalls);
  const { phase, seconds, interrupted, sync, stop } = useMeetingStore();
  const isVisible = phase !== 'idle' && !isOnRecordingPage;
  const access = useMeetingAccess();
  useMeetingShortcut(access);
  const [isAsking, closeQuestion] = useCallQuestion(access);
  useNativeEvents();
  useSubmitFinished(access);

  useEffect(() => {
    // Installed apps from before the feature reject the command.
    const update = () => void sync().catch(() => {});
    update();
    const listening = meetingBridge.onChanged(update);
    return () => void listening.then((stopListening) => stopListening());
  }, [sync]);

  useEffect(() => {
    if (!isVisible) return;
    const timer = setInterval(() => void sync().catch(() => {}), 1000);
    return () => clearInterval(timer);
  }, [isVisible, sync]);

  useAnnouncement(isAsking && phase === 'idle' ? 'Du bist in einem Gespräch. Aufnehmen?' : '');

  if (isAsking && phase === 'idle') {
    return (
      <section
        aria-label="Gespräch erkannt"
        className="fixed top-20 right-4 z-[9998] flex max-w-sm flex-col gap-sm rounded-lg border border-grey-300 bg-background p-md text-sm text-foreground shadow-lg dark:border-grey-600"
      >
        <p className="m-0">Du bist in einem Gespräch. Aufnehmen?</p>
        <div className="flex flex-wrap gap-xs">
          <Button
            size="sm"
            onClick={() => {
              closeQuestion();
              // Starts nothing: first everybody has to agree.
              void navigate(RECORD_PATH);
            }}
          >
            Aufnehmen
          </Button>
          <Button size="sm" variant="outline" onClick={closeQuestion}>
            Nicht jetzt
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              closeQuestion();
              setAsksInCalls(false);
            }}
          >
            Nicht mehr fragen
          </Button>
        </div>
      </section>
    );
  }

  if (!isVisible) return null;
  return (
    <RecordingPill
      label={
        phase === 'paused'
          ? 'Aufnahme pausiert'
          : interrupted
            ? 'Aufnahme unterbrochen'
            : 'Aufnahme läuft'
      }
      seconds={seconds}
      onStop={() => void stop().catch((error: unknown) => toast.error(meetingError(error)))}
    />
  );
}
