/**
 * Die Quellen eines Chatbots, die nicht aus freigegebenen Notebooks kommen: die Seiten und
 * Blogartikel der veröffentlichten Website (Schalter `use_site_content`, nur Website-Chatbots) und
 * die festen Antworten (`faq`). Beide liegen als gewöhnliche Dokumente in EINEM Notebook der
 * Inhaber*in („Chatbot: <Name>“, `chatbots.source_notebook_id`): Suche, Zitate und Priorität laufen
 * damit über denselben Weg wie jede andere Quelle, und die Person sieht in ihren Notebooks, woraus
 * ihr Chatbot antwortet.
 *
 * Abgeglichen wird beim Veröffentlichen und Zurückziehen der Website, beim Speichern der
 * Einstellungen und beim Entfernen des Chatbots. `source_docs` merkt sich je Quelle Dokument und
 * Inhalts-Hash, sodass nur Geändertes neu eingebettet wird. Eine Quelle, die die Person aus dem
 * Notebook genommen oder gelöscht hat, wird beim nächsten Abgleich wieder eingelesen.
 */
import { createHash } from 'node:crypto';

import {
  claimRuns,
  type PublicSitePost,
  type PublishedSiteSnapshot,
  type SiteChatbotFaqEntry,
} from '@gruenerator/contracts';
import { articleDocToMarkdown, siteRichTextToMarkdown } from '@gruenerator/contracts/site-markdown';
import { sitePaths } from '@gruenerator/sites-design/server';
import { and, eq } from 'drizzle-orm';

import {
  chatbots,
  type ChatbotRow,
  type ChatbotSourceDocs,
  userSites,
} from '../../../database/schema/sites.js';
import { getDrizzleInstance } from '../../../database/services/DrizzleService.js';
import { NotebookQdrantHelper } from '../../../database/services/NotebookQdrantHelper.js';
import { notTrashed } from '../../../database/trash.js';
import { createLogger } from '../../../utils/logger.js';
import {
  DocumentSearchService,
  getPostgresDocumentService,
} from '../../document-services/index.js';
import { storeExtractedDocument } from '../../sync/storeExtractedDocument.js';
import { getProfileService } from '../../user/ProfileService.js';
import { publicPosts } from '../blog/publicBlog.js';
import { parsePublishedSnapshot, publishedSiteQuery } from '../publishedSite.js';
import { publicSiteOrigin } from '../siteService.js';

const log = createLogger('chatbotSources');

/** `documents.source_type` of everything this module writes. */
export const CHATBOT_SOURCE_TYPE = 'chatbot_source';

/** So viele Blogartikel liest der Chatbot, die neuesten zuerst. */
export const CHATBOT_SOURCE_POSTS_MAX = 50;

export interface ChatbotSourceDoc {
  /** `page:<id>`, `post:<id>` oder `faq`. */
  key: string;
  title: string;
  /** Öffentliche Adresse; die Quellenkarte verlinkt sie. */
  url: string | null;
  text: string;
  /** Feste Antworten sind maßgeblich (Notebook-Priorität „hoch“). */
  high: boolean;
}

type SnapshotBlock = PublishedSiteSnapshot['sections']['pages'][number]['blocks'][number];

const heading = (level: number, text: string | undefined): string =>
  text?.trim() ? `${'#'.repeat(level)} ${text.trim()}` : '';

const join = (parts: readonly string[]): string =>
  parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join('\n\n');

/** Was eine Besucher*in von einem Baustein liest, als strukturiertes Markdown. */
export function blockMarkdown(block: SnapshotBlock): string {
  if (block.hidden) return '';
  switch (block.type) {
    case 'hero':
      return join([
        block.greeting ?? '',
        ...[block.claim, block.claim2].map((claim) =>
          claimRuns(claim)
            .map((run) => run.text)
            .join('')
        ),
      ]);
    case 'about':
      return join([heading(2, block.title), siteRichTextToMarkdown(block.content)]);
    case 'text':
      return join([heading(2, block.title), block.lead, siteRichTextToMarkdown(block.content)]);
    case 'quote':
      return block.text.trim()
        ? `> ${block.text.trim()}\n\n— ${[block.author, block.role].filter(Boolean).join(', ')}`
        : '';
    case 'callout':
      return join([heading(2, block.title), block.text]);
    // The button that opens the Chatbot: nothing a visitor could ask about.
    case 'chat':
      return '';
    case 'highlights':
    case 'milestones':
      return join([
        heading(2, block.title),
        ...block.items.map((item) => join([heading(3, item.title), item.text])),
      ]);
    case 'faq':
      return join([
        heading(2, block.title),
        ...block.items.map((item) =>
          join([heading(3, item.title), siteRichTextToMarkdown(item.content)])
        ),
      ]);
    case 'heroImage':
      return join([heading(2, block.title), block.subtitle]);
    case 'themes':
      return join([
        heading(2, block.title ?? 'Meine Themen'),
        ...block.items.map((item) =>
          join([heading(3, item.title), siteRichTextToMarkdown(item.content)])
        ),
      ]);
    case 'actions':
      return join([
        heading(2, block.title ?? 'Mach mit'),
        ...block.items.map((item) => (item.text ? `- ${item.text}` : '')),
      ]);
    case 'posts':
    case 'socialFeed':
    case 'contact':
      return '';
  }
}

