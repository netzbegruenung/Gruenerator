/**
 * Chatbot einer Website (`site_chatbots`): beantwortet Fragen von Besucher*innen aus den
 * Notebooks, die die Inhaber*in dafür freigibt. Zu sehen als Knopf auf jeder Seite und als eigene
 * Seite `grsites.de/<handle>/chat` (bzw. `<eigene-domain>/chat`).
 *
 * Gespeichert werden nur Tageszähler je Website (`site_chatbot_usage_daily`), nie die Fragen.
 */
import { z } from 'zod';

export const SITE_CHATBOT_LIMITS = {
  /** Fragen je Besucher*in (IP) und Chatbot am Tag. */
  perVisitorPerDay: 20,
  /** Fragen je Besucher*in und Chatbot in einer Minute. */
  perVisitorPerMinute: 5,
  /** Fragen je Besucher*in über alle Chatbots am Tag. */
  perVisitorAllBotsPerDay: 60,
  /** Fragen je Chatbot am Tag. */
  perBotPerDay: 300,
  /** Fragen über alle Chatbots einer Inhaber*in am Tag. */
  perOwnerPerDay: 600,
  /** Fragen über alle Chatbots der Instanz am Tag: die harte Kostengrenze. */
  perInstancePerDay: 5000,
  questionMaxChars: 1000,
  notebooksMax: 3,
  suggestionsMax: 4,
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
  unavailable: 'Der Chatbot ist gerade nicht verfügbar.',
} as const;

export const siteChatbotSettingsSchema = z.object({
  enabled: z.boolean(),
  name: z.string().trim().min(1).max(60),
  greeting: z.string().trim().max(300),
  suggestions: z.array(z.string().trim().min(1).max(120)).max(SITE_CHATBOT_LIMITS.suggestionsMax),
  voice: siteChatbotVoiceSchema,
  model: siteChatbotModelSchema,
  instructions: z.string().trim().max(500),
  notebook_ids: z.array(z.string().uuid()).max(SITE_CHATBOT_LIMITS.notebooksMax),
  show_launcher: z.boolean(),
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
  };
}

export const siteChatbotDayCountSchema = z.object({
  day: z.string(),
  questions: z.number().int(),
  unanswered: z.number().int(),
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
  no_notebook: 'Wähle mindestens ein Notebook, aus dem der Chatbot antworten darf.',
  no_ai_consent: 'Der Chatbot braucht deine Einwilligung zur KI-Nutzung (Einstellungen).',
  not_entitled: 'Chatbots sind für dein Konto noch nicht freigeschaltet.',
  instance_off: 'Chatbots sind gerade für alle ausgeschaltet.',
};

export const siteChatbotSchema = siteChatbotSettingsSchema.extend({
  /** Die eigene Seite des Chatbots, `<Website>/chat`; null ohne Sites-Host. */
  url: z.string().nullable(),
  problem: siteChatbotProblemSchema.nullable(),
});
export type SiteChatbot = z.infer<typeof siteChatbotSchema>;

export const siteChatbotResponseSchema = z.object({
  chatbot: siteChatbotSchema.nullable(),
  /** Die eigenen Notebooks der fragenden Person, aus denen sie den Chatbot antworten lassen kann. */
  notebooks: z.array(z.object({ id: z.string(), name: z.string() })),
  /** Die letzten sieben Tage, ältester zuerst; Tage ohne Fragen fehlen. */
  usage: z.array(siteChatbotDayCountSchema),
  limits: z.object({ perBotPerDay: z.number().int() }),
});
export type SiteChatbotResponse = z.infer<typeof siteChatbotResponseSchema>;

/** Body von `POST <Website>/chat`: nur die Frage. Verlauf, Notebook und Modell wählt der Server. */
export const publicSiteChatbotQuestionSchema = z.object({
  question: z.string().trim().min(1).max(SITE_CHATBOT_LIMITS.questionMaxChars),
});
