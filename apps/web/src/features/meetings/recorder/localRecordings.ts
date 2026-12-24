/** The copies on this device: in the Mac app as files, in the browser in IndexedDB. */
import { type MeetingSource } from '@gruenerator/contracts';

import { meetingBridge } from '../../desktop/meetingBridge';
import { useMeetingNotesStore } from '../../desktop/stores/meetingNotesStore';

import { listBrowserRecordings } from './browserRecorder';
import { recordingStore, type StoredRecording } from './recordingStore';

export type LocalRecording =
  | ({ source: 'browser' } & StoredRecording)
  /** `startedAt` is Unix time in seconds. */
  | { source: 'mac'; id: string; startedAt: number; seconds: number };

export async function listLocalRecordings(
  userId: string,
  hasMacRecorder: boolean
): Promise<LocalRecording[]> {
  const [mac, browser] = await Promise.all([
    hasMacRecorder ? meetingBridge.unfinished().catch(() => []) : [],
    // No IndexedDB, no recordings.
    listBrowserRecordings(userId).catch(() => []),
  ]);
  return [
    ...mac.map((recording) => ({ source: 'mac' as const, ...recording })),
    ...browser.map((recording) => ({ source: 'browser' as const, ...recording })),
  ].sort((a, b) => b.startedAt - a.startedAt);
}

export async function discardLocalCopy(source: MeetingSource, id: string): Promise<void> {
  if (source === 'mac') {
    await meetingBridge.discard(id);
    // Notes go with their recording.
    useMeetingNotesStore.getState().remove(id);
  } else if (source === 'browser') {
    await recordingStore.remove(id);
  }
}

/** `:` and `/` are no characters for a file name. */
function fileName(startedAt: number, extension: string): string {
  const at = new Date(startedAt * 1000);
  const two = (value: number) => String(value).padStart(2, '0');
  const day = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}`;
  return `Meeting ${day} ${two(at.getHours())}.${two(at.getMinutes())}.${extension}`;
}

export async function readLocalRecording(
  recording: LocalRecording
): Promise<{ file: File; notes: string | null }> {
  if (recording.source === 'mac') {
    const audio = await meetingBridge.read(recording.id);
    return {
      file: new File([audio], fileName(recording.startedAt, 'm4a'), { type: 'audio/x-m4a' }),
      notes: useMeetingNotesStore.getState().notes[recording.id]?.text || null,
    };
  }
  const sound = await recordingStore.read(recording);
  const extension = recording.mimeType === 'audio/mp4' ? 'm4a' : 'webm';
  return {
    file: new File([sound], fileName(recording.startedAt, extension), { type: recording.mimeType }),
    notes: null,
  };
}
