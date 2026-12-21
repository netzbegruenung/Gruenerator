/**
 * Chatbot (`chatbots`): beantwortet Fragen von Besucher*innen aus den Notebooks, die die
 * Inhaber*in dafür freigibt. Entweder der Chatbot einer Website (Knopf auf jeder Seite und eigene
 * Seite `grsites.de/<handle>/chat`, bzw. `<eigene-domain>/chat`) oder eigenständig unter
 * `grsites.de/bot/<name>-<kürzel>`, einbettbar per iframe von den eingetragenen Domains.
 *
 * Gespeichert werden nur Tageszähler je Chatbot (`chatbot_usage_daily`), nie die Fragen.
 */
import { z } from 'zod';

export const SITE_CHATBOT_LIMITS = {
  /** Fragen je Besucher*in (IP) und Chatbot am Tag. */
  perVisitorPerDay: 20,
  /** Fragen je Besucher*in und Chatbot in einer Minute. */
  perVisitorPerMinute: 5,
  /** Fragen je Besucher*in über alle Chatbots am Tag. */
  perVisitorAllBotsPerDay: 60,
  /** Daumen je Besucher*in (IP) und Chatbot in einer Minute bzw. am Tag; zählen nie als Frage. */
  votesPerVisitorPerMinute: 10,
  votesPerVisitorPerDay: 100,
  /** Fragen je Chatbot am Tag. */
  perBotPerDay: 300,
  /** Fragen je Chatbot in einer Minute, von allen Besucher*innen zusammen. */
  perBotPerMinute: 30,
  /** Antworten, die je Chatbot gleichzeitig laufen dürfen; jede weitere bekommt `botMinute`. */
  runningPerBot: 5,
  /** Probefragen im Editor je Person in einer Minute bzw. am Tag; zählen nie als Besucherfrage. */
  trialsPerMinute: 10,
  trialsPerDay: 100,
  /** Chatbots je Person (Website-Chatbots zählen mit). */
  perOwnerBots: 10,
  /** Domains, von denen ein Chatbot eingebettet werden darf. */
  embedOriginsMax: 10,
  /** Fragen über alle Chatbots einer Inhaber*in am Tag. */
  perOwnerPerDay: 600,
  /** Fragen über alle Chatbots der Instanz am Tag: die harte Kostengrenze. */
  perInstancePerDay: 5000,
  questionMaxChars: 1000,
  /**
   * Freigegebene Notebooks je Chatbot, eigene UND System-Notebooks zusammen: eine Obergrenze, weil
   * jede Quelle eine eigene Suche je Frage kostet und die Antwort aus wenigen Quellen besser wird.
   */
  notebooksMax: 3,
  /** Verlauf einer Folgefrage: so viele Frage-Antwort-Paare, je Text gekürzt (#6811). */
  historyPairsMax: 3,
  historyQuestionMaxChars: 300,
  historyAnswerMaxChars: 600,
  suggestionsMax: 4,
  /** Feste Antworten je Chatbot, und wie lang Frage und Antwort sein dürfen. */
  faqMax: 10,
  faqQuestionMaxChars: 200,
  faqAnswerMaxChars: 1000,
} as const;

/** `assistant`: „Ich bin der KI-Assistent der Website von …“; `first_person`: „Ich setze mich …“. */
export const siteChatbotVoiceSchema = z.enum(['assistant', 'first_person']);
export type SiteChatbotVoice = z.infer<typeof siteChatbotVoiceSchema>;

export const SITE_CHATBOT_VOICE_LABEL: Record<SiteChatbotVoice, string> = {
  assistant: 'KI-Assistent über dich',
  first_person: 'In deinem Namen (Ich-Form)',
};

/**
 * Das Modell, mit dem der Chatbot antwortet — eine kleine, feste Auswahl. Fällt eines aus, antwortet
 * Gemma 4. Welche Lane dahinter steht, entscheidet der Server (`SITE_CHATBOT_MODEL_LANES`).
 */
export const siteChatbotModelSchema = z.enum([
  'gemma_balanced',
  'gemma_eco',
  'mistral_nano',
  'bienenelfe',
]);
export type SiteChatbotModel = z.infer<typeof siteChatbotModelSchema>;

