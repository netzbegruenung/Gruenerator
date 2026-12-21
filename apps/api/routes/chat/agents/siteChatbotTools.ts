/**
 * Der Chatbot einer Website im Chat: `chatbot_lesen`, `chatbot_einrichten`, `chatbot_entfernen`.
 *
 * Dieselben Dienste und dieselben Prüfungen wie die Einstellungen im Editor
 * (`GET|PUT|DELETE /api/sites/:id/chatbot`): die Person muss Chatbots nutzen dürfen
 * (`profileMayUseChatbots`, solange das Gate steht nur Instanz-Admins) und Admin der Website sein.
 * Montiert werden die Werkzeuge nur mit `state.chatbotsEntitled`; geprüft wird trotzdem bei jedem
 * Aufruf, weil sich Freischaltung und Rolle mitten im Gespräch ändern können.
 *
 * Einrichten gibt Notebooks für alle Besucher*innen frei und Entfernen nimmt Knopf und
 * `<Website>/chat` sofort vom Netz: beide fragen über das Freigabe-Gate
 * (`INTERNAL_APPROVAL_REQUIRED_TOOLS`), über MCP mit `confirm=true`.
 */
import {
  defaultSiteChatbotSettings,
  SITE_CHATBOT_LIMITS,
  SITE_CHATBOT_MODEL_LABEL,
  SITE_CHATBOT_PROBLEM_MESSAGES,
  SITE_CHATBOT_VOICE_LABEL,
  siteChatbotModelSchema,
  siteChatbotSettingsSchema,
  siteChatbotVoiceSchema,
  type SiteChatbotResponse,
  type SiteChatbotSettings,
} from '@gruenerator/contracts';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { mayUseChatbots } from '../../../services/sites/chatbot/botAccess.js';
import {
  getSiteChatbot,
  removeSiteChatbot,
  setSiteChatbot,
} from '../../../services/sites/chatbot/siteChatbots.js';
import { requireSiteRole } from '../../../services/sites/siteAccess.js';
import { findSite } from '../../../services/sites/siteDraftOps.js';

