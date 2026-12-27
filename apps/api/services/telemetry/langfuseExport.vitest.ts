import { startObservation } from '@langfuse/tracing';
import { context, trace } from '@opentelemetry/api';
import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-node';
import { generateText, isStepCount, tool } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { expect, it, vi } from 'vitest';
import { z } from 'zod';

import {
  buildAiTelemetry,
  hideTraceContent,
  initLangfuseTelemetry,
  shutdownLangfuseTelemetry,
  withLangfuseTrace,
} from './langfuseTelemetry.js';

vi.mock('../../config/env.js', () => ({
  env: {
    NODE_ENV: 'test',
    LANGFUSE_PUBLIC_KEY: 'pk-test',
    LANGFUSE_SECRET_KEY: 'sk-test',
    LANGFUSE_BASE_URL: 'https://langfuse.invalid',
  },
}));

// Exercise the real SDK, including its masking and batching. Replace only transport.
const exporter = new InMemorySpanExporter();
vi.mock('@langfuse/otel', async (importOriginal) => {
  const sdk = await importOriginal<typeof import('@langfuse/otel')>();
  return {
    LangfuseSpanProcessor: class extends sdk.LangfuseSpanProcessor {
      constructor(options: ConstructorParameters<typeof sdk.LangfuseSpanProcessor>[0]) {
        super({ ...options, exporter });
      }
    },
  };
});

