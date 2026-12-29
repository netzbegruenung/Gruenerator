import * as Y from 'yjs';

import { commonPairs } from './align.js';

type Marks = Record<string, unknown>;

/** A word, a sign or blank, or an inline node (line break, mention). */
export interface Item {
  text: string;
  marks: Marks;
  atom: Y.XmlElement | null;
  /** What a pending suggestion deletes: still in the document, but not in its HTML. */
  hidden: boolean;
}

/** The marks HTML and Markdown can express. All others live only in the document. */
const TEXT_MARKS = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'link']);
const SUGGESTION_MARKS = new Set(['insertion', 'deletion', 'modification']);

/** y-prosemirror stores marks that may overlap as `name--hash`. */
const markName = (key: string): string => key.replace(/--.*$/, '');

export const nameOf = (node: unknown): string =>
  node instanceof Y.XmlElement ? node.nodeName.toLowerCase() : '';

export const elementsOf = (parent: Y.XmlFragment): Y.XmlElement[] =>
  parent.toArray().filter((node): node is Y.XmlElement => node instanceof Y.XmlElement);

/** Attributes hold any JSON value, not only strings as Yjs' typing says. */
export const attributesOf = (element: Y.XmlElement): Record<string, unknown> =>
  element.getAttributes() as Record<string, unknown>;

export function setAttribute(element: Y.XmlElement, key: string, value: unknown): void {
  element.setAttribute(key, value as string);
}

export function readItems(parent: Y.XmlElement): Item[] {
  return parent.toArray().flatMap((node): Item[] => {
    if (node instanceof Y.XmlText) {
      const ops = node.toDelta() as Array<{ insert: unknown; attributes?: Marks }>;
      return ops.flatMap(({ insert, attributes: marks = {} }): Item[] => {
        if (typeof insert !== 'string') return [];
        const hidden = Object.keys(marks).some((key) => markName(key) === 'deletion');
        const texts = hidden ? [insert] : tokens(insert);
        return texts.map((text) => ({ text, marks, atom: null, hidden }));
      });
    }
    if (!(node instanceof Y.XmlElement)) return [];
    const text = atomText(node);
    return [{ text, marks: {}, atom: node, hidden: text === '' }];
  });
}

const tokens = (text: string): string[] => text.match(/[\p{L}\p{N}\p{M}]+|[\s\S]/gu) ?? [];

function atomText(node: Y.XmlElement): string {
  switch (nameOf(node)) {
    case 'hardbreak':
      return '\n';
    case 'mention':
      return `@${String(attributesOf(node).userName ?? '')}`;
    case 'deletion':
      return '';
    default:
      return visibleText(readItems(node));
  }
}

export const visibleText = (items: readonly Item[]): string =>
  items.map((item) => (item.hidden ? '' : item.text)).join('');

/** Equal for the same mark whatever the order of its keys. */
const stable = (value: unknown): string =>
  JSON.stringify(value, (_key, inner: unknown) =>
    inner && typeof inner === 'object' && !Array.isArray(inner)
      ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1)))
      : inner
  ) ?? '';

export const signatureOf = (items: readonly Item[]): string =>
  items.map((item) => stable([item.text, item.marks])).join();

/** The other marks (comments, colours) that every one of the items carries. */
function sharedMarks(items: readonly Item[]): Marks {
  const [first, ...rest] = items;
  if (!first) return {};
  return Object.fromEntries(
    Object.entries(first.marks).filter(
      ([key, value]) =>
        !TEXT_MARKS.has(markName(key)) &&
        !SUGGESTION_MARKS.has(markName(key)) &&
        rest.every((item) => stable(item.marks[key]) === stable(value))
    )
  );
}

/** `live` with the marks the edit set or removed. */
function patchMarks(live: Item, base: Item, next: Item): Item {
  let marks = live.marks;
  for (const name of TEXT_MARKS) {
    if (stable(base.marks[name]) === stable(next.marks[name])) continue;
    marks = Object.fromEntries(Object.entries(marks).filter(([key]) => markName(key) !== name));
    if (name in next.marks) marks[name] = next.marks[name];
  }
  return { ...live, marks };
}

/**
 * The edit from `base` to `next`, applied to `live`. Words the edit does not
 * touch keep all they carry; new words take the comment and colour of the words
 * they replace, or of both neighbours.
 */
