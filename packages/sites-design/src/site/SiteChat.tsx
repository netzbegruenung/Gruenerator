/** @jsxRuntime automatic @jsxImportSource react */
import { type SiteChatbotAccent, type SiteChatbotLauncherSide } from '@gruenerator/contracts';

/**
 * The Chatbot of a Website as the public page shows it: a floating button on every page and its
 * own page `<Website>/chat`. The chat itself is the Grün-O-Mat's chat (`apps/gruen-o-mat`,
 * entry `src/bot/main.tsx`) on `<Website>/chat?embed=1`, framed from the same origin, so its
 * stylesheet never meets the Website's. `client/siteChat.ts` opens the panel and loads the frame
 * on first open; without script the button is a plain link to the chat page.
 */
export interface SiteChatView {
  name: string;
  greeting: string;
  suggestions: readonly string[];
  /** The floating button on every page. */
  launcher: boolean;
  /** Signed page token the chat sends with each question; set where the chat itself renders. */
  token?: string;
  /** Where „Kontakt aufnehmen“ leads (`https://…` or `mailto:…`); null: no such link. */
  contact?: string | null;
  /** The chat's accent; null: the Grünerator's. A Website's page passes its own colour. */
  accent?: SiteChatbotAccent | null;
  /** The floating button's label; empty or absent: the Chatbot's name. */
  launcherLabel?: string;
  launcherSide?: SiteChatbotLauncherSide;
  /** Shows the greeting as a bubble beside the button after a few seconds. */
  bubble?: boolean;
}

export interface SiteChatLinks {
  /** `<Website>/chat`: the chat page, and where questions are posted. */
  chat: string;
  datenschutz: string;
}

/** The chat without the Website around it: what the frames load. */
export function siteChatEmbedSrc(chatPath: string): string {
  return `${chatPath}?embed=1`;
}

const BUTTON =
  'site:inline-flex site:min-h-11 site:items-center site:rounded-pill site:bg-action site:px-5 site:font-[700] site:text-action-ink site:underline-offset-4 site:hover:underline';
const FRAME = 'site:block site:size-full site:border-0';

export const SITE_CHAT_PANEL_ID = 'site-chat-panel';

/** The chat page of a Website: the chat in a frame filling the space below the header. */
export function SiteChatFrame({ chat, links }: { chat: SiteChatView; links: SiteChatLinks }) {
  return (
    <>
      <h1 className="site:sr-only">{chat.name}</h1>
      <iframe
        title={chat.name}
        src={siteChatEmbedSrc(links.chat)}
        className={`${FRAME} site:rounded-[1rem]`}
      />
    </>
  );
}

/** What the bubble says when the Chatbot has no greeting of its own. */
export const SITE_CHAT_BUBBLE_FALLBACK = 'Hallo! Frag mich, was du wissen willst.';

/**
 * The floating button and its panel; script opens the panel, without script it links the page.
 * Below `sm` the open panel fills the screen. The optional bubble shows the greeting after a few
 * seconds (`client/siteChat.ts`); it stays hidden without script.
 */
export function SiteChatLauncher({ chat, links }: { chat: SiteChatView; links: SiteChatLinks }) {
  const left = chat.launcherSide === 'left';
  const label = chat.launcherLabel?.trim() || chat.name;
  return (
    <aside
      aria-label="Chatbot"
      data-site-chat-launcher
      data-ground="paper"
      className={`site:pointer-events-none site:fixed site:bottom-4 site:z-40 site:flex site:bg-transparent site:max-w-[calc(100vw-2rem)] site:flex-col site:gap-3 ${
        left ? 'site:start-4 site:items-start' : 'site:end-4 site:items-end'
      }`}
    >
      <div
        id={SITE_CHAT_PANEL_ID}
        role="dialog"
        aria-label={chat.name}
        hidden
        data-chat-panel
        data-ground="surface"
        className="site:pointer-events-auto site:flex site:h-[min(40rem,80dvh)] site:w-[26rem] site:max-w-full site:flex-col site:overflow-clip site:rounded-[1rem] site:shadow-lg site:max-sm:fixed site:max-sm:inset-0 site:max-sm:h-dvh site:max-sm:w-full site:max-sm:rounded-none site:max-sm:pb-[env(safe-area-inset-bottom)] site:max-sm:pt-[env(safe-area-inset-top)]"
      >
        <div className="site:flex site:shrink-0 site:items-center site:justify-between site:gap-4 site:ps-5 site:pe-2 site:pt-2">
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
          {/* Loaded on first open: a page view does not load the chat. */}
          <iframe title={chat.name} data-src={siteChatEmbedSrc(links.chat)} className={FRAME} />
        </div>
      </div>
      {chat.bubble && (
        <div
          data-chat-bubble
          hidden
          data-ground="surface"
          className="site:pointer-events-auto site:flex site:max-w-[18rem] site:items-start site:gap-1 site:rounded-[1rem] site:py-2 site:ps-4 site:pe-1 site:shadow-lg site:motion-safe:animate-[site-chat-bubble_200ms_ease-out]"
        >
          <p className="site:py-2">{chat.greeting.trim() || SITE_CHAT_BUBBLE_FALLBACK}</p>
          <button
            type="button"
            data-chat-bubble-close
            aria-label="Hinweis schließen"
            className="site:min-h-11 site:min-w-11 site:shrink-0 site:rounded-pill site:text-[1.25rem]"
          >
            ×
          </button>
        </div>
      )}
      <a
        href={links.chat}
        data-chat-open
        aria-controls={SITE_CHAT_PANEL_ID}
        className={`${BUTTON} site:pointer-events-auto site:shadow-lg site:ring-2 site:ring-[#fff] site:max-sm:aria-expanded:hidden`}
      >
        {label}
      </a>
    </aside>
  );
}
