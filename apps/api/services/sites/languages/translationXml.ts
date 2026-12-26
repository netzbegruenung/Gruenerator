/**
 * One text of a Website ⇄ the XML snippets DeepL translates, one per paragraph, heading or list
 * item. Every run of text is numbered; its formatting stays here and is put back by number, so a
 * translation can move a link inside the sentence but never change where it leads.
 */
import { type RichTextDoc, type RichTextNode } from '@gruenerator/contracts';
import {
  siteMarkdownToRichText,
  siteRichTextToMarkdown,
} from '@gruenerator/contracts/site-markdown';

import { type SiteTextKind } from './siteTexts.js';

type Marks = NonNullable<RichTextNode['marks']>;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const escape = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const unescape = (text: string): string =>
  text.replace(/&(?:(amp|lt|gt|quot|apos)|#(\d+)|#x([\da-f]+));/gi, (whole, name, dec, hex) => {
    if (name) return ENTITIES[(name as string).toLowerCase()] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex as string, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

const isTextBlock = (node: RichTextNode): boolean =>
  (node.content ?? []).some((child) => child.type === 'text');

function blockToXml(block: RichTextNode): string {
  return (block.content ?? [])
    .map((node, i) =>
      node.type === 'hardBreak' ? '<br/>' : `<x id="${i}">${escape(node.text ?? '')}</x>`
    )
    .join('');
}

/** Null when a run that carries a link went missing: better the German text than a lost link. */
function blockFromXml(block: RichTextNode, xml: string): RichTextNode | null {
  const source = block.content ?? [];
  const content: RichTextNode[] = [];
  const open: number[] = [];
  const seen = new Set<number>();
  for (const [token, id] of xml.matchAll(/<x id="(\d+)"\s*>|<\/?[a-z][^>]*>|[^<]+/gi)) {
    if (id !== undefined) open.push(Number(id));
    else if (/^<\/x\s*>$/i.test(token)) open.pop();
    else if (/^<br/i.test(token)) content.push({ type: 'hardBreak' });
    else if (!token.startsWith('<')) {
      const run = open.at(-1);
      const marks: Marks = (run === undefined ? null : source[run]?.marks) ?? [];
      if (run !== undefined) seen.add(run);
      content.push({
        type: 'text',
        text: unescape(token),
        ...(marks.length > 0 ? { marks } : {}),
      });
    }
  }
  const lostLink = source.some(
    (node, i) => node.marks?.some((mark) => mark.type === 'link') && !seen.has(i)
  );
  const empty = !content.some((node) => node.text?.trim());
  return lostLink || empty ? null : { ...block, content };
}

// The claim's one mark rides along as bold and is written `==so==` in the stored text.
const CLAIM_MARK = /==(.+?)==/g;

function toDoc(kind: SiteTextKind, source: string): RichTextDoc {
  if (kind === 'rich') return siteMarkdownToRichText(source);
  const content: RichTextNode[] =
    kind === 'plain'
      ? [{ type: 'text', text: source }]
      : claimParts(source).map((part) => ({
          type: 'text',
          text: part.text,
          ...(part.highlight ? { marks: [{ type: 'bold' }] } : {}),
        }));
  return { type: 'doc', content: [{ type: 'paragraph', content }] };
}

function fromDoc(kind: SiteTextKind, doc: RichTextDoc): string {
  if (kind === 'rich') return siteRichTextToMarkdown(doc);
  return (doc.content?.[0]?.content ?? [])
    .map((node) =>
      node.marks?.length && node.text?.trim() ? `==${node.text}==` : (node.text ?? ' ')
    )
    .join('')
    .trim();
}

export function claimParts(source: string): { text: string; highlight: boolean }[] {
  return source
    .split(CLAIM_MARK)
    .map((text, i) => ({ text, highlight: i % 2 === 1 }))
    .filter((part) => part.text !== '');
}

export function textToXml(kind: SiteTextKind, source: string): string[] {
  const out: string[] = [];
  const walk = (node: RichTextNode): void => {
    if (isTextBlock(node)) out.push(blockToXml(node));
    else node.content?.forEach(walk);
  };
  toDoc(kind, source).content?.forEach(walk);
  return out;
}

/** The translated text, or null when it came back unusable. */
export function textFromXml(
  kind: SiteTextKind,
  source: string,
  translated: readonly string[]
): string | null {
  let next = 0;
  let broken = false;
  const walk = (node: RichTextNode): RichTextNode => {
    if (!isTextBlock(node)) {
      return node.content ? { ...node, content: node.content.map(walk) } : node;
    }
    const block = blockFromXml(node, translated[next++] ?? '');
    if (!block) broken = true;
    return block ?? node;
  };
  const doc = toDoc(kind, source);
  const result = { ...doc, content: (doc.content ?? []).map(walk) };
  if (broken) return null;
  return fromDoc(kind, result) || null;
}
