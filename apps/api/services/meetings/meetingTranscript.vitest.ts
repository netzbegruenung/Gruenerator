import { relabel } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import {
  spokenNames,
  toMeetingAnalysis,
  toMeetingTranscript,
  transcriptToText,
} from './meetingTranscript.js';

const seg = (start: number, end: number, text: string, speakerId: string | null = null) => ({
  start,
  end,
  text,
  speakerId,
});
const of = (...segments: ReturnType<typeof seg>[]) =>
  toMeetingTranscript({ text: '', hasTimestamps: true, segments });

describe('toMeetingTranscript', () => {
  it('joins what one voice says in a row and numbers voices by who speaks first', () => {
    expect(
      of(
        seg(0, 2, ' Guten Tag. ', 'speaker_4'),
        seg(2.5, 4, 'Fangen wir an.', 'speaker_4'),
        seg(4, 6, 'Gern.', 'speaker_0')
      )
    ).toEqual({
      voices: [
        { id: 'speaker_4', name: null, isMe: false },
        { id: 'speaker_0', name: null, isMe: false },
      ],
      transcript: [
        {
          start: 0,
          end: 4,
          voice: 'speaker_4',
          speaker: 'Stimme 1',
          text: 'Guten Tag. Fangen wir an.',
        },
        { start: 4, end: 6, voice: 'speaker_0', speaker: 'Stimme 2', text: 'Gern.' },
      ],
    });
  });

  it('starts a new block after a pause and before one gets too long', () => {
    const long = 'x'.repeat(400);
    expect(of(seg(0, 1, 'a', 'v'), seg(3.5, 4, 'b', 'v')).transcript).toHaveLength(2);
    expect(of(seg(0, 1, long, 'v'), seg(1, 2, long, 'v')).transcript).toHaveLength(2);
  });

  it('has one voice when nobody was told apart, and drops empty segments', () => {
    const { voices, transcript } = of(seg(0, 1, 'a'), seg(1, 2, '  '));
    expect(voices).toHaveLength(1);
    expect(transcript.map((s) => s.speaker)).toEqual(['Stimme 1']);
  });
});

it('puts names into the transcript and writes it as text', () => {
  const { voices, transcript } = of(seg(0, 1, 'Hallo.', 'a'), seg(1, 2, 'Tag.', 'b'));
  const named = voices.map((v) => (v.id === 'b' ? { ...v, name: 'Jonas' } : v));
  expect(transcriptToText(relabel(transcript, named))).toBe('Stimme 1: Hallo.\n\nJonas: Tag.');
});

describe('spokenNames', () => {
  const said = 'Danke, Karin. Frau Albers hat das Wort. Und Öznur?';
  it('keeps only names that were really said', () => {
    expect(
      spokenNames(
        { a: 'Karin Albers', b: 'Moderator*in', c: 'Jonas', d: 'öznur', e: ' ', f: 'Kar' },
        said
      )
    ).toEqual({ a: 'Karin Albers', d: 'öznur' });
  });
});

it('links people to voices and gives every entry an id', () => {
  const voices = [
    { id: 'a', name: 'Mira', isMe: false },
    { id: 'b', name: null, isMe: false },
  ];
  const task = (person: string | null, unsure = false) => ({ text: 'x', person, unsure, at: 3 });
  const analysis = toMeetingAnalysis(
    {
      title: 'T',
      summary: 'S',
      topics: [],
      decisions: [{ text: 'D', at: 1 }],
      tasks: [task('mira', true), task('Stimme 2'), task('Jonas'), task(null, true)],
    },
    voices
  );
  expect(analysis.tasks.map(({ id: _id, text: _text, at: _at, ...rest }) => rest)).toEqual([
    { voice: 'a', person: 'Mira', unsure: true },
    { voice: 'b', person: 'Stimme 2', unsure: false },
    { voice: null, person: 'Jonas', unsure: false },
    { voice: null, person: null, unsure: false },
  ]);
  const ids = [...analysis.tasks, ...analysis.decisions].map((e) => e.id);
  expect(new Set(ids).size).toBe(5);
});
