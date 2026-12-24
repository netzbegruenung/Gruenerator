import { describe, expect, it } from 'vitest';

import { toMeetingTranscript, transcriptToText } from './meetingTranscript.js';

const seg = (start: number, end: number, text: string, speakerId: string | null = null) => ({
  start,
  end,
  text,
  speakerId,
});
const of = (segments: ReturnType<typeof seg>[], names: Record<string, string> = {}) =>
  toMeetingTranscript({ text: '', hasTimestamps: true, segments }, names);

describe('toMeetingTranscript', () => {
  it('puts the names in and joins what one person says in a row', () => {
    expect(
      of(
        [
          seg(0, 2, ' Guten Tag. ', 'speaker_0'),
          seg(2.5, 4, 'Fangen wir an.', 'speaker_0'),
          seg(4, 6, 'Gern.', 'speaker_1'),
        ],
        { speaker_0: 'Mira', speaker_1: 'Jonas' }
      )
    ).toEqual([
      { start: 0, end: 4, speaker: 'Mira', text: 'Guten Tag. Fangen wir an.' },
      { start: 4, end: 6, speaker: 'Jonas', text: 'Gern.' },
    ]);
  });

  it('joins the same person across two chunks with different ids', () => {
    const names = { speaker_0: 'Mira', speaker_3: 'Mira' };
    expect(of([seg(0, 1, 'a', 'speaker_0'), seg(1, 2, 'b', 'speaker_3')], names)).toHaveLength(1);
  });

  it('starts a new block after a pause and before one gets too long', () => {
    expect(of([seg(0, 1, 'a', 'speaker_0'), seg(3.5, 4, 'b', 'speaker_0')])).toHaveLength(2);
    const long = 'x'.repeat(400);
    expect(of([seg(0, 1, long, 'speaker_0'), seg(1, 2, long, 'speaker_0')])).toHaveLength(2);
  });

  it('numbers people without a name by who speaks first', () => {
    const speakers = of(
      [seg(0, 1, 'a', 'speaker_4'), seg(1, 2, 'b', 'speaker_0'), seg(2, 3, 'c', 'speaker_4')],
      { speaker_0: '  ' }
    ).map((s) => s.speaker);
    expect(speakers).toEqual(['Sprecher*in 1', 'Sprecher*in 2', 'Sprecher*in 1']);
  });

  it('does not number when nobody was told apart, and drops empty segments', () => {
    expect(of([seg(0, 1, 'a'), seg(1, 2, '  ')])).toEqual([
      { start: 0, end: 1, speaker: 'Sprecher*in', text: 'a' },
    ]);
  });
});

it('writes the transcript as text with names', () => {
  expect(
    transcriptToText([
      { start: 0, end: 1, speaker: 'Mira', text: 'Hallo.' },
      { start: 1, end: 2, speaker: 'Jonas', text: 'Tag.' },
    ])
  ).toBe('Mira: Hallo.\n\nJonas: Tag.');
});
