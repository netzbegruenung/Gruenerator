/**
 * Nach einer Werkzeug-Freigabe kann die Fortsetzung selbst auf ein
 * Browser-Werkzeug laufen: `tabelle_auswerten` braucht die Freigabe, und der
 * Server antwortet im selben Strom mit `interrupt{client_tool, run_python}`.
 * Ohne Ausführung im Freigabe-Zweig bliebe der Zug dort stehen — kein Code
 * läuft, keine Antwort kommt.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useChatConfigStore } from '../../stores/chatConfigStore';

import { createGrueneratorModelAdapter } from './index';

import type { GrueneratorAdapterConfig } from './types';
import type {
  ChatModelAdapter,
  ChatModelRunOptions,
  ChatModelRunResult,
} from '@assistant-ui/react';

const runPython = vi.fn(async (_args: Record<string, unknown>, _ctx?: { threadId: string }) => ({
  ergebnis: 42,
}));

vi.mock('../clientTools', () => ({
  getClientToolExecutor: (name: string) => (name === 'run_python' ? runPython : null),
  getAvailableClientTools: () => ['run_python'],
}));

const THREAD_ID = 'e4d1c0aa-0000-4000-8000-000000005005';

type SseEvent = { event: string; data: unknown };

function sseBody(events: SseEvent[]): string {
  return events
    .map(({ event, data }) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    .join('');
}

const config: GrueneratorAdapterConfig = {
  agentId: null,
  modelId: 'mistral-medium-2604',
  enabledTools: {} as GrueneratorAdapterConfig['enabledTools'],
  threadId: THREAD_ID,
};

/** Die pausierte Nachricht mit einer erlaubten Freigabe für `tabelle_auswerten`. */
const approvedMessage = {
  role: 'assistant',
  content: [
    {
      type: 'tool-call',
      toolCallId: 'call-tabelle-1',
      toolName: 'tabelle_auswerten',
      args: { auftrag: 'Summe je Kreisverband', modus: 'auswerten' },
      argsText: '{}',
      approval: { id: 'call-tabelle-1', approved: true, optionId: 'allow-once' },
    },
  ],
};

const options = {
  messages: [{ role: 'user', content: [{ type: 'text', text: 'Werte die Tabelle aus' }] }],
  abortSignal: new AbortController().signal,
  unstable_getMessage: () => approvedMessage,
} as unknown as ChatModelRunOptions;

async function drain(adapter: ChatModelAdapter): Promise<void> {
  const stream = adapter.run(options) as AsyncGenerator<ChatModelRunResult, void>;
  for await (const _ of stream) {
    // nur die Seiteneffekte zählen
  }
}

describe('approval resume runs client tools', () => {
  beforeEach(() => {
    runPython.mockClear();
  });

  it('executes run_python and posts its result to /resume after the approval resume', async () => {
    const bodies: unknown[] = [];
    let call = 0;
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)));
      call++;
      const events: SseEvent[] =
        call === 1
          ? [
              {
                event: 'interrupt',
                data: {
                  interruptType: 'client_tool',
                  toolName: 'run_python',
                  args: { code: 'print(1)' },
                  threadId: THREAD_ID,
                },
              },
              { event: 'done', data: { interrupted: true } },
            ]
          : [
              { event: 'text_delta', data: { text: 'Fertig.' } },
              { event: 'done', data: { citations: [] } },
            ];
      return new Response(sseBody(events), { status: 200 });
    });
    useChatConfigStore.setState({ fetch: fetchMock as unknown as typeof fetch });

    await drain(createGrueneratorModelAdapter(() => config, {}));

    // Mit dem Thread: ein leerer Pyodide-Speicher holt sich die Tabelle von dort.
    expect(runPython).toHaveBeenCalledWith(
      { code: 'print(1)' },
      expect.objectContaining({ threadId: THREAD_ID })
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(bodies[0]).toMatchObject({ threadId: THREAD_ID, toolApprovals: [{ approved: true }] });
    expect(bodies[1]).toEqual({
      threadId: THREAD_ID,
      toolName: 'run_python',
      result: { ergebnis: 42 },
      // DE-Modellkosten-Regel: Resume trägt die Modellwahl des Zuges mit.
      modelId: 'mistral-medium-2604',
      mcpElicitation: false,
    });
  });

  it('stops at a follow-up approval after the client tool and keeps it pending', async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const clientToolInterrupt: SseEvent[] = [
      {
        event: 'interrupt',
        data: {
          interruptType: 'client_tool',
          toolName: 'run_python',
          args: { code: 'print(1)' },
          threadId: THREAD_ID,
        },
      },
      { event: 'done', data: { interrupted: true } },
    ];
    // Der Wiederholungsversuch nach einem Fehler braucht wieder eine Freigabe.
    const followUpApproval: SseEvent[] = [
      {
        event: 'interrupt',
        data: {
          interruptType: 'tool_approval',
          approvalTurnId: 'turn-2',
          calls: [
            {
              toolCallId: 'call-tabelle-2',
              toolName: 'tabelle_auswerten',
              args: { auftrag: 'Nochmal', modus: 'auswerten' },
            },
          ],
        },
      },
      { event: 'done', data: { interrupted: true } },
    ];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      const events =
        bodies.length === 1
          ? clientToolInterrupt
          : bodies.length === 2
            ? followUpApproval
            : [{ event: 'done', data: { citations: [] } }];
      return new Response(sseBody(events), { status: 200 });
    });
    useChatConfigStore.setState({ fetch: fetchMock as unknown as typeof fetch });

    const adapter = createGrueneratorModelAdapter(() => config, {});
    await drain(adapter);

    expect(runPython).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Die neue Freigabe ist offen: die nächste Entscheidung trägt ihren Zug.
    const secondDecision = {
      ...options,
      unstable_getMessage: () => ({
        role: 'assistant',
        content: [
          {
            type: 'tool-call',
            toolCallId: 'call-tabelle-2',
            toolName: 'tabelle_auswerten',
            args: {},
            argsText: '{}',
            approval: { id: 'call-tabelle-2', approved: false, optionId: 'reject-once' },
          },
        ],
      }),
    } as unknown as ChatModelRunOptions;
    const stream = adapter.run(secondDecision) as AsyncGenerator<ChatModelRunResult, void>;
    for await (const _ of stream) {
      // nur der POST zählt
    }
    expect(bodies[2]).toMatchObject({ approvalTurnId: 'turn-2' });
    expect(runPython).toHaveBeenCalledTimes(1);
  });
});

