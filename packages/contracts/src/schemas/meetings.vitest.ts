import { describe, expect, it } from 'vitest';

import { createMeetingBodySchema, MEETING_TASKS_MAX, meetingAnalysisSchema } from './meetings.js';

const body = {
  recordingId: 'r1',
  uploadId: 'u1',
  source: 'browser',
  startedAt: '2026-12-24T14:30:00.000Z',
  durationSeconds: 60,
  consent: true,
};

describe('createMeetingBodySchema', () => {
  it('accepts a recording with consent', () => {
    expect(createMeetingBodySchema.safeParse(body).success).toBe(true);
  });

  it.each([false, undefined])('rejects consent %s', (consent) => {
    expect(createMeetingBodySchema.safeParse({ ...body, consent }).success).toBe(false);
  });
});

it('holds no more tasks than one board export writes', () => {
  const task = {
    id: '00000000-0000-4000-8000-000000000001',
    text: 'a',
    at: null,
    voice: null,
    person: null,
    unsure: false,
  };
  const tasks = (n: number) => Array.from({ length: n }, () => task);
  const analysis = (n: number) => ({ summary: '', topics: [], decisions: [], tasks: tasks(n) });
  expect(meetingAnalysisSchema.safeParse(analysis(MEETING_TASKS_MAX)).success).toBe(true);
  expect(meetingAnalysisSchema.safeParse(analysis(MEETING_TASKS_MAX + 1)).success).toBe(false);
});
