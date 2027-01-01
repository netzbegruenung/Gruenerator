import {
  applyReviewChange,
  type Meeting,
  type MeetingReviewChange,
  relabel,
} from '@gruenerator/contracts';
import { getContractsClient } from '@gruenerator/shared/api';
import { toast } from '@gruenerator/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuthStore } from '../../stores/authStore';

import { dropMeeting, failure, keepMeeting, messageOf, refreshMeetings } from './useMeetings';

type Change = MeetingReviewChange | { kind: 'title'; text: string };

const SAVE_AFTER_MS = 600;

const placeOf = (change: Change): string => {
  if (change.kind === 'voice') return `voice ${change.voice}`;
  return 'id' in change ? `${change.kind} ${change.id}` : change.kind;
};

async function send(id: string, change: Change): Promise<void> {
  const { meetings } = getContractsClient();
  const res =
    change.kind === 'title'
      ? await meetings.rename({ params: { id }, body: { title: change.text } })
      : await meetings.review({ params: { id }, body: change });
  if (res.status !== 200) throw failure(res);
}

/**
 * The meeting while its owner corrects it. Every change shows at once and is
 * saved shortly after, one after the other, only the newest per place.
 */
export function useReview(initial: Meeting) {
  const queryClient = useQueryClient();
  const ownerName = useAuthStore((store) => store.user?.display_name ?? null);
  // Not the query: refetching it would take back what is not saved yet.
  const [meeting, setMeeting] = useState(initial);
  const first = useRef(initial);
  const latest = useRef(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const waiting = useRef(new Map<string, Change>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const { id } = initial;

  /** False when something is still not saved. */
  const flush = useCallback((): Promise<boolean> => {
    clearTimeout(timer.current);
    saving.current = saving.current.then(async () => {
      for (const [place, change] of waiting.current) {
        try {
          await send(id, change);
        } catch (error) {
          setProblem(messageOf(error));
          return false;
        }
        // Typed on meanwhile: the newer text is still to come.
        if (waiting.current.get(place) === change) waiting.current.delete(place);
      }
      setProblem(null);
      return waiting.current.size === 0;
    });
    return saving.current;
  }, [id]);

  const show = (next: Meeting) => {
    latest.current = next;
    setMeeting(next);
  };

  const change = (next: Change) => {
    const last = latest.current;
    if (next.kind === 'title') {
      show({ ...last, title: next.text });
    } else {
      const state = applyReviewChange(last, next, ownerName);
      if (!state) {
        // The server would refuse it too, and hold up everything after it.
        toast.error('Mehr Einträge passen nicht in ein Meeting.', { id: 'meeting-full' });
        return;
      }
      show({ ...last, ...state, transcript: relabel(last.transcript, state.voices) });
    }
    waiting.current.set(placeOf(next), next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), SAVE_AFTER_MS);
  };

  useEffect(() => {
    const changes = waiting.current;
    const warn = (event: BeforeUnloadEvent) => {
      if (changes.size > 0) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      if (latest.current === first.current) return;
      // Opened again before the server has answered, it is as it was left.
      keepMeeting(queryClient, latest.current);
      const saveRest = async () => {
        if (!(await flush())) {
          dropMeeting(queryClient, latest.current);
          toast.error(
            `„${latest.current.title}“: Deine letzten Änderungen sind nicht gespeichert.`,
            {
              id: `meeting-unsaved-${id}`,
              duration: Infinity,
              action: { label: 'Nochmal speichern', onClick: () => void saveRest() },
            }
          );
        }
        await refreshMeetings(queryClient);
      };
      void saveRest();
    };
  }, [flush, id, queryClient]);

  /** Saves what is left and marks the meeting as reviewed. */
  const accept = async (): Promise<boolean> => {
    if (!(await flush())) return false;
    const res = await getContractsClient().meetings.accept({ params: { id } });
    if (res.status !== 200) throw failure(res);
    show({ ...latest.current, isReviewed: true, hasAudio: false });
    keepMeeting(queryClient, latest.current);
    return true;
  };

  return { meeting, change, problem, flush, accept };
}
