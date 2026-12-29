import { randomUUID } from 'node:crypto';

import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import * as Y from 'yjs';

import { bestPairs, commonPairs, fillGaps } from './align.js';
import {
  attributesOf,
  elementsOf,
  mergeItems,
  nameOf,
  readItems,
  setAttribute,
  signatureOf,
  visibleText,
  writeItems,
} from './inlineMerge.js';

/**
 * Writes an edited text into a document without replacing the document.
 *
 * A chat edit travels as Markdown and HTML, which cannot say all a document
 * holds: comments, block ids, image and column widths, page breaks, code
 * languages, toggles, indentation, pending suggestions. So the edit is the
 * difference between `baseHtml` (the text before the edit, after the same trip)
 * and `html`, and only the blocks and words in that difference are written.
 * What is in the document but not in `baseHtml` is never touched.
 *
 * Returns false, with nothing written, when the document has no blocks to merge
 * into. Call it inside a transaction.
 */
export function mergeDocHtml(fragment: Y.XmlFragment, baseHtml: string, html: string): boolean {
  const live = readUnits(fragment);
  const base = readUnits(scratch(baseHtml));
  const next = readUnits(scratch(html));
  if (!live?.length || !base || !next?.length) return false;

  const liveOfBase = pairLive(live, base);
  const { baseOfNext, moved } = pairNext(base, next);

  // 1. What changed inside a block.
  for (const [to, from] of baseOfNext) {
    const target = liveOfBase.get(from);
    if (target && from.signature !== to.signature) editBlock(target, from.block, to.block);
  }

  // 2. New and moved blocks, in the order of the text.
  const placed = new Map<Unit, Y.XmlElement>();
  const dead = new Set<Y.XmlElement>();
  for (const unit of next) {
    const from = baseOfNext.get(unit);
    const target = from && liveOfBase.get(from);
    // Unchanged, but without a counterpart in the document: nothing to write.
    if (from && !target && from.signature === unit.signature) continue;

    if (from && target) {
      const parent = unit.parent ? baseOfNext.get(unit.parent) : null;
      const staysInParent = parent === from.parent && !dead.has(ownerOf(target.container));
      if (staysInParent && !moved.has(unit)) {
        placed.set(unit, target.container);
        continue;
      }
      dead.add(target.container);
    }
    placed.set(unit, place(fragment, unit, next, placed, target ?? null));
  }

  // 3. What the edit removed, last first: children go before their parents.
  const keptBase = new Set(baseOfNext.values());
  for (const [from, target] of liveOfBase) if (!keptBase.has(from)) dead.add(target.container);
  for (const { container } of [...live].reverse()) if (dead.has(container)) remove(container);
  return true;
}

/** A `blockContainer` with its own block, without the blocks nested below. */
interface Unit {
  container: Y.XmlElement;
  block: Y.XmlElement;
  parent: Unit | null;
  /** What Markdown shows of the block, without blanks; null when it shows nothing. */
  key: string | null;
  signature: string;
}

const LAYOUT_ATTRIBUTES = ['backgroundColor', 'textAlignment', 'textColor'];
const MEDIA = new Set(['file', 'video', 'audio']);
const NOT_TEXT = new Set(['table', 'image', 'divider', 'pagebreak', 'codeblock', ...MEDIA]);
const isText = (block: Y.XmlElement): boolean => !NOT_TEXT.has(nameOf(block));

function scratch(html: string): Y.XmlFragment {
  const fragment = new Y.Doc().getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  injectHtmlIntoFragment(fragment, html);
  return fragment;
}

/** All blocks in reading order; null when the fragment is not built as expected. */
function readUnits(fragment: Y.XmlFragment): Unit[] | null {
  const units: Unit[] = [];
  const readGroup = (group: Y.XmlElement, parent: Unit | null): boolean =>
    elementsOf(group).every((container) => {
      const [block, nested, ...rest] = elementsOf(container);
      if (nameOf(container) !== 'blockcontainer' || !block || rest.length > 0) return false;
      if (nameOf(block) === 'blockgroup' || (nested && nameOf(nested) !== 'blockgroup')) {
        return false;
      }
      const unit = {
        container,
        block,
        parent,
        key: keyOf(block),
        signature: blockSignature(block),
      };
      units.push(unit);
      return !nested || readGroup(nested, unit);
    });

  const groups = fragment.toArray();
  if (groups.length === 0) return units;
  const [root] = groups;
  return groups.length === 1 &&
    root instanceof Y.XmlElement &&
    nameOf(root) === 'blockgroup' &&
    readGroup(root, null)
    ? units
    : null;
}

