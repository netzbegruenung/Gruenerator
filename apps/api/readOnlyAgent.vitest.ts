import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { parseAgentJson } from './readOnlyAgent.js';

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
