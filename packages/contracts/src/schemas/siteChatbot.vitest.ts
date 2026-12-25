import { describe, expect, it } from 'vitest';

import {
  normalizeChatbotContact,
  normalizeEmbedOrigin,
  publicSiteChatbotQuestionSchema,
  RESERVED_SITE_HANDLES,
} from '../index.js';

describe('normalizeChatbotContact', () => {
  it.each([
    ['anna@beispiel.de', 'mailto:anna@beispiel.de'],
    [' mailto:anna@beispiel.de ', 'mailto:anna@beispiel.de'],
    ['beispiel.de/kontakt', 'https://beispiel.de/kontakt'],
    ['https://beispiel.de/kontakt?von=chat', 'https://beispiel.de/kontakt?von=chat'],
    ['a.b@mail.beispiel.de', 'mailto:a.b@mail.beispiel.de'],
  ])('%s → %s', (input, expected) => {
    expect(normalizeChatbotContact(input)).toBe(expected);
  });

  it.each([
    '',
    'http://beispiel.de',
    'javascript:alert(1)',
    'https://user:pw@beispiel.de',
    'mailto:anna@beispiel.de?bcc=x@y.de',
    'localhost',
    'data:text/html,hi',
    'anna@@beispiel.de',
    'anna@.de',
    'anna@beispiel.',
  ])('rejects %s', (input) => {
    expect(normalizeChatbotContact(input)).toBeNull();
  });
});

it('answers a long dotted input at once (CodeQL js/polynomial-redos)', () => {
  const started = performance.now();
  normalizeChatbotContact(`!@!.${'!.'.repeat(50_000)}`);
  expect(performance.now() - started).toBeLessThan(100);
});

describe('normalizeEmbedOrigin', () => {
  it.each([
    ['https://Beispiel.DE', 'https://beispiel.de'],
    ['beispiel.de', 'https://beispiel.de'],
    ['https://beispiel.de/', 'https://beispiel.de'],
    ['  https://www.beispiel.de:8443 ', 'https://www.beispiel.de:8443'],
    ['http://localhost:5173', 'http://localhost:5173'],
    ['http://127.0.0.1:3000', 'http://127.0.0.1:3000'],
  ])('%s → %s', (input, expected) => expect(normalizeEmbedOrigin(input)).toBe(expected));

  it.each([
    '',
    'http://beispiel.de',
    'https://beispiel.de/pfad',
    'https://beispiel.de?x=1',
    'https://user:pw@beispiel.de',
    'ftp://beispiel.de',
    'javascript:alert(1)',
    'intranet',
  ])('rejects %j', (input) => expect(normalizeEmbedOrigin(input)).toBeNull());
});

describe('public question and reserved handles', () => {
  it('needs the page token', () => {
    expect(publicSiteChatbotQuestionSchema.safeParse({ question: 'Hallo?' }).success).toBe(false);
    expect(
      publicSiteChatbotQuestionSchema.safeParse({ question: 'Hallo?', token: 'abc' }).success
    ).toBe(true);
  });

  it('keeps /bot and /chatbots for the Chatbots', () => {
    expect(RESERVED_SITE_HANDLES).toEqual(expect.arrayContaining(['bot', 'chatbots']));
  });
});
