/**
 * `friend_einstellungen`: ein Friend ändert seine eigenen Einstellungen aus dem
 * Chat — erst als Bestätigungskarte mit alt und neu, gespeichert nach dem Klick.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  type ChatGraphState,
  type PendingAction,
} from '../../../agents/langgraph/ChatGraph/types.js';
import { FRIEND_PREF_DEFAULTS } from '../../../services/friends/friendPrefs.js';

const prefs = vi.hoisted(() => ({ get: vi.fn(), update: vi.fn() }));
vi.mock('../../../services/friends/friendPrefs.js', async (orig) => ({
  ...(await orig<object>()),
  getFriendPrefs: prefs.get,
  updateFriendPrefs: prefs.update,
}));
const access = vi.hoisted(() => ({ canUseFriend: vi.fn() }));
vi.mock('../../../services/friends/friendAccess.js', () => access);
const sources = vi.hoisted(() => ({ hasReadableCalendar: vi.fn(), ownsConnector: vi.fn() }));
vi.mock('../../../services/friends/friendSources.js', () => sources);
const ledger = vi.hoisted(() => ({ hasRun: vi.fn() }));
vi.mock('../../../services/friends/friendLedger.js', async (orig) => ({
  ...(await orig<object>()),
  hasRun: ledger.hasRun,
}));
vi.mock('../../../services/friends/friendThread.js', async (orig) => ({
  ...(await orig<object>()),
  ensureFriendThread: vi.fn(),
}));
vi.mock('../../../services/friends/friendProject.js', () => ({ setFriendProject: vi.fn() }));
const store = vi.hoisted(() => ({ store: vi.fn(), delete: vi.fn() }));
vi.mock('../services/pendingActionStore.js', () => ({ pendingActionStore: store }));
vi.mock('../services/threadPersistenceService.js', () => ({}));

const { makeFriendSettingsTool } = await import('./friendSettingsTool.js');
const { buildChatToolCatalog } = await import('./toolCatalog.js');
const { createSourceRegistry } = await import('../services/agenticLoop/sourceRegistry.js');
const { createNullSSE } = await import('../services/sseHelpers.js');
const { executeAction } = await import('../confirmController.js');

type Card = { type: string; metadata: Array<{ key: string; value: string }>; confirmLabel: string };

function setup(friendId: 'social' | 'assistenz' = 'assistenz') {
  const sse = createNullSSE();
  const cards: Card[] = [];
  sse.send = ((event: string, data: unknown) => {
    if (event === 'confirm_action') cards.push(data as Card);
  }) as typeof sse.send;
  const state = {
    agentConfig: { userId: 'u1' },
    friendContext: { friendId },
  } as unknown as ChatGraphState;
  const tool = makeFriendSettingsTool({ state, sse, threadId: 't1' });
  const run = (input: Record<string, unknown>) =>
    (tool.execute as (i: unknown, o: unknown) => Promise<Record<string, unknown>>)(input, {
      toolCallId: 'c',
      messages: [],
    });
  return { tool, run, cards, sse };
}

const pending = () => store.store.mock.calls[0]?.[0] as PendingAction;

beforeEach(() => {
  vi.clearAllMocks();
  access.canUseFriend.mockResolvedValue(true);
  sources.hasReadableCalendar.mockResolvedValue(true);
  ledger.hasRun.mockResolvedValue(false);
  prefs.get.mockImplementation(async (_user: string, friendId: 'social' | 'assistenz') => ({
    ...FRIEND_PREF_DEFAULTS[friendId],
  }));
});
afterEach(() => vi.useRealTimers());

describe('friend_einstellungen', () => {
  it('hängt nur im Chat eines Friends', () => {
    const mounted = (friendContext: unknown) => {
      const state = {
        userLocale: 'de-DE',
        intent: 'agentic',
        messages: [],
        lastUserTextNoMentions: 'Schalte das Tagesbriefing ein',
        agentConfig: { userId: 'u1' },
        friendContext,
      } as unknown as ChatGraphState;
      const { tools } = buildChatToolCatalog({
        agentConfig: { identifier: 'gruenerator-universal' } as never,
        sourceRegistry: createSourceRegistry(),
        loop: { sse: createNullSSE(), state, req: {} as never, threadId: 't1' },
      });
      return 'friend_einstellungen' in tools;
    };
    expect(mounted(null)).toBe(false);
    expect(mounted({ friendId: 'assistenz' })).toBe(true);
  });

  it('beschreibt nur die Felder des Friends', () => {
    const fields = (friendId: 'social' | 'assistenz') => {
      const schema = setup(friendId).tool.inputSchema as unknown as {
        shape: { aenderung: { unwrap: () => { shape: object } } };
      };
      return Object.keys(schema.shape.aenderung.unwrap().shape);
    };
    expect(fields('assistenz')).toContain('weekdays');
    expect(fields('assistenz')).not.toContain('sharepic');
    expect(fields('social')).toContain('sharepic');
    expect(fields('social')).not.toContain('weekdays');
    for (const hidden of ['cloudFolders', 'connectorId', 'projectId']) {
      expect(fields('social')).not.toContain(hidden);
      expect(fields('assistenz')).not.toContain(hidden);
    }
  });

  it('ändert nichts vor der Bestätigung', async () => {
    const { run, cards } = setup();
    const result = await run({ aktion: 'aendern', aenderung: { runHour: 9 } });

    expect(result).toMatchObject({ ok: true, needsConfirmation: true });
    expect(prefs.update).not.toHaveBeenCalled();
    expect(cards.map((c) => c.type)).toEqual(['change_friend_settings']);
    expect(pending()).toMatchObject({
      type: 'change_friend_settings',
      userId: 'u1',
      threadId: 't1',
      payload: { friendId: 'assistenz', patch: { runHour: 9 } },
    });
  });

  it('zeigt alt und neu, und nur was sich ändert', async () => {
    const { run, cards } = setup();
    await run({
      aktion: 'aendern',
      aenderung: { runHour: 9, weekdays: [1], tone: 'sachlich', push: true, proactive: true },
    });

    expect(cards[0]?.metadata).toEqual([
      { key: 'Tagesbriefing', value: 'aus → an' },
      { key: 'Uhrzeit', value: 'ab 7 Uhr → ab 9 Uhr' },
      { key: 'Wochentage', value: 'Mo–Fr → Mo' },
      { key: 'Ton', value: 'Locker → Sachlich' },
    ]);
    expect(pending().payload).toEqual({
      friendId: 'assistenz',
      patch: { proactive: true, runHour: 9, weekdays: [1], tone: 'sachlich' },
    });
  });

  it('meldet, wenn sich nichts ändern würde', async () => {
    const { run, cards } = setup();
    // 7 Uhr ist Groalas Standard; `null` und 7 wirken gleich.
    const result = await run({ aktion: 'aendern', aenderung: { runHour: 7 } });

    expect(result).toMatchObject({ ok: true, geaendert: false });
    expect(cards).toEqual([]);
    expect(store.store).not.toHaveBeenCalled();
  });

  it('nimmt keine Uhrzeit außerhalb der Grenzen des Friends', async () => {
    const { run, cards } = setup('social');
    const result = await run({ aktion: 'aendern', aenderung: { runHour: 6 } });

    expect(String(result.error)).toContain('8');
    expect(cards).toEqual([]);
  });

  it('verlinkt Ordner, Konnektoren und einen nicht verbundenen Kalender', async () => {
    sources.hasReadableCalendar.mockResolvedValue(false);
    const { run, cards } = setup();

    const folders = await run({ aktion: 'aendern', aenderung: { cloudFolders: [] } });
    expect(String(folders.note)).toContain('/settings/friends');
    const connector = await run({ aktion: 'aendern', aenderung: { connectorId: null } });
    expect(String(connector.note)).toContain('/settings/konnektoren');
    const calendar = await run({ aktion: 'aendern', aenderung: { readCalendar: true } });
    expect(String(calendar.note)).toContain('/settings/konnektoren');
    expect(cards).toEqual([]);

    // Der Rest derselben Bitte bekommt seine Karte, der Hinweis bleibt dabei.
    const mixed = await run({ aktion: 'aendern', aenderung: { readCalendar: true, runHour: 9 } });
    expect(String(mixed.note)).toContain('/settings/konnektoren');
    expect(pending().payload).toMatchObject({ patch: { runHour: 9 } });
  });

  it('sagt, wenn es eine Einstellung bei diesem Friend nicht gibt', async () => {
    const { run, cards } = setup('social');
    const result = await run({ aktion: 'aendern', aenderung: { weekdays: [1] } });

    expect(String(result.note)).toContain('gibt es bei Soli nicht');
    expect(cards).toEqual([]);
  });

  it('schaltet die Hinweise ab und speichert das', async () => {
    const { run } = setup();
    await run({ aktion: 'aendern', aenderung: { hints: false } });

    expect(pending().payload).toEqual({ friendId: 'assistenz', patch: { hints: false } });
    await executeAction(pending(), 'u1');
    expect(prefs.update).toHaveBeenCalledWith('u1', 'assistenz', { hints: false });
  });

  it('nimmt die abgeschafften Schlagzeilen-Schalter nicht mehr an', async () => {
    const { run, cards } = setup();
    const result = await run({
      aktion: 'aendern',
      aenderung: { lagebild: false, partyNews: false },
    });

    expect(String(result.note)).toContain('„lagebild“ gibt es bei Groala nicht');
    expect(String(result.note)).toContain('„partyNews“ gibt es bei Groala nicht');
    expect(cards).toEqual([]);
  });

  it('liest die eigenen Einstellungen', async () => {
    const { run } = setup();
    const result = await run({ aktion: 'lesen' });

    expect(result.einstellungen).toMatchObject({
      Tagesbriefing: 'aus',
      Uhrzeit: 'ab 7 Uhr',
      Wochentage: 'Mo–Fr',
    });
    expect(JSON.stringify(result)).toContain('/settings/friends');
  });

  it('gilt für den Friend des Chats, nicht für einen genannten', async () => {
    const { run } = setup('social');
    await run({
      aktion: 'aendern',
      friendId: 'assistenz',
      aenderung: { friendId: 'assistenz', sharepic: true },
    });

    expect(prefs.get).toHaveBeenCalledWith('u1', 'social');
    expect(pending().payload).toEqual({ friendId: 'social', patch: { sharepic: true } });
  });

  it('sagt einem Client ohne die Karte, dass es anderswo geht', async () => {
    const { run, sse } = setup();
    sse.setConfirmActionTypes(['modify_board']);

    await expect(run({ aktion: 'aendern', aenderung: { runHour: 9 } })).rejects.toThrow(
      /App-Version/
    );
    expect(store.store).not.toHaveBeenCalled();
  });
});

describe('change_friend_settings nach dem Klick', () => {
  const action = (patch: object, friendId = 'assistenz') =>
    ({
      actionId: 'a1',
      threadId: 't1',
      userId: 'u1',
      title: 'Einstellungen ändern',
      preview: '',
      createdAt: 0,
      type: 'change_friend_settings',
      payload: { friendId, patch },
    }) as PendingAction;

  /** Ein Zeitpunkt in Berlin (Winterzeit, UTC+1). */
  const at = (day: string, hour: number) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(`${day}T${String(hour - 1).padStart(2, '0')}:00:00Z`));
  };

  it('speichert über saveFriendSettings', async () => {
    at('2026-12-21', 9);
    const result = await executeAction(action({ tone: 'knapp' }));

    expect(access.canUseFriend).toHaveBeenCalledWith({ id: 'u1' }, 'assistenz');
    expect(prefs.update).toHaveBeenCalledWith('u1', 'assistenz', { tone: 'knapp' });
    expect(result).toEqual({
      message: 'Gespeichert: Ton Knapp.',
      url: '/settings/friends?friend=assistenz',
    });
  });

  it('speichert nichts, wenn der Zugang inzwischen fehlt', async () => {
    access.canUseFriend.mockResolvedValue(false);
    await expect(executeAction(action({ tone: 'knapp' }))).rejects.toThrow('Nicht gefunden.');
    expect(prefs.update).not.toHaveBeenCalled();
  });

  it.each([
    // Montag, 21.12.2026
    ['2026-12-21', 9, false, 'Die erste Nachricht kommt gleich beim nächsten Öffnen.'],
    ['2026-12-21', 3, false, 'Die erste Nachricht kommt ab heute um 7 Uhr.'],
    ['2026-12-21', 9, true, 'Die erste Nachricht kommt ab morgen um 7 Uhr.'],
    // Freitag nach dem Lauf: erst wieder Montag
    ['2026-12-25', 9, true, 'Die erste Nachricht kommt ab Montag um 7 Uhr.'],
  ])('sagt beim Einschalten, wann es losgeht (%s %i Uhr)', async (day, hour, ran, sentence) => {
    at(day, hour);
    ledger.hasRun.mockResolvedValue(ran);
    prefs.get.mockResolvedValue({ ...FRIEND_PREF_DEFAULTS.assistenz, proactive: true });

    const { message } = await executeAction(action({ proactive: true }));

    expect(message).toContain('Gespeichert: Tagesbriefing an.');
    expect(message).toContain(sentence);
    expect(ledger.hasRun).toHaveBeenCalledWith('u1', 'assistenz', day);
  });

  it('verspricht bei Soli nur etwas, wenn es einen Anlass gibt', async () => {
    at('2026-12-21', 22);
    prefs.get.mockResolvedValue({ ...FRIEND_PREF_DEFAULTS.social, proactive: true, runHour: 10 });

    const { message } = await executeAction(action({ proactive: true }, 'social'));

    expect(message).toContain('sobald es einen Anlass gibt, frühestens morgen ab 10 Uhr');
  });
});
