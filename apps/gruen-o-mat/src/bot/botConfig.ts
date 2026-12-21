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
  datenschutzPath: string;
  /** The page's signed token; the server answers only with it. */
  token: string;
}

export const BOT_CONFIG_ID = 'bot-config';

const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);

/** Only a path on this site: the values become a link and a fetch target, never `javascript:` or another host. */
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
  const datenschutzPath = sameSitePath(data.datenschutzPath);
  const token = str(data.token);
  if (!name || !chatPath || !datenschutzPath || !token) return null;
  return {
    name,
    greeting: str(data.greeting) ?? '',
    suggestions: Array.isArray(data.suggestions)
      ? data.suggestions.filter((s): s is string => typeof s === 'string')
      : [],
    chatPath,
    datenschutzPath,
    token,
  };
}
