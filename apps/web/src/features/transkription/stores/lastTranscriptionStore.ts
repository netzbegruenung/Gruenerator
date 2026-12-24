import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import type { ProtokollTyp } from '../hooks/useProtokoll';
import type { TranscriptionSegment } from '../hooks/useTranscription';

/**
 * The last completed transcription, kept in localStorage.
 *
 * Nothing about a transcription was persisted anywhere: a reload, a stray
 * navigation or a browser crash after a ten-minute job lost the lot, with no
 * history to fall back on. This is the cheap half of the fix — a single
 * recoverable result. The durable half is the explicit "Als Dokument speichern"
 * action, which puts it in collaborative_documents where history, search and
 * sharing already exist.
 *
 * Deliberately one slot, not a list: it exists so a reload isn't fatal, not as
 * an archive. The archive is Docs. Only recorded meetings outlive the next
 * result, in `earlierMeetings`: their audio is gone, so this is the only copy.
 */
export interface LastTranscription {
  text: string;
  segments: TranscriptionSegment[];
  hasTimestamps: boolean;
  speakerMap: Record<string, string>;
  /** User-corrected speaker labels, layered over the AI-detected `speakerMap`. */
  speakerOverrides: Record<string, string>;
  fileName: string;
  /** What the person wrote down during a recorded meeting. Results from before it lack it. */
  notes?: string;
  /** Recorded in the app. `save` keeps it for a result it already knows. */
  isMeeting?: boolean;
  protokoll: string;
  protokollTyp: ProtokollTyp | null;
  /** ISO string — a Date would not survive JSON round-tripping. */
  savedAt: string;
}

interface LastTranscriptionStore {
  last: LastTranscription | null;
  /** Meetings that a newer result replaced as `last`, newest first. */
  earlierMeetings: LastTranscription[];
  removeEarlier: (text: string) => void;
  save: (value: LastTranscription) => void;
  clear: () => void;
}

export const useLastTranscriptionStore = create<LastTranscriptionStore>()(
  persist(
    (set, get) => ({
      last: null,
      earlierMeetings: [],
      save: (value) => {
        const { last, earlierMeetings } = get();
        const known = last ? [last, ...earlierMeetings] : earlierMeetings;
        const isMeeting =
          value.isMeeting ?? known.find((result) => result.text === value.text)?.isMeeting;
        set({
          last: { ...value, isMeeting },
          earlierMeetings: known.filter((result) => result.isMeeting && result.text !== value.text),
        });
      },
      removeEarlier: (text) =>
        set({ earlierMeetings: get().earlierMeetings.filter((result) => result.text !== text) }),
      clear: () => set({ last: null, earlierMeetings: [] }),
    }),
    {
      // F0: the storage key is a wire format towards already-shipped browsers.
      // Never rename it — bump `version` and migrate instead.
      name: 'gruenerator-transkription',
      storage: createJSONStorage(() => localStorage),
      version: 1,
      migrate: (persisted, version) => {
        // v0 predates speakerOverrides; default it so the merge below is total.
        if (version === 0) {
          const state = persisted as { last?: LastTranscription | null };
          if (state.last) {
            return { last: { ...state.last, speakerOverrides: state.last.speakerOverrides ?? {} } };
          }
        }
        return persisted as { last: LastTranscription | null };
      },
    }
  )
);
