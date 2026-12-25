/**
 * `read_artifact` für MCP-Clients: den INHALT eines Dokuments, einer Tabelle,
 * Präsentation, eines Boards, PDFs oder einer Datei lesen, dessen `id` und
 * `kind` aus `find_content` oder `documents` stammen.
 *
 * Läuft über denselben Leser wie das Chat-Werkzeug (`readArtifactContent`);
 * die Zugriffsprüfung (Besitz, Projekt-Mitgliedschaft, Papierkorb) liegt in
 * dessen Ladern und nicht hier. Fremd, gelöscht oder unbekannt sind darum
 * nicht zu unterscheiden — alle drei antworten „nicht gefunden".
 */
import { z } from 'zod';

import { Sentry } from '../../lib/sentry.js';
import { toUserFacingMessage } from '../../utils/errors/index.js';
import { createLogger } from '../../utils/logger.js';
import {
  ARTIFACT_READ_KINDS,
  ArtifactNotReadableError,
  readArtifactContent,
  type ArtifactReadKind,
} from '../chat/services/artifactReader.js';

import type { McpServer, CallToolResult } from '@modelcontextprotocol/server';

const log = createLogger('McpArtifactTools');

/** Mehr bekommt ein Client nicht in einem Aufruf; der Rest wird benannt. */
export const MCP_ARTIFACT_MAX_CHARS = 100_000;

const NOT_FOUND = 'Inhalt nicht gefunden, kein Zugriff, oder es steht nichts darin.';

function text(value: string, isError = false): CallToolResult {
  return {
    content: [{ type: 'text' as const, text: value }],
    ...(isError ? { isError: true } : {}),
  };
}

export function registerArtifactTools(server: McpServer, opts: { userId: string }): void {
  const { userId } = opts;
  server.registerTool(
    'read_artifact',
    {
      title: 'Inhalt lesen',
      description:
        'Liest den INHALT eines eigenen Artefakts: Dokumenttext, Tabellenzellen, Folientexte, Board-Karten, die Texte eines Whiteboards (Notizen, Textelemente, Bereiche, Verbinder — keine Formen oder Zeichnungen), den Text eines PDFs oder einer Datei (auch einer in ein Projekt geteilten). Die id ist der letzte Teil des Links eines Treffers von find_content oder documents (action="list"); kind folgt aus Link und Art-Angabe: …/office/<id> ist ein Dokument (doc) oder eine Tabelle (sheet), …/studio/canvas/<id> eine Präsentation (presentation) oder ein Design (canvas), …/boards/<id> ein Board oder Whiteboard (board). Sehr lange Inhalte werden nach 100.000 Zeichen gekürzt.',
      inputSchema: {
        kind: z
          .enum(ARTIFACT_READ_KINDS as [ArtifactReadKind, ...ArtifactReadKind[]])
          .describe('Art des Artefakts, abgeleitet aus Link und Art-Angabe des Treffers.'),
        id: z.string().min(1).describe('ID aus einem Treffer von find_content oder documents.'),
      },
      annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false },
    },
    async ({ kind, id }): Promise<CallToolResult> => {
      try {
        const content = await readArtifactContent({ id: id.trim(), kind, userId });
        if (!content?.trim()) return text(NOT_FOUND, true);
        if (content.length <= MCP_ARTIFACT_MAX_CHARS) return text(content);
        return text(
          `${content.slice(0, MCP_ARTIFACT_MAX_CHARS)}\n\n…[gekürzt: ${MCP_ARTIFACT_MAX_CHARS.toLocaleString('de-DE')} von ${content.length.toLocaleString('de-DE')} Zeichen]`
        );
      } catch (err) {
        if (err instanceof ArtifactNotReadableError) return text(toUserFacingMessage(err), true);
        const message = err instanceof Error ? err.message : '';
        if (/invalid input syntax for type uuid/i.test(message)) {
          return text(`„${id}“ ist keine gültige id. ${NOT_FOUND}`, true);
        }
        log.error('tool read_artifact failed:', err);
        Sentry.captureException(err, { tags: { mcp_tool: 'read_artifact' } });
        return text('Aktion fehlgeschlagen — prüfe die übergebenen Parameter.', true);
      }
    }
  );
}
