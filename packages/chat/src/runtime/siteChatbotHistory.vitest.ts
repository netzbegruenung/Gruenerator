import { SITE_CHATBOT_LIMITS } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { toChatbotHistory } from './siteChatbotHistory';

const u = (content: unknown) => ({ role: 'user', content });
const a = (content: unknown) => ({ role: 'assistant', content });

describe('toChatbotHistory', () => {
  it('pairs questions with the answers that followed them', () => {
    expect(toChatbotHistory([u('Radwege?'), a('Ja.[1]'), u('Und Kita?'), a('Auch.[2]')])).toEqual([
      { question: 'Radwege?', answer: 'Ja.[1]' },
      { question: 'Und Kita?', answer: 'Auch.[2]' },
    ]);
  });

  it('keeps only the last three pairs', () => {
    const prior = Array.from({ length: 5 }, (_, i) => [u(`F${i}`), a(`A${i}`)]).flat();
    const history = toChatbotHistory(prior);
    expect(history).toHaveLength(SITE_CHATBOT_LIMITS.historyPairsMax);
    expect(history.map((t) => t.question)).toEqual(['F2', 'F3', 'F4']);
  });

  it('cuts each text to the server limit', () => {
    const [turn] = toChatbotHistory([u('x'.repeat(900)), a('y'.repeat(2000))]);
    expect(turn?.question).toHaveLength(SITE_CHATBOT_LIMITS.historyQuestionMaxChars);
    expect(turn?.answer).toHaveLength(SITE_CHATBOT_LIMITS.historyAnswerMaxChars);
  });

  it('skips an unanswered question, empty texts and non-text content', () => {
    expect(toChatbotHistory([u('Allein?')])).toEqual([]);
    expect(toChatbotHistory([u('Leer?'), a('  ')])).toEqual([]);
    expect(toChatbotHistory([u({ type: 'image' }), a('Ja.')])).toEqual([]);
    expect(toChatbotHistory([a('Zuerst'), u('Dann?'), a('Ja.')])).toEqual([
      { question: 'Dann?', answer: 'Ja.' },
    ]);
  });
});