export const SITE_CHATBOT_MODEL_LABEL: Record<SiteChatbotModel, string> = {
  gemma_balanced: 'Gemma 4 – ausgewogen',
  gemma_eco: 'Gemma 4 – spart Strom',
  mistral_nano: 'Mistral Nano – antwortet schnell',
  bienenelfe: 'Bienenelfe – Aleph Alpha, Deutschland',
};

/** What a visitor reads when the Chatbot does not answer a question. */
export const SITE_CHATBOT_MESSAGES = {
  invalid: `Bitte stell eine Frage mit höchstens ${SITE_CHATBOT_LIMITS.questionMaxChars} Zeichen.`,
  visitorDay: 'Du hast heute schon viele Fragen gestellt. Morgen geht es weiter.',
  visitorMinute: 'Einen Moment bitte — du kannst gleich die nächste Frage stellen.',
  botDay: 'Der Chatbot hat sein Tageslimit erreicht. Morgen ist er wieder da.',
  botMinute: 'Der Chatbot wird gerade sehr oft gefragt. Versuch es gleich noch einmal.',
  token: 'Die Seite ist zu lange offen. Lade sie neu und stell deine Frage noch einmal.',
  unavailable: 'Der Chatbot ist gerade nicht verfügbar.',
  voteLimit: 'Danke, das reicht für heute.',
  trialLimit: 'Genug ausprobiert für den Moment. Versuch es gleich noch einmal oder morgen.',
} as const;

/**
 * Eine Domain, von der ein Chatbot eingebettet werden darf, als `https://host[:port]` in
 * Kleinbuchstaben ohne Pfad; `http` nur für localhost/127.0.0.1 (Entwicklung). Alles andere ist
 * `null`. Eine Quelle für Server, Web und Chat-Werkzeuge.
 */
export function normalizeEmbedOrigin(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.username || url.password || url.search || url.hash) return null;
  if (url.pathname !== '/' && url.pathname !== '') return null;
  const host = url.hostname.toLowerCase();
  const local = host === 'localhost' || host === '127.0.0.1';
  if (url.protocol === 'http:' && !local) return null;
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (!host.includes('.') && !local) return null;
  return `${url.protocol}//${host}${url.port ? `:${url.port}` : ''}`;
}

