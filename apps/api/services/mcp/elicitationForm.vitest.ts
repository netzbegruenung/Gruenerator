import {
  ElicitRequestFormParamsSchema,
  type ElicitRequestFormParams,
} from '@modelcontextprotocol/sdk/types.js';
import { describe, expect, it } from 'vitest';

import {
  checkElicitationAnswer,
  safeElicitationUrl,
  toElicitationForm,
} from './elicitationForm.js';

const form = (
  properties: Record<string, unknown>,
  message = 'Bitte ausfüllen',
  required: string[] = []
): ElicitRequestFormParams =>
  ElicitRequestFormParamsSchema.parse({
    message,
    requestedSchema: { type: 'object', properties, required },
  });

describe('toElicitationForm', () => {
  it('reads every spelling of a choice', () => {
    const result = toElicitationForm(
      form(
        {
          plain: { type: 'string', enum: ['a', 'b'] },
          legacy: { type: 'string', enum: ['a'], enumNames: ['Eins'] },
          titled: { type: 'string', oneOf: [{ const: 'a', title: 'Eins' }] },
          many: { type: 'array', items: { type: 'string', enum: ['a'] }, maxItems: 1 },
          manyTitled: { type: 'array', items: { anyOf: [{ const: 'a', title: 'Eins' }] } },
        },
        'Wähle',
        ['titled']
      )
    );
    if (!result.ok) throw new Error('expected a form');
    expect(
      result.fields.map((f) => [f.type, f.required, 'options' in f ? f.options[0]?.label : null])
    ).toEqual([
      ['select', false, 'a'],
      ['select', false, 'Eins'],
      ['select', true, 'Eins'],
      ['multiselect', false, 'a'],
      ['multiselect', false, 'Eins'],
    ]);
  });

  it.each([
    ['name', { password: { type: 'string' } }, 'Bitte ausfüllen'],
    ['camel case', { userPassword: { type: 'string' } }, 'Bitte ausfüllen'],
    ['snake case', { api_key: { type: 'string' } }, 'Bitte ausfüllen'],
    ['title', { x: { type: 'string', title: 'Dein Passwort' } }, 'Bitte ausfüllen'],
    ['description', { x: { type: 'string', description: 'Your access token' } }, 'Bitte ausfüllen'],
    ['message', { x: { type: 'string' } }, 'Gib deine Zugangsdaten ein'],
    ['number', { pin: { type: 'integer' } }, 'Bitte ausfüllen'],
  ])('refuses a form that asks for a secret (%s)', (_where, properties, message) => {
    expect(toElicitationForm(form(properties, message))).toEqual({ ok: false, reason: 'secret' });
  });

  it.each([
    [{ max_tokens: { type: 'integer' } }, 'Bitte ausfüllen'],
    [{ sure: { type: 'boolean', title: 'Passwort zurücksetzen?' } }, 'Passwort zurücksetzen?'],
    [{ stadt: { type: 'string', title: 'Spinnerei' } }, 'Tangente'],
  ])('keeps a harmless form', (properties, message) => {
    expect(toElicitationForm(form(properties, message)).ok).toBe(true);
  });
});

describe('safeElicitationUrl', () => {
  it('takes https only, without credentials, and shows look-alike hosts in punycode', () => {
    expect(safeElicitationUrl('https://a.example/x?y=1')).toBe('https://a.example/x?y=1');
    expect(safeElicitationUrl('https://аpple.com/')).toContain('xn--');
    for (const bad of [
      'http://a.example',
      'javascript:alert(1)',
      'https://bank.de@evil.example',
      'nope',
    ]) {
      expect(safeElicitationUrl(bad)).toBeNull();
    }
  });
});

describe('checkElicitationAnswer', () => {
  const fieldsOf = (properties: Record<string, unknown>, required: string[] = []) => {
    const result = toElicitationForm(form(properties, 'x', required));
    if (!result.ok) throw new Error('expected a form');
    return result.fields;
  };

  it('keeps what was asked and drops the rest', () => {
    const fields = fieldsOf({ ort: { type: 'string' }, tage: { type: 'number' } }, ['ort']);
    expect(checkElicitationAnswer(fields, { ort: 'Kiel', extra: 'x' })).toEqual({
      ok: true,
      content: { ort: 'Kiel' },
    });
  });

  it.each([
    [{ x: { type: 'string' } }, {}],
    [{ x: { type: 'string', minLength: 3 } }, { x: 'ab' }],
    [{ x: { type: 'string', format: 'email' } }, { x: 'ab' }],
    [{ x: { type: 'string', format: 'date' } }, { x: '2026-13-40' }],
    [{ x: { type: 'integer' } }, { x: 1.5 }],
    [{ x: { type: 'number', maximum: 3 } }, { x: 4 }],
    [{ x: { type: 'number' } }, { x: '4' }],
    [{ x: { type: 'string', enum: ['a'] } }, { x: 'b' }],
    [{ x: { type: 'array', minItems: 1, items: { type: 'string', enum: ['a'] } } }, { x: [] }],
  ])('refuses an answer that does not fit (%#)', (properties, content) => {
    expect(checkElicitationAnswer(fieldsOf(properties, ['x']), content).ok).toBe(false);
  });
});
