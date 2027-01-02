import { beforeEach, describe, it, expect, vi } from 'vitest';

import { useArtifactLiveStore } from '../../stores/artifactLiveStore';

import { parseSSEStream } from './parseSSEStream';

import type { GrueneratorAdapterCallbacks, StreamOutcome, ToolCallPart } from './types';

const notifyWarning = vi.fn<(...args: unknown[]) => void>();
vi.mock('../../lib/notify', () => ({
  notifyWarning: (...args: unknown[]) => {
    notifyWarning(...args);
  },
  notifyError: vi.fn(),
}));

/**
 * Stufe 2 (Interleaving): text_delta and tool_step_* cards must render in true
 * event order (text→card→text), live and — via textOffset — after reload. These
 * tests drive real SSE Response objects through the parser (same pattern as
 * sseEventGate.vitest.ts) and assert the ordered content the parser yields.
 */

function sseResponse(events: Array<{ event: string; data: unknown }>): Response {
  const body = events
    .map(({ event, data }) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
    .join('');
  return new Response(body);
}

const callbacks: GrueneratorAdapterCallbacks = {};

type ContentPart =
  | { type: 'text'; text: string }
  | { type: 'reasoning'; text: string }
  | ({ type: 'tool-call' } & ToolCallPart)
  | { type: 'source' };

async function lastContent(
  events: Array<{ event: string; data: unknown }>
): Promise<ContentPart[]> {
  const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
  let last: { content: ContentPart[] } | undefined;
  for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
    last = result as unknown as { content: ContentPart[] };
  }
  return last?.content ?? [];
}

const isText = (p: ContentPart): p is { type: 'text'; text: string } => p.type === 'text';
const isCard = (p: ContentPart): p is { type: 'tool-call' } & ToolCallPart =>
  p.type === 'tool-call';

