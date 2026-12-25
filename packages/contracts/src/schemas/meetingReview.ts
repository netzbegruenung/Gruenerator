import {
  MEETING_DECISIONS_MAX,
  MEETING_TASKS_MAX,
  type MeetingReviewChange,
  type MeetingReviewState,
  type MeetingSegment,
  type MeetingTask,
  type MeetingVoice,
  voiceLabel,
} from './meetings.js';

export const relabel = (
  transcript: readonly MeetingSegment[],
  voices: readonly MeetingVoice[]
): MeetingSegment[] => transcript.map((s) => ({ ...s, speaker: voiceLabel(voices, s.voice) }));

/** Replaces by id, removes an entry without text, adds an unknown id at the end. */
function put<T extends { id: string; text: string }>(entries: T[], entry: T): T[] {
  if (!entry.text) return entries.filter((e) => e.id !== entry.id);
  return entries.some((e) => e.id === entry.id)
    ? entries.map((e) => (e.id === entry.id ? entry : e))
    : [...entries, entry];
}

/**
 * One change of the owner, on the server and at once on the page.
 * null: the voice does not exist or the list is full.
 */
export function applyReviewChange(
  { voices, analysis }: MeetingReviewState,
  change: MeetingReviewChange,
  ownerName: string | null
): MeetingReviewState | null {
  switch (change.kind) {
    case 'summary':
      return { voices, analysis: { ...analysis, summary: change.text } };
    case 'voice': {
      const { voice: id, isMe } = change;
      if (!voices.some((v) => v.id === id)) return null;
      const typed = change.name?.replace(/\s+/g, ' ').trim();
      const name = typed || (isMe ? ownerName : null);
      // Several voices may be the owner's: a long recording is transcribed in parts, and each
      // part has voices of its own. A wrong one is corrected by typing another name.
      const named = voices.map((v) => (v.id === id ? { id, name, isMe } : v));
      const task = (t: MeetingTask): MeetingTask =>
        t.voice === id ? { ...t, person: voiceLabel(named, id) } : t;
      return { voices: named, analysis: { ...analysis, tasks: analysis.tasks.map(task) } };
    }
    case 'decision': {
      const { id, text } = change;
      const at = analysis.decisions.find((d) => d.id === id)?.at ?? null;
      const decisions = put(analysis.decisions, { id, text, at });
      if (decisions.length > Math.max(MEETING_DECISIONS_MAX, analysis.decisions.length))
        return null;
      return { voices, analysis: { ...analysis, decisions } };
    }
    case 'task': {
      const { id, text, voice } = change;
      if (voice !== null && !voices.some((v) => v.id === voice)) return null;
      const person = voice === null ? change.person || null : voiceLabel(voices, voice);
      const at = analysis.tasks.find((t) => t.id === id)?.at ?? null;
      const unsure = change.unsure && person !== null;
      const tasks = put(analysis.tasks, { id, text, voice, person, unsure, at });
      if (tasks.length > MEETING_TASKS_MAX) return null;
      return { voices, analysis: { ...analysis, tasks } };
    }
  }
}
