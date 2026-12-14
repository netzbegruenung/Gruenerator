/**
 * Sites über MCP: dieselben Werkzeuge wie im Chat (`routes/chat/agents/siteTools.ts`),
 * Lesen unter `content:read`, Anlegen, Bearbeiten und Veröffentlichen unter `content:write`.
 *
 * Registriert nur bei Sites-Freischaltung (`sitesEntitled` in `serverFactory.ts`, aus dem
 * je Anfrage frisch geladenen Profil); ohne sie stehen die Werkzeuge nicht in der Liste.
 * Veröffentlichen ist nach außen sichtbar, Neu-Aufbauen ersetzt die ganze Startseite; im Chat
 * fragt dafür das Freigabe-Gate, hier die Zwei-Schritt-Bestätigung `confirm=true`. Links kommen
 * absolut zurück. „Zurücknehmen“ gibt es nur in der Chat-Oberfläche: `undo` fällt hier weg.
 */
import { z } from 'zod';

import {
  makeSiteCreateTool,
  makeSiteEditTool,
  makeSitePublishTool,
  makeSiteRebuildTool,
  makeSitesReadTool,
} from '../chat/agents/siteTools.js';

import { absolutizeUrl, makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';

import type { McpServer } from '@modelcontextprotocol/server';
import type { Tool } from 'ai';

export const SITES_MCP_READ_TOOL = 'sites_lesen';
export const SITES_MCP_CREATE_TOOL = 'site_anlegen';
export const SITES_MCP_EDIT_TOOL = 'site_bearbeiten';
export const SITES_MCP_PUBLISH_TOOL = 'site_veroeffentlichen';
export const SITES_MCP_REBUILD_TOOL = 'site_neu_aufbauen';

/** `editor_link` on any level → absolute, so the link works outside the app. */
export function absolutizeEditorLinks(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(absolutizeEditorLinks);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      key === 'editor_link' && typeof inner === 'string'
        ? absolutizeUrl(inner)
        : absolutizeEditorLinks(inner),
    ])
  );
}

type ToolArgs = Record<string, unknown>;

/**
 * Die Brücke zeigt von `{error}` nur den String (`chatToolBridge.ts`). Die Chat-Werkzeuge
 * tragen daneben `note`, `issues` und `stale` — ohne sie wüsste ein MCP-Client nicht,
 * welche Operation scheiterte oder welche Blöcke er neu lesen muss.
 */
function foldErrorDetails(result: unknown): unknown {
  if (!result || typeof result !== 'object') return result;
  const r = result as Record<string, unknown>;
  if (typeof r.error !== 'string') return result;
  const lines = [r.error];
  if (typeof r.note === 'string') lines.push(r.note);
  if (Array.isArray(r.issues)) {
    for (const issue of r.issues as Array<{ path?: unknown; message?: unknown }>) {
      lines.push(`- ${String(issue.path ?? '')}: ${String(issue.message ?? '')}`);
    }
  }
  if (Array.isArray(r.stale) && r.stale.length > 0) {
    lines.push(`Geändert seit dem Lesen: ${r.stale.map(String).join(', ')}`);
  }
  return { error: lines.join('\n') };
}

/** Absolute links, readable errors, no undo handle, and (when asked) the `confirm=true` step. */
function wrapped(base: Tool, confirmNote: ((args: ToolArgs) => string) | null = null): Tool {
  return {
    ...base,
    execute: async (args, options) => {
      const { confirm, ...rest } = args as ToolArgs;
      if (confirmNote && confirm !== true) {
        return { needsConfirmation: true, note: confirmNote(rest) };
      }
      const result: unknown = await base.execute!(rest as never, options);
      return absolutizeEditorLinks(foldErrorDetails(withoutUndo(result))) as Record<
        string,
        unknown
      >;
    },
  } as Tool;
}

/** The undo button lives in the chat UI; an MCP client has no way to press it. */
function withoutUndo(result: unknown): unknown {
  if (!result || typeof result !== 'object' || !('undo' in result)) return result;
  const { undo: _undo, ...rest } = result as Record<string, unknown>;
  return rest;
}

const rebuildNote = (args: ToolArgs) =>
  `Die Startseite der Website „${String(args.site ?? '')}“ ganz neu aufbauen? Titel, Untertitel, Spruch und alle Blöcke der Startseite werden ersetzt; Unterseiten, Impressum und Farbschema bleiben. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;

const CONFIRM_SHAPE = {
  confirm: z
    .boolean()
    .optional()
    .describe('Erst nach ausdrücklichem Ja der Person auf true setzen.'),
};

const publishNote = (args: ToolArgs) =>
  args.veroeffentlichen === false
    ? `Website „${String(args.site ?? '')}“ offline nehmen? Der Entwurf bleibt erhalten. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`
    : `Website „${String(args.site ?? '')}“ mit dem aktuellen Entwurf öffentlich unter grsites.de veröffentlichen? Alle mit dem Link sehen dann diesen Stand. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;

