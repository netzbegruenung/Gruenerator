/**
 * The model behind a message's document menu.
 *
 * Split out from `MessageActions` for the same reason mobile's `menuActions.ts`
 * exists: what can actually be wrong here is which entries are offered, under
 * which conditions, and what they are called — not the markup around them.
 * Rendering a Radix menu in jsdom to read four labels back would test the menu
 * library.
 */
import { type CloudExportProvider, type ConnectorTargetProvider } from '@gruenerator/contracts';

import { CLOUD_EXPORT_LABELS } from './cloudExport';
import { CONNECTOR_SEND_LABELS } from './connectorSend';

/** Identifiers, not labels — the component maps these to icons and handlers. */
export type DocumentActionId =
  | 'docs'
  | 'docx'
  | 'pdf'
  | 'pdf-letterhead'
  | 'md'
  | 'txt'
  | `csv-${number}`
  | 'explainable'
  | 'podcast'
  | 'recipe'
  | `cloud-${CloudExportProvider}`
  | `send-${ConnectorTargetProvider}`;

/**
 * Where an entry sits in the menu. `more` is the „Weitere Formate“ submenu:
 * formats few people pick, kept out of the first level so it stays short
 * enough to scan (nine flat entries with four identical icons did not).
 */
export type DocumentActionGroup = 'edit' | 'save' | 'more' | 'reuse';

export interface DocumentActionDescriptor {
  id: DocumentActionId;
  label: string;
  group: DocumentActionGroup;
}

export interface DocumentActionOptions {
  /** A doc was already created from this message — reopen it instead. */
  hasLinkedDoc: boolean;
  /**
   * The host injected `onExportPdfLetterhead`. Without it there is no dialog to
   * choose an Absender in, so the entry is not offered at all rather than
   * offered and broken.
   */
  canExportPdfLetterhead: boolean;
  /**
   * A persisted notebook answer: the server rewrites it into an Explainable
   * (plain language plus illustrations), so it needs the stored message id.
   */
  canCreateExplainable: boolean;
  /**
   * The host has a podcast player page (`getPodcastUrl`) and the message is
   * not read-only — the podcast is made from the text itself.
   */
  canCreatePodcast: boolean;
  /**
   * The answer can become a recipe ({@link canSaveAsRecipe}). Optional so hosts
   * and callers that never offer it need not name it.
   */
  canSaveAsRecipe?: boolean;
  /**
   * Connected drives the Word file can be saved into, in display order.
   * Optional so callers that never offer it need not name it.
   */
  cloudTargets?: readonly CloudExportProvider[];
  /**
   * Connected providers that take the export into a chosen target (Teams
   * channel or Slack channel), in display order.
   */
  sendTargets?: readonly ConnectorTargetProvider[];
  /**
   * Markdown tables in the answer; each can leave as its own CSV. Optional so
   * callers that never offer it need not name it.
   */
  tableCount?: number;
}

/**
 * „Als Rezept speichern“ is for an assistant answer that has text and sits in a
 * chat the person can write to; the host must be able to open the recipe
 * creator (it carries the answer as navigation state, which a bare
 * `location.assign` cannot). The user's own messages never get the menu.
 */
export function canSaveAsRecipe({
  role,
  text,
  hasNavigation,
  readOnly,
}: {
  role: string;
  text: string;
  hasNavigation: boolean;
  readOnly: boolean;
}): boolean {
  return role === 'assistant' && text.trim().length > 0 && hasNavigation && !readOnly;
}

/**
 * The notebook page opts in (`ExplainableActionProvider`), and the answer must
 * already be a stored row — the server builds the Explainable from that row.
 */
export function canCreateExplainable({
  offered,
  persistedMessageId,
  readOnly,
}: {
  offered: boolean;
  persistedMessageId: string | null;
  readOnly: boolean;
}): boolean {
  return offered && Boolean(persistedMessageId) && !readOnly;
}

