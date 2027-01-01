/** Turns an entry into Markdown and puts it at the top of the docs page. */

import { type Entry } from './schemas.js';

type Point = Entry['verbessert'][number];

const COUNTRY_NOTE: Record<Point['audience'], string> = {
  all: '',
  'de-DE': ' (nur Deutschland)',
  'de-AT': ' (nur Österreich)',
};

/**
 * One line of plain text. MDX would run `{…}` as code and `<…>` as JSX, and two
 * gender stars in a sentence would turn what stands between them into italics.
 */
function plain(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\`*_{}[\]<]/g, '\\$&');
}

function body(point: Point): string {
  const link = point.doc ? ` [Zur Anleitung](${point.doc})` : '';
  return `${plain(point.text)}${COUNTRY_NOTE[point.audience]}${link}`;
}

export function renderEntry(entry: Entry, heading: string): string {
  const parts = [
    `## ${plain(heading)}`,
    ...entry.neu.map((point) => `**Neu: ${plain(point.title)}.** ${body(point)}`),
  ];
  if (entry.verbessert.length > 0) {
    parts.push('**Verbessert**', entry.verbessert.map((point) => `- ${body(point)}`).join('\n'));
  }
  return parts.join('\n\n');
}

/** Everything already on the page stays as it is, including edits made by hand. */
export function insertEntry(page: string, block: string): string {
  const first = page.search(/^## /m);
  if (first === -1) return `${page.trimEnd()}\n\n${block}\n`;
  return `${page.slice(0, first)}${block}\n\n${page.slice(first)}`;
}

export function germanDate(date: Date): string {
  return new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: 'Europe/Berlin' }).format(
    date
  );
}