export function registerSiteTools(
  server: McpServer,
  opts: {
    userId: string;
    userLocale: Parameters<typeof makeMcpPersonalCtx>[1];
    read?: boolean;
    write?: boolean;
  }
): void {
  const ctx = makeMcpPersonalCtx(opts.userId, opts.userLocale);
  if (opts.read !== false) {
    registerAiTool(server, SITES_MCP_READ_TOOL, wrapped(makeSitesReadTool(ctx)), {
      title: 'Websites lesen',
      description:
        'Liest die eigenen Websites der Person (Sites, öffentlich unter grsites.de; nur mit Freischaltung). Ohne site: die Liste mit Titel, Adresse, Rolle, Status und Editor-Link. Mit site (Adresse, Id oder Titel): die Website als Gliederung, mit Seitenfeldern und den Seiten in Reihenfolge (Startseite zuerst; Id, slug, title, path, rev) samt ihren Blöcken (Id, Typ, Text als Markdown, rev) und unter publish, was dem Veröffentlichen noch fehlt. Vor jedem site_bearbeiten aufrufen: Ids und revs kommen nur von hier.',
      readOnly: true,
    });
  }
  if (opts.write !== true) return;
  registerAiTool(server, SITES_MCP_CREATE_TOOL, wrapped(makeSiteCreateTool(ctx)), {
    title: 'Website anlegen',
    description:
      'Baut eine neue Website (Sites, grsites.de) aus einer Beschreibung der Person bzw. des Projekts: die Standardseite (eine einzelne Seite; Unterseiten ergänzt site_bearbeiten) mit Texten und Stockbildern, als privater Entwurf. adresse schlägst du selbst vor (Kleinbuchstaben, Zahlen, Bindestriche, 3 bis 30 Zeichen); ist sie vergeben, kommt ein Fehler. Veröffentlicht wird nichts. Antwort mit Editor-Link; das Impressum trägt die Person dort ein. Dauert bis zu zwei Minuten.',
  });
  registerAiTool(server, SITES_MCP_EDIT_TOOL, wrapped(makeSiteEditTool(ctx)), {
    title: 'Website bearbeiten',
    description:
      'Ändert den privaten Entwurf einer Website mit bis zu 20 Operationen, alle oder keine (set_page, set_block, add_block, duplicate_block, move_block, hide_block, remove_block, add_item, set_item, move_item, remove_item, add_page, set_subpage, move_page, remove_page, reset_page; Knopf-Links auf Unterseiten als page:<Seiten-Id>). Zitat: der Satz ohne Anführungszeichen in text, der Name in title, die Funktion in subtitle. Ids und rev vorher aus sites_lesen. Texte als einfaches Markdown (Absätze, ## und ###, Listen, fett, kursiv); Bilder als stock:<Stichwort>, mediathek:<id> oder Bildpfad aus sites_lesen, keine fremden URLs. Bei error="changed" neu lesen und mit den neuen revs wiederholen. Online geht die Änderung erst mit site_veroeffentlichen.',
  });
  registerAiTool(server, SITES_MCP_PUBLISH_TOOL, wrapped(makeSitePublishTool(ctx), publishNote), {
    title: 'Website veröffentlichen',
    description:
      'Veröffentlicht den aktuellen Entwurf einer Website unter grsites.de (veroeffentlichen=true) oder nimmt sie offline (false). Nur Admins der Website. Zweischrittig: ohne confirm=true kommt nur eine Bestätigungsfrage zurück, und nichts ändert sich. Fehlt noch etwas (meist das Impressum, das die Person im Editor einträgt), kommen die Hindernisse mit Pfad zurück.',
    extraShape: CONFIRM_SHAPE,
    // Die Website steht danach für alle im Netz.
    openWorld: true,
  });
  registerAiTool(server, SITES_MCP_REBUILD_TOOL, wrapped(makeSiteRebuildTool(ctx), rebuildNote), {
    title: 'Website neu aufbauen',
    description:
      'Baut die Startseite einer bestehenden Website aus einer Beschreibung ganz neu (Titel, Untertitel, Spruch, alle Blöcke der Startseite, mit Stockbildern). Unterseiten, Impressum und Farbschema bleiben, veröffentlicht wird nichts. Nur wenn die Person von vorn anfangen will; einzelne Änderungen macht site_bearbeiten. Zweischrittig: ohne confirm=true kommt nur eine Bestätigungsfrage zurück. Dauert bis zu zwei Minuten.',
    extraShape: CONFIRM_SHAPE,
  });
}
