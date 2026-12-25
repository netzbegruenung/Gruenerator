import { randomUUID } from 'node:crypto';

import {
  type MeetingAnalysis,
  type MeetingSegment,
  type MeetingVoice,
  relabel,
  voiceLabel,
} from '@gruenerator/contracts';

import { type TranscriptionResult } from '../voice/transcriptionRouterService.js';
import { type MeetingReading } from '../voice/transcriptReader.js';

/** A longer silence starts a new block even for the same voice. */
const MAX_GAP_SECONDS = 2;
/** Long monologues stay readable and clickable in parts. */
const MAX_BLOCK_CHARS = 600;

/** Provider segments → the transcript as it is stored, with voices nobody has named yet. */
export function toMeetingTranscript(result: TranscriptionResult): {
  voices: MeetingVoice[];
  transcript: MeetingSegment[];
} {
  const blocks: MeetingSegment[] = [];
  for (const segment of result.segments ?? []) {
    const text = segment.text.trim();
    if (!text) continue;
    const voice = segment.speakerId ?? 'speaker_0';
    const last = blocks.at(-1);
    if (
      last?.voice === voice &&
      segment.start - last.end <= MAX_GAP_SECONDS &&
      last.text.length + 1 + text.length <= MAX_BLOCK_CHARS
    ) {
      last.text = `${last.text} ${text}`;
      last.end = segment.end;
    } else {
      blocks.push({ start: segment.start, end: segment.end, voice, speaker: '', text });
    }
  }
  const voices = [...new Set(blocks.map((b) => b.voice))].map((id) => ({
    id,
    name: null,
    isMe: false,
  }));
  return { voices, transcript: relabel(blocks, voices) };
}

export const transcriptToText = (segments: Pick<MeetingSegment, 'speaker' | 'text'>[]): string =>
  segments.map((s) => `${s.speaker}: ${s.text}`).join('\n\n');

const wordsOf = (text: string) => text.toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];

/** A name nobody said was guessed. */
export function spokenNames(names: Record<string, string>, said: string): Record<string, string> {
  const words = new Set(wordsOf(said));
  return Object.fromEntries(
    Object.entries(names)
      .map(([id, name]) => [id, name.trim()] as const)
      .filter(([, name]) => {
        const parts = wordsOf(name);
        return parts.length > 0 && parts.every((part) => words.has(part));
      })
  );
}

const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** What the model read → what is stored. People become voices where one has that name. */
export function toMeetingAnalysis(
  { summary, topics, decisions, tasks }: MeetingReading,
  voices: readonly MeetingVoice[]
): MeetingAnalysis {
  return {
    summary,
    topics,
    decisions: decisions.map((d) => ({ id: randomUUID(), ...d })),
    tasks: tasks.map(({ text, person, unsure, at }) => {
      const voice = person
        ? voices.find((v) => sameName(voiceLabel(voices, v.id), person))?.id
        : undefined;
      return {
        id: randomUUID(),
        text,
        at,
        voice: voice ?? null,
        person: voice ? voiceLabel(voices, voice) : person,
        unsure: unsure && person !== null,
      };
    }),
  };
}
