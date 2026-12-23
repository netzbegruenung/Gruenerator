import { type LanguageModel, type ModelMessage, type ToolSet, jsonSchema, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import sharp from 'sharp';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import { type SSEWriter } from '../sseHelpers.js';

import { runAgenticLoop } from './loopEngine.js';
import { createToolLoopGuards } from './loopGuards.js';
import { createToolImages } from './toolImages.js';
import { type PersistedStep } from './types.js';
import { wrapToolsForLoop } from './wrapTools.js';

const model = (modelId: string) => ({ modelId }) as unknown as LanguageModel;
const SEES = model('mistral-5-flash');
const BLIND = model('Aleph-Alpha/Bienenelfe-1');

const toolMessage = (...ids: string[]): ModelMessage => ({
  role: 'tool',
  content: ids.map((toolCallId) => ({
    type: 'tool-result' as const,
    toolCallId,
    toolName: 'karte',
    output: { type: 'text' as const, value: 'Karte\n[Bild, image/png]' },
  })),
});

const partsOf = (message: ModelMessage | undefined) =>
  message?.content as Array<{ type: string; text?: string; data?: Buffer; mediaType?: string }>;

let png: { data: string; mimeType: string };
beforeAll(async () => {
  const buffer = await sharp({
    create: { width: 3000, height: 1000, channels: 4, background: '#ff0000' },
  })
    .png()
    .toBuffer();
  png = { data: buffer.toString('base64'), mimeType: 'image/png' };
});

describe('createToolImages', () => {
  it('puts the image behind its tool result, scaled down', async () => {
    const images = createToolImages();
    await images.add('c1', 'karte', [png]);
    const out = images.attach(
      [{ role: 'user', content: 'Frage' }, toolMessage('c1'), { role: 'assistant', content: 'x' }],
      SEES
    );
    expect(out.map((m) => m.role)).toEqual(['user', 'tool', 'user', 'assistant']);
    const image = partsOf(out[2]).find((p) => p.type === 'file');
    expect(image?.mediaType).toBe('image/jpeg');
    expect((await sharp(image?.data).metadata()).width).toBe(1536);
  });

  it('does not add it twice when the step messages carry it on', async () => {
    const images = createToolImages();
    await images.add('c1', 'karte', [png]);
    const first = images.attach([toolMessage('c1')], SEES);
    expect(images.attach(first, SEES)).toEqual(first);
  });

  it('tells a model without vision that it cannot see the image', async () => {
    const images = createToolImages();
    await images.add('c1', 'karte', [png]);
    const parts = partsOf(images.attach([toolMessage('c1')], BLIND)[1]);
    expect(parts).toHaveLength(1);
    expect(parts[0]?.text).toContain('nicht sehen kannst');
  });

  it('keeps a broken image away from the provider', async () => {
    const images = createToolImages();
    await images.add('c1', 'karte', [{ data: 'kaputt', mimeType: 'image/png' }]);
    const parts = partsOf(images.attach([toolMessage('c1')], SEES)[1]);
    expect(parts.map((p) => p.type)).toEqual(['text']);
    expect(parts[0]?.text).toContain('nicht sehen kannst');
  });

  it('limits the images of a turn across parallel calls', async () => {
    const images = createToolImages();
    await Promise.all(['c1', 'c2', 'c3'].map((id) => images.add(id, 'karte', [png, png, png])));
    const files = images
      .attach([toolMessage('c1', 'c2', 'c3')], SEES)
      .slice(1)
      .flatMap((m) => partsOf(m).filter((p) => p.type === 'file'));
    expect(files).toHaveLength(6);
  });

  it('leaves messages alone without images', () => {
    const messages = [toolMessage('c1')];
    expect(createToolImages().attach(messages, SEES)).toBe(messages);
  });
});

describe('wrapToolsForLoop with a connector image', () => {
  it('keeps the image out of the model result, the card and the persisted step', async () => {
    const steps: PersistedStep[] = [];
    const send = vi.fn();
    const toolImages = { add: vi.fn(async () => undefined) };
    const wrapped = wrapToolsForLoop(
      {
        karte: { execute: async () => ({ content: 'Karte', modelImages: [png] }) },
      } as unknown as ToolSet,
      {
        sse: { send } as unknown as SSEWriter,
        guards: createToolLoopGuards({ searchToolNames: new Set(), getSourceCount: () => 0 }),
        recordStep: (s) => steps.push(s),
        perCallTimeoutMs: 1000,
        toolImages,
      }
    );
    const result = await (
      wrapped['karte'] as unknown as { execute: (i: unknown, o: unknown) => Promise<unknown> }
    ).execute({}, { toolCallId: 'c1' });

    expect(result).toEqual({ content: 'Karte' });
    expect(steps[0]?.result).toEqual({ content: 'Karte' });
    expect(JSON.stringify(send.mock.calls)).not.toContain('modelImages');
    expect(toolImages.add).toHaveBeenCalledWith('c1', 'karte', [png]);
  });
});

describe('images in a real streamText loop', () => {
  it('sends the image once on every later step', async () => {
    const usage = {
      inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 },
      outputTokens: { total: 1, text: 1, reasoning: 0 },
    };
    const call = (id: string) => [
      { type: 'tool-call' as const, toolCallId: id, toolName: 'karte', input: '{}' },
    ];
    const text = [
      { type: 'text-start' as const, id: 't' },
      { type: 'text-delta' as const, id: 't', delta: 'Auf der Karte steht 8362.' },
      { type: 'text-end' as const, id: 't' },
    ];
    const steps = [call('c1'), call('c2'), text];
    let step = 0;
    const sees = new MockLanguageModelV4({
      modelId: 'mistral-5-flash',
      doStream: async () => {
        const parts = steps[step++] ?? text;
        const reason = parts === text ? ('stop' as const) : ('tool-calls' as const);
        return {
          stream: new ReadableStream({
            start(c) {
              c.enqueue({ type: 'stream-start', warnings: [] });
              for (const part of parts) c.enqueue(part);
              c.enqueue({ type: 'finish', finishReason: { unified: reason, raw: reason }, usage });
              c.close();
            },
          }),
        };
      },
    });
    const toolImages = createToolImages();

    const out = await runAgenticLoop({
      model: sees,
      tools: {
        karte: tool({
          inputSchema: jsonSchema<object>({ type: 'object', properties: {} }),
          execute: async (_input, { toolCallId }) => {
            if (toolCallId === 'c1') await toolImages.add(toolCallId, 'karte', [png]);
            return { content: 'Karte' };
          },
        }),
      },
      toolImages,
      toolSystem: 'SYS',
      buildRepairSystem: (s) => s,
      getSourcesBlock: () => '',
      messages: [{ role: 'user', content: 'Was steht auf der Karte?' }],
      maxSteps: 6,
      temperature: 0.3,
      abortSignal: new AbortController().signal,
      forceFinish: () => false,
      onText: vi.fn(),
      onReasoning: vi.fn(),
    });

    expect(out.text).toBe('Auf der Karte steht 8362.');
    const prompts = sees.doStreamCalls.map(({ prompt }) =>
      prompt.filter((m) => m.role !== 'system')
    );
    expect(prompts.map((p) => p.map((m) => m.role).join(' '))).toEqual([
      'user',
      'user assistant tool user',
      'user assistant tool user assistant tool',
    ]);
    const files = prompts[2]
      ?.flatMap((m) => (typeof m.content === 'string' ? [] : m.content))
      .filter((part) => part.type === 'file');
    expect(files).toHaveLength(1);
  });
});
