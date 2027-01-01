import { type SiteChatbotResponse } from '@gruenerator/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { axe } from 'vitest-axe';

const h = vi.hoisted(() => ({ stream: vi.fn() }));

vi.mock('./chatbotTrialStream', () => ({
  streamChatbotTrial: h.stream,
  ChatbotTrialError: class ChatbotTrialError extends Error {},
}));

import { ChatbotTrial } from './ChatbotTrial';
import { ChatbotUsage, lastSevenDays, usageHints } from './ChatbotUsage';

const NOW = new Date('2026-12-22T10:00:00Z');
const data = (usage: SiteChatbotResponse['usage']): SiteChatbotResponse => ({
  chatbot: null,
  notebooks: [],
  system_notebooks: [],
  usage,
  limits: { perBotPerDay: 300 },
});
const day = (
  d: string,
  questions: number,
  more: Partial<SiteChatbotResponse['usage'][number]> = {}
) => ({
  day: d,
  questions,
  unanswered: 0,
  helpful: 0,
  not_helpful: 0,
  ...more,
});

describe('ChatbotUsage', () => {
  it('fills the seven days up to today, oldest first', () => {
    const days = lastSevenDays([day('2026-12-20', 4)], NOW);
    expect(days.map((d) => d.day)).toEqual([
      '2026-12-16',
      '2026-12-17',
      '2026-12-18',
      '2026-12-19',
      '2026-12-20',
      '2026-12-21',
      '2026-12-22',
    ]);
    expect(days[4]?.questions).toBe(4);
  });

  it('hints at open questions, unhelpful answers, the day limit and silence', () => {
    expect(usageHints(data([day('2026-12-22', 10, { unanswered: 3 })]), NOW, true)).toEqual([
      expect.stringContaining('ohne Antwort aus den Quellen'),
    ]);
    expect(
      usageHints(data([day('2026-12-21', 2, { helpful: 4, not_helpful: 6 })]), NOW, true)
    ).toEqual([expect.stringContaining('nicht hilfreich')]);
    expect(usageHints(data([day('2026-12-22', 300)]), NOW, true)[0]).toContain('Tageslimit');
    expect(usageHints(data([]), NOW, true)).toEqual([expect.stringContaining('Noch keine')]);
    expect(usageHints(data([]), NOW, false)).toEqual([]);
  });

  it('reads every day out and passes axe', async () => {
    const { container } = render(
      <ChatbotUsage data={data([day('2026-12-22', 5, { unanswered: 1 })])} enabled now={NOW} />
    );
    expect(screen.getByRole('list', { name: 'Fragen je Tag' }).children).toHaveLength(7);
    expect(screen.getByText(/5 Fragen, davon 1 ohne Antwort/)).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe('ChatbotTrial', () => {
  beforeEach(() => {
    h.stream.mockReset();
  });

  it('asks the saved Chatbot and shows each source with its notebook', async () => {
    h.stream.mockImplementation(
      async (_id: string, _q: string, _h: unknown, onEvent: (e: unknown) => void) => {
        onEvent({
          type: 'done',
          answer: 'Jeden Dienstag.[1]',
          sources: [
            {
              index: '1',
              document_title: 'Feste Antworten',
              cited_text: 'Dienstag',
              source_url: null,
              notebook: 'Chatbot: Frag Anna',
            },
          ],
        });
      }
    );
    const user = userEvent.setup();
    const { container } = render(<ChatbotTrial chatbotId="bot-1" dirty={false} />);
    await user.type(screen.getByLabelText('Probefrage'), 'Sprechstunde?');
    await user.click(screen.getByRole('button', { name: 'Fragen' }));
    expect(h.stream).toHaveBeenCalledWith(
      'bot-1',
      'Sprechstunde?',
      [],
      expect.any(Function),
      expect.any(AbortSignal)
    );
    expect(await screen.findByText('Jeden Dienstag.[1]')).toBeTruthy();
    expect(screen.getByText(/Chatbot: Frag Anna/)).toBeTruthy();
    expect(screen.getByText(/nur das Zitat/)).toBeTruthy();
    expect(await axe(container)).toHaveNoViolations();
  });

  it('with unsaved changes it asks to save first', () => {
    render(<ChatbotTrial chatbotId="bot-1" dirty />);
    expect(screen.queryByLabelText('Probefrage')).toBeNull();
    expect(screen.getByText(/Speichere zuerst/)).toBeTruthy();
  });
});
