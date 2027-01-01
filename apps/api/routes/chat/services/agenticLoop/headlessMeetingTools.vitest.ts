/**
 * Wiederkehrende Aufgaben laufen über `runHeadlessAgenticTurn`; Kalender und
 * Meetings bleiben dort aus, auch wenn der vorbereitete Zustand sie freigäbe.
 */
import { describe, expect, it, vi } from 'vitest';

import { buildChatToolCatalog } from '../../agents/toolCatalog.js';

import { runHeadlessAgenticTurn, type HeadlessTurnDeps } from './runHeadlessAgenticTurn.js';
import { createSourceRegistry } from './sourceRegistry.js';

import type { ChatGraphState } from '../../../../agents/langgraph/ChatGraph/types.js';

const MEETING_TOOLS = [
  'kalender_lesen',
  'meetings_lesen',
  'meeting_aufgaben_uebernehmen',
  'meeting_teilen',
  'termin_anlegen',
  'termin_bearbeiten',
  'termin_loeschen',
];
const agentConfig = { identifier: 'gruenerator-universal', userId: 'u1' };

const mounted = (state: ChatGraphState) =>
  Object.keys(
    buildChatToolCatalog({
      agentConfig: agentConfig as never,
      sourceRegistry: createSourceRegistry(),
      loop: { sse: { send: () => undefined } as never, state, req: {} as never, threadId: null },
    }).tools
  ).filter((name) => MEETING_TOOLS.includes(name));

const prepared = {
  intent: 'agentic',
  userLocale: 'de-DE',
  messages: [],
  agentConfig,
  calendarEntitled: true,
  meetingsEntitled: true,
};

describe('recurring tasks', () => {
  it('get none of the calendar and meeting tools', async () => {
    let ran: ChatGraphState | null = null;
    await runHeadlessAgenticTurn(
      {
        instruction: 'Was steht diese Woche an?',
        userId: 'u1',
        userLocale: 'de-DE',
        longForm: true,
        slotLabel: 'recurring-task-t1',
      },
      {
        prepareAgentState: vi.fn(async () => ({ finalState: prepared })),
        buildSystemMessage: vi.fn(async () => 'SYSTEM'),
        streamAgenticResponse: vi.fn(async (p: { finalState: ChatGraphState }) => {
          ran = p.finalState;
          return { fullText: '', steps: [], citations: [], sources: [], modelName: 'm' };
        }),
      } as unknown as HeadlessTurnDeps
    );

    // Gegenprobe: mit Freigabe montiert der Katalog alle vier.
    expect(mounted(prepared as unknown as ChatGraphState)).toHaveLength(MEETING_TOOLS.length);
    expect(mounted(ran!)).toEqual([]);
  });
});