describe('parseSSEStream interleaving', () => {
  it('renders text→tool→text as two text segments with the card between, in order', async () => {
    const content = await lastContent([
      { event: 'text_delta', data: { text: 'Hallo ' } },
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
      {
        event: 'tool_step_result',
        data: { stepId: 's1', toolName: 'gruenerator_search', ok: true },
      },
      { event: 'text_delta', data: { text: 'Welt' } },
    ]);

    const shapes = content.map((p) => p.type);
    expect(shapes).toEqual(['text', 'tool-call', 'text']);
    expect((content[0] as { text: string }).text).toBe('Hallo ');
    expect((content[2] as { text: string }).text).toBe('Welt');
  });

  it('updates the card in orderedContent on tool_step_result (replace case)', async () => {
    const content = await lastContent([
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
      {
        event: 'tool_step_result',
        data: {
          stepId: 's1',
          toolName: 'gruenerator_search',
          ok: true,
          result: { results: [{ title: 'A' }, { title: 'B' }] },
        },
      },
    ]);

    const card = content.find(isCard);
    expect(card).toBeDefined();
    // tool_step_result REPLACES the card object; the update must land in
    // orderedContent, not stay on the pre-result card.
    expect((card!.result as { ok?: boolean }).ok).toBe(true);
    expect((card!.result as { results?: unknown[] }).results).toHaveLength(2);
  });

  it('shares parentId for back-to-back cards; a card after text starts a new run', async () => {
    const content = await lastContent([
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
      { event: 'tool_step_start', data: { stepId: 's2', toolName: 'web_search' } },
      { event: 'text_delta', data: { text: 'Zwischentext' } },
      { event: 'tool_step_start', data: { stepId: 's3', toolName: 'gruenerator_search' } },
    ]);

    const cards = content.filter(isCard);
    expect(cards.map((c) => c.toolCallId)).toEqual(['s1', 's2', 's3']);
    // s1 & s2 are one contiguous run → share s1's parentId.
    expect(cards[0].parentId).toBe('s1');
    expect(cards[1].parentId).toBe('s1');
    // s3 follows a text segment → new run, own toolCallId.
    expect(cards[2].parentId).toBe('s3');
  });

  it('completion replaces all text segments with one at the end, keeping cards', async () => {
    const content = await lastContent([
      { event: 'text_delta', data: { text: 'roh a' } },
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
      { event: 'text_delta', data: { text: 'roh b' } },
      { event: 'completion', data: { text: 'Finaler Text' } },
    ]);

    expect(content.map((p) => p.type)).toEqual(['tool-call', 'text']);
    const text = content.filter(isText);
    expect(text).toHaveLength(1);
    expect(text[0].text).toBe('Finaler Text');
  });

  it('normalizes [cite:N] → [N] per text segment', async () => {
    const content = await lastContent([
      { event: 'text_delta', data: { text: 'Siehe [cite:1] ' } },
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
      { event: 'text_delta', data: { text: 'und [cite:2].' } },
    ]);

    const texts = content.filter(isText).map((t) => t.text);
    expect(texts).toEqual(['Siehe [1] ', 'und [2].']);
  });

  it('accumulates gather_narration into progress.pendingNarration (S1 regression)', async () => {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata: { custom: Record<string, unknown> } } | undefined;
    for await (const result of parseSSEStream(
      sseResponse([
        { event: 'intent', data: { intent: 'search', message: 'Suche läuft…' } },
        { event: 'gather_narration', data: { text: 'Ich durchsuche die Beschlüsse…' } },
        { event: 'gather_narration', data: { text: 'Jetzt prüfe ich das Wahlprogramm.' } },
      ]),
      callbacks,
      outcome
    )) {
      last = result as unknown as { metadata: { custom: Record<string, unknown> } };
    }
    const progress = last!.metadata.custom.progress as {
      message: string;
      pendingNarration?: string[];
    };
    // Both sentences accumulate (nothing lost); message keeps the latest so
    // Mobile's simple status field still shows something.
    expect(progress.pendingNarration).toEqual([
      'Ich durchsuche die Beschlüsse…',
      'Jetzt prüfe ich das Wahlprogramm.',
    ]);
    expect(progress.message).toBe('Jetzt prüfe ich das Wahlprogramm.');
  });

  it('stamps server-provided narration onto the tool card and clears the pending line', async () => {
    const content = await lastContent([
      { event: 'gather_narration', data: { text: 'Ich suche gleich.' } },
      {
        event: 'tool_step_start',
        data: {
          stepId: 's1',
          toolName: 'gruenerator_search',
          narration: 'Ich suche jetzt danach.',
        },
      },
    ]);
    const card = content.find(isCard);
    // Server value wins (survives reload); the client buffer is discarded.
    expect(card?.narration).toBe('Ich suche jetzt danach.');
  });

  it('falls back to draining buffered narration onto the card (old server, no field)', async () => {
    const content = await lastContent([
      { event: 'gather_narration', data: { text: 'Zuerst schaue ich' } },
      { event: 'gather_narration', data: { text: 'ins Parteiprogramm.' } },
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
    ]);
    const card = content.find(isCard);
    expect(card?.narration).toBe('Zuerst schaue ich ins Parteiprogramm.');
  });

  it('drops trailing narration once synthesis text starts', async () => {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata: { custom: Record<string, unknown> } } | undefined;
    for await (const result of parseSSEStream(
      sseResponse([
        { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
        { event: 'gather_narration', data: { text: 'Fast fertig…' } },
        { event: 'text_delta', data: { text: 'Die Antwort lautet' } },
      ]),
      callbacks,
      outcome
    )) {
      last = result as unknown as { metadata: { custom: Record<string, unknown> } };
    }
    const progress = last!.metadata.custom.progress as { pendingNarration?: string[] };
    expect(progress.pendingNarration).toEqual([]);
  });
});

/**
 * The loop's image channel. `search_complete` — the event the single-pass path
 * uses — never arrives on a loop turn, so without this case the images the
 * backend now sends would land nowhere and the section would stay empty.
 */
describe('parseSSEStream search_images', () => {
  const image = {
    title: 'Windrad',
    url: 'https://example.test/wind.jpg',
    domain: 'example.test',
    proxyUrl: '/api/search-image?url=x&exp=1&sig=y',
  };

  async function lastMetadata(events: Array<{ event: string; data: unknown }>) {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: Record<string, unknown> } } | undefined;
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as typeof last;
    }
    return last?.metadata?.custom ?? {};
  }

  it('puts the images on custom.searchImages', async () => {
    const custom = await lastMetadata([
      { event: 'search_images', data: { images: [image] } },
      { event: 'text_delta', data: { text: 'Hier sind die Bilder.' } },
    ]);
    expect(custom.searchImages).toEqual([image]);
  });

  it('replaces on a second batch — the payload is the full list, not a delta', async () => {
    const second = { ...image, url: 'https://example.test/b.jpg' };
    const custom = await lastMetadata([
      { event: 'search_images', data: { images: [image] } },
      { event: 'search_images', data: { images: [image, second] } },
    ]);
    expect(custom.searchImages).toHaveLength(2);
  });

  /**
   * It arrives mid-loop while the model is still working — moving the progress
   * stage here would retire the running search's status line early.
   */
  it('leaves the progress stage alone', async () => {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: { progress?: { stage?: string } } } } | undefined;
    for await (const result of parseSSEStream(
      sseResponse([
        { event: 'search_start', data: { message: 'Suche…' } },
        { event: 'search_images', data: { images: [image] } },
      ]),
      callbacks,
      outcome
    )) {
      last = result as typeof last;
    }
    expect(last?.metadata?.custom?.progress?.stage).toBe('searching');
  });

  it('ignores an empty batch', async () => {
    const custom = await lastMetadata([{ event: 'search_images', data: { images: [] } }]);
    expect(custom.searchImages).toBeUndefined();
  });
});

