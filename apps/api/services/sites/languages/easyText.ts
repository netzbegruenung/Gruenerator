import { siteMarkdownToRichText } from '@gruenerator/contracts/site-markdown';
import { type SiteEasyText } from '@gruenerator/sites-design/server';

/** Leichte Sprache puts every sentence on its own line, so a single line break counts. */
const keepLineBreaks = (markdown: string): string =>
  markdown.replace(/([^\s])[ \t]*\n(?=[^\s#>])(?![*+-]\s|\d+[.)]\s)/g, '$1  \n');

/** The star in „Bürger*innen“ is a letter of the word, not the start of italics. */
const keepGenderStars = (markdown: string): string =>
  markdown.replace(/(\p{L})\*(?=\p{L})/gu, '$1\\*');

const headingText = (heading: string): string =>
  (siteMarkdownToRichText(`# ${heading}`).content?.[0]?.content ?? [])
    .map((node) => node.text ?? '')
    .join('')
    .trim();

/** The saved Markdown as the page shows it; its first heading becomes the page's own. */
export function easyTextOf(markdown: string): SiteEasyText {
  const text = keepGenderStars(markdown.trim());
  const heading = /^# +(.+)(?:\n|$)/.exec(text);
  return {
    title: (heading?.[1] && headingText(heading[1])) || null,
    content: siteMarkdownToRichText(keepLineBreaks(heading ? text.slice(heading[0].length) : text)),
  };
}
