import { InMemorySpanExporter } from '@opentelemetry/sdk-trace-node';
import { generateText } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { expect, it, vi } from 'vitest';

import {
  buildAiTelemetry,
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
  await shutdownLangfuseTelemetry();

  const exported = exporter.getFinishedSpans();
  const failed = exported.find((s) => s.name === 'failed-turn');
  expect(failed?.status.message).toBe('Failure for [email]');
  expect(failed?.attributes['langfuse.observation.status_message']).toBe('Failure for [email]');
  const spans = exported.filter((s) => s !== failed);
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