it('exports masked chat generations under their turn and skips unrelated AI calls', async () => {
  const model = new MockLanguageModelV4({
    doGenerate: {
      content: [{ type: 'text', text: 'Antwort an test@example.org' }],
      finishReason: { unified: 'stop', raw: 'stop' },
      usage: {
        inputTokens: { total: 3, noCache: 3, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 4, text: 4, reasoning: 0 },
      },
      warnings: [],
    },
  });
  // Keep the flushed spans available for assertions after provider shutdown.
  vi.spyOn(exporter, 'shutdown').mockResolvedValue();
  initLangfuseTelemetry();
  const prompt = 'Frage von test@example.org';
  const traceId = await withLangfuseTrace(
    { name: 'chat-turn', userId: 'user-1', sessionId: 'thread-1' },
    async (trace) => {
      const telemetry = buildAiTelemetry('chat-graph.agentic.gather');
      if (!telemetry) throw new Error('Expected enabled telemetry');
      const result = await generateText({ model, prompt, experimental_telemetry: telemetry });
      trace.update({ input: prompt, output: result.text });
      return trace.traceId;
    }
  );
  await generateText({ model, prompt: 'unrelated' });
  const failure = new Error('Failure for test@example.org');
  await expect(
    withLangfuseTrace({ name: 'failed-turn' }, async () => {
      throw failure;
    })
  ).rejects.toBe(failure);

  // Calendar turn: hidden from the start, and marked by a tool in the middle.
  const usage = {
    inputTokens: { total: 3, noCache: 3, cacheRead: 0, cacheWrite: 0 },
    outputTokens: { total: 4, text: 4, reasoning: 0 },
  };
  const toolModel = () => {
    let step = 0;
    return new MockLanguageModelV4({
      doGenerate: async () =>
        step++ === 0
          ? {
              content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'lesen', input: '{}' }],
              finishReason: { unified: 'tool-calls', raw: 'tool-calls' },
              usage,
              warnings: [],
            }
          : {
              content: [{ type: 'text', text: 'Zahnarzt um 14 Uhr' }],
              finishReason: { unified: 'stop', raw: 'stop' },
              usage,
              warnings: [],
            },
    });
  };
  const ask = async (onRead: () => void, prompt = 'Zahnarzt 14 Uhr') => {
    const telemetry = buildAiTelemetry('chat-graph.agentic.gather');
    if (!telemetry) throw new Error('Expected enabled telemetry');
    const result = await generateText({
      model: toolModel(),
      prompt,
      tools: {
        lesen: tool({
          inputSchema: z.object({}),
          execute: async () => {
            onRead();
            return 'Zahnarzt';
          },
        }),
      },
      stopWhen: isStepCount(2),
      experimental_telemetry: telemetry,
    });
    return result.text;
  };
  const hiddenFromStart = await withLangfuseTrace(
    { name: 'hidden-turn', hideContent: true },
    async (trace) => {
      trace.update({ input: 'Zahnarzt', output: await ask(() => {}) });
      return trace.traceId;
    }
  );
  const markedMidTurn = await withLangfuseTrace({ name: 'marked-turn' }, async (trace) => {
    hideTraceContent();
    trace.update({ input: 'Zahnarzt', output: await ask(() => {}) });
    return trace.traceId;
  });
  const markedByTool = await withLangfuseTrace({ name: 'tool-marked-turn' }, async (trace) => {
    // Steps before the tool ran keep their content, so this prompt holds none.
    trace.update({ output: await ask(hideTraceContent, 'Was steht an?') });
    return trace.traceId;
  });
  await expect(
    withLangfuseTrace({ name: 'hidden-failed-turn', hideContent: true }, async () => {
      throw new Error('Zahnarzt');
    })
  ).rejects.toThrow('Zahnarzt');
  // A child that ends after its root is still hidden.
  const late = await withLangfuseTrace({ name: 'late-turn', hideContent: true }, async () =>
    startObservation('late-child', { input: 'Zahnarzt' })
  );
  late.update({ output: 'Zahnarzt' }).end();
  // Under a foreign parent span (Sentry in prod) both turns share one trace id.
  const foreignTraceId = 'f'.repeat(32);
  const parent = trace.wrapSpanContext({
    traceId: foreignTraceId,
    spanId: '1'.repeat(16),
    traceFlags: 1,
  });
  await context.with(trace.setSpan(context.active(), parent), async () => {
    await withLangfuseTrace({ name: 'foreign-private' }, async (turn) => {
      turn.update({ output: await ask(hideTraceContent, 'Was steht an?') });
    });
    await withLangfuseTrace({ name: 'foreign-open' }, async (turn) => {
      turn.update({ input: 'Radwege', output: await ask(() => {}, 'Radwege') });
    });
  });
  await shutdownLangfuseTelemetry();

  const all = exporter.getFinishedSpans();
  const foreign = all.filter((s) => s.spanContext().traceId === foreignTraceId);
  const openRoot = foreign.find((s) => s.name === 'foreign-open');
  const privateRoot = foreign.find((s) => s.name === 'foreign-private');
  expect(privateRoot?.attributes['langfuse.observation.output']).toBeUndefined();
  expect(openRoot?.attributes['langfuse.observation.input']).toBe('Radwege');
  expect(JSON.stringify(openRoot?.attributes)).toContain('Zahnarzt um 14 Uhr');
  const exported = all.filter((s) => !foreign.includes(s));
  const failed = exported.find((s) => s.name === 'failed-turn');
  expect(failed?.status.message).toBe('Failure for [email]');
  expect(failed?.attributes['langfuse.observation.status_message']).toBe('Failure for [email]');
  const hiddenIds = [hiddenFromStart, markedMidTurn, markedByTool];
  const hidden = exported.filter(
    (s) =>
      hiddenIds.includes(s.spanContext().traceId) ||
      ['hidden-failed-turn', 'late-turn', 'late-child'].includes(s.name)
  );
  expect(hidden.length).toBeGreaterThan(6);
  expect(hidden.map((s) => s.name)).toContain('late-child');
  expect(JSON.stringify(hidden.map((s) => [s.attributes, s.events, s.status]))).not.toContain(
    'Zahnarzt'
  );
  expect(hidden.some((s) => s.attributes['gen_ai.usage.input_tokens'] === 3)).toBe(true);
  expect(hidden.some((s) => s.attributes['gen_ai.response.model'] === 'mock-model-id')).toBe(true);
  const spans = exported.filter((s) => s !== failed && !hidden.includes(s));
  const root = spans.find((s) => s.name === 'chat-turn');
  expect(root?.attributes).toMatchObject({ 'session.id': 'thread-1', 'user.id': 'user-1' });
  expect(spans.every((s) => s.spanContext().traceId === traceId)).toBe(true);
  const attrs = spans.map((s) => s.attributes);
  expect(JSON.stringify(attrs)).toContain('[email]');
  expect(JSON.stringify(attrs)).not.toContain('test@example.org');
  expect(JSON.stringify(attrs)).not.toContain('unrelated');
  expect(attrs).toContainEqual(
    expect.objectContaining({
      'gen_ai.operation.name': 'chat',
      'gen_ai.response.model': 'mock-model-id',
      'gen_ai.usage.input_tokens': 3,
      'gen_ai.usage.output_tokens': 4,
      'gen_ai.input.messages': expect.stringContaining('Frage von [email]'),
      'gen_ai.output.messages': expect.stringContaining('Antwort an [email]'),
    })
  );
});