describe('parseSSEStream reasoning across steps', () => {
  const reasoningOf = (content: ContentPart[]): string =>
    content.find((p): p is { type: 'reasoning'; text: string } => p.type === 'reasoning')?.text ??
    '';

  it('separates each step’s thinking with a blank line', async () => {
    const content = await lastContent([
      { event: 'reasoning_delta', data: { text: 'Erst den Text lesen.' } },
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'self_review' } },
      { event: 'tool_step_result', data: { stepId: 's1', toolName: 'self_review', ok: true } },
      { event: 'reasoning_delta', data: { text: 'Jetzt die Sätze kürzen.' } },
    ]);
    expect(reasoningOf(content)).toBe('Erst den Text lesen.\n\nJetzt die Sätze kürzen.');
  });

  it('keeps one step’s deltas glued together', async () => {
    const content = await lastContent([
      { event: 'reasoning_delta', data: { text: 'Der Satz ' } },
      { event: 'reasoning_delta', data: { text: 'ist zu lang.' } },
    ]);
    expect(reasoningOf(content)).toBe('Der Satz ist zu lang.');
  });

  it('opens a new block for the synth phase', async () => {
    const content = await lastContent([
      { event: 'reasoning_delta', data: { text: 'Planung.' } },
      { event: 'response_start', data: { message: 'Formuliere Antwort' } },
      { event: 'reasoning_delta', data: { text: 'Formulierung.' } },
    ]);
    expect(reasoningOf(content)).toBe('Planung.\n\nFormulierung.');
  });

  it('inserts no leading break when nothing has been thought yet', async () => {
    const content = await lastContent([
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'self_review' } },
      { event: 'reasoning_delta', data: { text: 'Erster Gedanke.' } },
    ]);
    expect(reasoningOf(content)).toBe('Erster Gedanke.');
  });
});

