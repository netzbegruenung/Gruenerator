/**
 * Sites über MCP: dieselben Werkzeuge wie im Chat (`routes/chat/agents/siteTools.ts`,
 * für den Blog `siteBlogTools.ts`),
 * Lesen unter `content:read`, Anlegen, Bearbeiten und Veröffentlichen unter `content:write`.
 *
 * Registriert nur bei Sites-Freischaltung (`sitesEntitled` in `serverFactory.ts`, aus dem
 * je Anfrage frisch geladenen Profil); ohne sie stehen die Werkzeuge nicht in der Liste.
 * Veröffentlichen ist nach außen sichtbar, Neu-Aufbauen ersetzt die ganze Startseite; im Chat
 * fragt dafür das Freigabe-Gate, hier die Zwei-Schritt-Bestätigung `confirm=true`. Links kommen
 * absolut zurück. „Zurücknehmen“ gibt es nur in der Chat-Oberfläche: `undo` fällt hier weg.
 */
import { LINK_PAGE_NAME } from '@gruenerator/contracts';
import { z } from 'zod';

import {
  makeBlogDeleteTool,
  makeBlogPublishTool,
  makeBlogReadTool,
  makeBlogWriteTool,
} from '../chat/agents/siteBlogTools.js';
import {
  makeChatbotReadTool,
  makeChatbotRemoveTool,
  makeChatbotSetTool,
} from '../chat/agents/siteChatbotTools.js';
import { makeSiteCreateTool } from '../chat/agents/siteCreateTool.js';
import { makeSiteFormCreateTool } from '../chat/agents/siteFormTool.js';
import {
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
export const SITES_MCP_FORM_CREATE_TOOL = 'site_form_anlegen';
export const SITES_MCP_EDIT_TOOL = 'site_bearbeiten';
export const SITES_MCP_PUBLISH_TOOL = 'site_veroeffentlichen';
export const SITES_MCP_REBUILD_TOOL = 'site_neu_aufbauen';
export const BLOG_MCP_READ_TOOL = 'blog_lesen';
export const BLOG_MCP_WRITE_TOOL = 'blog_artikel_schreiben';
export const BLOG_MCP_PUBLISH_TOOL = 'blog_artikel_veroeffentlichen';
export const BLOG_MCP_DELETE_TOOL = 'blog_artikel_loeschen';
export const CHATBOT_MCP_READ_TOOL = 'chatbot_lesen';
export const CHATBOT_MCP_SET_TOOL = 'chatbot_einrichten';
export const CHATBOT_MCP_REMOVE_TOOL = 'chatbot_entfernen';

/** `editor_link` on any level → absolute, so the link works outside the app. */
export function absolutizeEditorLinks(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(absolutizeEditorLinks);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [
      key,
      (key === 'editor_link' || key === 'dokument') && typeof inner === 'string'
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
      return absolutizeEditorLinks(foldErrorDetails(absolutizeNote(withoutUndo(result)))) as Record<
        string,
        unknown
      >;
    },
  } as Tool;
}

