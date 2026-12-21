import { describe, expect, it } from 'vitest';

import {
  normalizeEmbedOrigin,
  publicSiteChatbotQuestionSchema,
  RESERVED_SITE_HANDLES,
} from '../index.js';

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
