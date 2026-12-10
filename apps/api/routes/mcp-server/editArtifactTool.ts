/**
 * `edit_artifact` für MCP-Clients: ein vorhandenes Dokument, eine Tabelle oder
 * eine Präsentation per Anweisung ändern. Läuft über dieselben Kerne wie die
 * Chat-Werkzeuge (`edit_document_text`, `edit_sheet`, `edit_presentation`); hier
 * liegt nur die Zwei-Schritt-Bestätigung `confirm=true` statt Bestätigungskarte.
 *
 * Dokumente laufen IMMER in zwei Schritten (wie im Chat): der erste Aufruf plant
 * und zeigt die Ersetzungen, nichts wird geschrieben; der zweite schreibt genau
 * diese Ersetzungen. Tabellen und Präsentationen fragen nur bei Löschungen zurück.
 */
import { z } from 'zod';

import { Sentry } from '../../lib/sentry.js';
import { canvasAccessible } from '../../services/canvas/canvasContext.js';
import { applyDocumentReplacements } from '../../services/docs/applyDocumentReplacements.js';
import {
  applyReplacements,
  describeReplacements,
  planReplacements,
  readDocumentMarkdown,
  type TextReplacement,
} from '../../services/docs/docTextEditService.js';
import { planAndApplyCanvasDeckEdit } from '../../services/presentations/canvasDeckEdit.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';
import { planAndApplyPresentationEdit } from '../chat/services/presentationEditCore.js';
import { planAndQueueSheetEdit, queuedSheetEditText } from '../chat/services/sheetEditCore.js';
import { checkDocumentWriteAccess } from '../docs/documentAccess.js';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

const log = createLogger('McpEditArtifact');

export const MAX_REPLACEMENTS = 50;

const NOT_FOUND = 'Inhalt nicht gefunden oder keine Bearbeitungsrechte.';

function text(value: string, isError = false): CallToolResult {
  return {
    // Die Kern-Meldungen nennen das Chat-Werkzeug read_document; hier heisst es read_artifact.
    content: [{ type: 'text' as const, text: value.replaceAll('read_document', 'read_artifact') }],
    ...(isError ? { isError: true } : {}),
  };
}

function needsConfirmation(note: string, extra: Record<string, unknown> = {}): CallToolResult {
  return {
    content: [
      { type: 'text' as const, text: JSON.stringify({ needsConfirmation: true, note, ...extra }) },
    ],
  };
}

type EditKind = 'doc' | 'document' | 'sheet' | 'presentation';

interface EditArgs {
  kind: EditKind;
  id: string;
  anweisung: string;
  confirm: boolean;
  ersetzungen?: TextReplacement[] | undefined;
}

async function editDocument(userId: string, args: EditArgs): Promise<CallToolResult> {
  const { id, anweisung, confirm, ersetzungen } = args;
  if (!(await checkDocumentWriteAccess(id, userId))) return text(NOT_FOUND, true);

  if (confirm) {
    if (!ersetzungen?.length) {
      return text(
        'Dokumente werden in zwei Schritten geändert: rufe erst ohne confirm auf, zeige der Person die Änderungen und rufe dann mit confirm=true und den unveränderten "ersetzungen" erneut auf.',
        true
      );
    }
    if (ersetzungen.length > MAX_REPLACEMENTS || ersetzungen.some((r) => !r.alt)) {
      return text(
        `Ungültige "ersetzungen": höchstens ${MAX_REPLACEMENTS}, jede mit nicht leerem "alt".`,
        true
      );
    }
    const current = await readDocumentMarkdown(id);
    const applied = applyReplacements(current, ersetzungen);
    if (!applied.ok) {
      return text(
        `${applied.error} Das Dokument hat sich seit der Vorschau geändert — plane die Änderung neu (ohne confirm).`,
        true
      );
    }
    const written = await applyDocumentReplacements(id, userId, ersetzungen);
    if (!written.ok) {
      return text(
        written.stale
          ? `${written.error} Das Dokument hat sich seit der Vorschau geändert — plane die Änderung neu (ohne confirm).`
          : written.error,
        true
      );
    }
    return text(
      `Das Dokument ist geändert (${ersetzungen.length} Stelle${ersetzungen.length === 1 ? '' : 'n'}).`
    );
  }

  const current = await readDocumentMarkdown(id);
  const planned = await planReplacements(current, anweisung);
  if (!planned.ok) {
    return text(
      'Ich konnte die Stelle im Dokument nicht eindeutig finden. Nenne sie bitte genauer.',
      true
    );
  }
  const verified = applyReplacements(current, planned.ersetzungen);
  if (!verified.ok) return text(verified.error, true);
  return needsConfirmation(
    'Noch nichts geändert. Zeige der Person die Änderungen (aenderungen) und frage, ob sie so übernommen werden sollen. Nach ihrem Ja rufe edit_artifact erneut auf, mit confirm=true und den "ersetzungen" unverändert.',
    { aenderungen: describeReplacements(planned.ersetzungen), ersetzungen: planned.ersetzungen }
  );
}