describe('parseSSEStream progress steps', () => {
  it('completes the retrieval step when its result lands', async () => {
    // The tracker labels itself from the STEP list, so a tool that only moved
    // `currentProgress` left "Suche läuft" shimmering over the whole answer.
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: Record<string, unknown> } } | undefined;
    const events = [
      { event: 'text_delta', data: { text: 'Ich prüfe das.' } },
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
      {
        event: 'tool_step_result',
        data: { stepId: 's1', toolName: 'gruenerator_search', ok: true },
      },
    ];
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as typeof last;
    }
    const progress = last?.metadata?.custom?.progress as {
      stage: string;
      steps: Array<{ stage: string; status: string }>;
    };
    expect(progress.stage).toBe('generating');
    expect(progress.steps.find((s) => s.stage === 'searching')?.status).toBe('completed');
    expect(progress.steps.find((s) => s.stage === 'generating')?.status).toBe('in-progress');
  });

  it('holds the step open while a parallel sibling is still running', async () => {
    // One model step may call two tools at once. The first result back must not
    // declare the retrieval finished while the second is still in flight.
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: Record<string, unknown> } } | undefined;
    const events = [
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
      { event: 'tool_step_start', data: { stepId: 's2', toolName: 'web_search' } },
      {
        event: 'tool_step_result',
        data: { stepId: 's1', toolName: 'gruenerator_search', ok: true },
      },
    ];
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as typeof last;
    }
    const progress = last?.metadata?.custom?.progress as {
      stage: string;
      steps: Array<{ stage: string; status: string }>;
    };
    expect(progress.stage).toBe('searching');
    expect(progress.steps.find((s) => s.stage === 'searching')?.status).toBe('in-progress');
    expect(progress.steps.some((s) => s.stage === 'generating')).toBe(false);
  });

  it('puts a pipeline after-step into the step list under its own title', async () => {
    // Die Nachschritte des Einfache-Sprache-Agenten laufen NACH dem Text und
    // minutenlang. Ihr Titel stand bis 14.08.2026 nur in `progress.message`,
    // den der Tracker nicht liest — auf dem Bildschirm blieb das Label von
    // Schritt 1 stehen. Beide Schritte teilen sich eine Stufe und
    // unterscheiden sich NUR im Titel; deshalb prüft der Test den zweiten.
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: Record<string, unknown> } } | undefined;
    const step = (id: string, title: string, status: string) => ({
      event: 'progress_step',
      data: { stepId: id, toolName: 'gruenerator-einfache-sprache', title, status },
    });
    const events = [
      { event: 'text_delta', data: { text: 'Die Fassung.' } },
      step('es-rueck', 'Rückübersetzung wird erstellt', 'in_progress'),
      step('es-rueck', 'Rückübersetzung wird erstellt', 'in_progress'), // Heartbeat
      step('es-rueck', 'Rückübersetzung wird erstellt', 'completed'),
      step('es-pruefung', 'Prüfung läuft', 'in_progress'),
    ];
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as typeof last;
    }
    const progress = last?.metadata?.custom?.progress as {
      steps: Array<{ stage: string; label: string; status: string }>;
    };
    const active = progress.steps.filter((s) => s.status === 'in-progress');
    expect(active.map((s) => s.label)).toEqual(['Prüfung läuft']);
  });

  it('überschreibt das Label eines echten Suchschritts nicht', async () => {
    // Nachschritt und Such-Werkzeug teilen sich die Stufe `searching`. Ohne
    // eigene Identität übernähme der Titel des Nachschritts rückwirkend das
    // Label der Suche, und deren Herkunft wäre aus der fertigen Liste nicht
    // mehr ablesbar.
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: Record<string, unknown> } } | undefined;
    const events = [
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'gruenerator_search' } },
      {
        event: 'tool_step_result',
        data: { stepId: 's1', toolName: 'gruenerator_search', ok: true, result: { count: 3 } },
      },
      { event: 'text_delta', data: { text: 'Die Fassung.' } },
      {
        event: 'progress_step',
        data: {
          stepId: 'es-pruefung',
          toolName: 'pipe',
          title: 'Prüfung läuft',
          status: 'in_progress',
        },
      },
    ];
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as typeof last;
    }
    const progress = last?.metadata?.custom?.progress as {
      steps: Array<{ stage: string; label: string; status: string }>;
    };
    // Zwei Einträge auf derselben Stufe: die Suche behält ihr eigenes Label
    // (hier „3 Ergebnisse" aus dem Werkzeug-Ergebnis), der Nachschritt bekommt
    // einen eigenen. Vor dem Schlüssel war es EIN Eintrag, und der trug am Ende
    // den Titel des Nachschritts.
    const suchend = progress.steps.filter((s) => s.stage === 'searching');
    expect(suchend).toHaveLength(2);
    expect(suchend[0]?.label).not.toBe('Prüfung läuft');
    expect(suchend[0]?.status).toBe('completed');
    expect(suchend[1]?.label).toBe('Prüfung läuft');
    expect(progress.steps.filter((s) => s.status === 'in-progress').map((s) => s.label)).toEqual([
      'Prüfung läuft',
    ]);
  });
});

describe('parseSSEStream tool approval', () => {
  it('baut aus dem Interrupt eine entscheidbare Karte MIT Dienst-Angabe', async () => {
    const outcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [] };
    let last: { content: ContentPart[] } | undefined;
    const events = [
      {
        event: 'interrupt',
        data: {
          interruptType: 'tool_approval',
          approvalTurnId: 'turn-1',
          calls: [
            {
              toolCallId: 'c1',
              toolName: 'ma1b2c3d__send_message',
              args: { channel: '#allgemein', text: 'Hallo' },
              title: 'Slack · send_message',
              serverName: 'Slack',
            },
          ],
        },
      },
    ];
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as unknown as typeof last;
    }
    const card = (last?.content ?? []).filter(isCard)[0];
    expect(card?.approval?.id).toBe('c1');
    expect(card?.approval?.options?.length).toBeGreaterThan(0);
    // Der Grund für die Rückfrage: die Karte muss den Dienst nennen können.
    // Ohne diese beiden Felder zeigt sie nur `ma1b2c3d__send_message`.
    expect(card?.title).toBe('Slack · send_message');
    expect(card?.serverName).toBe('Slack');
    // Die vollen Übergabewerte, nicht nur `query` — wer freigibt, muss sehen,
    // was übergeben wird.
    expect(card?.args).toEqual({ channel: '#allgemein', text: 'Hallo' });
    expect(outcome.toolApprovalPending?.approvalTurnId).toBe('turn-1');
  });
});

/**
 * The notebook stream (`/notebook/stream`, reachable from /chat with a notebook
 * selected) ends on `completion`, never on `done` — so the trace id it carries
 * there is the only one this parser ever sees on that path. Without it the
 * thumbs feedback buttons stay hidden on notebook answers in the chat surface.
 */
