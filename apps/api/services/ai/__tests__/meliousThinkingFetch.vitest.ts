import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { captureMeliousImpact } from '../meliousImpact.js';
import { meliousFetch } from '../meliousThinkingFetch.js';

vi.mock('../meliousImpact.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../meliousImpact.js')>()),
  captureMeliousImpact: vi.fn((response: Response) => response),
}));

async function sentBody(body: string): Promise<Record<string, unknown>> {
  await meliousFetch('https://api.melious.ai/v1/chat/completions', { method: 'POST', body });
  const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
  return JSON.parse((init as RequestInit).body as string) as Record<string, unknown>;
}

describe('meliousFetch — thinking off by default', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 200 })) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("sets reasoning_effort='none' on a chat body that names none", async () => {
    const body = await sentBody(
      JSON.stringify({ model: 'gemma-4-31b:balanced', messages: [{ role: 'user', content: 'x' }] })
    );
    expect(body.reasoning_effort).toBe('none');
  });

  // Ein ausdrücklich gesetzter Wert bleibt: sonst würde ein Aufrufer, der
  // denken WILL, still auf `none` zurückgesetzt.
  it('keeps an explicit reasoning_effort', async () => {
    const body = await sentBody(
      JSON.stringify({
        model: 'gemma-4-31b:balanced',
        messages: [{ role: 'user', content: 'x' }],
        reasoning_effort: 'low',
      })
    );
    expect(body.reasoning_effort).toBe('low');
  });

  // #7168: Text neben einem Werkzeugaufruf ließ Gemma die nächste Antwort mit
  // `}<tool_call|>` oder „uma" beginnen.
  it('splits text and tool call of an assistant message for Gemma', async () => {
    const call = { id: 'a', type: 'function', function: { name: 'sharepic', arguments: '{}' } };
    const messages = [
      { role: 'user', content: 'x' },
      { role: 'assistant', content: 'Ich setze das in Szene.', tool_calls: [call] },
      { role: 'tool', tool_call_id: 'a', content: 'ok' },
      { role: 'assistant', content: null, tool_calls: [call] },
      { role: 'assistant', content: 'Fertig.' },
    ];
    const body = await sentBody(JSON.stringify({ model: 'gemma-4-31b:balanced', messages }));
    expect(body.messages).toEqual([
      messages[0],
      { role: 'assistant', content: 'Ich setze das in Szene.' },
      { role: 'assistant', content: null, tool_calls: [call] },
      ...messages.slice(2),
    ]);
  });

  it('leaves the messages of other models as they are', async () => {
    const messages = [
      { role: 'assistant', content: 'Text', tool_calls: [{ id: 'a', type: 'function' }] },
    ];
    const body = await sentBody(JSON.stringify({ model: 'deepseek-v4.1-flash', messages }));
    expect(body.messages).toEqual(messages);
  });

  it('leaves non-chat bodies alone', async () => {
    const body = await sentBody(JSON.stringify({ model: 'bge-multilingual-gemma2', input: 'x' }));
    expect(body).not.toHaveProperty('reasoning_effort');
  });
});

describe('meliousFetch — Flavor auf dem Draht', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 200 })) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  // Bis 28.12.2026 ging ein Body ab ~108k Zeichen als `:speed` raus, und das
  // lehnt Melious seit 22.12.2026 immer ab (#6876).
  it.each(['gemma-4-31b:balanced', 'gemma-4-31b:eco', 'gemma-4-31b'])(
    'lässt %s auch bei einem grossen Zug mit Werkzeugen stehen',
    async (model) => {
      const tools = [{ type: 'function', function: { name: 'web_search', parameters: {} } }];
      const body = await sentBody(
        JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'x'.repeat(400_000) }],
          tools,
          tool_choice: 'auto',
        })
      );
      expect(body.model).toBe(model);
      expect(body.tools).toEqual(tools);
      expect(body.tool_choice).toBe('auto');
      expect(body.reasoning_effort).toBe('none');
    }
  );

  // Die Token-Zeile schreibt das SDK unter demselben Namen; sonst lägen Tokens
  // und Energie in zwei Zeilen.
  it('bucht die Messung eines grossen Zugs unter dem Namen der Anfrage', async () => {
    await sentBody(
      JSON.stringify({
        model: 'gemma-4-31b:balanced',
        messages: [{ role: 'user', content: 'x'.repeat(150_000) }],
      })
    );
    expect(vi.mocked(captureMeliousImpact)).toHaveBeenLastCalledWith(
      expect.any(Response),
      'gemma-4-31b:balanced',
      undefined
    );
  });
});

