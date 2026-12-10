/**
 * Das Sharepic, das der Social-Media-Friend seiner Nachricht gleich mitgibt:
 * statt „Soll ich dir einen Entwurf machen?" liegt der Entwurf schon im Chat.
 *
 * Derselbe Creator wie im Chat (`createCreatorSharepic`), und die Karte wird
 * genauso abgelegt wie dort: als Aufruf `sharepic` mit `result.variants` in
 * `tool_results.toolCalls`. Damit rendert der Client sie beim Laden des
 * Threads, und `edit_sharepic` findet sie für „mach den Text kürzer".
 */
import { randomUUID } from 'node:crypto';

import { type SharepicVariant } from '@gruenerator/contracts';

import { createCreatorSharepic } from '../../routes/chat/services/sharepicCreatorVariant.js';
import { allowedSharepicSizes } from '../../routes/chat/services/sharepicSizes.js';
import { createLogger } from '../../utils/logger.js';

const log = createLogger('friends:sharepic');

/** Steht unter der Nachricht, wenn der Entwurf scheiterte — die Nachricht kündigt ihn an. */
export const SHAREPIC_FAILED_NOTE =
  'Das Sharepic dazu ist mir gerade nicht gelungen. Schreib „Mach das Sharepic", dann versuche ich es hier noch einmal.';

/** Der Entwurf; `null`, wenn er scheitert — die Nachricht geht dann ohne Bild raus. */
export async function draftFriendSharepic(args: {
  brief: string;
  locale: 'de-DE' | 'de-AT';
  userId: string;
}): Promise<SharepicVariant | null> {
  try {
    return await createCreatorSharepic({
      brief: args.brief,
      background: null,
      avoid: null,
      locale: args.locale,
      brand: null,
      userId: args.userId,
      request: args.brief,
      form: null,
      oneSlide: true,
      photos: [],
      // Kein Client am Lauf: die Größen, die jede App-Version zeigen kann.
      sizes: allowedSharepicSizes({}),
    });
  } catch (error) {
    log.warn(`friend sharepic draft failed user=${args.userId}: ${(error as Error).message}`);
    return null;
  }
}

/** Der Aufruf in der Form, die Chat-Turns persistieren (`postResponseService`). */
export function sharepicToolCall(variant: SharepicVariant, brief: string) {
  return {
    toolCallId: `tc_${randomUUID()}`,
    toolName: 'sharepic',
    args: { query: brief },
    result: { variants: [variant] },
  };
}
