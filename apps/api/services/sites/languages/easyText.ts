import { siteMarkdownToRichText } from '@gruenerator/contracts/site-markdown';
import { type SiteEasyText } from '@gruenerator/sites-design/server';

/** Leichte Sprache puts every sentence on its own line, so a single line break counts. */
const keepLineBreaks = (markdown: string): string =>
  markdown.replace(/([^\s])[ \t]*\n(?=[^\s#>*+-])(?!\d+[.)]\s)/g, '$1  \n');

/** The saved Markdown as the page shows it; its first heading becomes the page's own. */
export function easyTextOf(markdown: string): SiteEasyText {
  const text = markdown.trim();
  const heading = /^# +(.+)(?:\n|$)/.exec(text);
  return {
    title: heading?.[1]?.replace(/[*_]/g, '').trim() || null,
    content: siteMarkdownToRichText(keepLineBreaks(heading ? text.slice(heading[0].length) : text)),
  };
}
