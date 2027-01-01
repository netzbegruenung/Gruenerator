/** @jsxRuntime automatic @jsxImportSource react */
import { type PublishedSiteSnapshot, type RichTextDoc } from '@gruenerator/contracts';

import { siteCopy } from '../model/copy.js';
import { type SiteLinks } from '../model/paths.js';

import { AccentBar, CONTAINER } from './layout.js';
import { SiteShell } from './SiteBody.js';
import { SiteRichText } from './SiteRichText.js';

export interface SiteEasyText {
  /** The text's own first heading, if it has one. */
  title: string | null;
  content: RichTextDoc;
}

/** The page in Leichter Sprache: one column, larger type, never hyphenated. */
export function SiteEasyBody({
  snapshot,
  links,
  text,
}: {
  snapshot: PublishedSiteSnapshot;
  links: SiteLinks;
  text: SiteEasyText;
}) {
  const copy = siteCopy(snapshot.locale);
  return (
    <SiteShell snapshot={snapshot} links={links} visible={[]} backHome={links.home}>
      <article data-ground="paper" className="site:py-section">
        <div className={CONTAINER}>
          <p className="site:mb-3 site:font-[700]">{copy.easyLanguage}</p>
          <h1 className="site:max-w-prose site:text-h2 site:text-heading site:hyphens-manual site:break-words">
            {text.title ?? snapshot.site_title}
          </h1>
          <AccentBar />
          <SiteRichText
            content={text.content}
            className="site:mt-8 site:max-w-prose site:text-[1.25rem] site:leading-[1.7] site:hyphens-manual"
          />
        </div>
      </article>
    </SiteShell>
  );
}
