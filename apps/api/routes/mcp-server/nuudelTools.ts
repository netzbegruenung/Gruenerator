/**
 * nuudel-Umfragen über MCP. Lesen hängt an `content:read`, Anlegen, Bearbeiten
 * und Löschen nur an `content:write`. Im Chat gibt eine Freigabe im Loop
 * (`INTERNAL_APPROVAL_REQUIRED_TOOLS`) die Schreibwerkzeuge frei; MCP hat
 * keinen Loop, deshalb gilt hier die Zwei-Schritt-Bestätigung `confirm=true`:
 * ohne sie wird nichts an nuudel geschickt. Der Admin-Link ist eine
 * Schreibberechtigung und geht hier nie hinaus (auch nicht in `note`).
 */
import { z } from 'zod';

import {
  makeNuudelCreateTool,
  makeNuudelDeleteTool,
  makeNuudelEditTool,
  makeNuudelReadTool,
  nuudelConfigured,
} from '../chat/agents/nuudelTools.js';

import { makeMcpPersonalCtx, registerAiTool } from './chatToolBridge.js';

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { Tool } from 'ai';

export const NUUDEL_MCP_TOOL = 'nuudel_umfrage_lesen';
export const NUUDEL_MCP_CREATE_TOOL = 'nuudel_umfrage_anlegen';
export const NUUDEL_MCP_EDIT_TOOL = 'nuudel_umfrage_bearbeiten';
export const NUUDEL_MCP_DELETE_TOOL = 'nuudel_umfrage_loeschen';

const ADMIN_LINK_HIDDEN = '[nicht über MCP, nuudel schickt ihn der Person per Mail]';

/**
 * Ein Admin-Link in jedem Text, auch ohne `admin_link`-Schlüssel daneben: der
 * Fehlertext von Bearbeiten/Löschen nennt `poll.adminUrl` direkt (`formStepText`).
 * Form wie in `services/nuudel/client.ts`: `/<24 Zeichen>/admin`, CSV per `admin=`.
 */
const ADMIN_LINK_PATTERN = /\S*\/[A-Za-z0-9]{24}\/admin\S*|\S*[?&]admin=[A-Za-z0-9]{24}\S*/g;

/** Entfernt `admin_link` auf jeder Ebene und jeden Admin-Link aus jedem Text (`note`, `error`). */
export function stripAdminLinks(value: unknown): unknown {
  const secrets = new Set<string>();
  const collect = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(collect);
    if (!v || typeof v !== 'object') return;
    for (const [k, inner] of Object.entries(v)) {
      if (k === 'admin_link' && typeof inner === 'string' && inner) secrets.add(inner);
      else collect(inner);
    }
  };
  collect(value);
  const clean = (v: unknown): unknown => {
    if (typeof v === 'string') {
      let out = v;
      for (const secret of secrets) out = out.split(secret).join(ADMIN_LINK_HIDDEN);
      return out.replace(ADMIN_LINK_PATTERN, ADMIN_LINK_HIDDEN);
    }
    if (Array.isArray(v)) return v.map(clean);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(
      Object.entries(v)
        .filter(([k]) => k !== 'admin_link')
        .map(([k, inner]) => [k, clean(inner)])
    );
  };
  return clean(value);
}

const CONFIRM_SHAPE = {
  confirm: z
    .boolean()
    .optional()
    .describe(
      'Erst nach ausdrücklichem Ja der Person auf true setzen; ohne confirm=true passiert nichts.'
    ),
};

type ToolArgs = Record<string, unknown>;
type Opts = { userId: string; userLocale: Parameters<typeof makeMcpPersonalCtx>[1] };

const days = (list: unknown): string =>
  Array.isArray(list)
    ? list
        .map(
          (t: { tag?: string; uhrzeiten?: string[] }) =>
            `${t.tag ?? '?'}${t.uhrzeiten?.length ? ` (${t.uhrzeiten.join(', ')})` : ''}`
        )
        .join(', ')
    : '';

function createNote(args: ToolArgs): string {
  const art = args.art === 'termin' ? 'Terminfindung' : 'Auswahl';
  const options =
    args.art === 'termin'
      ? `Termine: ${days(args.termine) || '–'}`
      : `Optionen: ${Array.isArray(args.optionen) ? args.optionen.join(', ') : '–'}`;
  return `nuudel-Umfrage „${String(args.titel ?? '')}" (${art}) anlegen? ${options}. nuudel (Digitalcourage) schickt der Person dabei Teilnahme- und Admin-Link per E-Mail an die Adresse ihres Grünerator-Kontos. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;
}

function editNote(args: ToolArgs): string {
  const parts: string[] = [];
  if (typeof args.titel === 'string') parts.push(`neuer Titel „${args.titel}"`);
  if (typeof args.beschreibung === 'string') parts.push('neue Beschreibung');
  if (typeof args.ende === 'string') parts.push(`Ablaufdatum ${args.ende}`);
  const add = days(args.termine_hinzufuegen);
  if (add) parts.push(`Termine hinzufügen: ${add}`);
  if (Array.isArray(args.termine_entfernen) && args.termine_entfernen.length > 0) {
    parts.push(`Termine entfernen: ${JSON.stringify(args.termine_entfernen)}`);
  }
  const discard =
    args.stimmen_verwerfen === true
      ? ' ACHTUNG: stimmen_verwerfen=true, bereits abgegebene Antworten auf entfernte Termine gehen endgültig verloren.'
      : '';
  return `nuudel-Umfrage „${String(args.umfrage ?? 'die jüngste')}" ändern: ${parts.join('; ') || 'keine Änderung angegeben'}.${discard} Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;
}

function deleteNote(args: ToolArgs): string {
  return `nuudel-Umfrage „${String(args.umfrage ?? 'die jüngste')}" endgültig bei nuudel löschen, samt aller Antworten? Das lässt sich nicht rückgängig machen. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;
}