const text = (element: Y.XmlElement, key: string): string => {
  const value = attributesOf(element)[key];
  return typeof value === 'string' ? value : '';
};

function keyOf(block: Y.XmlElement): string | null {
  const name = nameOf(block);
  if (name === 'divider') return '\0divider';
  if (name === 'pagebreak') return null;
  if (name === 'image' && text(block, 'url')) return `\0image ${address(text(block, 'url'))}`;
  if (name === 'image' || MEDIA.has(name)) {
    return squeeze(text(block, 'name') || text(block, 'url'));
  }
  if (name === 'table') {
    const cells = rowsOf(block).flatMap((row) => row.map((cell) => cellText(cell)));
    return `\0table ${squeeze(cells.join('|')) ?? ''}`;
  }
  return squeeze(visibleText(readItems(block)) + text(block, 'cite'));
}

const squeeze = (value: string): string | null => value.replace(/\s+/g, '') || null;

/** The Markdown trip percent-encodes an address. */
function address(url: string): string {
  try {
    return decodeURI(url);
  } catch {
    return url;
  }
}

function blockSignature(block: Y.XmlElement): string {
  const attributes = Object.entries(attributesOf(block)).sort(([a], [b]) => (a < b ? -1 : 1));
  const content =
    nameOf(block) === 'table'
      ? rowsOf(block).map((row) => row.map(cellSignature))
      : signatureOf(readItems(block));
  return JSON.stringify([nameOf(block), attributes, content]);
}

// ── Which block is which ──────────────────────────────────────────────────────

/** The document's block for each block of the base text. */
function pairLive(live: readonly Unit[], base: readonly Unit[]): Map<Unit, Unit> {
  const shown = live.filter((unit) => unit.key !== null);
  const exact = commonPairs(
    shown.map((unit) => unit.key ?? ''),
    base.map((unit) => unit.key ?? '')
  );
  // Not equal, but alike: someone typed there since the text was read.
  const pairs = fillGaps(exact, shown.length, base.length, (a, b) =>
    pairUnits(shown, base, a, b, (x, y) => {
      const alike = similarity(x, y);
      return alike >= 0.5 ? alike : 0;
    })
  );
  return new Map(pairs.map(([i, j]) => [base[j] as Unit, shown[i] as Unit]));
}

function pairNext(
  base: readonly Unit[],
  next: readonly Unit[]
): { baseOfNext: Map<Unit, Unit>; moved: Set<Unit> } {
  const signatures = (units: readonly Unit[]): string[] => units.map((unit) => unit.signature);
  const unchanged = commonPairs(signatures(base), signatures(next));
  const baseOfNext = new Map<Unit, Unit>();
  for (const [i, j] of unchanged) baseOfNext.set(next[j] as Unit, base[i] as Unit);

  // The same block at another place.
  const moved = new Set<Unit>();
  const used = new Set(baseOfNext.values());
  for (const unit of next) {
    if (baseOfNext.has(unit) || unit.key === null || unit.key === '\0divider') continue;
    const from = base.find((other) => !used.has(other) && other.signature === unit.signature);
    if (!from) continue;
    baseOfNext.set(unit, from);
    used.add(from);
    moved.add(unit);
  }

  const edited = fillGaps(unchanged, base.length, next.length, (a, b) =>
    pairUnits(
      base,
      next,
      a.filter((i) => !used.has(base[i] as Unit)),
      b.filter((j) => !baseOfNext.has(next[j] as Unit)),
      (x, y) => {
        const alike = similarity(x, y);
        if (alike >= 0.3) return alike + 0.1;
        // Rewritten from scratch, but at the same place and of the same kind.
        return nameOf(x.block) === nameOf(y.block) && x.key !== '\0divider' ? 0.1 : 0;
      }
    )
  );
  for (const [i, j] of edited) baseOfNext.set(next[j] as Unit, base[i] as Unit);
  return { baseOfNext, moved };
}

function pairUnits(
  a: readonly Unit[],
  b: readonly Unit[],
  indexesA: number[],
  indexesB: number[],
  score: (x: Unit, y: Unit) => number
): Array<[number, number]> {
  return bestPairs(indexesA, indexesB, (i, j) => score(a[i] as Unit, b[j] as Unit)).map(
    ([i, j]) => [indexesA[i] as number, indexesB[j] as number]
  );
}

