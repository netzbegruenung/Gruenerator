import { toast } from '@gruenerator/ui';

import { meetingBridge, meetingError } from './meetingBridge';
import { useMeetingStore } from './stores/meetingStore';

/**
 * Recordings nobody evaluated must not outlive the account on a shared Mac. Asks, then
 * deletes them; has to run while the native side still knows who is signed in.
 * False: the person stays signed in.
 */
export async function discardMeetingsBeforeSignOut(): Promise<boolean> {
  if (!(await meetingBridge.isSupported())) return true;
  const found = await Promise.all([meetingBridge.status(), meetingBridge.unfinished()]).catch(
    () => null
  );
  if (!found) return true;
  const [{ phase }, unfinished] = found;
  const isRunning = phase !== 'idle';
  if (!isRunning && unfinished.length === 0) return true;

  try {
    const { ask } = await import('@tauri-apps/plugin-dialog');
    const isConfirmed = await ask(warning(isRunning, unfinished.length), {
      title: 'Aufnahmen löschen und abmelden?',
      kind: 'warning',
      okLabel: 'Löschen und abmelden',
      cancelLabel: 'Abbrechen',
    });
    if (!isConfirmed) return false;

    // Claimed, or the recorder would start to evaluate the one that stops here.
    useMeetingStore.setState({ evaluatingId: 'sign-out' });
    try {
      if (isRunning) await meetingBridge.stop();
      for (const { id } of await meetingBridge.unfinished()) await meetingBridge.discard(id);
    } finally {
      useMeetingStore.setState({ finishedId: null, evaluatingId: null });
    }
    return true;
  } catch (error) {
    toast.error(meetingError(error));
    return false;
  }
}

function warning(isRunning: boolean, count: number): string {
  const waiting =
    count === 1
      ? '1 Meeting-Aufnahme ist noch nicht ausgewertet.'
      : `${count} Meeting-Aufnahmen sind noch nicht ausgewertet.`;
  return [
    isRunning && 'Eine Meeting-Aufnahme läuft noch.',
    count > 0 && waiting,
    'Beim Abmelden wird der Ton endgültig von diesem Mac gelöscht.',
  ]
    .filter(Boolean)
    .join(' ');
}
