/**
 * Reisekostenabrechnungen über MCP: `reisekosten` liest (`content:read`),
 * `reisekosten_write` rechnet, legt an und ändert (`content:write`). Beide
 * wickeln die Chat-Werkzeuge ein, die Rechnung (Sätze der Gliederung, Prüfung, Formular/PDF)
 * ist dieselbe.
 *
 * Unterschiede zum Chat:
 * - Es gibt keinen Thread und keine Person-Texte: `personText` liefert `null`,
 *   die Datums-Absicherung `nurGenanntes` bleibt aus. Der MCP-Client handelt für
 *   die Person und gibt die Angaben vor; die Prüfbefunde (Pflichtfelder, Zeiten,
 *   Veranstaltung) laufen weiter. Eine Abrechnung wird mit `abrechnung=<slug>`
 *   fortgesetzt, nie über einen Thread.
 * - Die Datei kommt als absoluter Download-Link zurück (dieselbe Datei wie in
 *   der Chat-Rechenkarte). Der Link liegt hinter der Sitzung: er öffnet sich im
 *   Browser, in dem die Person im Grünerator angemeldet ist, nicht im MCP-Client.
 *   Dazu kommt der Link zur gespeicherten Abrechnung unter /reisekosten (IBAN,
 *   Belege, offizielles PDF-Formular).
 * - Eine bereits eingereichte Abrechnung ändert nur `confirm=true`.
 */
import { z } from 'zod';

import { getAbrechnung } from '../../services/reisekosten/abrechnungService.js';
import { makeReisekostenLesenTool, makeReisekostenTool } from '../chat/agents/reisekostenTools.js';

import { absolutizeUrl, makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';

import type { McpServer } from '@modelcontextprotocol/server';
import type { Tool } from 'ai';

export const REISEKOSTEN_MCP_TOOL = 'reisekosten';
export const REISEKOSTEN_MCP_WRITE_TOOL = 'reisekosten_write';

type Opts = { userId: string; userLocale: Parameters<typeof makeMcpPersonalCtx>[1] };
type Result = Record<string, unknown>;

/** Absolutizes every `link` string, however deep (list rows, `abrechnung`). */
function absolutizeLinks(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(absolutizeLinks);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [
      k,
      k === 'link' && typeof v === 'string' ? absolutizeUrl(v) : absolutizeLinks(v),
    ])
  );
}

/**
 * `formatToolResult` shows only the note of `{ok, note}` and only the text of
 * `{error}`. Here the numbers, `fehler` and `rueckfragen` ARE the answer, so the
 * flag goes and the whole object is rendered as JSON; an incomplete claim
 * (`error` plus `fehler`) is no tool failure but the list of what to ask.
 */
function fullResult(result: Result): Result {
  const { ok: _ok, ...rest } = result;
  if (typeof rest.error === 'string' && Array.isArray(rest.fehler)) {
    const { error, ...more } = rest;
    return { nichtErstellt: error, ...more };
  }
  return rest;
}

const MCP_READ_NOTE =
  'Zum Ändern reisekosten_write mit abrechnung="<slug>" und ALLEN Angaben aufrufen ' +
  '(unveränderte aus dieser Abrechnung übernehmen). Status „eingereicht“: vorher die Person ' +
  'fragen und confirm=true setzen.';

function readTool(base: Tool): Tool {
  return {
    ...base,
    execute: async (args, options) => {
      const result = (await base.execute!(args, options)) as Result;
      const out = fullResult(absolutizeLinks(result) as Result);
      return typeof out.note === 'string' ? { ...out, note: MCP_READ_NOTE } : out;
    },
  } as Tool;
}

/** The chat tool's file hints (compute card, "no link") do not apply over MCP. */
function mcpNote(result: Result, download: string | null): string {
  const fileName = typeof result.fileName === 'string' ? result.fileName : null;
  const link = (result.abrechnung as { link?: string } | undefined)?.link;
  if (!fileName) return typeof result.note === 'string' ? result.note : '';
  return (
    (download
      ? `"${fileName}" ist erstellt: nenne der Person den Download-Link [${fileName}](${download}) ` +
        '— er öffnet sich in dem Browser, in dem sie im Grünerator angemeldet ist. '
      : `"${fileName}" ist erstellt, der Download-Link fehlt; sag das der Person. `) +
    (link
      ? `Die Abrechnung ist gespeichert unter ${link} — dort ergänzt sie IBAN und Belege. `
      : 'Speichern unter Reisekosten ist fehlgeschlagen; sag das der Person. ') +
    'Erinnere daran: ausdrucken, unterschreiben, Originalbelege beifügen.'
  );
}

