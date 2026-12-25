import { describe, expect, it } from 'vitest';

import { applyReviewChange } from './meetingReview.js';
import { MEETING_TASKS_MAX, type MeetingReviewState } from './meetings.js';

const [D1, T1, T2, NEW] = ['1', '2', '3', '4'].map(
  (n) => `00000000-0000-4000-8000-00000000000${n}`
) as [string, string, string, string];

const state = (): MeetingReviewState => ({
  voices: [
    { id: 'speaker_0', name: 'Mira', isMe: false },
    { id: 'speaker_1', name: null, isMe: false },
  ],
  analysis: {
    summary: 'Alt',
    topics: [],
    decisions: [{ id: D1, text: 'Der Antrag geht weiter.', at: 40 }],
    tasks: [
      { id: T1, text: 'Zahlen', voice: 'speaker_1', person: 'Stimme 2', unsure: true, at: 50 },
      { id: T2, text: 'Raum', voice: null, person: 'Jonas', unsure: false, at: 60 },
    ],
  },
});
const task = (over: object) => ({
  kind: 'task' as const,
  id: T1,
  text: 'Zahlen',
  voice: 'speaker_1',
  person: null,
  unsure: true,
  ...over,
});
const apply = (change: Parameters<typeof applyReviewChange>[1], from = state()) =>
  applyReviewChange(from, change, 'Kim Beispiel');

describe('applyReviewChange', () => {
  it('gives a voice its name, also at its tasks', () => {
    const next = apply({ kind: 'voice', voice: 'speaker_1', name: 'Tarik', isMe: false });
    expect(next?.voices[1]).toEqual({ id: 'speaker_1', name: 'Tarik', isMe: false });
    expect(next?.analysis.tasks.map((t) => t.person)).toEqual(['Tarik', 'Jonas']);
    expect(next?.analysis.tasks[0]?.unsure).toBe(true);
  });

  it('leaves the tasks of somebody of that name alone, the name may be a mistake', () => {
    const wrong = apply({ kind: 'voice', voice: 'speaker_1', name: 'Jonas', isMe: false });
    const right = apply({ kind: 'voice', voice: 'speaker_1', name: 'Tarik', isMe: false }, wrong!);
    expect(right?.analysis.tasks[1]).toMatchObject({ voice: null, person: 'Jonas' });
  });

  it('takes a name back', () => {
    const next = apply({ kind: 'voice', voice: 'speaker_0', name: '', isMe: false });
    expect(next?.voices[0]?.name).toBeNull();
  });

  it('names the owner’s voice after their profile, unless they typed a name', () => {
    const me = { kind: 'voice' as const, voice: 'speaker_1', isMe: true };
    expect(apply({ ...me, name: null })?.voices[1]).toMatchObject({
      name: 'Kim Beispiel',
      isMe: true,
    });
    expect(apply({ ...me, name: 'Kim' })?.voices[1]?.name).toBe('Kim');
  });

  it('lets several voices be the owner, a long recording has some per part', () => {
    const first = apply({ kind: 'voice', voice: 'speaker_0', name: null, isMe: true });
    const both = apply({ kind: 'voice', voice: 'speaker_1', name: null, isMe: true }, first!);
    expect(both?.voices.map((v) => v.isMe)).toEqual([true, true]);
    const fixed = apply({ kind: 'voice', voice: 'speaker_0', name: 'Mira', isMe: false }, both!);
    expect(fixed?.voices.map((v) => [v.name, v.isMe])).toEqual([
      ['Mira', false],
      ['Kim Beispiel', true],
    ]);
  });

  it('keeps a name on one line, it becomes part of the transcript', () => {
    const next = apply({ kind: 'voice', voice: 'speaker_0', name: 'Mira\n\n Lang', isMe: false });
    expect(next?.voices[0]?.name).toBe('Mira Lang');
  });

  it('confirms and reassigns a task, its spot stays', () => {
    expect(apply(task({ voice: 'speaker_0', unsure: false }))?.analysis.tasks[0]).toEqual({
      id: T1,
      text: 'Zahlen',
      voice: 'speaker_0',
      person: 'Mira',
      unsure: false,
      at: 50,
    });
    expect(apply(task({ voice: null }))?.analysis.tasks[0]).toMatchObject({ person: null });
  });

  it('is never unsure about nobody', () => {
    expect(apply(task({ voice: null, unsure: true }))?.analysis.tasks[0]?.unsure).toBe(false);
  });

  it('changes a decision, removes one without text, adds a new one at the end', () => {
    const decisions = (id: string, text: string) =>
      apply({ kind: 'decision', id, text })?.analysis.decisions;
    expect(decisions(D1, 'Neu')).toEqual([{ id: D1, text: 'Neu', at: 40 }]);
    expect(decisions(D1, '')).toEqual([]);
    expect(decisions(NEW, 'Dazu')?.at(-1)).toEqual({ id: NEW, text: 'Dazu', at: null });
    expect(decisions(NEW, '')).toHaveLength(1);
  });

  it('refuses an unknown voice and more tasks than a board export writes', () => {
    expect(apply(task({ voice: 'speaker_9' }))).toBeNull();
    expect(apply({ kind: 'voice', voice: 'speaker_9', name: 'X', isMe: false })).toBeNull();
    const full = state();
    const [first] = full.analysis.tasks;
    if (first) full.analysis.tasks = Array(MEETING_TASKS_MAX).fill(first);
    expect(apply(task({ id: NEW }), full)).toBeNull();
    expect(apply(task({ text: 'geht' }), full)).not.toBeNull();
  });
});