export function buildDocumentActions({
  hasLinkedDoc,
  canExportPdfLetterhead,
  canCreateExplainable,
  canCreatePodcast,
  canSaveAsRecipe = false,
  cloudTargets = [],
  sendTargets = [],
  tableCount = 0,
}: DocumentActionOptions): DocumentActionDescriptor[] {
  return [
    {
      id: 'docs',
      label: hasLinkedDoc ? 'Im Editor öffnen' : 'Im Editor bearbeiten',
      group: 'edit',
    },
    { id: 'docx', label: 'Als Word (.docx)', group: 'save' },
    ...cloudTargets.map((provider) => ({
      id: `cloud-${provider}` as const,
      label: CLOUD_EXPORT_LABELS[provider],
      group: 'save' as const,
    })),
    ...sendTargets.map((provider) => ({
      id: `send-${provider}` as const,
      label: CONNECTOR_SEND_LABELS[provider],
      group: 'save' as const,
    })),
    { id: 'pdf', label: 'Als PDF', group: 'save' },
    // Inside „Weitere Formate“ the „Als“ is said by the submenu already.
    ...(canExportPdfLetterhead
      ? [{ id: 'pdf-letterhead' as const, label: 'PDF mit Briefkopf …', group: 'more' as const }]
      : []),
    { id: 'md', label: 'Markdown (.md)', group: 'more' },
    { id: 'txt', label: 'Text (.txt)', group: 'more' },
    ...Array.from({ length: tableCount }, (_, i) => ({
      id: `csv-${i}` as const,
      label: tableCount === 1 ? 'Tabelle als CSV' : `Tabelle ${i + 1} als CSV`,
      group: 'more' as const,
    })),
    ...(canCreateExplainable
      ? [{ id: 'explainable' as const, label: 'Als Explainable öffnen', group: 'reuse' as const }]
      : []),
    ...(canCreatePodcast
      ? [{ id: 'podcast' as const, label: 'Als Podcast anhören', group: 'reuse' as const }]
      : []),
    ...(canSaveAsRecipe
      ? [{ id: 'recipe' as const, label: 'Als Rezept speichern', group: 'reuse' as const }]
      : []),
  ];
}

/**
 * Title for the PDF export — the message's first heading, else its opening
 * sentence. The PDF renderer drops a first block that repeats the title
 * (`dropRepeatedHeadline`), so a message starting with that heading does not
 * print it twice.
 */
/**
 * First ATX heading, scanned line by line instead of matched with
 * `/^\s{0,3}#{1,6}\s+(.+)$/m` — same reason as the HTML-tag scanner in this
 * branch: the regex reads a chat message, and CodeQL reports the whitespace
 * quantifiers as js/polynomial-redos. A hand-rolled walk is linear by
 * construction.
 */
function firstHeading(content: string): string | null {
  for (const rawLine of content.split('\n')) {
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
    let i = 0;
    while (i < 3 && (line[i] === ' ' || line[i] === '\t')) i++;
    let hashes = 0;
    while (hashes < 6 && line[i + hashes] === '#') hashes++;
    if (hashes === 0) continue;
    let j = i + hashes;
    if (line[j] !== ' ' && line[j] !== '\t') continue;
    while (line[j] === ' ' || line[j] === '\t') j++;
    if (j < line.length) return line.slice(j);
  }
  return null;
}

export function messageTitle(content: string): string {
  const heading = firstHeading(content);
  // No leading `\s*` before the class: `\s` is already in it, and the two
  // overlapping made the match backtrack on long runs of whitespace (CodeQL
  // 1417).
  const source = heading ?? content.replace(/^[#>\-*\d.\s]+/, '');
  const text = source
    .replace(/[*_`~[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  // A lazy match with a lookahead, not `split(/(?<=[.!?])\s/)`: WebKit
  // without lookbehind support cannot compile that pattern and throws
  // `SyntaxError: Invalid regular expression: invalid group specifier name`
  // instead of returning a title. The cut is the same — everything up to and
  // including the first sentence end that is followed by whitespace.
  const firstSentence = /^[\s\S]*?[.!?](?=\s)/.exec(text)?.[0] ?? text;
  return firstSentence.slice(0, 60).trim() || 'Chat-Nachricht';
}

/**
 * The backend sends both an ASCII `filename="…"` and the RFC 5987
 * `filename*=UTF-8''…`. Prefer the latter — the ASCII fallback replaces every
 * Umlaut with `_`, so reading only it turned "Bedeutung für Grüne" into
 * "Bedeutung f_r Gr_ne".
 */
export function filenameFromDisposition(header: string | null, extension: string): string {
  const encoded = header?.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      /* fall through to the ASCII form */
    }
  }
  return header?.match(/filename="([^"]+)"/)?.[1] || `chat-nachricht.${extension}`;
}
