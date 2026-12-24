import { type MeetingSegment } from '@gruenerator/contracts';

import { type TranscriptionResult } from '../voice/transcriptionRouterService.js';

/** A longer silence starts a new block even for the same person. */
const MAX_GAP_SECONDS = 2;
/** Long monologues stay readable and clickable in parts. */
const MAX_BLOCK_CHARS = 600;

const UNKNOWN = 'Sprecher*in';

/** Provider segments and found names → the transcript as it is stored and shown. */
export function toMeetingTranscript(
  result: TranscriptionResult,
  names: Record<string, string>
): MeetingSegment[] {
  const numbered = new Map<string, string>();
  const nameOf = (id: string | null | undefined): string => {
    if (!id) return UNKNOWN;
    const name = names[id]?.trim();
    if (name) return name;
    const known = numbered.get(id) ?? `${UNKNOWN} ${numbered.size + 1}`;
    numbered.set(id, known);
    return known;
  };

  const blocks: MeetingSegment[] = [];
  for (const segment of result.segments ?? []) {
    const text = segment.text.trim();
    if (!text) continue;
    const speaker = nameOf(segment.speakerId);
    const last = blocks.at(-1);
    if (
      last?.speaker === speaker &&
      segment.start - last.end <= MAX_GAP_SECONDS &&
      last.text.length + 1 + text.length <= MAX_BLOCK_CHARS
    ) {
      last.text = `${last.text} ${text}`;
      last.end = segment.end;
    } else {
      blocks.push({ start: segment.start, end: segment.end, speaker, text });
    }
  }
  return blocks;
}

export const transcriptToText = (segments: MeetingSegment[]): string =>
  segments.map((s) => `${s.speaker}: ${s.text}`).join('\n\n');