/**
 * assistant-ui appends every continuation to the same message, so a turn that
 * pauses more than once shows several cards. Only the newest one is being
 * answered; live 31.12.2026 the first answer was sent again for every later
 * question, and an answer after a decided approval went out as that approval.
 */
describe('a turn that paused more than once answers the newest pause', () => {
  const ask = (id: string, result?: string) => ({
    type: 'tool-call',
    toolCallId: id,
    toolName: 'ask_human',
    args: { question: id },
    argsText: '{}',
    ...(result != null && { result }),
  });
  const approval = (id: string, state: Record<string, unknown>) => ({
    type: 'tool-call',
    toolCallId: id,
    toolName: 'reisekosten_abrechnung',
    args: {},
    argsText: '{}',
    approval: { id, ...state },
  });

  async function resumeBody(content: unknown[]): Promise<Record<string, unknown>> {
    const bodies: Array<Record<string, unknown>> = [];
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return new Response(sseBody([{ event: 'done', data: { citations: [] } }]), { status: 200 });
    });
    useChatConfigStore.setState({ fetch: fetchMock as unknown as typeof fetch });
    const stream = createGrueneratorModelAdapter(() => config, {}).run({
      ...options,
      unstable_getMessage: () => ({ role: 'assistant', content }),
    } as unknown as ChatModelRunOptions) as AsyncGenerator<ChatModelRunResult, void>;
    for await (const _ of stream) {
      // only the request counts
    }
    return bodies[0] ?? {};
  }

  it('sends the answer to the second question, not the first one again', async () => {
    const body = await resumeBody([ask('q1', 'Ab Freitag'), ask('q2', 'Jeden Tag Frühstück')]);
    expect(body.resume).toBe('Jeden Tag Frühstück');
  });

  it('sends an answer given after a decided approval as an answer', async () => {
    const body = await resumeBody([
      approval('a1', { approved: false, reason: 'Falscher Zeitraum' }),
      ask('q1', 'Ab Freitag'),
    ]);
    expect(body.resume).toBe('Ab Freitag');
    expect(body).not.toHaveProperty('toolApprovals');
  });

  it('sends an approval decided after an answered question as an approval', async () => {
    const body = await resumeBody([ask('q1', 'Ab Freitag'), approval('a1', { approved: true })]);
    expect(body.toolApprovals).toEqual([{ toolCallId: 'a1', approved: true }]);
    expect(body).not.toHaveProperty('resume');
  });

  it('waits for the open question instead of resending an older answer', async () => {
    await expect(resumeBody([ask('q1', 'Ab Freitag'), ask('q2')])).rejects.toThrow('Aborted');
  });
});
