/**
 * What a duplicate of a collaborative document starts with. The source is the
 * Yjs state: `content` is only the preview the Hocuspocus store hook cuts to
 * 2,000 characters.
 */
import { type CollabSubtype } from '@gruenerator/contracts';
import { blockNoteToHtml } from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME } from '@gruenerator/shared/yjs';
import * as Y from 'yjs';

import { ensureHtml } from './contentNormalization.js';
import { loadLiveYjsDoc } from './liveYjsDoc.js';
import { type CollaborativeDocument } from './types.js';

/** BlockNote documents: only the text fragment is copied. */
const TEXT_SUBTYPES: ReadonlySet<string> = new Set<CollabSubtype>([
  'blank',
  'docs',
  'antrag',
  'pressemitteilung',
  'protokoll',
  'notizen',
  'redaktionsplan',
  'checkliste',
  'einladung',
  'tabelle',
]);

/** Their Y.Doc is the whole model, and `content` is a preview or metadata of it. */
const STATE_SUBTYPES: ReadonlySet<string> = new Set<CollabSubtype>([
  'sheets',
  'presentations',
  'boards',
]);

export interface DuplicateContent {
  content: string;
  /** Initial Y.Doc of the copy; null: it hydrates from `content`, like its original. */
  state: Y.Doc | null;
  /** Canvas, video and PDF need more than a Y.Doc and are still seeded from `content`. */
  seedFromContent: boolean;
}

// BlockNote's comment mark overlaps itself, so y-prosemirror stores it as `comment--<hash>`.
const COMMENT_ATTRIBUTE = /^comment(--[A-Za-z0-9+/=]{8})?$/;

/**
 * Deep copy without comment anchors: the threads stay with the original. Pending
 * suggestion marks stay, so neither the old nor the new wording gets lost.
 */
function cloneWithoutComments(node: unknown): Y.XmlElement | Y.XmlText {
  if (node instanceof Y.XmlText) {
    const delta = node.toDelta() as { insert: unknown; attributes?: Record<string, unknown> }[];
    const text = new Y.XmlText();
    text.applyDelta(
      delta.map(({ insert, attributes }) => ({
        insert,
        attributes: Object.fromEntries(
          Object.entries(attributes ?? {}).filter(([key]) => !COMMENT_ATTRIBUTE.test(key))
        ),
      }))
    );
    return text;
  }
  // BlockNote writes only elements and texts into its fragment.
  const source = node as Y.XmlElement;
  const element = new Y.XmlElement(source.nodeName);
  for (const [key, value] of Object.entries(source.getAttributes())) {
    element.setAttribute(key, value as string);
  }
  element.insert(0, source.toArray().map(cloneWithoutComments));
  return element;
}

/** Throws when the stored state cannot be read; a copy of the preview would lose text. */
export async function duplicateContent(original: CollaborativeDocument): Promise<DuplicateContent> {
  const subtype = original.document_subtype ?? 'docs';
  const stored = original.content || '';

  if (STATE_SUBTYPES.has(subtype)) {
    return { content: stored, state: await loadLiveYjsDoc(original.id), seedFromContent: false };
  }
  if (!TEXT_SUBTYPES.has(subtype)) {
    return { content: ensureHtml(stored), state: null, seedFromContent: true };
  }

  const source = (await loadLiveYjsDoc(original.id))?.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  // Never opened: `content` is still the full text, and the editor hydrates from it.
  if (!source || source.length === 0) {
    return { content: ensureHtml(stored), state: null, seedFromContent: false };
  }

  const state = new Y.Doc();
  const fragment = state.getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  fragment.insert(0, source.toArray().map(cloneWithoutComments));
  return { content: blockNoteToHtml(fragment), state, seedFromContent: false };
}