describe('parseSSEStream notebook completion metadata', () => {
  const traceId = 'a'.repeat(32);

  async function lastMetadata(events: Array<{ event: string; data: unknown }>) {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: Record<string, unknown> } } | undefined;
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as typeof last;
    }
    return last?.metadata?.custom ?? {};
  }

  it('carries the completion trace id onto custom.streamMetadata', async () => {
    const custom = await lastMetadata([
      { event: 'text_delta', data: { text: 'Antwort' } },
      { event: 'completion', data: { text: 'Antwort', metadata: { traceId } } },
    ]);
    expect((custom.streamMetadata as { traceId?: string } | undefined)?.traceId).toBe(traceId);
  });

  it('leaves streamMetadata off a completion without a trace id', async () => {
    const custom = await lastMetadata([{ event: 'completion', data: { text: 'Antwort' } }]);
    expect(custom.streamMetadata).toBeUndefined();
  });
});

/**
 * `/chat?mode=notebook` and any reopened notebook thread route through this
 * parser (endpoints.notebookStream), not NotebookModelAdapter — so the
 * evidence_weak carve-out from that adapter's `warning` handling must hold
 * here too, or this path still toasts what Task 4 made quiet elsewhere.
 */
describe('parseSSEStream warning — evidence_weak', () => {
  const EVIDENCE_MESSAGE =
    'Zu dieser Frage habe ich im Notebook wenig Passendes gefunden — bitte die angegebenen Quellen prüfen.';

  async function lastCustom(events: Array<{ event: string; data: unknown }>) {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: Record<string, unknown> } } | undefined;
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as typeof last;
    }
    return last?.metadata?.custom ?? {};
  }

  it('carries evidence_weak on custom.evidenceWeak instead of toasting it', async () => {
    notifyWarning.mockClear();
    const custom = await lastCustom([
      { event: 'warning', data: { code: 'evidence_weak', message: EVIDENCE_MESSAGE } },
      { event: 'text_delta', data: { text: 'Dazu steht hier wenig.' } },
    ]);

    expect(custom.evidenceWeak).toBe(EVIDENCE_MESSAGE);
    expect(notifyWarning).not.toHaveBeenCalled();
  });

  it('still toasts every other warning code', async () => {
    notifyWarning.mockClear();
    const custom = await lastCustom([
      {
        event: 'warning',
        data: { code: 'search_degraded', message: 'Einige Quellen waren nicht erreichbar.' },
      },
      { event: 'text_delta', data: { text: 'Antwort.' } },
    ]);

    expect(notifyWarning).toHaveBeenCalledWith('Einige Quellen waren nicht erreichbar.');
    expect(custom.evidenceWeak).toBeUndefined();
  });
});

describe('parseSSEStream notebook answer mode (retired)', () => {
  it('ignores an answer_mode event without setting custom.answerMode', async () => {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: Record<string, unknown> } } | undefined;
    const events = [
      {
        event: 'answer_mode',
        data: { requested: 'auto', resolved: 'praezision', reason: 'guard' },
      },
      { event: 'completion', data: { answer: 'A', text: 'A' } },
    ];
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      last = result as typeof last;
    }
    const custom = last?.metadata?.custom ?? {};
    expect(custom).not.toHaveProperty('answerMode');
    expect(custom).not.toHaveProperty('answerModeReason');
  });
});

