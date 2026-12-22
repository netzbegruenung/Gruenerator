/** @jsxRuntime automatic @jsxImportSource react */
import { DEFAULT_SITE_VARIANT, type SiteChatbotTheme } from '@gruenerator/contracts';

import { withChatbot } from '../legal/de.js';
import { LEGAL_DRAFT_NOTICE } from '../legal/types.js';
import { siteFontFaceCss, siteFontPreloads, type SiteFontFile } from '../model/fonts.js';
import { safeHref } from '../model/links.js';
import { type SiteChatView } from '../site/SiteChat.js';

export type BotDocumentKind = 'chat' | 'datenschutz';

export interface BotDocumentProps {
  document: BotDocumentKind;
  /** The Chatbot as its page shows it; `token` is the signed page token. */
  chat: SiteChatView;
  /** `/bot/<slug>`: the page, and where questions are posted. */
  chatPath: string;
  datenschutzPath: string;
  canonical: string;
  stylesheetHref: string;
  fontUrl: (file: SiteFontFile) => string;
  /** The chat app (`apps/gruen-o-mat`, entry `src/bot/main.tsx`); the privacy page needs none. */
  app: BotAppAssets | null;
  robots: 'index' | 'noindex';
  /** Dark is set here; `auto` is resolved by the app from the device setting. */
  theme: SiteChatbotTheme;
}

export interface BotAppAssets {
  scriptSrc: string;
  styleHref: string;
}

/** The app's start data; `<` escaped so no value can close the script element. */
function botConfigJson(
  chat: SiteChatView,
  chatPath: string,
  hasContact: boolean,
  theme: SiteChatbotTheme
): string {
  return JSON.stringify({
    theme,
    name: chat.name,
    greeting: chat.greeting,
    suggestions: chat.suggestions,
    chatPath,
    token: chat.token ?? '',
    // Only whether the link exists: the address itself stays in the server-rendered footer.
    hasContact,
  }).replace(/</g, '\\u003c');
}

/** Id of the footer's contact link; the app's „Kontakt aufnehmen“ button clicks it. */
export const BOT_CONTACT_LINK_ID = 'bot-contact';

/** Id of the footer's privacy link; the note before the first question opens it. */
export const BOT_PRIVACY_LINK_ID = 'bot-privacy';

/** Only `https:` and `mailto:` reach the page as the contact link. */
function contactHref(contact: string | null | undefined): string | null {
  const href = contact ? safeHref(contact) : null;
  return href && /^(?:https:|mailto:)/i.test(href) ? href : null;
}

const LOCALE = 'de-DE';
const LINK = 'site:underline site:underline-offset-4';

/**
 * A Chatbot's chat on its own (`/bot/<slug>`, `<Website>/chat?embed=1`): the Grün-O-Mat's chat
 * app on the full height of its frame, and its privacy policy in the Sites look. Built to be
 * embedded as an iframe, so it always speaks German.
 */
export function BotDocument({
  document,
  chat,
  chatPath,
  datenschutzPath,
  canonical,
  stylesheetHref,
  fontUrl,
  app,
  robots,
  theme,
}: BotDocumentProps) {
  if (document === 'chat' && !app) throw new Error('the chat page needs the chat app');
  const title = document === 'chat' ? chat.name : `Datenschutz – ${chat.name}`;
  const contact = contactHref(chat.contact);
  const legal = withChatbot({ status: 'draft', title: 'Datenschutzerklärung', sections: [] });
  return (
    <html
      lang="de"
      data-site-locale={LOCALE}
      data-site-variant={DEFAULT_SITE_VARIANT}
      // The chat app's colours (`apps/gruen-o-mat/src/bot/bot.css`): no inline style under the CSP.
      {...(document === 'chat' && chat.accent ? { 'data-accent': chat.accent } : {})}
      {...(document === 'chat' && theme === 'dark' ? { 'data-theme': 'dark' } : {})}
    >
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta
          name="robots"
          content={robots === 'noindex' ? 'noindex, nofollow' : 'index, follow'}
        />
        <link rel="canonical" href={canonical} />
        {document === 'chat' ? (
          <>
            {/* The chat sits in a frame: a link in an answer opens beside it, never inside it. */}
            <base target="_blank" />
            <link rel="stylesheet" href={app?.styleHref} />
          </>
        ) : (
          <>
            {siteFontPreloads(LOCALE).map((file) => (
              <link
                key={file}
                rel="preload"
                as="font"
                type="font/woff2"
                href={fontUrl(file)}
                crossOrigin="anonymous"
              />
            ))}
            <link rel="stylesheet" href={stylesheetHref} />
            <style dangerouslySetInnerHTML={{ __html: siteFontFaceCss(LOCALE, fontUrl) }} />
          </>
        )}
      </head>
      <body
        className={
          document === 'chat' ? 'flex h-dvh flex-col bg-background text-foreground' : undefined
        }
      >
        {document === 'chat' ? (
          <>
            <div id="root" className="min-h-0 flex-1" />
            <noscript>
              <p>{`${chat.name} braucht JavaScript.`}</p>
            </noscript>
            <script
              id="bot-config"
              type="application/json"
              dangerouslySetInnerHTML={{
                __html: botConfigJson(chat, chatPath, contact !== null, theme),
              }}
            />
            {/* Rendered here, not by the app: the link never passes through page data. The composer already says that answers can be wrong. */}
            <footer className="flex items-center justify-center gap-4 border-t border-border px-4 py-2">
              <a
                id={BOT_PRIVACY_LINK_ID}
                href={datenschutzPath}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-foreground-muted underline underline-offset-2 transition-colors hover:text-foreground"
              >
                Datenschutz
              </a>
              {contact && (
                <a
                  id={BOT_CONTACT_LINK_ID}
                  href={contact}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-foreground-muted underline underline-offset-2 transition-colors hover:text-foreground"
                >
                  Kontakt aufnehmen
                </a>
              )}
            </footer>
            <script type="module" src={app?.scriptSrc} />
          </>
        ) : (
          <div data-ground="paper" className="site:flex site:min-h-dvh site:flex-col site:p-4">
            <main id="inhalt" className="site:flex-1">
              <div className="site:max-w-prose">
                <p>
                  <a href={chatPath} className={LINK}>
                    {`Zurück zu ${chat.name}`}
                  </a>
                </p>
                <h1 className="site:mt-4 site:text-h2 site:text-heading">{legal.title}</h1>
                <p
                  role="note"
                  data-ground="surface"
                  className="site:mt-6 site:rounded-card site:border-s-4 site:border-accent site:px-5 site:py-4 site:font-[700]"
                >
                  {LEGAL_DRAFT_NOTICE}
                </p>
                {legal.sections.map((section) => (
                  <section key={section.heading} className="site:mt-8">
                    <h2 className="site:mb-4 site:text-[1.5rem] site:leading-[1.1] site:text-heading">
                      {section.heading}
                    </h2>
                    <div className="site:flex site:flex-col site:gap-4">
                      {section.blocks.map((block, i) =>
                        block.kind === 'text' ? (
                          <p key={i}>{block.text}</p>
                        ) : block.kind === 'pending' ? (
                          <p
                            key={i}
                            className="site:rounded-card site:border-2 site:border-dashed site:border-current site:px-4 site:py-3"
                          >
                            {`Noch offen: ${block.note}`}
                          </p>
                        ) : null
                      )}
                    </div>
                  </section>
                ))}
              </div>
            </main>
          </div>
        )}
      </body>
    </html>
  );
}
