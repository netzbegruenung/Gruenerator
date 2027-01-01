import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock('@anthropic-ai/claude-agent-sdk', () => ({ query }));

import { askReadOnlyAgent, parseAgentJson } from './readOnlyAgent.js';

const schema = z.object({ value: z.number() });

describe('parseAgentJson', () => {
  it('takes the last of two json blocks', () => {
    const text = 'Draft:\n```json\n{"value": 1}\n```\nFinal:\n```json\n{"value": 2}\n```';
    expect(parseAgentJson(text, schema)).toEqual({ value: 2 });
  });

  it('finds json without a code block', () => {
    expect(parseAgentJson('The answer is {"value": 3}.', schema)).toEqual({ value: 3 });
  });

  it('rejects an answer without json', () => {
    expect(() => parseAgentJson('I could not find anything.', schema)).toThrow('no JSON');
  });

  it('rejects json that does not match the schema', () => {
    expect(() => parseAgentJson('```json\n{"value": "x"}\n```', schema)).toThrow();
  });
});

describe('askReadOnlyAgent', () => {
  const request = { prompt: 'Task', systemPrompt: 'Rules', schema, model: 'test', cwd: '/live' };
  const answers = (...results: string[]): void => {
    for (const result of results) {
      query.mockImplementationOnce(async function* () {
        yield { type: 'result', subtype: 'success', result, session_id: 'session-1' };
      });
    }
  };
  const call = (n: number) =>
    query.mock.calls[n][0] as { prompt: string; options: { resume?: string } };

  beforeEach(() => query.mockReset());

  it('lets the agent correct its answer in the same session', async () => {
    answers('{"value": "x"}', '{"value": 4}');

    await expect(askReadOnlyAgent(request)).resolves.toEqual({ value: 4 });

    expect(call(0).options.resume).toBeUndefined();
    expect(call(1).options.resume).toBe('session-1');
    expect(call(1).prompt).toContain('value');
    expect(call(1).prompt).not.toContain('Task');
  });

  it('gives up after two corrections', async () => {
    answers('no', 'no', 'no');
    await expect(askReadOnlyAgent(request)).rejects.toThrow('no JSON');
    expect(query).toHaveBeenCalledTimes(3);
  });

  it('does not correct a run that ended badly', async () => {
    query.mockImplementationOnce(async function* () {
      yield { type: 'result', subtype: 'error_max_turns', session_id: 'session-1' };
    });
    await expect(askReadOnlyAgent(request)).rejects.toThrow('error_max_turns');
    expect(query).toHaveBeenCalledTimes(1);
  });
});