import {
  NO_SESSION,
  groundNote,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { SITE_REF, editorPath, targetSite } from './siteTools.js';

export const CHATBOT_READ_TOOL = 'chatbot_lesen';
export const CHATBOT_SET_TOOL = 'chatbot_einrichten';
export const CHATBOT_REMOVE_TOOL = 'chatbot_entfernen';

type Site = { id: string; subdomain: string };

export const NOT_ENTITLED =
  'Chatbots sind für dieses Konto noch nicht freigeschaltet. Sag das der Person; einrichten kann sie ihn erst nach der Freischaltung.';
const NOT_ADMIN =
  'Den Chatbot einer Website richten nur ihre Admins ein. Die Person ist dort nicht Admin.';

/** The website a call means, after both checks the settings route makes. */
async function chatbotSite(
  ctx: PersonalToolCtx,
  userId: string,
  ref: string | undefined
): Promise<{ site: Site } | { error: string }> {
  if (!(await mayUseChatbots(userId))) return { error: NOT_ENTITLED };
  const found = await targetSite(ctx.state, userId, ref);
  if ('error' in found) return found;
  const access = await requireSiteRole(found.site.id, userId, 'admin');
  if (access === 'not_found') return { error: 'Diese Website gibt es nicht (mehr).' };
  if (access === 'forbidden') return { error: NOT_ADMIN };
  return { site: found.site };
}

/** The editor; the Chatbot sits there under Einstellungen → Chatbot. */
const settingsLink = (site: Site) => editorPath(site.subdomain);

const berlinToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

/** What the model needs to talk about the Chatbot, in the words of the settings. */
export function describeChatbot(site: Site, data: SiteChatbotResponse) {
  const today = data.usage.find((day) => day.day === berlinToday());
  const nutzung = {
    heute: today?.questions ?? 0,
    tageslimit: data.limits.perBotPerDay,
    sieben_tage_fragen: data.usage.reduce((sum, day) => sum + day.questions, 0),
    sieben_tage_ohne_antwort: data.usage.reduce((sum, day) => sum + day.unanswered, 0),
  };
  const available = data.notebooks.map((n) => ({ id: n.id, name: n.name }));
  const base = {
    website: site.subdomain,
    verfuegbare_notebooks: available,
    editor_link: settingsLink(site),
  };
  const bot = data.chatbot;
  if (!bot) {
    return {
      ...base,
      eingerichtet: false,
      note:
        available.length === 0
          ? 'Kein Chatbot eingerichtet, und die Person hat noch kein eigenes Notebook. Ein Chatbot antwortet nur aus eigenen Notebooks: zuerst eins anlegen und befüllen.'
          : 'Kein Chatbot eingerichtet. chatbot_einrichten legt einen an.',
    };
  }
  const names = new Map(available.map((n) => [n.id, n.name]));
  const answering = bot.enabled && bot.problem === null;
  return {
    ...base,
    eingerichtet: true,
    eingeschaltet: bot.enabled,
    antwortet: answering,
    ...(bot.enabled && bot.problem
      ? { grund: SITE_CHATBOT_PROBLEM_MESSAGES[bot.problem], problem: bot.problem }
      : {}),
    name: bot.name,
    begruessung: bot.greeting,
    vorschlaege: bot.suggestions,
    stimme: bot.voice,
    stimme_bedeutung: SITE_CHATBOT_VOICE_LABEL[bot.voice],
    modell: bot.model,
    modell_bedeutung: SITE_CHATBOT_MODEL_LABEL[bot.model],
    anweisungen: bot.instructions,
    notebooks: bot.notebook_ids.map((id) => ({
      id,
      name: names.get(id) ?? '(nicht mehr verfügbar)',
    })),
    knopf_auf_jeder_seite: bot.show_launcher,
    ...(bot.url ? { chat_seite: bot.url } : {}),
    nutzung,
  };
}

export function makeChatbotReadTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Liest den Chatbot einer eigenen Website (Sites, grsites.de): ob er eingerichtet und eingeschaltet ist, ob er gerade antwortet (sonst "grund"), Name, Begrüßung, Vorschläge, Stimme, Modell, Anweisungen, freigegebene Notebooks, ob der Knopf auf jeder Seite steht, die Adresse seiner Seite (<Website>/chat) und die Fragen heute und in den letzten sieben Tagen. Dazu "verfuegbare_notebooks": die eigenen Notebooks, aus denen er antworten kann.

NUTZE vor jedem chatbot_einrichten und wenn die Person wissen will, wie ihr Chatbot steht oder wie oft er gefragt wurde. Die Fragen selbst werden nie gespeichert, nur Tageszähler.`,
    inputSchema: z.object({ site: SITE_REF.optional() }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const found = await chatbotSite(ctx, userId, args.site);
      if ('error' in found) return { error: found.error };
      const result = describeChatbot(found.site, await getSiteChatbot(found.site.id, userId));
      groundNote(sourceRegistry, `Chatbot von ${found.site.subdomain}`, 'Chatbot gelesen.');
      return result;
    },
  });
}

const NOTEBOOK_REF = z.string().trim().min(1).max(200);

/** Notebooks by id or by name (case ignored), from the person's own list only. */
export function resolveNotebooks(
  refs: readonly string[],
  available: readonly { id: string; name: string }[]
): { ok: true; ids: string[] } | { ok: false; message: string } {
  const ids: string[] = [];
  for (const ref of refs) {
    const needle = ref.trim().toLowerCase();
    const byId = available.find((n) => n.id === ref.trim());
    const byName = available.filter((n) => n.name.trim().toLowerCase() === needle);
    const match = byId ?? (byName.length === 1 ? byName[0] : null);
    if (!match) {
      const list = available.map((n) => `„${n.name}“ (${n.id})`).join(', ') || 'keine';
      return {
        ok: false,
        message:
          byName.length > 1
            ? `Mehrere Notebooks heißen „${ref}“. Nimm die Id. Eigene Notebooks: ${list}.`
            : `Kein eigenes Notebook „${ref}“. Ein Chatbot antwortet nur aus eigenen Notebooks: ${list}.`,
      };
    }
    if (!ids.includes(match.id)) ids.push(match.id);
  }
  return { ok: true, ids };
}

const FIELD_NAMES: Record<string, string> = {
  enabled: 'eingeschaltet',
  name: 'name',
  greeting: 'begruessung',
  suggestions: 'vorschlaege',
  voice: 'stimme',
  model: 'modell',
  instructions: 'anweisungen',
  notebook_ids: 'notebooks',
  show_launcher: 'knopf_auf_jeder_seite',
};

export function makeChatbotSetTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Richtet den Chatbot einer eigenen Website ein oder ändert ihn. Der Chatbot beantwortet Fragen von Besucher*innen der Website, nur aus den Notebooks, die hier freigegeben werden, mit Quellen; zu sehen als Knopf auf jeder Seite und auf <Website>/chat, sobald die Website veröffentlicht ist. Nur Admins der Website. Nur die genannten Felder ändern sich; ein neuer Chatbot bekommt für den Rest die Vorgaben (eingeschaltet, Name „Frag <Website-Titel>“, Stimme assistant, Modell gemma_balanced, Knopf auf jeder Seite).

Felder:
- "notebooks": Ids oder Namen aus "verfuegbare_notebooks" von chatbot_lesen, höchstens ${SITE_CHATBOT_LIMITS.notebooksMax}; die Liste ersetzt die bisherige. Nur eigene Notebooks. ALLES in diesen Notebooks kann Besucher*innen als Quelle gezeigt werden: nenne der Person vorher, welche du freigibst. Ohne Notebook antwortet der Chatbot nicht.
- "eingeschaltet": false nimmt ihn vom Netz, die Einstellungen bleiben.
- "name" (höchstens 60 Zeichen), "begruessung" (erster Satz im Chat, höchstens 300), "vorschlaege" (bis zu ${SITE_CHATBOT_LIMITS.suggestionsMax} Beispielfragen, je höchstens 120 Zeichen; die Liste ersetzt die bisherige).
- "stimme": "assistant" (spricht als KI-Assistent über die Person) oder "first_person" (spricht in ihrem Namen, Ich-Form).
- "modell": "gemma_balanced" (Gemma 4, ausgewogen; Vorgabe), "gemma_eco" (Gemma 4, spart Strom), "mistral_nano" (antwortet schnell) oder "bienenelfe" (Aleph Alpha, Deutschland). Fällt eines aus, antwortet Gemma 4.
- "anweisungen": Hinweise zu Ton und Schwerpunkten, höchstens 500 Zeichen. Kein Wissen hineinschreiben: Fakten kommen nur aus den Notebooks.
- "knopf_auf_jeder_seite": false zeigt keinen Knopf; der Chatbot bleibt dann über <Website>/chat und den Baustein erreichbar.

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab. Die Antwort sagt, ob er antwortet, und sonst warum nicht.`,
    inputSchema: z.object({
      site: SITE_REF.optional(),
      eingeschaltet: z.boolean().optional(),
      name: z.string().optional(),
      begruessung: z.string().optional(),
      vorschlaege: z.array(z.string()).optional(),
      stimme: siteChatbotVoiceSchema.optional(),
      modell: siteChatbotModelSchema.optional(),
      anweisungen: z.string().optional(),
      notebooks: z.array(NOTEBOOK_REF).optional().describe('Ids oder Namen eigener Notebooks'),
      knopf_auf_jeder_seite: z.boolean().optional(),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await chatbotSite(ctx, userId, args.site);
      if ('error' in found) return { error: found.error };
      const site = found.site;

      const current = await getSiteChatbot(site.id, userId);
      let base: SiteChatbotSettings;
      if (current.chatbot) {
        const {
          id: _id,
          slug: _slug,
          site: _site,
          url: _url,
          problem: _problem,
          ...settings
        } = current.chatbot;
        base = settings;
      } else {
        const row = await findSite(userId, site.id);
        base = defaultSiteChatbotSettings('site' in row ? row.site.site_title : site.subdomain);
      }

      let notebookIds = base.notebook_ids;
      if (args.notebooks) {
        const resolved = resolveNotebooks(args.notebooks, current.notebooks);
        if (!resolved.ok) return { error: resolved.message, note: 'Nichts ist gespeichert.' };
        notebookIds = resolved.ids;
      }
      const next = {
        enabled: args.eingeschaltet ?? base.enabled,
        name: args.name ?? base.name,
        greeting: args.begruessung ?? base.greeting,
        suggestions: args.vorschlaege ?? base.suggestions,
        voice: args.stimme ?? base.voice,
        model: args.modell ?? base.model,
        instructions: args.anweisungen ?? base.instructions,
        notebook_ids: notebookIds,
        show_launcher: args.knopf_auf_jeder_seite ?? base.show_launcher,
        embed_origins: base.embed_origins,
      };
      const parsed = siteChatbotSettingsSchema.safeParse(next);
      if (!parsed.success) {
        return {
          error: 'invalid',
          issues: parsed.error.issues.map((issue) => {
            const field = String(issue.path[0] ?? '');
            return { path: FIELD_NAMES[field] ?? field, message: issue.message };
          }),
          note: 'Nichts ist gespeichert. Korrigiere die genannten Felder.',
        };
      }

      const saved = await setSiteChatbot(site.id, userId, parsed.data);
      if (!saved.ok) return { error: saved.error, note: 'Nichts ist gespeichert.' };
      const described = describeChatbot(site, saved.response);
      const bot = saved.response.chatbot;
      const where = bot?.url ? ` unter ${bot.url}` : '';
      const note = !bot?.enabled
        ? `Chatbot „${parsed.data.name}“ gespeichert und ausgeschaltet: er antwortet niemandem.`
        : bot.problem
          ? `Chatbot „${parsed.data.name}“ gespeichert, antwortet aber noch nicht: ${SITE_CHATBOT_PROBLEM_MESSAGES[bot.problem]}`
          : `Chatbot „${parsed.data.name}“ gespeichert und antwortet${where}.`;
      groundNote(sourceRegistry, 'Chatbot gespeichert', note);
      return { ok: true, ...described, note };
    },
  });
}

export function makeChatbotRemoveTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Entfernt den Chatbot einer Website samt Einstellungen und Tageszählern; Knopf und <Website>/chat sind sofort weg. Nur Admins der Website. Nur zum endgültigen Entfernen: zum Pausieren chatbot_einrichten mit eingeschaltet=false, dann bleiben die Einstellungen.

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab.`,
    inputSchema: z.object({ site: SITE_REF.optional() }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await chatbotSite(ctx, userId, args.site);
      if ('error' in found) return { error: found.error };
      if (!(await removeSiteChatbot(found.site.id))) {
        return { error: 'Diese Website hat keinen Chatbot.' };
      }
      const note = `Der Chatbot der Website ${found.site.subdomain} ist entfernt; Knopf und Chat-Seite sind weg.`;
      groundNote(sourceRegistry, 'Chatbot entfernt', note);
      return { ok: true, note };
    },
  });
}
