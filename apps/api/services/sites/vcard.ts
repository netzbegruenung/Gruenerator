/** The contact file of a business card (`<Website>/kontakt.vcf`), vCard 3.0. */
import { type PublishedSiteSnapshot } from '@gruenerator/contracts';
import { siteCopy } from '@gruenerator/sites-design';
import { nameLines, nameParts } from '@gruenerator/sites-design/server';

const LINE_BYTES = 75;

/** A line break inside a value would otherwise start a field of the person's choosing. */
const escapeText = (value: string): string =>
  value
    .trim()
    .replace(/[\\,;]/g, '\\$&')
    .replace(/\r\n|[\r\n\u2028\u2029]/g, '\\n')
    .replace(/\p{Cc}/gu, ' ');

/** Lines over 75 bytes go on after CRLF and a space; a character is never split. */
function fold(line: string): string {
  let out = '';
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > LINE_BYTES) {
      out += '\r\n ';
      bytes = 1;
    }
    out += char;
    bytes += size;
  }
  return out;
}

export function buildVcard(snapshot: PublishedSiteSnapshot, url: string): string {
  const { first, last, suffix } = nameParts(snapshot.site_title);
  // „, MdB“ and „ (sie/ihr)“ without the marks that set them off on the page.
  const after = suffix.replace(/^[\s,(]+|[\s)]+$/g, '');
  const { format } = snapshot.sections;
  const address = format?.kind === 'card' ? (format.address ?? '') : '';
  const field = (name: string, value: string): string[] =>
    value.trim() ? [`${name}:${escapeText(value)}`] : [];

  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `FN:${escapeText(nameLines(snapshot.site_title).join(' '))}`,
    `N:${escapeText(last)};${escapeText(first)};;;${escapeText(after)}`,
    ...field('TITLE', snapshot.tagline),
    ...field('ORG', siteCopy(snapshot.locale).partyName),
    ...field('TEL', snapshot.contact_phone),
    ...field('EMAIL', snapshot.contact_email),
    // Street is the third part; the card has one free line for the whole address.
    ...(address.trim() ? [`ADR:;;${escapeText(address)};;;;`] : []),
    `URL:${url}`,
    'END:VCARD',
  ];
  return `${lines.map(fold).join('\r\n')}\r\n`;
}
