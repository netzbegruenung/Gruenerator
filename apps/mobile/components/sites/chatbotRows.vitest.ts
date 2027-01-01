import { SITE_CHATBOT_PROBLEM_MESSAGES, type ChatbotSummary } from '@gruenerator/contracts';
import { describe, expect, it } from 'vitest';

import { chatbotRowValue } from './chatbotRows';

const bot = (over: Partial<ChatbotSummary> = {}): ChatbotSummary => ({
  id: 'b1',
  slug: 'frag-anna-abc123',
  url: null,
  name: 'Frag Anna',
  enabled: true,
  problem: null,
  site: null,
  questions_today: 0,
  ...over,
});

describe('chatbotRowValue', () => {
  it('names where it sits and today’s questions', () => {
    expect(chatbotRowValue(bot({ questions_today: 1 }))).toBe('Eigenständig · 1 Frage heute');
    expect(
      chatbotRowValue(
        bot({ site: { id: 's', handle: 'anna', title: 'Anna Beispiel' }, questions_today: 4 })
      )
    ).toBe('Auf Anna Beispiel · 4 Fragen heute');
  });

  it('a Chatbot that is on but cannot answer says why', () => {
    expect(chatbotRowValue(bot({ problem: 'no_notebook' }))).toBe(
      SITE_CHATBOT_PROBLEM_MESSAGES.no_notebook
    );
  });

  it('a switched-off Chatbot says so, whatever would hold it back', () => {
    expect(chatbotRowValue(bot({ enabled: false, problem: 'no_notebook' }))).toBe(
      'Eigenständig · ausgeschaltet'
    );
  });
});
