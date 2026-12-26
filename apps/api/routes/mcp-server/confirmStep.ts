/**
 * MCP hat kein Freigabe-Gate: ein Werkzeug, das im Chat über die Oberfläche
 * fragt, verlangt hier `confirm=true`.
 */
import { z } from 'zod';

import type { Tool } from 'ai';

export const CONFIRM_SHAPE = {
  confirm: z
    .boolean()
    .optional()
    .describe(
      'Erst nach ausdrücklichem Ja der Person auf true setzen; ohne confirm=true passiert nichts.'
    ),
};

/** Die Beschreibung des Chat-Werkzeugs mit dem Hinweis auf den zweiten Aufruf. */
export function confirmDescription(base: Tool): string {
  return String(base.description).replace(
    'Die Oberfläche fragt die Person vorher selbst; frag nicht zusätzlich.',
    'Zweischrittig: ohne confirm=true passiert nichts und es kommt nur eine Rückfrage zurück.'
  );
}

export function confirmed(base: Tool, question: string): Tool {
  return {
    ...base,
    execute: async (args: Record<string, unknown>, options) => {
      const { confirm, ...rest } = args;
      if (confirm !== true) {
        return {
          needsConfirmation: true,
          note: `${JSON.stringify(rest)} – ${question} Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`,
        };
      }
      return (await base.execute!(rest as never, options)) as Record<string, unknown>;
    },
  } as Tool;
}
