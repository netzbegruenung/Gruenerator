/**
 * Das signierte Zeichen einer Seite mit Chat (`data-token`). Jede Seite, die einen Chatbot
 * zeigt, trägt eines für genau diesen Chatbot; ohne gültiges, unabgelaufenes Zeichen antwortet
 * er nicht. Das hält Skripte davon ab, die Tageskontingente der Inhaber*in leerzufragen, ohne je
 * eine Seite geladen zu haben. Schlüssel ist `SESSION_SECRET` (`utils/authTokenSecret.ts`), kein
 * eigener Schalter. Form: `<Ablauf in ms>.<HMAC-SHA256 über "<chatbotId>.<Ablauf>", base64url>`.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

import { getAuthTokenSecret } from '../../../utils/authTokenSecret.js';

export const CHATBOT_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function mac(chatbotId: string, expiresAt: string): string {
  return createHmac('sha256', getAuthTokenSecret())
    .update(`${chatbotId}.${expiresAt}`)
    .digest('base64url');
}

export function signChatbotToken(chatbotId: string, now: number = Date.now()): string {
  const expiresAt = String(now + CHATBOT_TOKEN_TTL_MS);
  return `${expiresAt}.${mac(chatbotId, expiresAt)}`;
}

/**
 * A genuine token that ran out at most this long ago is swapped for a fresh one instead of
 * sending the visitor to reload: a reload hands out a fresh token anyway, so this costs no
 * protection, and a tab left open overnight keeps working.
 */
export const CHATBOT_TOKEN_RENEW_GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export type ChatbotTokenCheck = 'valid' | 'renewable' | 'invalid';

export function checkChatbotToken(
  token: unknown,
  chatbotId: string,
  now: number = Date.now()
): ChatbotTokenCheck {
  if (typeof token !== 'string') return 'invalid';
  const match = /^(\d{1,16})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return 'invalid';
  const [, expiresAt, given] = match as unknown as [string, string, string];
  const expected = Buffer.from(mac(chatbotId, expiresAt));
  const actual = Buffer.from(given);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return 'invalid';
  const expires = Number(expiresAt);
  if (expires > now) return 'valid';
  return now - expires <= CHATBOT_TOKEN_RENEW_GRACE_MS ? 'renewable' : 'invalid';
}

export function verifyChatbotToken(
  token: unknown,
  chatbotId: string,
  now: number = Date.now()
): boolean {
  return checkChatbotToken(token, chatbotId, now) === 'valid';
}
