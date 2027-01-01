/**
 * What the grsites page tells the Chatbot app: written by `BotDocument`
 * (`packages/sites-design`) as a JSON data block, read once at start.
 */
export interface BotConfig {
  name: string;
  greeting: string;
  suggestions: string[];
  /** Where questions are posted: `/bot/<slug>` or `<Website>/chat`. */
  chatPath: string;
  /** The page's signed token; the server answers only with it. A refusal may renew it. */
  token: string;
  /** Whether the page's footer carries a contact link (`BOT_CONTACT_LINK_ID`). */
  hasContact: boolean;
  /** `?theme=` of the embedding page: the server sets dark itself, the app resolves `auto`. */
  theme: 'light' | 'dark' | 'auto';
}

/** Id of the server-rendered contact link in the footer (`BotDocument`). */
export const BOT_CONTACT_LINK_ID = 'bot-contact';

/** Id of the server-rendered privacy link in the footer; the note before the first question opens it. */
export const BOT_PRIVACY_LINK_ID = 'bot-privacy';

export const BOT_CONFIG_ID = 'bot-config';

const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** Only a path on this site: it becomes the fetch target, never another host. */
const SAME_SITE_PATH = /^\/(?!\/)[^\s\\]*$/;
const sameSitePath = (value: unknown): string | null => {
  const path = str(value);
  return path !== null && SAME_SITE_PATH.test(path) ? path : null;
};

export function readBotConfig(doc: Document): BotConfig | null {
  const raw = doc.getElementById(BOT_CONFIG_ID)?.textContent;
  if (!raw) return null;
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  const name = str(data.name);
  const chatPath = sameSitePath(data.chatPath);
  const token = str(data.token);
  if (!name || !chatPath || !token) return null;
  return {
    name,
    greeting: str(data.greeting) ?? '',
    suggestions: Array.isArray(data.suggestions)
      ? data.suggestions.filter((s): s is string => typeof s === 'string')
      : [],
    chatPath,
    token,
    hasContact: data.hasContact === true,
    theme: data.theme === 'dark' || data.theme === 'auto' ? data.theme : 'light',
  };
}