/** Characters no plain e-mail address carries here (one pass, no backtracking). */
const NOT_IN_EMAIL = /[\s:/?#]/;

/**
 * `name@host.tld`: one `@` with something before it, and a dot inside the host with something on
 * both sides. Checked without a regex over the parts: the old pattern backtracked polynomially on
 * long dotted input (CodeQL js/polynomial-redos).
 */
function isContactEmail(value: string): boolean {
  const at = value.indexOf('@');
  if (at < 1 || at !== value.lastIndexOf('@') || NOT_IN_EMAIL.test(value)) return false;
  return value.slice(at + 2, -1).includes('.');
}

/**
 * Wohin der Kontakt-Knopf des Chatbots führt: eine E-Mail-Adresse (mit oder ohne `mailto:`) wird
 * `mailto:<adresse>`, ein Link wird `https://…`; ohne Schema gilt `https://`. Alles andere
 * (`http`, `javascript:`, Zugangsdaten im Link) ist `null`. Eine Quelle für Server, Web und
 * Chat-Werkzeuge.
 */
export function normalizeChatbotContact(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const address = raw.replace(/^mailto:/i, '');
  if (isContactEmail(address)) return `mailto:${address}`;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  if (!url.hostname.includes('.')) return null;
  return url.toString();
}

export const SITE_CHATBOT_CONTACT_MAX = 300;

/**
 * Eine freigegebene Quelle: die Id eines eigenen Notebooks (UUID) oder einer Systemsammlung
 * (`gruene-de-system`, …). Welche Systemsammlungen die Inhaber*in freigeben darf, entscheidet der
 * Server nach ihrer Zielgruppe (DE/AT); hier steht nur die Form.
 */
export const siteChatbotNotebookIdSchema = z
  .string()
  .max(80)
  .regex(/^[a-z0-9][a-z0-9-]*$/i);

/**
 * Eine feste Antwort: die Inhaber*in legt fest, was der Chatbot auf diese Frage sagt (Termine,
 * Sprechstunde, Mitgliedschaft). Sie wird wie eine Quelle eingelesen und gilt als maßgeblich.
 */
export const siteChatbotFaqEntrySchema = z.object({
  question: z.string().trim().min(1).max(SITE_CHATBOT_LIMITS.faqQuestionMaxChars),
  answer: z.string().trim().min(1).max(SITE_CHATBOT_LIMITS.faqAnswerMaxChars),
});
export type SiteChatbotFaqEntry = z.infer<typeof siteChatbotFaqEntrySchema>;

/**
 * Akzentfarbe des Chats (Knöpfe, eigene Fragen, Fokus). Eine feste Auswahl, jede mit weißer Schrift
 * mindestens 4,5:1 (`siteChatbotAppearance.vitest.ts` rechnet nach). Ohne Wahl folgt der Chatbot
 * einer Website deren Farbe, ein eigenständiger nimmt die Grünerator-Farbe.
 */
export const siteChatbotAccentSchema = z.enum(['gruenerator', 'tanne', 'klee', 'dunkelgruen']);
export type SiteChatbotAccent = z.infer<typeof siteChatbotAccentSchema>;

export const SITE_CHATBOT_ACCENTS: Record<SiteChatbotAccent, { label: string; color: string }> = {
  gruenerator: { label: 'Grünerator', color: '#316049' },
  tanne: { label: 'Tanne', color: '#005538' },
  klee: { label: 'Klee', color: '#008939' },
  dunkelgruen: { label: 'Dunkelgrün', color: '#257639' },
};

/** Die Farbe, der der Chatbot einer Website ohne eigene Wahl folgt: die Hauptfarbe ihres Landes. */
export const SITE_CHATBOT_LOCALE_ACCENT: Record<'de-DE' | 'de-AT', SiteChatbotAccent> = {
  'de-DE': 'tanne',
  'de-AT': 'dunkelgruen',
};

export const siteChatbotLauncherSideSchema = z.enum(['right', 'left']);
export type SiteChatbotLauncherSide = z.infer<typeof siteChatbotLauncherSideSchema>;

/** Hell, dunkel oder wie das Gerät: der Parameter `theme` des Einbettungs-Codes. */
export const siteChatbotThemeSchema = z.enum(['light', 'dark', 'auto']);
export type SiteChatbotTheme = z.infer<typeof siteChatbotThemeSchema>;

export const SITE_CHATBOT_LAUNCHER_LABEL_MAX = 40;

/** Aussehen: Farbe, Beschriftung und Seite des Knopfs, Begrüßungsblase. Jedes Feld hat einen Vorgabewert. */
export const siteChatbotAppearanceSchema = z.object({
  accent: siteChatbotAccentSchema.nullable().default(null),
  /** Leer: der Knopf trägt den Namen des Chatbots. */
  launcher_label: z.string().trim().max(SITE_CHATBOT_LAUNCHER_LABEL_MAX).default(''),
  launcher_side: siteChatbotLauncherSideSchema.default('right'),
  /** Die Begrüßung erscheint nach einigen Sekunden als Blase neben dem Knopf. */
  launcher_bubble: z.boolean().default(false),
});
export type SiteChatbotAppearance = z.infer<typeof siteChatbotAppearanceSchema>;

export const DEFAULT_SITE_CHATBOT_APPEARANCE: SiteChatbotAppearance =
  siteChatbotAppearanceSchema.parse({});

export const siteChatbotSettingsSchema = z.object({
  enabled: z.boolean(),
  name: z.string().trim().min(1).max(60),
  greeting: z.string().trim().max(300),
  suggestions: z.array(z.string().trim().min(1).max(120)).max(SITE_CHATBOT_LIMITS.suggestionsMax),
  voice: siteChatbotVoiceSchema,
  model: siteChatbotModelSchema,
  instructions: z.string().trim().max(500),
  notebook_ids: z.array(siteChatbotNotebookIdSchema).max(SITE_CHATBOT_LIMITS.notebooksMax),
  show_launcher: z.boolean(),
  /**
   * Kontakt-Knopf: ein https-Link oder eine E-Mail-Adresse; leer heißt beim Chatbot einer Website
   * „die E-Mail-Adresse der Website“, sonst kein Knopf. Der Server speichert die Form von
   * `normalizeChatbotContact`.
   */
  contact_url: z
    .string()
    .trim()
    .max(SITE_CHATBOT_CONTACT_MAX)
    .refine((v) => v === '' || normalizeChatbotContact(v) !== null, {
      message: 'Bitte einen https-Link oder eine E-Mail-Adresse eintragen.',
    })
    .default(''),
  /**
   * Nur beim Chatbot einer Website: Seiten und Blogartikel der veröffentlichten Website sind eine
   * weitere Quelle (eingelesen beim Veröffentlichen). Fehlt das Feld, bleibt es aus: ein Client,
   * der es nicht kennt, schaltet beim Speichern nichts ein.
   */
  use_site_content: z.boolean().default(false),
  faq: z.array(siteChatbotFaqEntrySchema).max(SITE_CHATBOT_LIMITS.faqMax).default([]),
  /** Domains, von denen der Chatbot eingebettet werden darf; der Server normalisiert sie. */
  embed_origins: z
    .array(z.string().trim().max(200))
    .max(SITE_CHATBOT_LIMITS.embedOriginsMax)
    .default([]),
  /** Fehlt das Feld, gelten die Vorgaben (ein Client, der es nicht kennt). */
  appearance: siteChatbotAppearanceSchema.default(DEFAULT_SITE_CHATBOT_APPEARANCE),
});
export type SiteChatbotSettings = z.infer<typeof siteChatbotSettingsSchema>;

/** Ein neuer Chatbot, bevor jemand etwas einstellt: im Editor wie im Chat und über MCP. */
export function defaultSiteChatbotSettings(siteTitle: string): SiteChatbotSettings {
  return {
    enabled: true,
    name: `Frag ${siteTitle}`.trim().slice(0, 60),
    greeting: '',
    suggestions: [],
    voice: 'assistant',
    model: 'gemma_balanced',
    instructions: '',
    notebook_ids: [],
    show_launcher: true,
    contact_url: '',
    use_site_content: true,
    faq: [],
    embed_origins: [],
    appearance: DEFAULT_SITE_CHATBOT_APPEARANCE,
  };
}

export const siteChatbotDayCountSchema = z.object({
  day: z.string(),
  questions: z.number().int(),
  unanswered: z.number().int(),
  /** Daumen hoch / runter unter den Antworten; nur Zähler. */
  helpful: z.number().int(),
  not_helpful: z.number().int(),
});
export type SiteChatbotDayCount = z.infer<typeof siteChatbotDayCountSchema>;

/**
 * Warum ein eingeschalteter Chatbot gerade nicht antwortet; `null` = er antwortet.
 * Die Website ist nicht veröffentlicht, ein freigegebenes Notebook fehlt, die KI-Einwilligung
 * der Inhaber*in fehlt, oder die Funktion ist für das Konto (noch) nicht freigeschaltet.
 */
export const siteChatbotProblemSchema = z.enum([
  'not_published',
  'no_notebook',
  'no_ai_consent',
  'not_entitled',
  'instance_off',
]);
export type SiteChatbotProblem = z.infer<typeof siteChatbotProblemSchema>;

export const SITE_CHATBOT_PROBLEM_MESSAGES: Record<SiteChatbotProblem, string> = {
  not_published: 'Der Chatbot erscheint, sobald die Website veröffentlicht ist.',
  no_notebook:
    'Wähle mindestens ein Notebook, lege feste Antworten an oder nimm die Inhalte der Website als Quelle.',
  no_ai_consent: 'Der Chatbot braucht deine Einwilligung zur KI-Nutzung (Einstellungen).',
  not_entitled: 'Chatbots sind für dein Konto noch nicht freigeschaltet.',
  instance_off: 'Chatbots sind gerade für alle ausgeschaltet.',
};

/** Die Website, an der ein Chatbot hängt. */
export const siteChatbotSiteSchema = z.object({
  id: z.string(),
  handle: z.string(),
  title: z.string(),
});

export const siteChatbotSchema = siteChatbotSettingsSchema.extend({
  id: z.string(),
  /** `<name>-<kürzel>`: der Teil der Adresse `grsites.de/bot/<slug>`. */
  slug: z.string(),
  /** Die eigene Seite des Chatbots: `<Website>/chat` bei einer Website, sonst `/bot/<slug>`; null ohne Sites-Host. */
  url: z.string().nullable(),
  /** Die Website, an der er hängt; null bei einem eigenständigen Chatbot. */
  site: siteChatbotSiteSchema.nullable(),
  problem: siteChatbotProblemSchema.nullable(),
});
export type SiteChatbot = z.infer<typeof siteChatbotSchema>;

export const siteChatbotResponseSchema = z.object({
  chatbot: siteChatbotSchema.nullable(),
  /** Die eigenen Notebooks der fragenden Person, aus denen sie den Chatbot antworten lassen kann. */
  notebooks: z.array(z.object({ id: z.string(), name: z.string() })),
  /** System-Notebooks (Parteiprogramm, Landesverband …), die zur Zielgruppe der Person passen. */
  system_notebooks: z
    .array(z.object({ id: z.string(), name: z.string(), description: z.string() }))
    .default([]),
  /** Die letzten sieben Tage, ältester zuerst; Tage ohne Fragen fehlen. */
  usage: z.array(siteChatbotDayCountSchema),
  limits: z.object({ perBotPerDay: z.number().int() }),
});
export type SiteChatbotResponse = z.infer<typeof siteChatbotResponseSchema>;

/** Eine Zeile der Chatbot-Übersicht. */
export const chatbotSummarySchema = z.object({
  id: z.string(),
  slug: z.string(),
  url: z.string().nullable(),
  name: z.string(),
  enabled: z.boolean(),
  problem: siteChatbotProblemSchema.nullable(),
  site: siteChatbotSiteSchema.nullable(),
  /** Fragen heute. */
  questions_today: z.number().int(),
});
export type ChatbotSummary = z.infer<typeof chatbotSummarySchema>;

/** Die eigenen Chatbots der Person und die der Websites, auf denen sie Admin ist. */
export const chatbotListResponseSchema = z.object({
  chatbots: z.array(chatbotSummarySchema),
  /** Höchstens so viele Chatbots je Person (`SITE_CHATBOT_LIMITS.perOwnerBots`). */
  limit: z.number().int(),
  /** `https://grsites.de` o. Ä.; null ohne Sites-Host. */
  publicOrigin: z.string().nullable(),
});
export type ChatbotListResponse = z.infer<typeof chatbotListResponseSchema>;

/** Eine frühere Runde im Gespräch: Frage der Besucher*in und die Antwort, die sie gesehen hat. */
export const publicSiteChatbotTurnSchema = z.object({
  question: z.string().trim().min(1).max(SITE_CHATBOT_LIMITS.historyQuestionMaxChars),
  answer: z.string().trim().min(1).max(SITE_CHATBOT_LIMITS.historyAnswerMaxChars),
});
export type PublicSiteChatbotTurn = z.infer<typeof publicSiteChatbotTurnSchema>;

/**
 * Body von `POST <Website>/chat` und `POST /bot/<slug>`: die Frage, die letzten Runden und das
 * Seiten-Zeichen. Notebook und Modell wählt der Server. Der Verlauf kommt vom Browser und wird nie
 * gespeichert: er dient nur dazu, eine Folgefrage zu verstehen (Suchanfrage und Antwortkontext).
 */
export const publicSiteChatbotQuestionSchema = z.object({
  question: z.string().trim().min(1).max(SITE_CHATBOT_LIMITS.questionMaxChars),
  history: z
    .array(publicSiteChatbotTurnSchema)
    .max(SITE_CHATBOT_LIMITS.historyPairsMax)
    .default([]),
  /**
   * „Einfacher erklären“: dieselbe Frage noch einmal, beantwortet in einfacher Sprache. Zählt wie
   * jede Frage.
   */
  simple: z.boolean().default(false),
  /** Das signierte Zeichen der Seite (`data-token`); ohne gültiges antwortet der Chatbot nicht. */
  token: z.string().max(200),
});

/**
 * Body von `POST /api/chatbots/:id/try`: eine Probefrage der Inhaber*in im Editor, mit den
 * gespeicherten Einstellungen, auch vor dem Veröffentlichen und Einschalten. Ohne Seiten-Zeichen,
 * die Sitzung genügt.
 */
export const siteChatbotTrialSchema = publicSiteChatbotQuestionSchema.omit({ token: true });
export type SiteChatbotTrial = z.infer<typeof siteChatbotTrialSchema>;

/** Body von `POST <Chat-Adresse>/vote`: Daumen unter einer Antwort, ohne Text und ohne Bezug zur Frage. */
export const publicSiteChatbotVoteSchema = z.object({
  vote: z.enum(['helpful', 'not_helpful']),
  token: z.string().max(200),
});
export type PublicSiteChatbotVote = z.infer<typeof publicSiteChatbotVoteSchema>;