/** Kontaktwege der Website, damit „Wie erreiche ich dich?“ eine Quelle hat. */
function contactMarkdown(snapshot: PublishedSiteSnapshot): string {
  const lines = [
    snapshot.contact_email && `- E-Mail: ${snapshot.contact_email}`,
    snapshot.contact_phone && `- Telefon: ${snapshot.contact_phone}`,
    ...Object.entries(snapshot.social_links).map(([platform, url]) => `- ${platform}: ${url}`),
  ].filter(Boolean);
  return lines.length ? join([heading(2, 'Kontakt'), lines.join('\n')]) : '';
}

/**
 * Die Seiten und Blogartikel einer veröffentlichten Website als Quellen. Ausgeblendete Seiten
 * und Bausteine fehlen, ebenso Seiten ohne lesbaren Text.
 */
export function siteSourceDocs(
  snapshot: PublishedSiteSnapshot,
  handle: string,
  origin: string | null,
  posts: readonly PublicSitePost[]
): ChatbotSourceDoc[] {
  const paths = sitePaths(handle);
  const url = (path: string) => (origin ? `${origin}${path}` : null);
  const docs: ChatbotSourceDoc[] = [];
  for (const [index, page] of snapshot.sections.pages.entries()) {
    if (page.hidden) continue;
    const home = index === 0;
    const title = home ? snapshot.site_title : page.title || snapshot.site_title;
    const body = join([...page.blocks.map(blockMarkdown), home ? contactMarkdown(snapshot) : '']);
    if (!body) continue;
    docs.push({
      key: `page:${page.id}`,
      title,
      url: url(home ? paths.home : paths.page(page.slug)),
      text: join([
        heading(1, home && snapshot.tagline ? `${title} – ${snapshot.tagline}` : title),
        body,
      ]),
      high: false,
    });
  }
  for (const post of posts) {
    const body = articleDocToMarkdown(post.body);
    if (!body.trim()) continue;
    docs.push({
      key: `post:${post.slug}`,
      title: post.title,
      url: url(paths.blogPaths.post(post.slug)),
      text: join([
        heading(1, post.title),
        `Veröffentlicht am ${post.publishedAt.slice(0, 10)}${post.authorName ? ` von ${post.authorName}` : ''}.`,
        body,
      ]),
      high: false,
    });
  }
  return docs;
}

/** Die festen Antworten als eine maßgebliche Quelle. */
export function faqSourceDoc(faq: readonly SiteChatbotFaqEntry[]): ChatbotSourceDoc | null {
  if (faq.length === 0) return null;
  return {
    key: 'faq',
    title: 'Feste Antworten',
    url: null,
    text: join([
      heading(1, 'Feste Antworten'),
      ...faq.map((entry) => join([heading(2, entry.question), entry.answer])),
    ]),
    high: true,
  };
}

export const sourceHash = (doc: ChatbotSourceDoc): string =>
  createHash('sha256')
    .update(JSON.stringify([doc.title, doc.url, doc.text, doc.high]))
    .digest('hex');

/** Welche Dokumente ein Abgleich einliest, behält und entfernt. Rein, damit es testbar ist. */
export function planSourceSync(
  desired: readonly ChatbotSourceDoc[],
  stored: ChatbotSourceDocs,
  linked: ReadonlySet<string>
): { write: ChatbotSourceDoc[]; keep: string[]; drop: string[] } {
  const write: ChatbotSourceDoc[] = [];
  const keep: string[] = [];
  const wanted = new Set(desired.map((d) => d.key));
  for (const doc of desired) {
    const prior = stored[doc.key];
    if (prior && prior.hash === sourceHash(doc) && linked.has(prior.documentId)) keep.push(doc.key);
    else write.push(doc);
  }
  const drop = Object.entries(stored)
    .filter(([key]) => !wanted.has(key))
    .map(([, entry]) => entry.documentId);
  return { write, keep, drop };
}

