/**
 * Der Tageslauf selbst: Push, Mail und Ledger bekommen nur Anzahlen, ohne
 * Auftrag oder Modell geht das Briefing mit festen Sätzen raus, und ohne
 * Fakten wird gar kein Modell gefragt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const collectBriefingInputs = vi.fn();
vi.mock('./inputs.js', () => ({ collectBriefingInputs }));
const getFriendPrefs = vi.fn();
vi.mock('../friendPrefs.js', () => ({ getFriendPrefs }));
vi.mock('../friendInputs.js', () => ({
  loadThreadTail: vi.fn(async () => ({ tail: [], lastMessageId: 'm1' })),
}));
const unopenedStreak = vi.fn();
vi.mock('../friendLedger.js', () => ({ unopenedStreak }));
const aiObject = vi.fn();
vi.mock('../../ai/generate.js', () => ({ aiObject }));
const getInternalFriendPrompt = vi.fn();
vi.mock('../../skills/internalPrompts.js', () => ({ getInternalFriendPrompt }));

const { composeAssistenz } = await import('./composeAssistenz.js');

const inputs = (over: Record<string, unknown> = {}) => ({
  userId: 'u1',
  firstName: 'Kim',
  locale: 'de-DE',
  tone: 'locker',
  memoryLines: '',
  cards: [{ boardId: 'b', boardTitle: 'Rat', cardId: 'k', title: 'Geheim', dueDate: null }],
  events: null,
  timedEvents: null,
  unreadable: [],
  projectNews: [],
  cardHistory: new Map(),
  unopenedStreak: 0,
  recapOn: true,
  recent: [],
  ...over,
});
const run = () =>
  composeAssistenz({
    userId: 'u1',
    friendId: 'assistenz',
    day: '2027-01-07',
    now: new Date('2027-01-07T06:30:00Z'),
    profile: {
      firstName: 'Kim',
      locale: 'de-DE',
      enabled: true,
      hasConsent: true,
      roles: [],
      mayUseCalendar: false,
    },
    thread: { threadId: 't', slugSuffix: 's', threadTitle: 'Groala' },
  });

beforeEach(() => {
  vi.clearAllMocks();
  getFriendPrefs.mockResolvedValue({ push: true, email: true });
  collectBriefingInputs.mockResolvedValue(inputs());
  getInternalFriendPrompt.mockReturnValue('Auftrag');
  unopenedStreak.mockResolvedValue(0);
});

describe('composeAssistenz', () => {
  it('fragt nach fünf ungeöffneten Briefings, ob es seltener sein soll', async () => {
    unopenedStreak.mockResolvedValue(5);
    aiObject.mockRejectedValue(new Error('down'));
    expect(await run()).toHaveProperty('content', expect.stringContaining('seltener schreiben'));
    expect(unopenedStreak).toHaveBeenCalledWith('u1', 'assistenz', '2027-01-07');
  });

  it('schreibt ohne Auftrag oder Modell mit festen Sätzen und meldet nur Anzahlen', async () => {
    getInternalFriendPrompt.mockReturnValueOnce(null);
    aiObject.mockRejectedValue(new Error('down'));
    for (const outcome of [await run(), await run()]) {
      expect(outcome).toMatchObject({
        outcome: 'posted',
        reason: '1 Aufgabe',
        expectedLast: 'm1',
        traits: { locale: 'de-DE' },
        notice: {
          type: 'daily_briefing',
          title: 'Dein Tag · 7. Jan.',
          body: '1 Aufgabe',
          push: true,
          mail: { title: 'Dein Tag · 7. Jan.', message: '1 Aufgabe', withSharepic: false },
        },
      });
      expect(outcome).toHaveProperty('content', expect.stringContaining('Geheim'));
    }
    expect(aiObject).toHaveBeenCalledTimes(1);
  });

  it('markiert den Chat nur, wenn Termine im Briefing stehen', async () => {
    aiObject.mockRejectedValue(new Error('down'));
    expect(await run()).not.toHaveProperty('privateContent');
    collectBriefingInputs.mockResolvedValue(
      inputs({ events: [{ title: 'Vorstand', day: '2027-01-07', clock: '18:00' }] })
    );
    expect(await run()).toMatchObject({
      privateContent: true,
      content: expect.stringContaining('Vorstand'),
    });
  });

  it('schweigt ohne Fakten, ohne ein Modell zu fragen', async () => {
    collectBriefingInputs.mockResolvedValue(inputs({ cards: [] }));
    expect(await run()).toMatchObject({ outcome: 'silent' });
    expect(aiObject).not.toHaveBeenCalled();
  });

  it('schweigt, wenn es nur einen Rückblick gäbe', async () => {
    const recent = ['c1', 'c2'].map((ref) => ({
      ref,
      kind: 'chat',
      title: 'Antrag Kita',
      detail: null,
      day: '2027-01-06',
    }));
    collectBriefingInputs.mockResolvedValue(inputs({ cards: [], recent }));
    expect(await run()).toMatchObject({ outcome: 'silent' });
    expect(aiObject).not.toHaveBeenCalled();
  });
});
