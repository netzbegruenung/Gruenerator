import { describe, expect, it } from 'vitest';

import { createMeetingBodySchema, MEETING_TASKS_MAX, meetingAnalysisSchema } from './meetings.js';

const body = {
  recordingId: 'r1',
  uploadId: 'u1',
  source: 'browser',
  startedAt: '2026-12-24T14:30:00.000Z',
  durationSeconds: 60,
  notes: null,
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
  const tasks = (n: number) => Array.from({ length: n }, () => ({ text: 'a', person: null }));
  const analysis = (n: number) => ({ summary: '', topics: [], decisions: [], tasks: tasks(n) });
  expect(meetingAnalysisSchema.safeParse(analysis(MEETING_TASKS_MAX)).success).toBe(true);
  expect(meetingAnalysisSchema.safeParse(analysis(MEETING_TASKS_MAX + 1)).success).toBe(false);
});