/** Share of common words, 0 for blocks that cannot turn into each other. */
function similarity(a: Unit, b: Unit): number {
  const kindOf = ({ block }: Unit): string =>
    isText(block) || MEDIA.has(nameOf(block)) ? 'text' : nameOf(block);
  if (kindOf(a) !== kindOf(b)) return 0;
  const wordsA = wordsOf(a);
  const wordsB = wordsOf(b);
  if (wordsA.length + wordsB.length === 0) return a.key === b.key ? 1 : 0;
  const counts = new Map<string, number>();
  for (const word of wordsA) counts.set(word, (counts.get(word) ?? 0) + 1);
  let common = 0;
  for (const word of wordsB) {
    const left = counts.get(word) ?? 0;
    if (left === 0) continue;
    counts.set(word, left - 1);
    common++;
  }
  return (2 * common) / (wordsA.length + wordsB.length);
}

const wordCache = new WeakMap<Unit, string[]>();

function wordsOf(unit: Unit): string[] {
  const cached = wordCache.get(unit);
  if (cached) return cached;
  const { block } = unit;
  let content: string;
  if (nameOf(block) === 'table') content = rowsOf(block).flat().map(cellText).join(' ');
  else if (nameOf(block) === 'image') content = address(text(block, 'url'));
  else content = `${visibleText(readItems(block))} ${text(block, 'cite')} ${text(block, 'name')}`;
  const words = content.match(/[\p{L}\p{N}]+/gu) ?? [];
  wordCache.set(unit, words);
  return words;
}

// ── Changing a block ──────────────────────────────────────────────────────────

function editBlock(target: Unit, base: Y.XmlElement, next: Y.XmlElement): void {
  const { block, container } = target;

  if (nameOf(block) === 'table' && nameOf(base) === 'table' && nameOf(next) === 'table') {
    editTable(block, base, next);
    return;
  }
  if (MEDIA.has(nameOf(block)) && isText(next)) {
    // Markdown shows a video or file as its name.
    setAttribute(block, 'name', visibleText(readItems(next)));
    return;
  }

  const items = mergeItems(readItems(block), readItems(base), readItems(next));
  let written = block;
  if (nameOf(base) === nameOf(next)) {
    const before = attributesOf(base);
    const after = attributesOf(next);
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
      if (key in after) setAttribute(block, key, after[key]);
      else block.removeAttribute(key);
    }
  } else {
    written = new Y.XmlElement(next.nodeName);
    const layout = Object.entries(attributesOf(block)).filter(([key]) =>
      LAYOUT_ATTRIBUTES.includes(key)
    );
    container.insert(0, [written]);
    for (const [key, value] of [...Object.entries(attributesOf(next)), ...layout]) {
      setAttribute(written, key, value);
    }
  }
  if (nameOf(written) !== 'image') writeItems(written, items);
  if (written !== block) container.delete(1, 1);
}

const rowsOf = (table: Y.XmlElement): Y.XmlElement[][] =>
  elementsOf(table)
    .filter((row) => nameOf(row) === 'tablerow')
    .map((row) => elementsOf(row));

const cellText = (cell: Y.XmlElement): string =>
  elementsOf(cell)
    .map((paragraph) => visibleText(readItems(paragraph)))
    .join('\n');

const cellSignature = (cell: Y.XmlElement): string => {
  const { colspan = 1, rowspan = 1 } = attributesOf(cell);
  const content = elementsOf(cell).map((paragraph) => signatureOf(readItems(paragraph)));
  return JSON.stringify([nameOf(cell), colspan, rowspan, content]);
};

function editTable(table: Y.XmlElement, base: Y.XmlElement, next: Y.XmlElement): void {
  const live = rowsOf(table);
  const before = rowsOf(base);
  const after = rowsOf(next);
  const grid = (rows: Y.XmlElement[][]): string =>
    JSON.stringify(
      rows.map((row) =>
        row.map((cell) => {
          const { colspan = 1, rowspan = 1 } = attributesOf(cell);
          return [nameOf(cell), colspan, rowspan];
        })
      )
    );
  // The document may have changed since the text was read; then cells have no counterpart.
  const known = grid(live) === grid(before);

  if (known && grid(before) === grid(after)) {
    live.forEach((row, r) =>
      row.forEach((cell, c) => {
        const from = before[r]?.[c] as Y.XmlElement;
        const to = after[r]?.[c] as Y.XmlElement;
        if (cellSignature(from) !== cellSignature(to)) editCell(cell, from, to);
      })
    );
    return;
  }

  // Rows or columns came or went: a new grid out of the cells there are.
  const cellsBefore = before.map((row) => row.map(cellSignature));
  const cellsAfter = after.map((row) => row.map(cellSignature));
  const rowPairs = bestPairs(cellsBefore, cellsAfter, (x, y) => commonPairs(x, y).length);
  const rowBefore = new Map(rowPairs.map(([i, j]) => [j, i]));
  const rows = after.map((cells, r) => {
    const from = known ? rowBefore.get(r) : undefined;
    const same = new Map(
      from === undefined
        ? []
        : commonPairs(cellsBefore[from] ?? [], cellsAfter[r] ?? []).map(([i, j]) => [j, i])
    );
    return cells.map((cell, c) => {
      const column = same.get(c);
      const kept = column === undefined ? undefined : live[from ?? -1]?.[column];
      return (kept ?? cell).clone();
    });
  });

  const old = table.length;
  for (const cells of rows) {
    const row = new Y.XmlElement('tableRow');
    table.push([row]);
    row.push(cells);
  }
  table.delete(0, old);
}