/** Runs the chat tool's full input schema (with refinements); the German issue text, or null. */
function fullSchemaCheck(base: Tool, input: Record<string, unknown>): string | null {
  const schema = base.inputSchema as { safeParse?: (v: unknown) => SafeParse } | null;
  if (!schema || typeof schema.safeParse !== 'function') return null;
  const result = schema.safeParse(input);
  return result.success ? null : result.error.issues.map((i) => i.message).join(' ');
}

type SafeParse =
  { success: true } | { success: false; error: { issues: Array<{ message: string }> } };

/** Zwei-Schritt-Bestätigung plus Admin-Link-Filter um ein Chat-Schreibwerkzeug. */
function guarded(base: Tool, note: (args: ToolArgs) => string): Tool {
  return {
    ...base,
    execute: async (args, options) => {
      const input = args as ToolArgs;
      const { confirm: _confirm, ...rest } = input;
      // The bridge registers only the schema's shape, so the chat tool's refinements
      // (dates in the past, "no change given") would never run. Check them here,
      // before the confirmation question, as the chat does before its approval gate.
      const checked = fullSchemaCheck(base, rest);
      if (checked) return { error: checked };
      if (input.confirm !== true) return { needsConfirmation: true, note: note(input) };
      const result: unknown = await base.execute!(rest as never, options);
      return stripAdminLinks(result) as Record<string, unknown>;
    },
  } as Tool;
}

function registerWriteTools(server: McpServer, ctx: ReturnType<typeof makeMcpPersonalCtx>): void {
  registerAiTool(server, NUUDEL_MCP_CREATE_TOOL, guarded(makeNuudelCreateTool(ctx), createNote), {
    title: 'nuudel-Umfrage anlegen',
    description:
      'Legt eine Umfrage auf nuudel.digitalcourage.de an (Terminfindung „art=termin" mit Tagen und optionalen Uhrzeiten, oder Auswahl „art=auswahl" mit Optionen). Termine als YYYY-MM-DD, nicht in der Vergangenheit; Titel und Optionen wörtlich übernehmen. Zweischrittig: ohne confirm=true kommt nur eine Bestätigungsfrage zurück und nichts wird angelegt; nuudel schickt der Person Teilnahme- und Admin-Link per E-Mail. Antwort enthält den Teilnahme-Link, nie den Admin-Link.',
    extraShape: CONFIRM_SHAPE,
  });
  registerAiTool(server, NUUDEL_MCP_EDIT_TOOL, guarded(makeNuudelEditTool(ctx), editNote), {
    title: 'nuudel-Umfrage bearbeiten',
    description:
      'Ändert eine vom Grünerator angelegte nuudel-Umfrage der Person: Titel, Beschreibung, Ablaufdatum, Termine hinzufügen oder entfernen. Nur angeben, was sich ändert. Zweischrittig: ohne confirm=true wird nichts geändert. Meldet das Werkzeug Antworten auf einen zu entfernenden Termin, erst nach ausdrücklichem Ja der Person mit stimmen_verwerfen=true und confirm=true wiederholen (löscht diese Antworten endgültig). Antwort enthält nie den Admin-Link.',
    extraShape: CONFIRM_SHAPE,
  });
  registerAiTool(server, NUUDEL_MCP_DELETE_TOOL, guarded(makeNuudelDeleteTool(ctx), deleteNote), {
    title: 'nuudel-Umfrage löschen',
    description:
      'Löscht eine vom Grünerator angelegte nuudel-Umfrage der Person endgültig bei nuudel, samt aller Antworten. Zweischrittig: ohne confirm=true wird nichts gelöscht. Nur auf ausdrücklichen Wunsch der Person.',
    extraShape: CONFIRM_SHAPE,
  });
}

export function registerNuudelTools(
  server: McpServer,
  opts: Opts & { read?: boolean; write?: boolean }
): void {
  if (!nuudelConfigured()) return;
  const ctx = makeMcpPersonalCtx(opts.userId, opts.userLocale);
  if (opts.read !== false) {
    const base = makeNuudelReadTool(ctx);
    registerAiTool(
      server,
      NUUDEL_MCP_TOOL,
      {
        ...base,
        execute: async (args, options) => {
          const result = (await base.execute!(args, options)) as unknown;
          return stripAdminLinks(result) as Record<string, unknown>;
        },
      },
      {
        title: 'nuudel-Umfrage lesen',
        description:
          'Liest das Ergebnis einer nuudel-Umfrage (Terminfindung oder Auswahl), die der Grünerator für die Person angelegt hat: je Termin bzw. Option Ja-, Vorbehalt- und Nein-Stimmen und wer wie abgestimmt hat. Ohne umfrage die jüngste; die Antwort listet alle eigenen Umfragen. Fremde nuudel-Umfragen kann es nicht lesen. Hat die Person noch keine angelegt, steht in der Antwort, dass sie das im Grünerator-Chat tun kann („Lege eine nuudel-Umfrage an …“).',
        readOnly: true,
      }
    );
  }
  if (opts.write === true) registerWriteTools(server, ctx);
}