describe('parseSSEStream — tool-call ids stay unique (GlitchTip #660)', () => {
  async function contentWith(
    events: Array<{ event: string; data: unknown }>,
    carryOver: Parameters<typeof parseSSEStream>[4]
  ): Promise<ContentPart[]> {
    const outcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [] };
    let last: { content: ContentPart[] } | undefined;
    for await (const result of parseSSEStream(
      sseResponse(events),
      callbacks,
      outcome,
      undefined,
      carryOver
    )) {
      last = result as unknown as { content: ContentPart[] };
    }
    return last?.content ?? [];
  }

  it('never rebuilds a card the paused message already shows', async () => {
    const content = await contentWith(
      [
        { event: 'tool_step_start', data: { stepId: 'known', toolName: 'web_search' } },
        { event: 'tool_step_result', data: { stepId: 'known', toolName: 'web_search', ok: true } },
        {
          event: 'thinking_step',
          data: { stepId: 'known', toolName: 'ask_human', title: 'x', status: 'in_progress' },
        },
        {
          event: 'interrupt',
          data: {
            interruptType: 'tool_approval',
            calls: [
              { toolCallId: 'known', toolName: 'mcp_x', args: {} },
              { toolCallId: 'fresh', toolName: 'mcp_x', args: {} },
            ],
          },
        },
      ],
      { knownToolCallIds: new Set(['known']) }
    );
    expect(content.filter(isCard).map((c) => c.toolCallId)).toEqual(['fresh']);
  });

  it('shows the result of an approved call next to its approval (#6561)', async () => {
    const content = await contentWith(
      [
        {
          event: 'tool_step_start',
          data: { stepId: 'granted', toolName: 'site_neu_aufbauen', args: { site: 's' } },
        },
        {
          event: 'tool_step_result',
          data: {
            stepId: 'granted',
            toolName: 'site_neu_aufbauen',
            ok: true,
            result: { changed: ['b1'] },
          },
        },
      ],
      { knownToolCallIds: new Set(['granted']), approvedCallIds: new Set(['granted']) }
    );
    const cards = content.filter(isCard);
    expect(cards.map((c) => c.toolCallId)).toEqual(['granted__run']);
    expect(cards[0]?.toolName).toBe('site_neu_aufbauen');
    expect(cards[0]?.result).toMatchObject({ changed: ['b1'] });
  });

  it('gives fabricated cards distinct ids within the same millisecond', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_000);
    const content = await contentWith(
      [
        { event: 'intent', data: { intent: 'search', message: 'Suche', searchQuery: 'a' } },
        { event: 'sources_preview', data: { results: [] } },
        { event: 'sources_preview', data: { results: [] } },
      ],
      undefined
    );
    vi.restoreAllMocks();
    const ids = content.filter(isCard).map((c) => c.toolCallId);
    expect(ids.length).toBeGreaterThan(1);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('drops a repeated id instead of handing it to the runtime', async () => {
    const card: ToolCallPart = {
      type: 'tool-call',
      toolCallId: 'dup',
      toolName: 'run_python',
      args: {},
      argsText: '{}',
    };
    const content = await contentWith([{ event: 'text_delta', data: { text: 'x' } }], {
      toolCalls: [card, { ...card }],
    });
    expect(content.filter(isCard).map((c) => c.toolCallId)).toEqual(['dup']);
  });
});

describe('parseSSEStream — mcp_tool_grant', () => {
  const grant = {
    serverId: 's1',
    serverName: 'Demo',
    added: ['themes-get_theme'],
    changed: [],
    threadId: 't1',
  };

  it('renders the grant as one finished card, even if the event repeats', async () => {
    const content = await lastContent([
      { event: 'mcp_tool_grant', data: grant },
      { event: 'mcp_tool_grant', data: grant },
      { event: 'text_delta', data: { text: 'Antwort' } },
    ]);

    const cards = content.filter(isCard);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      toolCallId: 'mcp_tool_grant:s1',
      toolName: 'mcp_tool_grant',
      args: grant,
      result: { kind: 'tool_grant' },
    });
  });
});

describe('parseSSEStream browser_session handling', () => {
  const STEP = {
    n: 1,
    url: 'https://gruene.de',
    title: 'Start',
    action: 'navigate',
    target: null,
    xPct: null,
    yPct: null,
    thought: null,
    imageUrl: '/i/1',
  };
  const START = {
    event: 'browser_session_start',
    data: { id: 'bs-1', url: 'https://gruene.de', title: 'gruene.de' },
  };

  async function run(
    events: Array<{ event: string; data: unknown }>,
    onYield?: () => void
  ): Promise<{ custom: Record<string, unknown> | undefined; outcome: StreamOutcome }> {
    const outcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [] };
    let custom: Record<string, unknown> | undefined;
    for await (const r of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      custom = (r as unknown as { metadata?: { custom?: Record<string, unknown> } }).metadata
        ?.custom;
      onYield?.();
    }
    return { custom, outcome };
  }

  beforeEach(() => {
    useArtifactLiveStore.setState({ activeArtifact: null, panelDockable: false });
  });

  it('opens the panel on start only where it can dock', async () => {
    await run([START]);
    expect(useArtifactLiveStore.getState().activeArtifact).toBeNull();

    useArtifactLiveStore.setState({ panelDockable: true });
    await run([START], () => {
      expect(useArtifactLiveStore.getState().activeArtifact?.type).toBe('browser_session');
    });
  });

  it('puts the session on the message even when the panel stays closed', async () => {
    const { custom } = await run([
      START,
      { event: 'browser_session_update', data: { id: 'bs-1', step: STEP } },
      { event: 'browser_session_update', data: { id: 'bs-1', step: { ...STEP, action: 'click' } } },
      {
        event: 'browser_session_update',
        data: { id: 'bs-1', screenshot: { name: 's', url: '/s' }, status: 'done', summary: 'Ok' },
      },
    ]);
    expect(custom?.browserSession).toMatchObject({
      id: 'bs-1',
      startUrl: 'https://gruene.de',
      status: 'done',
      summary: 'Ok',
      screenshots: [{ name: 's', url: '/s' }],
    });
    expect((custom?.browserSession as { steps: unknown[] }).steps).toHaveLength(1);
  });

  it('settles a running session as failed when the stream breaks off', async () => {
    useArtifactLiveStore.setState({ panelDockable: true });
    await run([START]);
    const a = useArtifactLiveStore.getState().activeArtifact;
    expect(a?.type === 'browser_session' && a.status).toBe('failed');
  });

  it('marks the message session failed on a thrown abort, docked or not', async () => {
    for (const panelDockable of [true, false]) {
      useArtifactLiveStore.setState({ activeArtifact: null, panelDockable });
      const enc = new TextEncoder();
      let sent = false;
      const body = new ReadableStream<Uint8Array>({
        pull(controller) {
          if (sent) {
            controller.error(new DOMException('aborted', 'AbortError'));
            return;
          }
          sent = true;
          controller.enqueue(
            enc.encode(`event: browser_session_start\ndata: ${JSON.stringify(START.data)}\n\n`)
          );
        },
      });
      const outcome: StreamOutcome = { interrupted: false, indexedDocumentIds: [] };
      let last: Record<string, unknown> | undefined;
      await expect(
        (async () => {
          for await (const r of parseSSEStream(new Response(body), callbacks, outcome)) {
            last = (r as unknown as { metadata?: { custom?: Record<string, unknown> } }).metadata
              ?.custom;
          }
        })()
      ).rejects.toBeDefined();
      expect((last?.browserSession as { status: string }).status).toBe('failed');
    }
  });
});