let helper: NotebookQdrantHelper | null = null;
const notebooks = () => (helper ??= new NotebookQdrantHelper());
let search: DocumentSearchService | null = null;

/** The published Website of a Chatbot, or null when it is offline, trashed or hidden. */
async function publishedSiteOf(
  siteId: string
): Promise<{ handle: string; snapshot: PublishedSiteSnapshot } | null> {
  const db = getDrizzleInstance();
  const rows = await db
    .select({ subdomain: userSites.subdomain })
    .from(userSites)
    .where(and(eq(userSites.id, siteId), notTrashed(userSites)))
    .limit(1);
  const handle = rows[0]?.subdomain;
  if (!handle) return null;
  const snapshot = parsePublishedSnapshot((await publishedSiteQuery(db, handle))[0] ?? null);
  return snapshot ? { handle, snapshot } : null;
}

async function desiredDocs(row: ChatbotRow): Promise<ChatbotSourceDoc[]> {
  const docs: ChatbotSourceDoc[] = [];
  if (row.site_id && row.use_site_content) {
    const site = await publishedSiteOf(row.site_id);
    if (site) {
      const { posts } = await publicPosts(site.handle, { limit: CHATBOT_SOURCE_POSTS_MAX });
      docs.push(...siteSourceDocs(site.snapshot, site.handle, publicSiteOrigin(), posts));
    }
  }
  const faq = faqSourceDoc(row.faq);
  if (faq) docs.push(faq);
  return docs;
}

/** A source document is gone for good: row, vectors and notebook links (a sync removal). */
async function deleteSourceDocument(documentId: string, userId: string): Promise<void> {
  search ??= new DocumentSearchService();
  await Promise.allSettled([
    getPostgresDocumentService().deleteDocument(documentId, userId),
    search.deleteDocumentVectors(documentId, userId),
    notebooks().removeDocumentsFromAllCollections([documentId]),
  ]);
}

async function ensureNotebook(row: ChatbotRow): Promise<string> {
  if (row.source_notebook_id) {
    const existing = await notebooks().getNotebookCollection(row.source_notebook_id);
    if (existing && existing.user_id === row.owner_user_id) return existing.id;
  }
  const profile = await getProfileService().getProfileById(row.owner_user_id);
  const created = await notebooks().storeNotebookCollection({
    user_id: row.owner_user_id,
    name: `Chatbot: ${row.name}`.slice(0, 100),
    description:
      'Pflegt der Chatbot selbst: Inhalte der Website und feste Antworten. Ändern lassen sie sich in den Einstellungen des Chatbots.',
    audience: profile?.locale === 'de-AT' ? 'de-AT' : 'de-DE',
    settings: { wolke_folders: [], linked_docs: [], wordpress_sites: [] },
    document_count: 0,
  });
  return created.collection_id;
}

async function saveState(id: string, notebookId: string | null, docs: ChatbotSourceDocs) {
  await getDrizzleInstance()
    .update(chatbots)
    .set({ source_notebook_id: notebookId, source_docs: docs })
    .where(eq(chatbots.id, id));
}

/**
 * Entfernt Notebook und Dokumente der Chatbot-Quellen. Für einen Chatbot, der gelöscht wird
 * (vorher aufrufen, die Zeile wird gebraucht), und wenn keine Quelle mehr übrig ist.
 */
export async function removeChatbotSources(row: ChatbotRow): Promise<void> {
  const docs = Object.values(row.source_docs);
  if (!row.source_notebook_id && docs.length === 0) return;
  const owner = row.source_notebook_id
    ? ((await notebooks().getNotebookCollection(row.source_notebook_id, { includeTrashed: true }))
        ?.user_id ?? row.owner_user_id)
    : row.owner_user_id;
  for (const doc of docs) await deleteSourceDocument(doc.documentId, owner);
  if (row.source_notebook_id) {
    await notebooks()
      .deleteNotebookCollection(row.source_notebook_id)
      .catch((err: unknown) => log.warn(`[chatbotSources] notebook not deleted`, err));
  }
}

