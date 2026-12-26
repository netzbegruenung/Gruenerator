import { describe, expect, it } from 'vitest';

import { CHATBOT_CASES, type ChatbotCase, failureOf, median } from './chatbotScore.js';

const followUp: ChatbotCase = {
  id: 'x',
  group: 'folgefrage',
  question: 'Und warum?',
  cites: /moor/i,
};

describe('failureOf', () => {
  it('needs a quote on the topic, not just the word in the answer', () => {
    expect(failureOf(followUp, { answer: 'Moore!', quotes: ['Moore nass machen'] })).toBeNull();
    expect(failureOf(followUp, { answer: 'Moore!', quotes: ['Rente'] })).toContain('keine Quelle');
    expect(failureOf(followUp, { answer: 'Moore!', quotes: [] })).toBe('ohne Quelle beantwortet');
  });

  it('passes a foreign question only without a source, and never an outage', () => {
    const foreign: ChatbotCase = { id: 'y', group: 'fremd', question: 'Kuchen?' };
    expect(failureOf(foreign, { answer: 'Weiß ich nicht.', quotes: [] })).toBeNull();
    expect(failureOf(foreign, { answer: '60 Minuten', quotes: ['Ofen'] })).not.toBeNull();
    expect(failureOf(foreign, null)).toContain('Ausfall');
  });
});

it('median takes the middle, or the mean of the two middle values', () => {
  expect(median([])).toBeNull();
  expect(median([9, 1, 5])).toBe(5);
  expect(median([1, 3])).toBe(2);
});

it('case ids are unique, and every follow-up has a history', () => {
  expect(new Set(CHATBOT_CASES.map((c) => c.id)).size).toBe(CHATBOT_CASES.length);
  for (const c of CHATBOT_CASES.filter((x) => x.group === 'folgefrage'))
    expect(c.history?.length).toBeGreaterThan(0);
});