export function mergeItems(
  live: readonly Item[],
  base: readonly Item[],
  next: readonly Item[]
): Item[] {
  // A mention is one item but several words in the HTML.
  const liveWords = live.flatMap((item, index) =>
    item.hidden ? [] : tokens(item.text).map((text) => ({ key: wordKey(text), index }))
  );
  const keysOf = (items: readonly Item[]): string[] => items.map((item) => wordKey(item.text));

  const liveOfBase = new Map<number, number>();
  const known = new Set<number>();
  for (const [word, baseIndex] of commonPairs(
    liveWords.map((word) => word.key),
    keysOf(base)
  )) {
    const index = liveWords[word]?.index ?? 0;
    liveOfBase.set(baseIndex, index);
    known.add(index);
  }

  const kept = new Map<number, { live: number; base: number }>();
  const keptWords = new Map<number, number>();
  for (const [baseIndex, nextIndex] of commonPairs(keysOf(base), keysOf(next))) {
    const index = liveOfBase.get(baseIndex);
    if (index === undefined) continue;
    kept.set(nextIndex, { live: index, base: baseIndex });
    keptWords.set(index, (keptWords.get(index) ?? 0) + 1);
  }
  const isWhole = (index: number): boolean =>
    keptWords.get(index) === tokens(live[index]?.text ?? '').length;

  const merged: Item[] = [];
  let cursor = 0;
  let inserted: Item[] = [];
  const closeGap = (end: number): void => {
    const gap = live.slice(cursor, end);
    const replaced = gap.filter((item, offset) => !item.hidden && known.has(cursor + offset));
    // Not in the base: a pending deletion, a blank HTML collapses, or words
    // someone typed since the text was read.
    const others = gap.filter(
      (item, offset) =>
        item.hidden ||
        (!known.has(cursor + offset) && (replaced.length === 0 || item.text.trim() !== ''))
    );
    const before = merged.at(-1);
    const after = live[end];
    const around =
      replaced.length > 0 ? replaced : before && after ? [before, after] : ([] as Item[]);
    const marks = sharedMarks(around.filter((item) => !item.atom));
    merged.push(...others);
    merged.push(...inserted.map((item) => ({ ...item, marks: { ...marks, ...item.marks } })));
    inserted = [];
    cursor = end;
  };

  next.forEach((item, nextIndex) => {
    const match = kept.get(nextIndex);
    if (!match || !isWhole(match.live)) {
      inserted.push(item);
      return;
    }
    // A further word of the mention that is already in place.
    if (match.live < cursor) return;
    closeGap(match.live);
    merged.push(
      patchMarks(live[match.live] as Item, base[match.base] as Item, next[nextIndex] as Item)
    );
    cursor = match.live + 1;
  });
  closeGap(live.length);
  return merged;
}

const wordKey = (text: string): string => (/^[^\S\n]$/u.test(text) ? ' ' : text);

/** Writes the content of `parent`, which must be part of a document. */
export function writeItems(parent: Y.XmlElement, items: readonly Item[]): void {
  const old = readItems(parent);
  const same = (a: Item | undefined, b: Item | undefined): boolean =>
    a !== undefined &&
    b !== undefined &&
    a.atom === b.atom &&
    a.text === b.text &&
    stable(a.marks) === stable(b.marks);

  const only = parent.length === 1 ? parent.get(0) : null;
  if (only instanceof Y.XmlText && items.every((item) => !item.atom)) {
    // Change only what differs: a caret elsewhere in the text stays in place.
    let start = 0;
    while (start < items.length && same(old[start], items[start])) start++;
    let end = 0;
    while (
      end < Math.min(items.length, old.length) - start &&
      same(old.at(-1 - end), items.at(-1 - end))
    ) {
      end++;
    }
    const length = (part: readonly Item[]): number =>
      part.reduce((sum, item) => sum + item.text.length, 0);
    let offset = length(old.slice(0, start));
    const removed = length(old.slice(start, old.length - end));
    if (removed > 0) only.delete(offset, removed);
    for (const item of items.slice(start, items.length - end)) {
      only.insert(offset, item.text, item.marks);
      offset += item.text.length;
    }
    return;
  }
  if (old.length === items.length && old.every((item, index) => same(item, items[index]))) return;

  // Copies first: deleting a node empties it.
  const parts = items.map((item) => item.atom?.clone() ?? item);
  if (parent.length > 0) parent.delete(0, parent.length);
  let text: Y.XmlText | null = null;
  for (const part of parts) {
    if (part instanceof Y.XmlElement) {
      parent.push([part]);
      text = null;
      continue;
    }
    if (!text) {
      text = new Y.XmlText();
      parent.push([text]);
    }
    text.insert(text.length, part.text, part.marks);
  }
}
