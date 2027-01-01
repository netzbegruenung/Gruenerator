import { YDOC_KEYS, readState, readStateKey } from '@ggraphic/core/ydoc';
import * as Y from 'yjs';

/**
 * Whiteboard texts from the ggraphic document a whiteboard board is (page `configId:
 * 'whiteboard'`, document version 4). Page state is read ONLY through the codec of
 * `@ggraphic/core/ydoc` (`readStateKey`), so structured (v4) and plain (older) storage both read.
 */

/** Core text instances (`@ggraphic/core` `AdditionalText`, stateKey `additionalTexts`). */
const TEXT_KEY = 'additionalTexts';
const STICKY_KEY = 'stickyNotes';
const SECTION_KEY = 'boardSections';
const CONNECTOR_KEY = 'connectors';
const LAYER_ORDER_KEY = 'layerOrder';
const WHITEBOARD_CONFIG_ID = 'whiteboard';

interface TextCandidate {
  id: string | null;
  text: string;
}

function asList(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value)
    ? value.filter((v): v is Record<string, unknown> => !!v && typeof v === 'object')
    : [];
}

function collect(stateY: Y.Map<unknown>, key: string, field: string, out: TextCandidate[]): void {
  for (const item of asList(readStateKey(stateY, key))) {
    const raw = item[field];
    const text = typeof raw === 'string' ? raw.trim() : '';
    if (!text) continue;
    out.push({ id: typeof item.id === 'string' ? item.id : null, text });
  }
}

function whiteboardPagesOf(ydoc: Y.Doc): Array<Y.Map<unknown>> {
  if (!ydoc.share.has(YDOC_KEYS.pagesById)) return [];
  const pages: Array<Y.Map<unknown>> = [];
  for (const page of ydoc.getMap<unknown>(YDOC_KEYS.pagesById).values()) {
    if (page instanceof Y.Map && page.get(YDOC_KEYS.configId) === WHITEBOARD_CONFIG_ID) {
      pages.push(page);
    }
  }
  return pages;
}

/** Does the doc hold a ggraphic whiteboard page? Other canvas docs (`pagesById`) do not. */
export function hasWhiteboardPage(ydoc: Y.Doc): boolean {
  return whiteboardPagesOf(ydoc).length > 0;
}

/**
 * A fresh Y.Doc holding only the ggraphic document of `source` (`pagesById` and `meta`). Nested
 * Yjs types are cloned structurally, so structured (v4) state maps survive.
 */
export function copyWhiteboardDoc(source: Y.Doc): Y.Doc {
  const copy = new Y.Doc();
  copy.transact(() => {
    for (const key of [YDOC_KEYS.pagesById, YDOC_KEYS.meta]) {
      if (!source.share.has(key)) continue;
      const to = copy.getMap<unknown>(key);
      for (const [k, v] of source.getMap<unknown>(key).entries()) {
        to.set(k, v instanceof Y.AbstractType ? v.clone() : v);
      }
    }
  });
  return copy;
}

/**
 * Texts of sticky notes, text instances, section titles and connector labels, ordered by the
 * page's `layerOrder` (elements it does not list follow in collection order). `limit` caps the
 * result; `null` returns all.
 */
export function whiteboardTexts(ydoc: Y.Doc, limit: number | null): string[] {
  const whiteboardPages = whiteboardPagesOf(ydoc);
  if (whiteboardPages.length === 0) return [];

  const texts: string[] = [];
  for (const page of whiteboardPages) {
    const stateY: unknown = page.get(YDOC_KEYS.state);
    if (!(stateY instanceof Y.Map)) continue;

    const found: TextCandidate[] = [];
    collect(stateY, STICKY_KEY, 'text', found);
    collect(stateY, TEXT_KEY, 'text', found);
    collect(stateY, SECTION_KEY, 'title', found);
    collect(stateY, CONNECTOR_KEY, 'label', found);

    const order = readStateKey(stateY, LAYER_ORDER_KEY);
    const rank = new Map<string, number>();
    if (Array.isArray(order)) {
      order.forEach((id, index) => {
        if (typeof id === 'string') rank.set(id, index);
      });
    }
    // Stable sort: unlisted elements (rank Infinity) keep collection order after the listed ones.
    const ranked = found
      .map((candidate, index) => ({
        candidate,
        index,
        rank: candidate.id !== null ? (rank.get(candidate.id) ?? Infinity) : Infinity,
      }))
      .sort((a, b) => (a.rank === b.rank ? a.index - b.index : a.rank - b.rank));
    for (const { candidate } of ranked) texts.push(candidate.text);
  }

  return limit === null ? texts : texts.slice(0, limit);
}

export interface WhiteboardElementInfo {
  /** German name of the kind ("Haftnotiz", "Text", …); "Element" when the kind has no name. */
  kind: string;
  /** The element's own text, when it has one. */
  text: string | null;
}

const KIND_NAMES: Record<string, string> = {
  [STICKY_KEY]: 'Haftnotiz',
  [TEXT_KEY]: 'Text',
  [SECTION_KEY]: 'Bereich',
  [CONNECTOR_KEY]: 'Verbindung',
};
const TEXT_FIELDS = ['text', 'title', 'label'] as const;

/**
 * Every element of the whiteboard page by id (all collections, read through the codec), with its
 * kind name and text. The set of ids is what tells a comment on a live element from one on a
 * deleted element; an empty map means there is no whiteboard page (yet).
 */
export function whiteboardElementIndex(ydoc: Y.Doc): Map<string, WhiteboardElementInfo> {
  const index = new Map<string, WhiteboardElementInfo>();
  for (const page of whiteboardPagesOf(ydoc)) {
    const stateY: unknown = page.get(YDOC_KEYS.state);
    if (!(stateY instanceof Y.Map)) continue;
    for (const [key, value] of Object.entries(readState(stateY))) {
      for (const item of asList(value)) {
        if (typeof item.id !== 'string') continue;
        let text: string | null = null;
        for (const field of TEXT_FIELDS) {
          const raw = item[field];
          if (typeof raw === 'string' && raw.trim()) {
            text = raw.trim();
            break;
          }
        }
        index.set(item.id, { kind: KIND_NAMES[key] ?? 'Element', text });
      }
    }
  }
  return index;
}
