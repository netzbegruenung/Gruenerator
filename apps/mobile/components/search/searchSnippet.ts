export interface SnippetPart {
  text: string;
  match: boolean;
}

/** How many characters may stand before the first hit; the rest is cut to „…“. */
const LEAD_CHARS = 24;

/**
 * A search hit's excerpt as one line, the way ChatGPT shows it: markdown gone,
 * cut so the first hit sits near the start, every occurrence marked. The
 * server's excerpt keeps 100 characters before the hit (the recall reads the
 * same one), which in a one-line row pushed the hit out of sight.
 */
export function snippetParts(text: string, query: string): SnippetPart[] {
  const plain = stripMarkdown(text);
  const needle = query.trim().toLowerCase();
  if (!needle) return plain ? [{ text: plain, match: false }] : [];

  let shown = plain;
  const first = plain.toLowerCase().indexOf(needle);
  if (first > LEAD_CHARS) {
    let start = first - LEAD_CHARS;
    const space = plain.indexOf(' ', start);
    if (space !== -1 && space < first) start = space + 1;
    shown = `…${plain.slice(start).replace(/^[…\s.]+/, '')}`;
  }

  const parts: SnippetPart[] = [];
  const lower = shown.toLowerCase();
  let pos = 0;
  for (let i = lower.indexOf(needle); i !== -1; i = lower.indexOf(needle, i + needle.length)) {
    if (i > pos) parts.push({ text: shown.slice(pos, i), match: false });
    parts.push({ text: shown.slice(i, i + needle.length), match: true });
    pos = i + needle.length;
  }
  if (pos < shown.length) parts.push({ text: shown.slice(pos), match: false });
  return parts;
}

function stripMarkdown(text: string): string {
  return text
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/(\*\*|__|`+)/g, '')
    .replace(/^\s*#{1,6}\s+/gm, '')
    .replace(/^\s*[-*>]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.{3}/, '…')
    .replace(/\.{3}$/, '…');
}
