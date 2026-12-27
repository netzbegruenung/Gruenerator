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

/** Genaue Treffer vor Teiltreffern. */
export function matchByName<T>(items: readonly T[], nameOf: (item: T) => string, wanted: string) {
  const needle = wanted.trim().toLocaleLowerCase('de');
  const lower = (item: T) => nameOf(item).toLocaleLowerCase('de');
  const exact = items.filter((item) => lower(item) === needle);
  return exact.length > 0
    ? { matches: exact, exact: true }
    : { matches: items.filter((item) => lower(item).includes(needle)), exact: false };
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