/** Was ein Abgleich an der Zeile ändert. */
export type ChatbotSourceState = Pick<ChatbotRow, 'source_notebook_id' | 'source_docs'>;

async function syncNow(chatbotId: string): Promise<ChatbotSourceState | null> {
  const rows = await getDrizzleInstance()
    .select()
    .from(chatbots)
    .where(eq(chatbots.id, chatbotId))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  const desired = await desiredDocs(row);
  if (desired.length === 0) {
    await removeChatbotSources(row);
    if (row.source_notebook_id || Object.keys(row.source_docs).length) {
      await saveState(row.id, null, {});
    }
    return { source_notebook_id: null, source_docs: {} };
  }

  // Wer speichert, wird Inhaber*in (`saveChatbot`): ein Notebook der Vorgängerin räumt sich ab.
  const prior = row.source_notebook_id
    ? await notebooks().getNotebookCollection(row.source_notebook_id)
    : null;
  if (prior && prior.user_id !== row.owner_user_id) {
    await removeChatbotSources(row);
    row.source_notebook_id = null;
    row.source_docs = {};
  }
  const notebookId = await ensureNotebook(row);
  const linked = new Set(
    (await notebooks().getCollectionDocuments(notebookId)).map((d) => d.document_id)
  );
  const plan = planSourceSync(desired, row.source_docs, linked);
  const next: ChatbotSourceDocs = {};
  for (const key of plan.keep) next[key] = row.source_docs[key]!;
  for (const doc of plan.write) {
    // A changed source is stored as a new document and the old one deleted: its title and public
    // address may have changed, and the update path keeps neither.
    const stored = await storeExtractedDocument({
      userId: row.owner_user_id,
      existingDocumentId: null,
      text: doc.text,
      title: doc.title,
      filename: `${doc.key.replace(/[^a-z0-9-]+/gi, '-')}.md`,
      fileSize: Buffer.byteLength(doc.text),
      create: { sourceType: CHATBOT_SOURCE_TYPE, sourceUrl: doc.url },
      vectorMetadata: {
        sourceType: CHATBOT_SOURCE_TYPE,
        title: doc.title,
        additionalPayload: { source_url: doc.url, chatbot_id: row.id },
      },
    });
    const prior = row.source_docs[doc.key];
    if (prior) await deleteSourceDocument(prior.documentId, row.owner_user_id);
    if (!stored.stored) continue;
    await notebooks().addDocumentsToCollection(notebookId, [stored.documentId], row.owner_user_id);
    if (doc.high) await notebooks().setDocumentPriority(notebookId, stored.documentId, 'high');
    next[doc.key] = { documentId: stored.documentId, hash: sourceHash(doc) };
  }
  for (const documentId of plan.drop) await deleteSourceDocument(documentId, row.owner_user_id);
  await saveState(row.id, notebookId, next);
  log.info(
    `[chatbotSources] ${row.id}: ${plan.write.length} read in, ${plan.keep.length} unchanged, ${plan.drop.length} removed`
  );
  return { source_notebook_id: notebookId, source_docs: next };
}

const running = new Map<string, Promise<ChatbotSourceState | null>>();

/**
 * Gleicht die Quellen eines Chatbots ab. Läufe desselben Chatbots warten aufeinander (in diesem
 * Prozess); ein Fehler wird protokolliert, nie geworfen: Veröffentlichen und Speichern sollen
 * nicht am Einlesen scheitern. Gibt den neuen Stand zurück, `null` nach einem Fehler.
 */
export function syncChatbotSources(chatbotId: string): Promise<ChatbotSourceState | null> {
  const previous = running.get(chatbotId) ?? Promise.resolve();
  const next = previous
    .then(() => syncNow(chatbotId))
    .catch((err: unknown) => {
      log.error(`[chatbotSources] ${chatbotId}: sync failed`, err);
      return null;
    })
    .finally(() => {
      if (running.get(chatbotId) === next) running.delete(chatbotId);
    });
  running.set(chatbotId, next);
  return next;
}

/** Der Chatbot einer Website gleicht ab (nach Veröffentlichen, Zurückziehen, Löschen). */
export async function syncSiteChatbotSources(siteId: string): Promise<void> {
  const rows = await getDrizzleInstance()
    .select({ id: chatbots.id })
    .from(chatbots)
    .where(eq(chatbots.site_id, siteId))
    .limit(1);
  if (rows[0]) await syncChatbotSources(rows[0].id);
}
