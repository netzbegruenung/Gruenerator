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
const MUTED = 'site:text-[color-mix(in_srgb,var(--site-color-ink)_72%,var(--site-color-ground))]';
const CARD =
  'site:flex site:min-h-11 site:w-full site:items-start site:rounded-[0.75rem] site:border site:border-[color-mix(in_srgb,var(--site-color-ink)_25%,var(--site-color-ground))] site:bg-ground site:p-3 site:text-start site:text-small site:transition-colors site:hover:bg-[color-mix(in_srgb,var(--site-color-accent)_10%,var(--site-color-ground))]';

export const SITE_CHAT_PANEL_ID = 'site-chat-panel';

/** A leaf, drawn inline; decorative only. */
function LeafIcon({ className }: { className: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </svg>
  );
}

export function SiteChatPanel({
  chat,
  links,
  idPrefix,
  headingLevel = 1,
}: {
  chat: SiteChatView;
  links: SiteChatLinks;
  /** Two panels never share a page, but the ids stay distinct per place anyway. */
  idPrefix: string;
  /** The bot name above the greeting; `null` where the surrounding frame already shows it. */
  headingLevel?: 1 | 2 | null;
}) {
  const questionId = `${idPrefix}-frage`;
  const Heading = headingLevel === 2 ? 'h2' : 'h1';
  return (
    <div
      data-site-chat
      data-endpoint={links.chat}
      {...(chat.token ? { 'data-token': chat.token } : {})}
      className="site:mx-auto site:flex site:h-full site:min-h-0 site:w-full site:max-w-[48rem] site:flex-col"
    >
      <div
        data-chat-scroll
        className="site:min-h-0 site:flex-1 site:overflow-y-auto site:px-4 site:py-4 site:sm:px-6"
      >
        {headingLevel !== null && <Heading className="site:sr-only">{chat.name}</Heading>}
        <div
          data-chat-welcome
          className="site:flex site:flex-col site:items-center site:pt-6 site:text-center"
        >
          <div className="site:mb-4 site:flex site:h-16 site:w-16 site:items-center site:justify-center site:rounded-[1rem] site:bg-[color-mix(in_srgb,var(--site-color-accent)_14%,var(--site-color-ground))] site:text-heading">
            <LeafIcon className="site:h-8 site:w-8" />
          </div>
          {headingLevel !== null && (
            // Visual title only: the welcome block hides after the first question, the page
            // heading (below, outside the block) must not hide with it.
            <p
              aria-hidden="true"
              className="site:mb-2 site:font-[family-name:var(--site-font-display)] site:text-[1.75rem] site:leading-[1] site:text-heading"
            >
              {chat.name}
            </p>
          )}
          {chat.greeting && (
            <p className={`site:mb-6 site:max-w-[28rem] ${MUTED}`}>{chat.greeting}</p>
          )}
          {chat.suggestions.length > 0 && (
            <ul
              data-chat-suggestions
              className="site:grid site:w-full site:grid-cols-1 site:gap-2 site:sm:grid-cols-2"
            >
              {chat.suggestions.map((suggestion) => (
                <li key={suggestion} className="site:flex">
                  <button type="button" data-chat-suggestion className={CARD}>
                    {suggestion}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div
          data-chat-log
          role="log"
          aria-live="polite"
          aria-label={`Unterhaltung mit ${chat.name}`}
          className="site:flex site:flex-col site:gap-5"
        />
      </div>
      <div className="site:px-4 site:pb-3 site:sm:px-6">
        <p
          data-chat-notice
          role="alert"
          hidden
          className="site:mb-2 site:rounded-[0.75rem] site:bg-[color-mix(in_srgb,var(--site-color-accent)_14%,var(--site-color-ground))] site:px-3 site:py-2 site:text-small"
        />
        <form
          data-chat-form
          className="site:flex site:items-end site:gap-2 site:rounded-[1rem] site:border-2 site:border-[color-mix(in_srgb,var(--site-color-ink)_55%,var(--site-color-ground))] site:bg-ground site:p-2 site:focus-within:border-focus"
        >
          <label htmlFor={questionId} className="site:sr-only">
            Deine Frage
          </label>
          <textarea
            id={questionId}
            name="question"
            rows={1}
            required
            placeholder="Stell deine Frage …"
            maxLength={SITE_CHATBOT_LIMITS.questionMaxChars}
            className="site:max-h-40 site:min-h-11 site:min-w-0 site:flex-1 site:resize-none site:bg-transparent site:px-2 site:py-2.5 site:outline-none site:placeholder:text-[color-mix(in_srgb,var(--site-color-ink)_65%,var(--site-color-ground))]"
          />
          <button
            type="submit"
            aria-label="Frage senden"
            className="site:flex site:h-11 site:w-11 site:shrink-0 site:items-center site:justify-center site:rounded-pill site:bg-action site:text-action-ink site:disabled:opacity-50"
          >
            <svg
              aria-hidden="true"
              focusable="false"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="site:h-5 site:w-5"
            >
              <path d="m5 12 7-7 7 7" />
              <path d="M12 19V5" />
            </svg>
          </button>
        </form>
        <p data-chat-status role="status" className="site:sr-only" />
        <p className={`site:mt-2 site:text-center site:text-[0.8125rem] ${MUTED}`}>
          {'KI-Chatbot · Antworten können Fehler enthalten · '}
          <a href={links.datenschutz} className="site:underline site:underline-offset-4">
            Datenschutz
          </a>
        </p>
      </div>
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
        className="site:flex site:h-[min(36rem,75dvh)] site:w-[24rem] site:max-w-full site:flex-col site:overflow-clip site:rounded-[1rem] site:shadow-lg"
      >
        <div className="site:flex site:shrink-0 site:items-center site:justify-between site:gap-4 site:px-5 site:pt-3">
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
        <div className="site:min-h-0 site:flex-1">
          <SiteChatPanel
            chat={chat}
            links={links}
            idPrefix="site-chat-launcher"
            headingLevel={null}
          />
        </div>
      </div>
      <a href={links.chat} data-chat-open aria-controls={SITE_CHAT_PANEL_ID} className={BUTTON}>
        {chat.name}
      </a>
    </aside>
  );
}