/** The bridge answers with `note` or `error` alone, so a link written there must work too. */
function absolutizeNote(result: unknown): unknown {
  if (!result || typeof result !== 'object') return result;
  const r = { ...(result as Record<string, unknown>) };
  for (const link of [r.editor_link, r.dokument]) {
    if (typeof link !== 'string') continue;
    for (const key of ['note', 'error']) {
      const text = r[key];
      if (typeof text === 'string') r[key] = text.replaceAll(link, absolutizeUrl(link));
    }
  }
  return r;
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

const blogPublishNote = (args: ToolArgs) =>
  args.veroeffentlichen === false
    ? `Artikel „${String(args.artikel ?? '')}“ offline nehmen? Er wird wieder Entwurf. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`
    : `Artikel „${String(args.artikel ?? '')}“ mit seinem aktuellen Stand im Blog veröffentlichen? Sobald die Website online ist, sehen ihn alle. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;

const blogDeleteNote = (args: ToolArgs) =>
  `Artikel „${String(args.artikel ?? '')}“ in den Papierkorb legen? Ein veröffentlichter ist sofort offline; wiederherstellen geht 30 Tage lang. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;

/** „Chatbot X“, „Chatbot der Website Y“ or „neuen eigenständigen Chatbot“ — whatever the call targets. */
const chatbotTarget = (args: ToolArgs) =>
  typeof args.chatbot === 'string' && args.chatbot
    ? `Chatbot „${args.chatbot}“`
    : typeof args.site === 'string' && args.site
      ? `Chatbot der Website „${args.site}“`
      : null;

const chatbotSetNote = (args: ToolArgs) => {
  const target = chatbotTarget(args);
  const notebooks = Array.isArray(args.notebooks) ? args.notebooks.map(String) : null;
  const origins = Array.isArray(args.einbetten_auf) ? args.einbetten_auf.map(String) : null;
  const lines = [
    target
      ? `${target} einrichten bzw. ändern?`
      : `Einen neuen eigenständigen Chatbot${typeof args.name === 'string' ? ` „${args.name}“` : ''} (ohne Website) anlegen? Er läuft unter grsites.de/bot/…`,
  ];
  if (notebooks) {
    lines.push(
      notebooks.length > 0
        ? `Er antwortet dann aus: ${notebooks.join(', ')}. Alles darin kann Besucher*innen als Quelle gezeigt werden.`
        : 'Er bekommt kein Notebook und antwortet dann niemandem.'
    );
  }
  if (origins) {
    lines.push(
      origins.length > 0
        ? `Einbetten per iframe dürfen dann nur: ${origins.join(', ')}.`
        : 'Einbetten per iframe darf dann niemand.'
    );
  }
  if (args.eingeschaltet === false) lines.push('Er wird ausgeschaltet und antwortet niemandem.');
  lines.push('Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.');
  return lines.join(' ');
};

const chatbotRemoveNote = (args: ToolArgs) =>
  `${chatbotTarget(args) ?? 'Chatbot'} entfernen, samt Einstellungen und Zählern? Knopf, Chat-Seite und eingebettete iframes sind sofort weg. Zum Pausieren reicht chatbot_einrichten mit eingeschaltet=false. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;

const publishNote = (args: ToolArgs) =>
  args.veroeffentlichen === false
    ? `Die Seite „${String(args.site ?? '')}“ offline nehmen? Der Entwurf bleibt erhalten. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`
    : `Die Seite „${String(args.site ?? '')}“ mit dem aktuellen Entwurf öffentlich unter grsites.de veröffentlichen? Alle mit dem Link sehen dann diesen Stand. Frage die Person und rufe das Werkzeug erst mit confirm=true erneut auf.`;

export function registerSiteTools(
  server: McpServer,
  opts: {
    userId: string;
    userLocale: Parameters<typeof makeMcpPersonalCtx>[1];
    read?: boolean;
    write?: boolean;
    /** `profileMayUseChatbots`: without it the `chatbot_*` tools are not listed. */
    chatbots?: boolean;
  }
): void {
  const ctx = makeMcpPersonalCtx(opts.userId, opts.userLocale);
  const chatbots = opts.chatbots === true;
  if (opts.read !== false) {
    registerAiTool(server, SITES_MCP_READ_TOOL, wrapped(makeSitesReadTool(ctx)), {
      title: 'Websites lesen',
      description: `Liest die eigenen Websites der Person (Sites, öffentlich unter grsites.de; nur mit Freischaltung), auch Linktrees (form links, sichtbarer Name „${LINK_PAGE_NAME}“) und digitale Visitenkarten (form card). Ohne site: die Liste mit Titel, Adresse, form, Rolle, Status, öffentlicher Adresse und Editor-Link. Mit site (Adresse, Id oder Titel): die Website als Gliederung, mit Seitenfeldern und den Seiten in Reihenfolge (Startseite zuerst; Id, slug, title, path, rev) samt ihren Blöcken (Id, Typ, Text als Markdown, rev) und unter publish, was dem Veröffentlichen noch fehlt; page.format nennt die Form, artikel_quelle die Website, deren Artikel ein Linktree zeigt. Vor jedem site_bearbeiten aufrufen: Ids und revs kommen nur von hier.`,
      readOnly: true,
    });
    registerAiTool(server, BLOG_MCP_READ_TOOL, wrapped(makeBlogReadTool(ctx)), {
      title: 'Blog lesen',
      description:
        'Liest den Blog einer eigenen Website. Ohne artikel: die Artikel (Id, Titel, Adresse, Status, Datum, Kategorien, Schlagwörter, rev) und die Kategorien und Schlagwörter der Website. Mit artikel (Id oder Adresse): ein Artikel ganz, der Text als Markdown, mit rev, textstand und dem Link zum Dokument. Vor jedem Ändern, Veröffentlichen oder Löschen aufrufen: Ids und revs kommen nur von hier.',
      readOnly: true,
    });
    if (chatbots) {
      registerAiTool(server, CHATBOT_MCP_READ_TOOL, wrapped(makeChatbotReadTool(ctx)), {
        title: 'Chatbot einer Website lesen',
        description:
          'Liest einen Chatbot (beantwortet Fragen von Besucher*innen aus freigegebenen eigenen Notebooks): eigenständig ohne Website (grsites.de/bot/<Name>-<Kürzel>, per iframe einbettbar) oder der einer eigenen Website (Knopf auf jeder Seite, <Website>/chat). Ohne chatbot und site: die Liste der eigenen Chatbots (name, kuerzel, link, eingeschaltet, website, heute). Mit chatbot (Name oder Kürzel) oder site: eingerichtet, eingeschaltet, ob er antwortet (sonst grund), name, begruessung, vorschlaege, stimme, modell, anweisungen, notebooks, knopf_auf_jeder_seite, kontakt, website_als_quelle, feste_antworten, link, einbetten_auf (Domains), Fragen heute und in sieben Tagen, dazu verfuegbare_notebooks (eigene Notebooks mit Id und Name) und verfuegbare_system_notebooks (System-Notebooks wie das Parteiprogramm, für das Land der Person). Eigenständige nur die Inhaber*in, die einer Website nur ihre Admins. Vor jedem chatbot_einrichten aufrufen.',
        readOnly: true,
      });
    }
  }
  if (opts.write !== true) return;
  if (chatbots) {
    registerAiTool(server, CHATBOT_MCP_SET_TOOL, wrapped(makeChatbotSetTool(ctx), chatbotSetNote), {
      title: 'Chatbot einer Website einrichten',
      description:
        'Richtet einen Chatbot ein oder ändert ihn. Ohne chatbot und site entsteht ein eigenständiger Chatbot ohne Website (name Pflicht; Adresse grsites.de/bot/<Name>-<Kürzel>, per iframe einbettbar); mit chatbot (Name oder Kürzel aus chatbot_lesen) ändert sich ein bestehender; mit site der Chatbot dieser Website. Nur die genannten Felder ändern sich, ein neuer bekommt für den Rest Vorgaben. einbetten_auf: Domains, die per iframe einbetten dürfen (z. B. https://beispiel.de, ohne Pfad; ersetzt die Liste), die Antwort enthält dann das iframe. notebooks: Ids oder Namen aus verfuegbare_notebooks und verfuegbare_system_notebooks von chatbot_lesen, zusammen höchstens 3, ersetzt die Liste; alles darin kann Besucher*innen als Quelle gezeigt werden. eingeschaltet (false = vom Netz, Einstellungen bleiben), name (≤60), begruessung (≤300), vorschlaege (≤4 Beispielfragen, je ≤120), stimme (assistant = KI-Assistent über die Person, first_person = Ich-Form), modell (gemma_balanced, gemma_eco, mistral_nano, bienenelfe; Ausfall → Gemma 4), anweisungen (≤500, Ton und Schwerpunkte, kein Wissen), knopf_auf_jeder_seite, kontakt (Ziel des Kontakt-Knopfs im Chat: https-Link oder E-Mail-Adresse, "" entfernt; leer nimmt der Chatbot einer Website deren E-Mail-Adresse), website_als_quelle (nur Website-Chatbots: Seiten und Blogartikel der veröffentlichten Website als weitere Quelle, zählt nicht zu den Notebooks), feste_antworten (≤10 Paare {frage, antwort}, maßgeblich, ersetzt die Liste). Eigenständige nur die Inhaber*in, die einer Website nur ihre Admins. Die Antwort sagt, ob er antwortet, sonst warum nicht. Zweischrittig: ohne confirm=true kommt nur eine Bestätigungsfrage zurück, und nichts ändert sich.',
      extraShape: CONFIRM_SHAPE,
      // Sichtbar für alle Besucher*innen der Website.
      openWorld: true,
    });
    registerAiTool(
      server,
      CHATBOT_MCP_REMOVE_TOOL,
      wrapped(makeChatbotRemoveTool(ctx), chatbotRemoveNote),
      {
        title: 'Chatbot einer Website entfernen',
        description:
          'Entfernt einen Chatbot (chatbot: Name oder Kürzel, oder site) samt Einstellungen und Tageszählern; Knopf, <Website>/chat bzw. grsites.de/bot/… sind sofort weg. Zum Pausieren stattdessen chatbot_einrichten mit eingeschaltet=false. Eigenständige nur die Inhaber*in, die einer Website nur ihre Admins. Zweischrittig: ohne confirm=true kommt nur eine Bestätigungsfrage zurück.',
        extraShape: CONFIRM_SHAPE,
      }
    );
  }
  registerAiTool(server, BLOG_MCP_WRITE_TOOL, wrapped(makeBlogWriteTool(ctx)), {
    title: 'Blog-Artikel schreiben',
    description:
      'Legt einen Artikel im Blog einer Website als Entwurf an (ohne artikel) oder ändert einen (mit artikel und rev aus blog_lesen); nur die genannten Felder ändern sich, veröffentlicht wird nichts. Titel und Text stehen im Dokument des Artikels; text beim Ändern nur mit textstand aus blog_lesen, einzelne Stellen besser mit ersetzen. titel beim Ändern nur mit bisheriger_titel (dem aktuellen Titel). Bei offenen Vorschlägen oder Kommentaren oder Inhalten, die nur der Editor kennt, wird das abgelehnt und die Antwort nennt den Link zum Dokument. text als Markdown (Absätze, ## und ###, Listen, fett, kursiv, Links, Zitate mit >, Bilder als eigene Zeile ![Beschreibung](stock:<Stichwort>) oder ![Beschreibung](mediathek:<id>)); titelbild als stock:<Stichwort> oder mediathek:<id>; kategorien (höchstens 5) und schlagwoerter (höchstens 15) als Namen, neue werden angelegt. Bei error="changed" neu lesen und mit der neuen rev wiederholen.',
  });
  registerAiTool(
    server,
    BLOG_MCP_PUBLISH_TOOL,
    wrapped(makeBlogPublishTool(ctx), blogPublishNote),
    {
      title: 'Blog-Artikel veröffentlichen',
      description:
        'Veröffentlicht einen Artikel mit seinem aktuellen Stand (veroeffentlichen=true, auch zum Erneuern) oder nimmt ihn offline (false). Braucht rev aus blog_lesen. Nur Admins der Website; sichtbar wird er, sobald auch die Website online ist. Zweischrittig: ohne confirm=true kommt nur eine Bestätigungsfrage zurück, und nichts ändert sich.',
      extraShape: CONFIRM_SHAPE,
      openWorld: true,
    }
  );
  registerAiTool(server, BLOG_MCP_DELETE_TOOL, wrapped(makeBlogDeleteTool(ctx), blogDeleteNote), {
    title: 'Blog-Artikel löschen',
    description:
      'Legt einen Artikel in den Papierkorb (30 Tage wiederherstellbar); ein veröffentlichter ist sofort offline. Nur Admins der Website. Zweischrittig: ohne confirm=true kommt nur eine Bestätigungsfrage zurück.',
    extraShape: CONFIRM_SHAPE,
  });
  registerAiTool(server, SITES_MCP_CREATE_TOOL, wrapped(makeSiteCreateTool(ctx)), {
    title: 'Website anlegen',
    description:
      'Baut eine neue Website (Sites, grsites.de) aus einer Beschreibung der Person bzw. des Projekts: die Standardseite (eine einzelne Seite; Unterseiten ergänzt site_bearbeiten) mit Texten und Stockbildern, als privater Entwurf. adresse schlägst du selbst vor (Kleinbuchstaben, Zahlen, Bindestriche, 3 bis 30 Zeichen); ist sie vergeben, kommt ein Fehler. Veröffentlicht wird nichts. Antwort mit Editor-Link; das Impressum trägt die Person dort ein. Dauert bis zu zwei Minuten.',
  });
  registerAiTool(server, SITES_MCP_FORM_CREATE_TOOL, wrapped(makeSiteFormCreateTool(ctx)), {
    title: `${LINK_PAGE_NAME} oder Visitenkarte anlegen`,
    description:
      'Legt einen Linktree (form=links) oder eine digitale Visitenkarte (form=card) als privaten Entwurf unter grsites.de an. Hat die Person kein Design genannt, nenn ihr vorher alle drei der Form und frag, welches es sein soll; ist es ihr egal, lass design weg. Linktree: klar (Links und Themen, für Personen und Verbände), plakat (laut, ohne Foto), kacheln (nur Porträt und Kanäle, keine Links). Visitenkarte: karte (dreht sich zum QR-Code, braucht kein Foto), bild (mit eigenem Foto oder Landschaft), plakat (großer Name, ein starker Satz). Für gedruckte Visitenkarten ist der Druckbereich da. Es läuft kein Modell, nichts wird erfunden: nur übergeben, was die Person selbst gesagt hat; fehlen Links oder Kontaktdaten, in derselben Frage danach fragen. anschrift nur, wenn sie öffentlich sein soll. Antwort mit Editor-Link und dem, was noch leer ist; bei ungültigen Angaben wird nichts angelegt. Das Impressum trägt die Person im Editor ein, veröffentlicht wird nichts.',
  });
  registerAiTool(server, SITES_MCP_EDIT_TOOL, wrapped(makeSiteEditTool(ctx)), {
    title: 'Website bearbeiten',
    description:
      'Ändert den privaten Entwurf einer Website, eines Linktrees oder einer Visitenkarte mit bis zu 20 Operationen, alle oder keine (set_page, set_block, add_block, duplicate_block, move_block, hide_block, remove_block, add_item, set_item, move_item, remove_item, add_page, set_subpage, move_page, remove_page, reset_page; Knopf-Links auf Unterseiten als page:<Seiten-Id>). Zitat: der Satz ohne Anführungszeichen in text, der Name in title, die Funktion in subtitle. Ids und rev vorher aus sites_lesen. Texte als einfaches Markdown (Absätze, ## und ###, Listen, fett, kursiv); Bilder als stock:<Stichwort>, mediathek:<id> oder Bildpfad aus sites_lesen, keine fremden URLs. Bei error="changed" neu lesen und mit den neuen revs wiederholen. Online geht die Änderung erst mit site_veroeffentlichen. move_item: to zählt ab 0. Linktrees und Visitenkarten haben eine Seite; set_format {rev von page, design (klar|plakat|kacheln bzw. karte|bild|plakat), intro (Kurztext, ≤160, Plakat ≤80) und address nur bei Visitenkarten, live und posts_from (Website, deren Artikel erscheinen; "" = eigene) nur beim Linktree}. Linktree klar/plakat zeigt nur actions (≤6 Links, der erste ist der Hauptlink) und themes (≤6); kacheln und Visitenkarten zeigen keine Bausteine, dort zählen set_page und set_format. Links dort nur https:// oder mailto:. variant beim Linktree: klar Sand|Eukalyptus|Tanne, plakat Sand|Grün|Nacht (hell|leuchtend|dunkel).',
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