async function editSheet(userId: string, args: EditArgs): Promise<CallToolResult> {
  const outcome = await planAndQueueSheetEdit({
    sheetId: args.id,
    userId,
    instruction: args.anweisung,
    destructiveAllowed: args.confirm,
  });
  if (outcome.status === 'failed') return text(outcome.message, true);
  if (outcome.status === 'needs_confirmation') {
    return needsConfirmation(
      `Noch nichts geändert. Dabei würde in „${outcome.title}" Inhalt gelöscht (${outcome.summary}). Frage die Person; nur nach ihrem Ja rufe edit_artifact mit derselben Anweisung und confirm=true erneut auf.`
    );
  }
  return text(queuedSheetEditText(outcome));
}

async function editPresentation(userId: string, args: EditArgs): Promise<CallToolResult> {
  const { id, anweisung, confirm } = args;
  // Bei confirm wird der Plan mit destructiveAllowed=true NEU gemacht; anders als die
  // gespeicherte Karte im Chat ist er damit nicht byte-gleich zu dem, was die Person sah.
  const canvasOutcome = (await canvasAccessible(id, userId))
    ? await planAndApplyCanvasDeckEdit({
        canvasId: id,
        userId,
        instruction: anweisung,
        destructiveAllowed: confirm,
      })
    : null;
  const outcome =
    canvasOutcome ??
    (await planAndApplyPresentationEdit({
      presentationId: id,
      userId,
      instruction: anweisung,
      destructiveAllowed: confirm,
    }));
  if (outcome.status === 'failed') return text(outcome.message, true);
  if (outcome.status === 'needs_confirmation') {
    return needsConfirmation(
      `Noch nichts geändert. Dabei würden in „${outcome.title}" Folien gelöscht (${outcome.summary}). Frage die Person; nur nach ihrem Ja rufe edit_artifact mit derselben Anweisung und confirm=true erneut auf.`
    );
  }
  const skippedNote = outcome.skipped.length
    ? ` Nicht umgesetzt: ${outcome.skipped.join(' ')}`
    : '';
  return text(
    `Die Präsentation „${outcome.title}" ist geändert (${outcome.summary}).${skippedNote}`
  );
}

export function registerEditArtifactTool(server: McpServer, opts: { userId: string }): void {
  const { userId } = opts;
  server.registerTool(
    'edit_artifact',
    {
      title: 'Dokument/Tabelle/Präsentation ändern',
      description:
        'Ändert ein BESTEHENDES Dokument (kind="doc"), eine Tabelle (kind="sheet") oder eine Präsentation (kind="presentation") per Anweisung in den Worten der Person. Die id ist der letzte Teil des Links eines Treffers von find_content oder documents: …/office/<id> ist ein Dokument oder eine Tabelle (laut Art-Angabe im Treffer), …/studio/canvas/<id> eine Präsentation. Dasselbe kind gilt für read_artifact; bei Dokumenten vorher damit lesen. Dokumente werden IMMER in zwei Schritten geändert: der erste Aufruf (ohne confirm) schreibt nichts und liefert die geplanten "ersetzungen" samt Vorher/Nachher; nach Zustimmung der Person erneut mit confirm=true und den "ersetzungen" unverändert aufrufen. Bei Tabellen und Präsentationen fragt das Werkzeug nur zurück, wenn die Änderung etwas löscht — dann nach Zustimmung mit confirm=true wiederholen. NICHT für neue Inhalte (dafür create_document).',
      inputSchema: {
        // 'doc' wie bei read_artifact, 'document' wie bei create_document — beide meinen dasselbe.
        kind: z.enum(['doc', 'document', 'sheet', 'presentation']),
        id: z.string().min(1).describe('ID aus einem Treffer von find_content oder documents.'),
        anweisung: z
          .string()
          .min(1)
          .describe('Was geändert werden soll, in den Worten der Person.'),
        confirm: z
          .boolean()
          .default(false)
          .describe('true erst nach Zustimmung der Person zu den gezeigten Änderungen.'),
        ersetzungen: z
          .array(z.object({ alt: z.string(), neu: z.string() }))
          .max(MAX_REPLACEMENTS)
          .optional()
          .describe(
            'Nur bei Dokumenten beim confirm-Aufruf: die Ersetzungen aus der Vorschau, unverändert.'
          ),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    async (args): Promise<CallToolResult> => {
      const input: EditArgs = { ...args, id: args.id.trim() };
      try {
        if (input.kind === 'doc' || input.kind === 'document')
          return await editDocument(userId, input);
        if (input.kind === 'sheet') return await editSheet(userId, input);
        return await editPresentation(userId, input);
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        if (/invalid input syntax for type uuid/i.test(message)) {
          return text(`„${input.id}" ist keine gültige id. ${NOT_FOUND}`, true);
        }
        log.error('tool edit_artifact failed:', err);
        Sentry.captureException(err, { tags: { mcp_tool: 'edit_artifact' } });
        const friendly = toUserFacingMessage(err);
        return text(friendly || 'Aktion fehlgeschlagen — prüfe die übergebenen Parameter.', true);
      }
    }
  );
}
