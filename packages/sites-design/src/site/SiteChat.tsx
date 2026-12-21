/** @jsxRuntime automatic @jsxImportSource react */
import { SITE_CHATBOT_LIMITS } from '@gruenerator/contracts';

/**
 * The Chatbot of a Website as the public page shows it: a floating button on every page and its
 * own page `<Website>/chat`. The markup is complete without script; `client/siteChat.ts` wires
 * the form to `POST <Website>/chat` and the button to the panel. Without script the button is a
 * plain link to the chat page.
 */
export interface SiteChatView {
  name: string;
  greeting: string;
  suggestions: readonly string[];
  /** The floating button on every page. */
  launcher: boolean;
  /** Signed page token the script sends with each question (`data-token`); set per render. */
  token?: string;
}

export interface SiteChatLinks {
  /** `<Website>/chat`: the chat page, and where questions are posted. */
  chat: string;
  datenschutz: string;
}

const BUTTON =
  'site:inline-flex site:min-h-11 site:items-center site:rounded-pill site:bg-action site:px-5 site:font-[700] site:text-action-ink site:underline-offset-4 site:hover:underline';
const CHIP =
  'site:min-h-11 site:rounded-pill site:border-2 site:border-current site:px-4 site:text-start site:underline-offset-4 site:hover:underline';

export const SITE_CHAT_PANEL_ID = 'site-chat-panel';

export function SiteChatPanel({
  chat,
  links,
  idPrefix,
  fill = false,
}: {
  chat: SiteChatView;
  links: SiteChatLinks;
  /** Two panels never share a page, but the ids stay distinct per place anyway. */
  idPrefix: string;
  /** The panel takes the height of its parent and the log scrolls (the bare Chatbot page). */
  fill?: boolean;
}) {
  const questionId = `${idPrefix}-frage`;
  return (
    <div
      data-site-chat
      data-endpoint={links.chat}
      {...(chat.token ? { 'data-token': chat.token } : {})}
      className={`site:flex site:flex-col site:gap-4${fill ? ' site:h-full site:min-h-0' : ''}`}
    >
      <div
        data-chat-log
        role="log"
        aria-live="polite"
        aria-label={`Unterhaltung mit ${chat.name}`}
        className={`site:flex site:flex-col site:gap-4${fill ? ' site:min-h-0 site:flex-1 site:overflow-y-auto' : ''}`}
      >
        {chat.greeting && <p data-chat-from="bot">{chat.greeting}</p>}
      </div>
      {chat.suggestions.length > 0 && (
        <ul data-chat-suggestions className="site:flex site:flex-wrap site:gap-2">
          {chat.suggestions.map((suggestion) => (
            <li key={suggestion}>
              <button type="button" data-chat-suggestion className={CHIP}>
                {suggestion}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form data-chat-form className="site:flex site:flex-col site:gap-2">
        <label htmlFor={questionId} className="site:font-[700]">
          Deine Frage
        </label>
        <textarea
          id={questionId}
          name="question"
          rows={2}
          required
          maxLength={SITE_CHATBOT_LIMITS.questionMaxChars}
          className="site:w-full site:rounded-card site:border-2 site:border-current site:bg-ground site:px-3 site:py-2"
        />
        <p data-chat-status role="status" className="site:min-h-6" />
        <div>
          <button type="submit" className={BUTTON}>
            Fragen
          </button>
        </div>
      </form>
      <p className="site:text-sm">
        {'KI-Chatbot · Antworten können Fehler enthalten · '}
        <a href={links.datenschutz} className="site:underline site:underline-offset-4">
          Datenschutz
        </a>
      </p>
    </div>
  );
}

/** The floating button and its panel; script opens the panel, without script it links the page. */
export function SiteChatLauncher({ chat, links }: { chat: SiteChatView; links: SiteChatLinks }) {
  return (
    <aside
      aria-label="Chatbot"
      data-site-chat-launcher
      data-ground="paper"
      className="site:fixed site:end-4 site:bottom-4 site:z-40 site:flex site:max-w-[calc(100vw-2rem)] site:flex-col site:items-end site:gap-3"
    >
      <div
        id={SITE_CHAT_PANEL_ID}
        role="dialog"
        aria-label={chat.name}
        hidden
        data-chat-panel
        data-ground="surface"
        className="site:max-h-[70dvh] site:w-[24rem] site:max-w-full site:overflow-y-auto site:rounded-card site:p-5 site:shadow-lg"
      >
        <div className="site:mb-4 site:flex site:items-center site:justify-between site:gap-4">
          <h2 className="site:text-[1.25rem] site:text-heading">{chat.name}</h2>
          <button
            type="button"
            data-chat-close
            aria-label="Chat schließen"
            className="site:min-h-11 site:min-w-11 site:rounded-pill site:text-[1.5rem]"
          >
            ×
          </button>
        </div>
        <SiteChatPanel chat={chat} links={links} idPrefix="site-chat-launcher" />
      </div>
      <a href={links.chat} data-chat-open aria-controls={SITE_CHAT_PANEL_ID} className={BUTTON}>
        {chat.name}
      </a>
    </aside>
  );
}
