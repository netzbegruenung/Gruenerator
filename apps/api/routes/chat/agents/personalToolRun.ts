/**
 * Der gemeinsame Rahmen persönlicher Werkzeuge: Sitzung, „ändere nichts" und
 * ein Nein, das als `{ error }` beim Modell ankommt.
 */
import {
  NO_SESSION,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';

/** Ein Nein an das Modell mit einem Satz für die Person. */
export class ToolRefusal extends Error {
  constructor(readonly userText: string) {
    super(userText);
  }
}

export async function runPersonalTool(
  { state }: PersonalToolCtx,
  kind: 'read' | 'write',
  work: (userId: string, locale: 'de-DE' | 'de-AT') => Promise<Record<string, unknown>>
): Promise<Record<string, unknown>> {
  const userId = requireUserId(state);
  if (!userId) return { error: NO_SESSION };
  const forbidden = kind === 'write' ? refuseForbiddenAction(state) : null;
  if (forbidden) return forbidden;
  try {
    return await work(userId, state.userLocale === 'de-AT' ? 'de-AT' : 'de-DE');
  } catch (error) {
    if (error instanceof ToolRefusal) return { error: error.userText };
    throw error;
  }
}
