/**
 * „Temporärer Chat": ein Turn darin läuft wie mit ausgeschaltetem Gedächtnis —
 * kein Block, kein `memory`-Werkzeug, und ein „merk dir" wird nicht ins Leere
 * bestätigt, sondern mit dem temporären Chat als Grund abgelehnt. Auf beiden
 * Pfaden (Einzeldurchlauf und Loop), am Draht geprüft wie in
 * `memoryTurn.vitest.ts`.
 *
 * Die Wahrheit ist die Spalte (`is_temporary`, hier `FakeThread.isTemporary`):
 * der Folgeturn schickt kein `temporary` mehr mit und bleibt trotzdem ohne
 * Gedächtnis.
 */
import { describe, expect, it, vi } from 'vitest';

import { type UserMemoryRow } from '../../../database/schema/index.js';

vi.mock('../../../services/ai/execution/index.js', async () => {
  const { executeProviderStub } = await import('./harness/providerStub.js');
  return { executeProvider: executeProviderStub };
});

vi.mock('../../../database/services/PostgresService.js', async () => {
  const { postgresMock } = await import('./harness/mocks.js');
  return postgresMock();
});
vi.mock('../services/threadPersistenceService.js', async () => {
  return await import('./harness/fakeThreadStore.js');
});
vi.mock('../services/threadAccessService.js', async () => {
  const { threadAccessMock } = await import('./harness/mocks.js');
  return threadAccessMock();
});
vi.mock('../services/compactionService.js', async (orig) => {
  const { compactionMock } = await import('./harness/mocks.js');
  return compactionMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/attachmentPersistenceService.js', async (orig) => {
  const { attachmentPersistenceMock } = await import('./harness/mocks.js');
  return attachmentPersistenceMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/pastChatRecallService.js', async (orig) => {
  const { pastChatRecallMock } = await import('./harness/mocks.js');
  return pastChatRecallMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/postResponseService.js', async (orig) => {
  const { postResponseMock } = await import('./harness/mocks.js');
  return postResponseMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/pipelineStateStore.js', async () => {
  const { pipelineStateStoreMock } = await import('./harness/mocks.js');
  return pipelineStateStoreMock();
});
vi.mock('../services/sharepicEditService.js', async (orig) => {
  const { sharepicEditMock } = await import('./harness/mocks.js');
  return sharepicEditMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/deepAgentTurn.js', () => ({
  runDeepAgentTurn: () => Promise.resolve(null),
}));
vi.mock('../../../services/roles/userRoles.js', async () => {
  const { userRolesMock } = await import('./harness/mocks.js');
  return userRolesMock();
});
vi.mock('../../../services/memory/memoryStore.js', async (orig) => {
  const { memoryStoreMock } = await import('./harness/mocks.js');
  return memoryStoreMock((await orig()) as Record<string, unknown>);
});
vi.mock('../services/agenticLoop/agenticRespondService.js', async (orig) => {
  const { fakeStreamAgenticResponse } = await import('./harness/respondScript.js');
  return {
    ...((await orig()) as Record<string, unknown>),
    streamAgenticResponse: fakeStreamAgenticResponse,
  };
});
vi.mock('../services/responseStreamingService.js', async (orig) => {
  const { fakeResolveModel, fakeStreamForResolution, fakeStreamWithFallback } =
    await import('./harness/respondScript.js');
  return {
    ...((await orig()) as Record<string, unknown>),
    resolveModel: fakeResolveModel,
    streamForResolution: fakeStreamForResolution,
    streamWithFallback: fakeStreamWithFallback,
  };
});

const { useChatApp } = await import('./harness/suite.js');
const { userTurn } = await import('./harness/testApp.js');
const { runTurn } = await import('./harness/trace.js');
const { respond } = await import('./harness/respondScript.js');
const { memoryControl } = await import('./harness/mocks.js');
const { pinChatEnv } = await import('./harness/env.js');
const { threads } = await import('./harness/fakeThreadStore.js');

const GREETING = 'Hallo!';
const REMEMBER = 'Merk dir, dass ich im Kreisverband Köln aktiv bin.';
const HEADER = '## GEDÄCHTNIS';
const NOTE = 'HINWEIS ZUM GEDÄCHTNIS';
const TEMPORARY_REASON = 'dies ist ein temporärer Chat';