/** The file the chat tool just stored (its compute card), as an absolute URL. */
function downloadUrl(ctx: Ctx): string | null {
  const assets = (ctx.state as { computedResult?: { fileAssets?: Array<{ url?: string }> } | null })
    .computedResult?.fileAssets;
  const url = assets?.[0]?.url;
  return typeof url === 'string' ? absolutizeUrl(url) : null;
}

type Ctx = ReturnType<typeof makeMcpPersonalCtx>;

function writeTool(base: Tool, userId: string, ctx: Ctx): Tool {
  return {
    ...base,
    execute: async (args, options) => {
      const { confirm, ...rest } = args as Result & { confirm?: boolean };
      const slug = typeof rest.abrechnung === 'string' ? rest.abrechnung.trim() : '';
      if (slug && confirm !== true) {
        const row = await getAbrechnung(userId, slug).catch(() => null);
        if (row?.status === 'eingereicht') {
          return {
            needsConfirmation: true,
            note:
              `Die Abrechnung „${row.titel || slug}" ist bereits eingereicht. Wirklich ändern? ` +
              'Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.',
          };
        }
      }
      (ctx.state as { computedResult?: unknown }).computedResult = null;
      const result = (await base.execute!(rest as never, options)) as Result;
      const out = fullResult(absolutizeLinks(result) as Result);
      if (typeof out.error === 'string') return out;
      const download = typeof out.fileName === 'string' ? downloadUrl(ctx) : null;
      const note = mcpNote(out, download);
      return note ? { ...out, ...(download && { download }), note } : out;
    },
  } as Tool;
}

export function registerReisekostenTools(
  server: McpServer,
  opts: Opts & { read?: boolean; write?: boolean }
): void {
  const ctx = makeMcpPersonalCtx(opts.userId, opts.userLocale);
  if (opts.read !== false) {
    registerAiTool(server, REISEKOSTEN_MCP_TOOL, readTool(makeReisekostenLesenTool(ctx)), {
      title: 'Reisekostenabrechnungen lesen',
      description:
        'Listet die gespeicherten Reisekostenabrechnungen der Person (im Chat oder unter ' +
        'Reisekosten angelegt) oder liest eine vollständig (abrechnung = slug aus der ' +
        'Liste), mit Aufstellung, Status und absolutem Link.',
      readOnly: true,
    });
  }
  if (opts.write === true) {
    const base = makeReisekostenTool(ctx);
    registerAiTool(server, REISEKOSTEN_MCP_WRITE_TOOL, writeTool(base, opts.userId, ctx), {
      title: 'Reisekostenabrechnung rechnen, anlegen und ändern',
      description:
        'Reisekostenabrechnung nach den Sätzen der Gliederung der Person (Landesverband oder ' +
        'Bundesverband, gewählt in Einstellungen → Reisekosten; ohne Wahl NRW) berechnen, ' +
        'prüfen, speichern und ändern. Übergib alle Angaben der Person; fehlende Pflichtangaben ' +
        'kommen als fehler/rueckfragen zurück, frag sie gebündelt ab. Mit pdfErstellen=true und ' +
        'dem format, das die Person gewählt hat (formular = ausgefülltes Formular der ' +
        'Gliederung, pdf = Aufstellung), ' +
        'entsteht die Datei und die Abrechnung wird gespeichert; die Antwort enthält einen ' +
        'Download-Link (öffnet sich im Browser, in dem die Person im Grünerator angemeldet ist) ' +
        'und den Link zur Abrechnung. Das format nie selbst wählen, sondern fragen. ' +
        'Es gibt keinen Chat: ' +
        'eine gespeicherte Abrechnung wird nur mit abrechnung=<slug> (aus reisekosten) ' +
        'fortgesetzt, dann ALLE Angaben übergeben. Ist sie bereits eingereicht, ändert sie nur ' +
        'confirm=true nach ausdrücklichem Ja der Person. Die IBAN nur übernehmen, wenn die ' +
        'Person sie selbst nennt. Funktion, Anschrift und Telefon trägt der Server aus den ' +
        'Einstellungen der Person ein. ' +
        (typeof base.description === 'string' ? `\n\n${base.description}` : ''),
      destructive: true,
      extraShape: {
        confirm: z
          .boolean()
          .optional()
          .describe(
            'Nur nötig für eine bereits eingereichte Abrechnung: erst nach Zustimmung der Person auf true setzen.'
          ),
      },
    });
  }
}
