import { type Meeting } from '@gruenerator/contracts';

export interface MeetingHit {
  origin: 'transcript' | 'summary' | 'decision' | 'task';
  /** Where it was found, e.g. „Transkript · Lena“. */
  label: string;
  text: string;
  /** Start and end of every match in `text`. */
  ranges: [number, number][];
  /** Index in `transcript`; null everywhere else. */
  segment: number | null;
}

/** Every place that contains the term as typed, whatever its case, in reading order. */
export function searchMeeting({ transcript, analysis }: Meeting, term: string): MeetingHit[] {
  const literal = term.trim().replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  if (!literal) return [];
  // Matching on the text itself: lowercasing it first would shift positions („İ“ becomes two).
  const pattern = new RegExp(literal, 'giu');
  const places: Omit<MeetingHit, 'ranges'>[] = [
    ...transcript.map(({ speaker, text }, segment) => ({
      origin: 'transcript' as const,
      label: speaker ? `Transkript · ${speaker}` : 'Transkript',
      text,
      segment,
    })),
    { origin: 'summary', label: 'Zusammenfassung', text: analysis.summary, segment: null },
    ...analysis.decisions.map(({ text }) => ({
      origin: 'decision' as const,
      label: 'Beschlüsse',
      text,
      segment: null,
    })),
    ...analysis.tasks.map(({ text, person }) => ({
      origin: 'task' as const,
      label: 'Aufgaben',
      text: person ? `${text} (${person})` : text,
      segment: null,
    })),
  ];
  return places.flatMap((place) => {
    const ranges = [...place.text.matchAll(pattern)].map(
      ({ index, 0: match }): [number, number] => [index, index + match.length]
    );
    return ranges.length > 0 ? [{ ...place, ranges }] : [];
  });
}
