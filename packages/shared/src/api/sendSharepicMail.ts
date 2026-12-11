/**
 * „Per Mail senden“ (#6490): asks the server to render a sharepic and mail it
 * to the person's own address. One call for the chat card and the studio, so
 * both say the same thing when it works and when it does not.
 *
 * The server writes the German error sentence; only the rate limit (answered
 * by the middleware in front of the route, in its own shape) and a dead
 * network need a sentence from here.
 */
import { type SharepicMailBody } from '@gruenerator/contracts';

import { getContractsClient } from './contractsClient.js';

export type SendSharepicMailResult =
  { ok: true; sentTo: string; images: number } | { ok: false; error: string };

const RATE_LIMITED =
  'Du hast in dieser Stunde schon zehn Sharepics verschickt. Versuch es später noch einmal.';
const FALLBACK = 'Per Mail senden ist fehlgeschlagen.';

export async function sendSharepicMail(body: SharepicMailBody): Promise<SendSharepicMailResult> {
  try {
    const res = await getContractsClient().sharepicMail.send({ body });
    if (res.status === 200) {
      return { ok: true, sentTo: res.body.sentTo, images: res.body.images };
    }
    if (res.status === 429) return { ok: false, error: RATE_LIMITED };
    const error = (res.body as { error?: unknown } | null)?.error;
    return { ok: false, error: typeof error === 'string' && error ? error : FALLBACK };
  } catch {
    return { ok: false, error: FALLBACK };
  }
}

/** „An anna@example.org gesendet“ — the toast both callers show. */
export function sharepicMailSentMessage(result: { sentTo: string; images: number }): string {
  return result.images === 1
    ? `An ${result.sentTo} gesendet`
    : `${result.images} Bilder an ${result.sentTo} gesendet`;
}
