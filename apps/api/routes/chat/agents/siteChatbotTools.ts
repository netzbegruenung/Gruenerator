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
  normalizeEmbedOrigin,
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

import { NotebookQdrantHelper } from '../../../database/services/NotebookQdrantHelper.js';
import { mayUseChatbots } from '../../../services/sites/chatbot/botAccess.js';
import {
  audienceOfLocale,
  releasableSystemNotebooks,
} from '../../../services/sites/chatbot/botNotebooks.js';
import {
  accessChatbot,
  createChatbot,
  getChatbot,
  getSiteChatbot,
  listChatbots,
  removeChatbot,
  removeSiteChatbot,
  saveChatbot,
  setSiteChatbot,
} from '../../../services/sites/chatbot/siteChatbots.js';
import { requireSiteRole } from '../../../services/sites/siteAccess.js';
import { findSite } from '../../../services/sites/siteDraftOps.js';
import { getProfileService } from '../../../services/user/ProfileService.js';

import {
  NO_SESSION,
  groundNote,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { SITE_REF, editorPath } from './siteTools.js';

import type { ChatbotRow } from '../../../database/schema/sites.js';

export const CHATBOT_READ_TOOL = 'chatbot_lesen';
export const CHATBOT_SET_TOOL = 'chatbot_einrichten';
export const CHATBOT_REMOVE_TOOL = 'chatbot_entfernen';

type Site = { id: string; subdomain: string };

export const NOT_ENTITLED =
  'Chatbots sind für dieses Konto noch nicht freigeschaltet. Sag das der Person; einrichten kann sie ihn erst nach der Freischaltung.';
const NOT_ADMIN =
  'Den Chatbot einer Website richten nur ihre Admins ein. Die Person ist dort nicht Admin.';

const CHATBOT_REF = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .describe('Name oder Kürzel (slug) eines eigenen Chatbots; Vorrang vor site');

type Target =
  | { kind: 'bot'; row: ChatbotRow; site: Site | null }
  | { kind: 'site'; site: Site }
  | { kind: 'none' }
  | { error: string };

/** The chatbot a name or slug means, among the caller's own. */
async function findChatbot(
  userId: string,
  ref: string
): Promise<{ id: string } | { error: string }> {
  const { chatbots } = await listChatbots(userId);
  const needle = ref.trim().toLowerCase();
  const list = () => chatbots.map((b) => `„${b.name}“ (${b.slug})`).join(', ') || 'noch keiner';
  const exact = chatbots.find((b) => b.slug.toLowerCase() === needle || b.id === ref.trim());
  if (exact) return exact;
  const byName = chatbots.filter((b) => b.name.trim().toLowerCase() === needle);
  if (byName.length === 1) return byName[0]!;
  if (byName.length > 1) {
    return {
      error: `Mehrere Chatbots heißen „${ref}“. Nimm das Kürzel: ${byName.map((b) => b.slug).join(', ')}.`,
    };
  }
  return { error: `Kein Chatbot „${ref}“. Eigene Chatbots: ${list()}.` };
}

/**
 * What a call means, after the checks the settings routes make. Precedence: `chatbot`, then
 * `site`, then the website open in the editor; without any, `none`.
 */
async function resolveTarget(
  ctx: PersonalToolCtx,
  userId: string,
  args: { chatbot?: string | undefined; site?: string | undefined }
): Promise<Target> {
  if (!(await mayUseChatbots(userId))) return { error: NOT_ENTITLED };
  if (args.chatbot) {
    const found = await findChatbot(userId, args.chatbot);
    if ('error' in found) return found;
    const access = await accessChatbot(found.id, userId);
    if (!access.ok) {
      return {
        error:
          access.reason === 'forbidden'
            ? NOT_ADMIN
            : `Diesen Chatbot gibt es nicht (mehr) oder er gehört der Person nicht.`,
      };
    }
    return {
      kind: 'bot',
      row: access.row,
      site: access.site ? { id: access.site.id, subdomain: access.site.handle } : null,
    };
  }
  const scope = ctx.state.siteScope;
  let site: Site;
  if (args.site) {
    const found = await findSite(userId, args.site);
    if ('error' in found) return found;
    site = found.site;
  } else if (scope) {
    site = { id: scope.siteId, subdomain: scope.subdomain };
  } else {
    return { kind: 'none' };
  }
  const access = await requireSiteRole(site.id, userId, 'admin');
  if (access === 'not_found') return { error: 'Diese Website gibt es nicht (mehr).' };
  if (access === 'forbidden') return { error: NOT_ADMIN };
  return { kind: 'site', site };
}

/** The data of a resolved target; null for `none`. */
async function dataOf(target: Extract<Target, { kind: 'bot' | 'site' }>, userId: string) {
  return target.kind === 'site'
    ? getSiteChatbot(target.site.id, userId)
    : getChatbot(target.row.id, userId);
}

/** The person's releasable notebooks, as the settings list them (own, not blocked). */
async function ownNotebooks(userId: string): Promise<{ id: string; name: string }[]> {
  const own = await new NotebookQdrantHelper().getUserNotebookCollectionsLight(userId);
  return own
    .filter((n) => n.moderation === 'ok')
    .map((n) => ({ id: n.id, name: n.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** The System notebooks the person's audience (DE/AT) may release, as the settings list them. */
async function systemNotebooks(userId: string): Promise<{ id: string; name: string }[]> {
  const profile = await getProfileService().getProfileById(userId);
  return releasableSystemNotebooks(audienceOfLocale(profile?.locale)).map(({ id, name }) => ({
    id,
    name,
  }));
}

/** The editor; the Chatbot sits there under Einstellungen → Chatbot. */
const settingsLink = (site: Site) => editorPath(site.subdomain);

const berlinToday = () =>
  new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date());

/** What the model needs to talk about the Chatbot, in the words of the settings. */
export function describeChatbot(site: Site | null, data: SiteChatbotResponse) {
  const today = data.usage.find((day) => day.day === berlinToday());
  const nutzung = {
    heute: today?.questions ?? 0,
    tageslimit: data.limits.perBotPerDay,
    sieben_tage_fragen: data.usage.reduce((sum, day) => sum + day.questions, 0),
    sieben_tage_ohne_antwort: data.usage.reduce((sum, day) => sum + day.unanswered, 0),
    sieben_tage_hilfreich: data.usage.reduce((sum, day) => sum + day.helpful, 0),
    sieben_tage_nicht_hilfreich: data.usage.reduce((sum, day) => sum + day.not_helpful, 0),
  };
  const own = data.notebooks.map((n) => ({ id: n.id, name: n.name }));
  const system = data.system_notebooks.map((n) => ({ id: n.id, name: n.name }));
  const available = [...own, ...system];
  const bot = data.chatbot;
  const base = {
    website: bot?.site?.title ?? site?.subdomain ?? null,
    verfuegbare_notebooks: own,
    verfuegbare_system_notebooks: system,
    ...(site ? { editor_link: settingsLink(site) } : {}),
  };
  if (!bot) {
    return {
      ...base,
      eingerichtet: false,
      note:
        own.length === 0
          ? 'Kein Chatbot eingerichtet, und die Person hat noch kein eigenes Notebook. Ein Chatbot antwortet aus eigenen Notebooks und aus System-Notebooks (verfuegbare_system_notebooks, z. B. das Parteiprogramm): beides ist möglich.'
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
    kuerzel: bot.slug,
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
    kontakt: bot.contact_url,
    ...(bot.site ? { website_als_quelle: bot.use_site_content } : {}),
    feste_antworten: bot.faq.map((e) => ({ frage: e.question, antwort: e.answer })),
    link: bot.url,
    ...(bot.url ? { chat_seite: bot.url } : {}),
    einbetten_auf: bot.embed_origins,
    nutzung,
  };
}

/** The ready-made iframe for a bot's page. */
export const iframeSnippet = (url: string, name: string) =>
  `<iframe src="${url}" title="${name.replace(/"/g, '&quot;')}" style="width:100%;height:600px;border:0" allow="clipboard-write" loading="lazy"></iframe>`;

export function makeChatbotReadTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Liest einen Chatbot der Person (Sites, grsites.de): eigenständig (ohne Website, unter grsites.de/bot/<Name>-<Kürzel>, auch als iframe einbettbar) oder der einer eigenen Website. Ohne chatbot und site (und ohne geöffnete Website): die Liste aller eigenen Chatbots mit Name, link, eingeschaltet, website und Fragen heute. Mit chatbot (Name oder Kürzel) oder site: ob er eingeschaltet ist und antwortet (sonst "grund"), Name, Begrüßung, Vorschläge, Stimme, Modell, Anweisungen, freigegebene Notebooks, Knopf auf jeder Seite, link, einbetten_auf (Domains, die ihn einbetten dürfen) und die Fragen heute und in den letzten sieben Tagen. Dazu "verfuegbare_notebooks": die eigenen Notebooks, aus denen er antworten kann.

NUTZE vor jedem chatbot_einrichten und wenn die Person wissen will, wie ihr Chatbot steht oder wie oft er gefragt wurde. Die Fragen selbst werden nie gespeichert, nur Tageszähler.`,
    inputSchema: z.object({ chatbot: CHATBOT_REF.optional(), site: SITE_REF.optional() }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const target = await resolveTarget(ctx, userId, args);
      if ('error' in target) return { error: target.error };
      if (target.kind === 'none') {
        const list = await listChatbots(userId);
        groundNote(sourceRegistry, 'Chatbots der Person', 'Chatbots gelesen.');
        return {
          chatbots: list.chatbots.map((b) => ({
            name: b.name,
            kuerzel: b.slug,
            link: b.url,
            eingeschaltet: b.enabled,
            antwortet: b.enabled && b.problem === null,
            website: b.site?.title ?? null,
            heute: b.questions_today,
          })),
          hoechstens: list.limit,
          hinweis:
            list.chatbots.length === 0
              ? 'Noch kein Chatbot. chatbot_einrichten ohne chatbot und site legt einen eigenständigen an (name nötig).'
              : 'Für Einstellungen und Zahlen eines Chatbots chatbot (Name oder Kürzel) angeben.',
        };
      }
      const data = await dataOf(target, userId);
      const site = target.site;
      const result = describeChatbot(
        site,
        data ?? {
          chatbot: null,
          notebooks: [],
          system_notebooks: [],
          usage: [],
          limits: { perBotPerDay: 0 },
        }
      );
      groundNote(
        sourceRegistry,
        `Chatbot von ${site?.subdomain ?? data?.chatbot?.name ?? ''}`.trim(),
        'Chatbot gelesen.'
      );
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
            ? `Mehrere Notebooks heißen „${ref}“. Nimm die Id. Zur Auswahl: ${list}.`
            : `Kein Notebook „${ref}“ zur Auswahl. Ein Chatbot antwortet nur aus eigenen Notebooks und freigebbaren System-Notebooks: ${list}.`,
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
  contact_url: 'kontakt',
  use_site_content: 'website_als_quelle',
  faq: 'feste_antworten',
};

export function makeChatbotSetTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Richtet einen Chatbot ein oder ändert ihn. Er beantwortet Fragen von Besucher*innen, nur aus den Notebooks, die hier freigegeben werden, mit Quellen. Drei Wege: ohne chatbot und site (und ohne geöffnete Website) entsteht ein eigenständiger Chatbot ohne Website (name ist dann Pflicht), erreichbar unter grsites.de/bot/<Name>-<Kürzel> und per iframe einbettbar; mit chatbot (Name oder Kürzel) ändert sich ein bestehender; mit site der Chatbot dieser Website (Knopf auf jeder Seite und <Website>/chat, sobald sie veröffentlicht ist). Eigenständige nur die Inhaber*in, der einer Website nur ihre Admins. Nur die genannten Felder ändern sich; ein neuer Chatbot bekommt für den Rest die Vorgaben (eingeschaltet, Stimme assistant, Modell gemma_balanced, Knopf auf jeder Seite).

Felder:
- "notebooks": Ids oder Namen aus "verfuegbare_notebooks" (eigene) und "verfuegbare_system_notebooks" (Parteiprogramm, Landesverband … für das Land der Person) von chatbot_lesen, zusammen höchstens ${SITE_CHATBOT_LIMITS.notebooksMax}; die Liste ersetzt die bisherige. ALLES in diesen Notebooks kann Besucher*innen als Quelle gezeigt werden: nenne der Person vorher, welche du freigibst. Ohne Notebook, feste Antworten oder Website als Quelle antwortet der Chatbot nicht.
- "einbetten_auf": Domains, die den Chatbot per iframe einbetten dürfen, z. B. "https://beispiel.de" (nur Domain, ohne Pfad; die Liste ersetzt die bisherige, höchstens ${SITE_CHATBOT_LIMITS.embedOriginsMax}). Die Antwort enthält dann das fertige iframe.
- "eingeschaltet": false nimmt ihn vom Netz, die Einstellungen bleiben.
- "name" (höchstens 60 Zeichen), "begruessung" (erster Satz im Chat, höchstens 300), "vorschlaege" (bis zu ${SITE_CHATBOT_LIMITS.suggestionsMax} Beispielfragen, je höchstens 120 Zeichen; die Liste ersetzt die bisherige).
- "stimme": "assistant" (spricht als KI-Assistent über die Person) oder "first_person" (spricht in ihrem Namen, Ich-Form).
- "modell": "gemma_balanced" (Gemma 4, ausgewogen; Vorgabe), "gemma_eco" (Gemma 4, spart Strom), "mistral_nano" (antwortet schnell) oder "bienenelfe" (Aleph Alpha, Deutschland). Fällt eines aus, antwortet Gemma 4.
- "anweisungen": Hinweise zu Ton und Schwerpunkten, höchstens 500 Zeichen. Kein Wissen hineinschreiben: Fakten kommen nur aus den Notebooks.
- "knopf_auf_jeder_seite": false zeigt keinen Knopf (nur bei Chatbots einer Website wirksam).
- "kontakt": wohin der Kontakt-Knopf im Chat führt, ein https-Link (z. B. Kontaktseite) oder eine E-Mail-Adresse; "" entfernt ihn. Leer nimmt der Chatbot einer Website die E-Mail-Adresse der Website. Besucher*innen sehen den Knopf, wenn der Chatbot etwas nicht beantworten kann.
- "website_als_quelle": nur beim Chatbot einer Website; true liest Seiten und Blogartikel der veröffentlichten Website als weitere Quelle ein (zählt nicht zu den Notebooks; ein neuer Website-Chatbot hat es an). Damit antwortet er auch ganz ohne Notebook.
- "feste_antworten": bis zu ${SITE_CHATBOT_LIMITS.faqMax} Paare {frage, antwort}, die der Chatbot als maßgeblich nimmt (Sprechstunde, Termine, Mitgliedschaft); die Liste ersetzt die bisherige, [] entfernt alle.

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab. Die Antwort sagt, ob er antwortet, und sonst warum nicht.`,
    inputSchema: z.object({
      chatbot: CHATBOT_REF.optional(),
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
      kontakt: z.string().optional().describe('https-Link oder E-Mail-Adresse; "" entfernt'),
      website_als_quelle: z.boolean().optional(),
      feste_antworten: z
        .array(z.object({ frage: z.string(), antwort: z.string() }))
        .optional()
        .describe('Frage-Antwort-Paare, ersetzt die bisherige Liste'),
      einbetten_auf: z.array(z.string()).optional().describe('Domains, die einbetten dürfen'),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const target = await resolveTarget(ctx, userId, args);
      if ('error' in target) return { error: target.error };
      if (target.kind === 'none' && !args.name?.trim()) {
        return {
          error:
            'Ein Chatbot ohne Website braucht einen Namen (name). Oder site angeben, dann entsteht der Chatbot dieser Website.',
          note: 'Nichts ist gespeichert.',
        };
      }

      const current = target.kind === 'none' ? null : await dataOf(target, userId);
      const available = [
        ...(current?.notebooks ?? (await ownNotebooks(userId))),
        ...(current?.system_notebooks ?? (await systemNotebooks(userId))),
      ];
      let base: SiteChatbotSettings;
      if (current?.chatbot) {
        const {
          id: _id,
          slug: _slug,
          site: _site,
          url: _url,
          problem: _problem,
          ...settings
        } = current.chatbot;
        base = settings;
      } else if (target.kind === 'site') {
        const row = await findSite(userId, target.site.id);
        base = defaultSiteChatbotSettings(
          'site' in row ? row.site.site_title : target.site.subdomain
        );
      } else {
        base = defaultSiteChatbotSettings(args.name!.trim());
      }

      let notebookIds = base.notebook_ids;
      if (args.notebooks) {
        const resolved = resolveNotebooks(args.notebooks, available);
        if (!resolved.ok) return { error: resolved.message, note: 'Nichts ist gespeichert.' };
        notebookIds = resolved.ids;
      }
      let embedOrigins = base.embed_origins;
      if (args.einbetten_auf) {
        const bad = args.einbetten_auf.filter((raw) => !normalizeEmbedOrigin(raw));
        if (bad.length > 0) {
          return {
            error: `Keine gültige Domain: ${bad.map((b) => `„${b}“`).join(', ')}. Nur Domain, ohne Pfad, z. B. https://beispiel.de.`,
            note: 'Nichts ist gespeichert.',
          };
        }
        embedOrigins = [
          ...new Set(args.einbetten_auf.map((raw) => normalizeEmbedOrigin(raw) as string)),
        ];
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
        contact_url: args.kontakt ?? base.contact_url,
        use_site_content: args.website_als_quelle ?? base.use_site_content,
        faq: args.feste_antworten
          ? args.feste_antworten.map((e) => ({ question: e.frage, answer: e.antwort }))
          : base.faq,
        embed_origins: embedOrigins,
        // Das Werkzeug stellt das Aussehen nicht ein: es bleibt, wie es im Editor steht.
        appearance: base.appearance,
      };
      const parsed = siteChatbotSettingsSchema.safeParse(next);
      if (!parsed.success) {
        return {
          error: 'invalid',
          issues: parsed.error.issues.map((issue) => {
            const field = String(issue.path[0] ?? '');
            return {
              path: field === 'embed_origins' ? 'einbetten_auf' : (FIELD_NAMES[field] ?? field),
              message: issue.message,
            };
          }),
          note: 'Nichts ist gespeichert. Korrigiere die genannten Felder.',
        };
      }

      const saved =
        target.kind === 'site'
          ? await setSiteChatbot(target.site.id, userId, parsed.data)
          : target.kind === 'bot'
            ? await saveChatbot(target.row, userId, parsed.data)
            : await createChatbot(userId, parsed.data);
      if (!saved.ok) return { error: saved.error, note: 'Nichts ist gespeichert.' };
      const site = target.kind === 'none' ? null : target.site;
      const described = describeChatbot(site, saved.response);
      const bot = saved.response.chatbot;
      const where = bot?.url ? ` unter ${bot.url}` : '';
      let note = !bot?.enabled
        ? `Chatbot „${parsed.data.name}“ gespeichert und ausgeschaltet: er antwortet niemandem.`
        : bot.problem
          ? `Chatbot „${parsed.data.name}“ gespeichert, antwortet aber noch nicht: ${SITE_CHATBOT_PROBLEM_MESSAGES[bot.problem]}`
          : `Chatbot „${parsed.data.name}“ gespeichert und antwortet${where}.`;
      let iframe: string | undefined;
      if (bot?.url && bot.embed_origins.length > 0) {
        iframe = iframeSnippet(bot.url, bot.name);
        note += ` Einbetten auf ${bot.embed_origins.join(', ')}: ${iframe}`;
      }
      groundNote(sourceRegistry, 'Chatbot gespeichert', note);
      return { ok: true, ...described, ...(iframe ? { iframe } : {}), note };
    },
  });
}

export function makeChatbotRemoveTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Entfernt einen Chatbot (chatbot: Name oder Kürzel, oder site: der einer Website) samt Einstellungen und Tageszählern; Knopf, <Website>/chat bzw. grsites.de/bot/… sind sofort weg, eingebettete iframes zeigen nichts mehr. Eigenständige nur die Inhaber*in, der einer Website nur ihre Admins. Nur zum endgültigen Entfernen: zum Pausieren chatbot_einrichten mit eingeschaltet=false, dann bleiben die Einstellungen.

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab.`,
    inputSchema: z.object({ chatbot: CHATBOT_REF.optional(), site: SITE_REF.optional() }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const target = await resolveTarget(ctx, userId, args);
      if ('error' in target) return { error: target.error };
      if (target.kind === 'none') {
        return { error: 'Welcher Chatbot? Gib chatbot (Name oder Kürzel) oder site an.' };
      }
      const removed =
        target.kind === 'site'
          ? await removeSiteChatbot(target.site.id)
          : await removeChatbot(target.row.id);
      if (!removed) return { error: 'Diesen Chatbot gibt es nicht (mehr).' };
      const what =
        target.kind === 'site' ? `der Website ${target.site.subdomain}` : `„${target.row.name}“`;
      const note = `Der Chatbot ${what} ist entfernt; Knopf, Chat-Seite und eingebettete iframes sind weg.`;
      groundNote(sourceRegistry, 'Chatbot entfernt', note);
      return { ok: true, note };
    },
  });
}
