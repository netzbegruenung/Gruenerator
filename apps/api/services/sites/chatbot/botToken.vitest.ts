import { describe, expect, it } from 'vitest';

import {
  CHATBOT_TOKEN_RENEW_GRACE_MS,
  CHATBOT_TOKEN_TTL_MS,
  checkChatbotToken,
  signChatbotToken,
  verifyChatbotToken,
} from './botToken.js';

const NOW = 1_800_000_000_000;

describe('chatbot page token', () => {
  it('accepts its own token for the same chatbot until it expires', () => {
    const token = signChatbotToken('bot-1', NOW);
    expect(verifyChatbotToken(token, 'bot-1', NOW)).toBe(true);
    expect(verifyChatbotToken(token, 'bot-1', NOW + CHATBOT_TOKEN_TTL_MS - 1)).toBe(true);
    expect(verifyChatbotToken(token, 'bot-1', NOW + CHATBOT_TOKEN_TTL_MS)).toBe(false);
  });

  it('is bound to its chatbot', () => {
    expect(verifyChatbotToken(signChatbotToken('bot-1', NOW), 'bot-2', NOW)).toBe(false);
  });

  it('rejects a tampered expiry, a tampered signature and garbage', () => {
    const [expires, sig] = signChatbotToken('bot-1', NOW).split('.') as [string, string];
    expect(verifyChatbotToken(`${Number(expires) + 1000}.${sig}`, 'bot-1', NOW)).toBe(false);
    // The first character carries six full bits; the last one only partly, so changing it can decode to the same bytes.
    const tampered = `${sig.startsWith('A') ? 'B' : 'A'}${sig.slice(1)}`;
    expect(verifyChatbotToken(`${expires}.${tampered}`, 'bot-1', NOW)).toBe(false);
    for (const bad of ['', 'x', '1.2', undefined, null, 5, `${expires}.`]) {
      expect(verifyChatbotToken(bad, 'bot-1', NOW)).toBe(false);
    }
  });

  it('a genuine token that ran out lately is renewable, an old or foreign one is not', () => {
    const token = signChatbotToken('bot-1', NOW);
    const expired = NOW + CHATBOT_TOKEN_TTL_MS;
    expect(checkChatbotToken(token, 'bot-1', NOW)).toBe('valid');
    expect(checkChatbotToken(token, 'bot-1', expired)).toBe('renewable');
    expect(checkChatbotToken(token, 'bot-1', expired + CHATBOT_TOKEN_RENEW_GRACE_MS)).toBe(
      'renewable'
    );
    expect(checkChatbotToken(token, 'bot-1', expired + CHATBOT_TOKEN_RENEW_GRACE_MS + 1)).toBe(
      'invalid'
    );
    expect(checkChatbotToken(token, 'bot-2', expired)).toBe('invalid');
    expect(checkChatbotToken('nope', 'bot-1', expired)).toBe('invalid');
  });
});