const storedMemory: UserMemoryRow = {
  id: '00000000-0000-4000-b000-000000000001',
  user_id: '00000000-0000-4000-a000-000000000042',
  kind: 'anweisung',
  text: 'MEM-ANW-1 Immer kurz antworten.',
  source: 'chat',
  thread_id: null,
  group_id: null,
  created_at: new Date(Date.UTC(2026, 8, 1, 12)),
  updated_at: new Date(Date.UTC(2026, 8, 1, 12)),
};

/** Die Systemnachricht des n-ten Turns, egal über welchen Pfad er lief. */
function systemText(turn = 0): string {
  const agentic = respond.agenticCalls[turn];
  if (agentic) {
    // Der Loop trennt den turnunabhängigen Prompt vom Turn-Teil (Prefix-Cache);
    // das Modell liest beide als System-Nachrichten.
    const { systemMessage, turnContext } = agentic as {
      systemMessage: string;
      turnContext?: string | null;
    };
    return turnContext ? `${systemMessage}\n\n${turnContext}` : systemMessage;
  }
  const call = respond.singlePassCalls[turn];
  if (!call) throw new Error('weder Loop- noch Single-Pass-Aufruf — der Turn antwortete nie');
  const messages = call.messages as Array<{ role: string; content: unknown }>;
  const system = messages.find((m) => m.role === 'system');
  if (!system) throw new Error('keine Systemnachricht in den Modell-Messages');
  return typeof system.content === 'string' ? system.content : JSON.stringify(system.content);
}

describe('Temporärer Chat', () => {
  const suite = useChatApp();

  it('legt den Thread temporär und mit festem Titel an und lädt kein Gedächtnis', async () => {
    memoryControl.rows = [storedMemory];

    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn(GREETING)],
      temporary: true,
    });

    const thread = threads.get(trace.threadId!);
    expect(thread?.isTemporary).toBe(true);
    expect(thread?.title).toBe('Temporärer Chat');
    expect(systemText()).not.toContain(HEADER);
  });

  it('bleibt im Folgeturn ohne Gedächtnis, auch ohne `temporary` im Body', async () => {
    memoryControl.rows = [storedMemory];

    const first = await runTurn(suite.baseUrl(), {
      messages: [userTurn(GREETING)],
      temporary: true,
    });
    await runTurn(suite.baseUrl(), {
      messages: [userTurn(GREETING), userTurn('Hallo nochmal!', 'm2')],
      threadId: first.trace.threadId,
    });

    expect(systemText(1)).not.toContain(HEADER);
  });

  it('lässt einen normalen Chat daneben unberührt', async () => {
    memoryControl.rows = [storedMemory];

    const { trace } = await runTurn(suite.baseUrl(), { messages: [userTurn(GREETING)] });

    expect(threads.get(trace.threadId!)?.isTemporary).toBe(false);
    expect(systemText()).toContain(HEADER);
  });

  it('„merk dir" im Loop: kein Gedächtnis-Werkzeug, Hinweis mit dem temporären Chat als Grund', async () => {
    memoryControl.rows = [storedMemory];

    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn(REMEMBER)],
      temporary: true,
    });

    expect(trace.agentic).toBe(true);
    // memoryEnabled=false nimmt das `memory`-Werkzeug aus dem Katalog
    // (toolCatalog.ts) — nichts kann gespeichert werden.
    expect(respond.agenticCalls[0]!.finalState.memoryEnabled).toBe(false);
    const system = systemText();
    expect(system).not.toContain(HEADER);
    expect(system).toContain(NOTE);
    expect(system).toContain('Bestätige KEINE Speicherung');
    expect(system).toContain(TEMPORARY_REASON);
  });

  it('„merk dir" im Einzeldurchlauf: derselbe Hinweis, keine Bestätigung ins Leere', async () => {
    pinChatEnv({ CHAT_AGENT_LOOP: 'false' });
    memoryControl.rows = [storedMemory];

    const { trace } = await runTurn(suite.baseUrl(), {
      messages: [userTurn(REMEMBER)],
      temporary: true,
    });

    expect(trace.agentic).toBe(false);
    const system = systemText();
    expect(system).not.toContain(HEADER);
    expect(system).toContain(NOTE);
    expect(system).toContain('Bestätige KEINE Speicherung');
    expect(system).toContain(TEMPORARY_REASON);
  });

  it('ein normaler Chat mit Gedächtnis bekommt im Loop keinen Hinweis', async () => {
    const { trace } = await runTurn(suite.baseUrl(), { messages: [userTurn(REMEMBER)] });

    expect(trace.agentic).toBe(true);
    expect(systemText()).not.toContain(NOTE);
  });
});