describe('parseSSEStream confirm cards', () => {
  const card = (actionId: string) => ({
    actionId,
    type: 'modify_board',
    title: 'Board bearbeiten',
    description: '',
    icon: 'kanban',
    metadata: [],
    confirmLabel: 'Hinzufügen',
    cancelLabel: 'Abbrechen',
    threadId: 't1',
  });

  it('keeps every card of the answer instead of only the last (live 10.12.2026: 1 of 13)', async () => {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    let last: { metadata?: { custom?: { confirmActions?: Array<{ actionId: string }> } } } = {};
    for await (const result of parseSSEStream(
      sseResponse([
        { event: 'confirm_action', data: card('a1') },
        { event: 'confirm_action', data: card('a2') },
        // A resent card (same id) must not appear twice.
        { event: 'confirm_action', data: card('a2') },
        { event: 'confirm_action', data: card('a3') },
      ]),
      callbacks,
      outcome
    )) {
      last = result as typeof last;
    }
    expect(last.metadata?.custom?.confirmActions?.map((c) => c.actionId)).toEqual([
      'a1',
      'a2',
      'a3',
    ]);
  });
});

/**
 * #6568: the server replaces a degenerate unified answer via `completion` and
 * then keeps working (persist, title, follow-ups) before `done`. The swap must
 * reach the UI at once — a Stop in that gap otherwise leaves the spam on screen.
 */
describe('parseSSEStream completion replace is yielded immediately', () => {
  it('yields the replaced text before any later event arrives', async () => {
    const encoder = new TextEncoder();
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(c) {
        controller = c;
      },
    });
    const send = (event: string, data: unknown) =>
      controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));

    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    const iterator = parseSSEStream(new Response(body), callbacks, outcome)[Symbol.asyncIterator]();

    send('text_delta', { text: 'own lols own lols own lols ' });
    const first = (await iterator.next()).value as { content: ContentPart[] };
    expect(first.content.filter(isText)[0].text).toContain('own lols');

    send('completion', { text: 'Hier ist dein Sharepic.' });
    // `done` deliberately NOT sent: the next result must already be the repair.
    const raced = await Promise.race([
      iterator.next(),
      new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 500)),
    ]);
    expect(raced).not.toBe('timeout');
    const result = (raced as IteratorResult<{ content: ContentPart[] }>).value;
    expect(result.content.filter(isText).map((t: { text: string }) => t.text)).toEqual([
      'Hier ist dein Sharepic.',
    ]);
    controller.close();
  });
});

