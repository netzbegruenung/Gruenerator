/** @jsxRuntime automatic @jsxImportSource react */
import { DEFAULT_SITE_VARIANT } from '@gruenerator/contracts';

import { withChatbot } from '../legal/de.js';
import { LEGAL_DRAFT_NOTICE } from '../legal/types.js';
import { siteFontFaceCss, siteFontPreloads, type SiteFontFile } from '../model/fonts.js';
import { SiteChatPanel, type SiteChatView } from '../site/SiteChat.js';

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
  scriptSrc: string;
  robots: 'index' | 'noindex';
}

const LOCALE = 'de-DE';
const LINK = 'site:underline site:underline-offset-4';

/**
 * A Chatbot without a Website: the chat panel on the full height of its frame, no navigation.
 * Built to be embedded as an iframe, so it always speaks German and uses the default look.
 */
export function BotDocument({
  document,
  chat,
  chatPath,
  datenschutzPath,
  canonical,
  stylesheetHref,
  fontUrl,
  scriptSrc,
  robots,
}: BotDocumentProps) {
  const title = document === 'chat' ? chat.name : `Datenschutz – ${chat.name}`;
  const legal = withChatbot({ status: 'draft', title: 'Datenschutzerklärung', sections: [] });
  return (
    <html lang="de" data-site-locale={LOCALE} data-site-variant={DEFAULT_SITE_VARIANT}>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{title}</title>
        <meta
          name="robots"
          content={robots === 'noindex' ? 'noindex, nofollow' : 'index, follow'}
        />
        <link rel="canonical" href={canonical} />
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
      </head>
      <body>
        <div data-ground="paper" className="site:flex site:h-dvh site:flex-col site:p-4">
          {document === 'chat' ? (
            <>
              <h1 className="site:mb-3 site:text-[1.25rem] site:text-heading">{chat.name}</h1>
              <main id="inhalt" className="site:min-h-0 site:flex-1">
                <SiteChatPanel
                  chat={chat}
                  links={{ chat: chatPath, datenschutz: datenschutzPath }}
                  idPrefix="bot-chat"
                  fill
                />
              </main>
            </>
          ) : (
            <main id="inhalt" className="site:min-h-0 site:flex-1 site:overflow-y-auto">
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
          )}
        </div>
        {document === 'chat' && <script type="module" src={scriptSrc} />}
      </body>
    </html>
  );
}