function editCell(cell: Y.XmlElement, base: Y.XmlElement, next: Y.XmlElement): void {
  const paragraphs = elementsOf(cell);
  const [paragraph] = paragraphs;
  const [from] = elementsOf(base);
  const [to] = elementsOf(next);
  if (paragraphs.length === 1 && paragraph && from && to) {
    writeItems(paragraph, mergeItems(readItems(paragraph), readItems(from), readItems(to)));
    return;
  }
  if (cell.length > 0) cell.delete(0, cell.length);
  if (to) cell.push([to.clone()]);
}

// ── Placing and removing blocks ───────────────────────────────────────────────

const groupOf = (container: Y.XmlElement): Y.XmlElement => container.parent as Y.XmlElement;

/** The container (or the document's fragment) whose group holds this one. */
const ownerOf = (container: Y.XmlElement): Y.XmlElement =>
  groupOf(container).parent as Y.XmlElement;

/** Its position, which Yjs does not know itself. */
const indexIn = (container: Y.XmlElement): number =>
  groupOf(container).toArray().indexOf(container);

/** Writes a block at its place in the text: `target` when it only moves there, else as new. */
function place(
  fragment: Y.XmlFragment,
  unit: Unit,
  next: readonly Unit[],
  placed: ReadonlyMap<Unit, Y.XmlElement>,
  target: Unit | null
): Y.XmlElement {
  const siblings = next.filter((other) => other.parent === unit.parent);
  const before = siblings
    .slice(0, siblings.indexOf(unit))
    .reverse()
    .find((other) => placed.has(other));
  const parent = (unit.parent && placed.get(unit.parent)) ?? null;

  let group: Y.XmlElement;
  let index = 0;
  let sibling = before && placed.get(before);
  if (sibling) {
    // Markdown shows blocks indented below a paragraph at its own level. After
    // the last of them, only a block of the same kind belongs to them.
    while (
      ownerOf(sibling) !== parent &&
      nameOf(ownerOf(sibling)) === 'blockcontainer' &&
      groupOf(sibling).length === indexIn(sibling) + 1 &&
      nameOf(before?.block) !== nameOf(unit.block)
    ) {
      sibling = ownerOf(sibling);
    }
    group = groupOf(sibling);
    index = indexIn(sibling) + 1;
  } else if (parent) {
    const existing = elementsOf(parent).find((node) => nameOf(node) === 'blockgroup');
    group = existing ?? new Y.XmlElement('blockGroup');
    if (!existing) parent.push([group]);
  } else {
    group = fragment.get(0) as Y.XmlElement;
  }

  const source = target ?? unit;
  // The block may have been changed or exchanged in step 1.
  const block = (elementsOf(source.container)[0] ?? source.block).clone();
  const container = new Y.XmlElement('blockContainer');
  group.insert(index, [container]);
  for (const [key, value] of Object.entries(attributesOf(source.container))) {
    setAttribute(container, key, value);
  }
  if (!target) container.setAttribute('id', randomUUID());
  container.push([block]);
  return container;
}

/** Removes a block; blocks nested below it that stay move up to its place. */
function remove(container: Y.XmlElement): void {
  const group = groupOf(container);
  const index = indexIn(container);
  const nested = elementsOf(container).find((node) => nameOf(node) === 'blockgroup');
  const staying = nested ? elementsOf(nested).map((child) => child.clone()) : [];
  if (staying.length > 0) group.insert(index + 1, staying);
  group.delete(index, 1);
  if (group.length === 0 && nameOf(group.parent) === 'blockcontainer') {
    const owner = group.parent as Y.XmlElement;
    owner.delete(owner.toArray().indexOf(group), 1);
  }
}