describe('parseSSEStream — sharepicPending', () => {
  type Step = { stage: string; pending: boolean };
  async function progressSteps(
    events: Array<{ event: string; data: unknown }>
  ): Promise<Array<Step>> {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    const seen: Step[] = [];
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      const progress = result.metadata?.custom?.progress as {
        stage: string;
        sharepicPending?: boolean;
      };
      seen.push({ stage: progress.stage, pending: progress.sharepicPending === true });
    }
    return seen;
  }

  const variants = [{ id: 'v1', canvasType: 'freeform', initialProps: {} }];
  const intent = {
    event: 'intent',
    data: { intent: 'sharepic', message: 'Gestalte...', agentic: true },
  };
  // The order of a recorded loop turn (23.12.2026): intent at 0.9 s, the
  // sentence at 10 s, the call at 10.8 s, the picture at 18.6 s.
  const untilDrawn = [
    intent,
    { event: 'tool_step_start', data: { stepId: 's0', toolName: 'web_search' } },
    { event: 'tool_step_result', data: { stepId: 's0', toolName: 'web_search', ok: true } },
    { event: 'response_start', data: { message: 'Erstelle Antwort...' } },
    { event: 'text_delta', data: { text: 'Ich setze „Radwege“ in Szene.' } },
    { event: 'tool_step_start', data: { stepId: 's1', toolName: 'sharepic' } },
    { event: 'image_start', data: { message: 'Entwerfe dein Sharepic…' } },
  ];
  const drawn = {
    event: 'sharepic_complete',
    data: { message: 'Sharepic entworfen', variants },
  };

  it('stays on from the intent until the picture, whatever happens in between', async () => {
    const steps = await progressSteps([...untilDrawn, drawn]);
    const pending = steps.filter((s) => s.pending);
    const first = steps.findIndex((s) => !s.pending);
    // One unbroken stretch, then off for good.
    expect(first).toBe(pending.length);
    // Only the real search names another stage; the sentence and the call do not.
    expect(pending.map((s) => s.stage).filter((s) => s !== 'generating_image')).toEqual([
      'searching',
    ]);
    expect(steps[first]).toEqual({ stage: 'generating', pending: false });
  });

  it('ends when the draft fails, and the answer text does not bring it back', async () => {
    const steps = await progressSteps([
      intent,
      {
        event: 'sharepic_complete',
        data: { message: 'Fehlgeschlagen', variants: [], error: 'draft failed' },
      },
      { event: 'response_start', data: { message: '' } },
      { event: 'text_delta', data: { text: 'Das hat nicht geklappt.' } },
    ]);
    expect(steps[0]?.pending).toBe(true);
    expect(steps.slice(1).some((s) => s.pending)).toBe(false);
  });

  it('starts with the call when the turn was not routed as a sharepic', async () => {
    const steps = await progressSteps([
      { event: 'intent', data: { intent: 'agentic', message: '', agentic: true } },
      { event: 'tool_step_start', data: { stepId: 's1', toolName: 'sharepic' } },
      drawn,
    ]);
    expect(steps.slice(0, 3).map((s) => s.pending)).toEqual([false, true, false]);
  });
});

describe('parseSSEStream MCP elicitation', () => {
  it('shows the question of a connected server and then how it ended', async () => {
    const question = {
      elicitationId: '7b1f5a53-6f0e-4b5e-9f5e-0f6f3f1f2a11',
      serverName: 'Demo',
      message: 'Weiter?',
      timeoutSeconds: 180,
      mode: 'url',
      url: 'https://demo.example/',
    };
    const states: unknown[] = [];
    const events = [
      { event: 'mcp_elicitation', data: question },
      {
        event: 'mcp_elicitation_resolved',
        data: { elicitationId: question.elicitationId, outcome: 'timeout' },
      },
      { event: 'text_delta', data: { text: 'Fertig' } },
    ];
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    for await (const result of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      states.push(result.metadata?.custom?.elicitations);
    }
    expect(states.find(Boolean)).toEqual([question]);
    expect(states.at(-1)).toEqual([{ ...question, outcome: 'timeout' }]);
  });
});

describe('parseSSEStream recipes_applied', () => {
  const insta = { mention: 'instagram', title: 'Instagram' };
  const presse = { mention: 'pressemitteilung', title: 'Pressemitteilung' };
  async function recipesPerYield(events: Array<{ event: string; data: unknown }>) {
    const outcome = { interrupted: false, indexedDocumentIds: [] as string[] };
    const seen: unknown[] = [];
    for await (const r of parseSSEStream(sseResponse(events), callbacks, outcome)) {
      seen.push((r.metadata?.custom as { recipesUsed?: unknown } | undefined)?.recipesUsed);
    }
    return seen;
  }

  it('is there before the first text, and a later list replaces it', async () => {
    const applied = (...recipes: unknown[]) => ({ event: 'recipes_applied', data: { recipes } });
    const seen = await recipesPerYield([
      applied(insta),
      { event: 'text_delta', data: { text: 'Hallo' } },
      applied(presse),
      { event: 'text_delta', data: { text: ' Welt' } },
    ]);
    expect(seen[0]).toEqual([insta]);
    expect(seen.at(-1)).toEqual([presse]);
  });

  it('drops a malformed list instead of showing it', async () => {
    const seen = await recipesPerYield([
      { event: 'recipes_applied', data: { recipes: [{ title: 7 }] } },
      { event: 'text_delta', data: { text: 'Hallo' } },
    ]);
    expect(seen.at(-1)).toBeUndefined();
  });
});