/**
 * Melious `gemma-4-26b-a4b` (Scaleway/FR) kann keine Werkzeugaufrufe —
 * gemessen 28.10.2026: `tool_choice: 'required'` → HTTP 503 „invalid tool call
 * response", ein benanntes `tool_choice` → Fliesstext ohne Aufruf. Strukturierte
 * Ausgabe über `response_format: json_schema` liefert es dagegen sauber.
 */
describe('meliousFetch — gemma-4-26b-a4b ohne Werkzeugaufrufe', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response('{}', { status: 200 })) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const schema = { type: 'object', properties: { a: { type: 'string' } }, required: ['a'] };
  const forced = (model: string, extra: Record<string, unknown> = {}) =>
    JSON.stringify({
      model,
      messages: [{ role: 'user', content: 'x' }],
      tools: [{ type: 'function', function: { name: 'melden', parameters: schema } }],
      tool_choice: 'required',
      response_format: { type: 'json_object' },
      ...extra,
    });

  it('macht aus dem erzwungenen Werkzeug ein json_schema', async () => {
    const body = await sentBody(forced('gemma-4-26b-a4b'));
    expect(body).not.toHaveProperty('tools');
    expect(body).not.toHaveProperty('tool_choice');
    expect(body.response_format).toEqual({
      type: 'json_schema',
      json_schema: { name: 'melden', schema },
    });
    expect(body.reasoning_effort).toBe('none');
  });

  it('fasst andere Modelle nicht an', async () => {
    const body = await sentBody(forced('gemma-4-31b:balanced'));
    expect(body.tool_choice).toBe('required');
    expect(body.response_format).toEqual({ type: 'json_object' });
  });

  it('fasst einen Zug mit mehreren Werkzeugen nicht an', async () => {
    const two = JSON.parse(forced('gemma-4-26b-a4b')) as { tools: unknown[] };
    two.tools.push({ type: 'function', function: { name: 'b', parameters: schema } });
    const body = await sentBody(JSON.stringify(two));
    expect(body.tool_choice).toBe('required');
  });
});

describe('meliousFetch — gemma-4-26b-a4b Antwort als Werkzeugaufruf', () => {
  let originalFetch: typeof fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('legt den JSON-Text als Aufruf des erzwungenen Werkzeugs zurück', async () => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            model: 'gemma-4-26b-a4b',
            choices: [
              { message: { role: 'assistant', content: '{"a":"x"}' }, finish_reason: 'stop' },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
    ) as typeof fetch;
    const res = await meliousFetch('https://api.melious.ai/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify({
        model: 'gemma-4-26b-a4b',
        messages: [{ role: 'user', content: 'x' }],
        tools: [{ type: 'function', function: { name: 'melden', parameters: { type: 'object' } } }],
        tool_choice: 'required',
      }),
    });
    const json = (await res.json()) as {
      choices: {
        message: { content: unknown; tool_calls: { function: unknown }[] };
        finish_reason: string;
      }[];
    };
    expect(json.choices[0].message.content).toBeNull();
    expect(json.choices[0].message.tool_calls[0].function).toEqual({
      name: 'melden',
      arguments: '{"a":"x"}',
    });
    expect(json.choices[0].finish_reason).toBe('tool_calls');
  });
});

describe('meliousFetch — gemma-4-26b-a4b: was der Umbau NICHT anfasst', () => {
  let originalFetch: typeof fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            model: 'gemma-4-26b-a4b',
            choices: [{ message: { role: 'assistant', content: 'x' }, finish_reason: 'stop' }],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        )
    ) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  const tool = { type: 'function', function: { name: 'melden', parameters: { type: 'object' } } };

  // Die Werkzeugphase des Loops streamt; der Umbau auf json_schema greift nur nicht gestreamt.
  it('lässt einen gestreamten erzwungenen Zug unberührt', async () => {
    const res = await meliousFetch('https://api.melious.ai/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify({
        model: 'gemma-4-26b-a4b',
        messages: [{ role: 'user', content: 'x' }],
        tools: [tool],
        tool_choice: 'required',
        stream: true,
      }),
    });
    const [, init] = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls[0];
    const sent = JSON.parse((init as RequestInit).body as string) as Record<string, unknown>;
    expect(sent.tool_choice).toBe('required');
    expect(sent).not.toHaveProperty('response_format');
    expect(sent.stream).toBe(true);
    expect(res.ok).toBe(true);
  });

  it("lässt tool_choice 'auto' unberührt", async () => {
    const body = await sentBody(
      JSON.stringify({
        model: 'gemma-4-26b-a4b',
        messages: [{ role: 'user', content: 'x' }],
        tools: [tool],
        tool_choice: 'auto',
      })
    );
    expect(body.tool_choice).toBe('auto');
    expect(body).not.toHaveProperty('response_format');
  });
});
