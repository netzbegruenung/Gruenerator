/**
 * Der Blog einer Website im Chat: `blog_lesen`, `blog_artikel_schreiben`,
 * `blog_artikel_veroeffentlichen` und `blog_artikel_loeschen`.
 *
 * Artikel liegen in `site_posts`, Titel und Text in ihrem Dokument. Jede Tür (REST, Chat, MCP)
 * nutzt dieselben Dienste (`services/sites/blog/`) und Rollen; die Felder des Artikels schützt
 * `rev`, den Text `textstand` (die Prüfsumme des Live-Dokuments). Schreiben ändert nur den Arbeitsstand und bleibt privat; nach außen
 * sichtbar wird erst das Veröffentlichen, und das fragt wie Löschen über das Freigabe-Gate
 * (`INTERNAL_APPROVAL_REQUIRED_TOOLS`). Website-Auswahl und Freischaltung wie `siteTools.ts`.
 */
import {
  createSitePostBodySchema,
  isUnsplashPhotoUrl,
  SITE_POST_CHANGED_CODE,
  updateSitePostBodySchema,
  type ArticleDoc,
  type ArticleNotice,
  type SitePost,
  type SitePostListItem,
} from '@gruenerator/contracts';
import { articleDocToMarkdown, dropTitleHeading } from '@gruenerator/contracts/site-markdown';
import { blockNoteToHtml } from '@gruenerator/hocuspocus';
import { DOCUMENT_FRAGMENT_NAME, injectHtmlIntoFragment } from '@gruenerator/shared/yjs';
import { tool, type Tool } from 'ai';
import { load } from 'cheerio';
import * as Y from 'yjs';
import { z } from 'zod';

import { getPostgresInstance } from '../../../database/services/PostgresService.js';
import { updateCollaborativeDocument } from '../../../services/docs/CollaborativeDocumentService.js';
import { DOCS_ONLY_SUBTYPES } from '../../../services/docs/constants.js';
import { markdownToDocHtml } from '../../../services/docs/contentNormalization.js';
import {
  DocumentWriteConflict,
  readLiveDocument,
  replaceDocumentHtml,
  type LiveDocument,
} from '../../../services/docs/docContentService.js';
import { docHtmlToMarkdown } from '../../../services/docs/docHtml.js';
import { keepWhatMarkdownLoses, sameAddress } from '../../../services/docs/imageDetails.js';
import { docHtmlToArticle } from '../../../services/sites/blog/articleHtml.js';
import {
  siteAccess,
  type BlogFailure,
  type BlogResult,
} from '../../../services/sites/blog/blogResult.js';
import {
  createSitePost,
  getSitePost,
  listSitePosts,
  previewSitePost,
  publishSitePost,
  trashSitePost,
  updateSitePost,
} from '../../../services/sites/blog/postService.js';
import { listSiteTerms } from '../../../services/sites/blog/termService.js';
import { findSite } from '../../../services/sites/siteDraftOps.js';
import { resolveSiteImage } from '../../../services/sites/siteImages.js';
import { publicSiteUrl } from '../../../services/sites/siteService.js';

import {
  NO_SESSION,
  groundNote,
  refuseForbiddenAction,
  requireUserId,
  type PersonalToolCtx,
} from './personalDataTools.js';
import { SITE_REF, editorPath, targetSite } from './siteTools.js';

type Site = { id: string; subdomain: string };

const ARTICLE_REF = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .describe('Id oder Adresse (slug) des Artikels aus blog_lesen');

const documentLink = (documentId: string) => `/office/${documentId}`;

const blogLink = (site: Site) => `${editorPath(site.subdomain)}/blog`;
const articleLink = (site: Site, postId: string) =>
  `${blogLink(site)}/${encodeURIComponent(postId)}`;

/** Where a published article stands online; null without a configured sites host. */
function publicArticleUrl(site: Site, slug: string): string | null {
  const base = publicSiteUrl(site.subdomain);
  return base ? `${base}/blog/${slug}` : null;
}

/** A refusal of the services, said so the model can act on it. */
function failure(result: BlogFailure) {
  if (result.reason === 'conflict' && result.code === SITE_POST_CHANGED_CODE) {
    return {
      error: 'changed',
      note: 'Der Artikel wurde seit dem Lesen geändert (z. B. im Editor). Nichts ist gespeichert. Lies ihn mit blog_lesen neu und wiederhole die Änderung mit der neuen rev.',
    };
  }
  return {
    error: result.message,
    ...(result.reason === 'invalid' && result.issues
      ? { issues: result.issues.map((issue) => ({ path: issue.field, message: issue.message })) }
      : {}),
  };
}

/** The article a call means: by id, else by its address. */
async function findPost(
  userId: string,
  siteId: string,
  ref: string
): Promise<BlogResult<SitePostListItem>> {
  const list = await listSitePosts(userId, siteId, {});
  if (!list.ok) return list;
  const needle = ref.trim().toLowerCase();
  const post = list.value.posts.find((p) => p.id === ref.trim() || p.slug === needle);
  return post
    ? { ok: true, value: post }
    : { ok: false, reason: 'not_found', message: `Keinen Artikel „${ref}“ gefunden` };
}

/**
 * `![Bild](stock:Bäume Stadt)`: Markdown ends a target at the first space, so a keyword with
 * spaces would stay plain text. Encoded here, decoded again in `resolveBodyImages`; a caption
 * after it (`"Bildunterschrift"`) stays as it is.
 */
export function encodeImageRefs(md: string): string {
  return md.replace(
    /(!\[[^\]]*\]\()((?:stock|mediathek|sharepic):[^)"]*?)(\s+"(?:[^"\\]|\\.)*")?(\))/g,
    (_all, open: string, ref: string, title: string | undefined, close: string) =>
      `${open}${ref.trim().replace(/\s/g, '%20')}${title ?? ''}${close}`
  );
}

const decodeRef = (src: string): string => {
  try {
    return decodeURIComponent(src);
  } catch {
    return src;
  }
};

/** An address a document keeps; the conversion into Yjs drops every other picture. */
const isDocumentImage = (src: string): boolean => /^\/(?!\/)/.test(src) || isUnsplashPhotoUrl(src);

/**
 * Markdown → HTML for a document, every new picture reference resolved. Pictures the document
 * already holds (`kept`) stay as they are.
 */
async function textToHtml(
  userId: string,
  markdown: string,
  kept: ReadonlySet<string> = new Set()
): Promise<{ ok: true; html: string } | { ok: false; message: string }> {
  const $ = load(markdownToDocHtml(encodeImageRefs(markdown)), null, false);
  for (const img of $('img').toArray()) {
    const src = img.attribs['src'] ?? '';
    if (kept.has(sameAddress(src))) continue;
    const resolved = await resolveSiteImage(userId, decodeRef(src));
    if (!resolved.ok) return resolved;
    img.attribs['src'] = resolved.url;
  }
  return { ok: true, html: $.html() };
}

/** `html` as a document holds it: that form carries captions as `<figure>`. */
function asDocumentHtml(html: string): string {
  const fragment = new Y.Doc().getXmlFragment(DOCUMENT_FRAGMENT_NAME);
  injectHtmlIntoFragment(fragment, html);
  return blockNoteToHtml(fragment);
}

/** Whether rewriting the document through Markdown would lose some of it. */
function holdsMoreThanMarkdown({ html, signals }: LiveDocument): boolean {
  if (signals.colors || signals.lists || signals.media || signals.mentions) return true;
  const $ = load(html, null, false);
  return (
    $('[colspan], [rowspan]').length > 0 ||
    $('img')
      .toArray()
      .some((img) => !isDocumentImage(img.attribs['src'] ?? ''))
  );
}

const TEXT_CHANGED = 'Der Text wurde inzwischen geändert. Lies ihn mit blog_lesen neu.';
const openSuggestions = (documentId: string) =>
  `Im Dokument sind noch Änderungsvorschläge offen. Die Person nimmt sie dort an oder lehnt sie ab: ${documentLink(documentId)}`;
const openComments = (documentId: string) =>
  `In diesem Dokument gibt es offene Kommentare, die beim Ändern von hier aus ihre Stelle im Text verlieren würden. Bearbeite es direkt: ${documentLink(documentId)}.`;
const UNREACHABLE = 'Der Text ist gerade nicht erreichbar. Versuch es gleich noch einmal.';
const NO_DOCUMENT =
  'Dieser Artikel hat noch kein Dokument. Titel und Text kann ich noch nicht ändern, die anderen Angaben schon.';

/** A refused text write: nothing of this call is stored unless the caller says so. */
const refusal = (error: string, documentId: string) => ({
  error,
  note: 'Nichts ist gespeichert.',
  dokument: documentLink(documentId),
});

/**
 * The new HTML of an article's document from `text` or `ersetzen`, built on the live text and
 * bound to its hash; or why the document stays as it is.
 */
async function rewriteText(
  userId: string,
  documentId: string,
  change: {
    text: string | undefined;
    ersetzen: readonly { alt: string; neu: string }[] | undefined;
    textstand: string | undefined;
    title: string;
  }
): Promise<{ ok: true; html: string; hash: string } | { ok: false; refused: object }> {
  const refuse = (error: string) => ({ ok: false as const, refused: refusal(error, documentId) });
  if (change.text !== undefined && change.textstand === undefined) {
    return refuse(
      'Für "text" fehlt "textstand": erst den Artikel mit blog_lesen lesen, dann mit diesem textstand schreiben.'
    );
  }
  let live: LiveDocument;
  try {
    live = await readLiveDocument(documentId);
  } catch {
    return refuse(UNREACHABLE);
  }
  if (change.text !== undefined && change.textstand !== live.hash) return refuse(TEXT_CHANGED);
  if (live.signals.openSuggestions) return refuse(openSuggestions(documentId));
  if (live.signals.openComments) return refuse(openComments(documentId));
  if (holdsMoreThanMarkdown(live)) {
    return refuse(
      `In diesem Dokument stehen Inhalte, die ich hier nicht unverändert zurückschreiben kann. Bearbeite es direkt: ${documentLink(documentId)}`
    );
  }

  let markdown: string;
  if (change.ersetzen) {
    const replaced = replacePassages(docHtmlToMarkdown(live.html), change.ersetzen);
    if (!replaced.ok) return refuse(replaced.message);
    markdown = replaced.text;
  } else {
    markdown = dropTitleHeading(realLineBreaks(change.text ?? ''), change.title);
  }
  const kept = new Set(
    load(
      live.html,
      null,
      false
    )('img')
      .toArray()
      .map((img) => sameAddress(img.attribs['src'] ?? ''))
  );
  const next = await textToHtml(userId, markdown, kept);
  if (!next.ok) return refuse(next.message);
  if (!next.html.trim()) return refuse('Der neue Text ist leer.');
  return { ok: true, html: keepWhatMarkdownLoses(live.html, next.html), hash: live.hash };
}

/** What the Website shows differently from the document, in the words of the answer. */
const NOTICES: Record<ArticleNotice, string> = {
  colors: 'Farben und Ausrichtung entfallen auf der Website.',
  code: 'Durchgestrichenes und Code erscheinen als normaler Text.',
  lists: 'Checklisten und Aufklapplisten erscheinen als normale Listen.',
  media: 'Videos, Audio und Dateien fehlen auf der Website.',
  foreign_images: 'Bilder mit fremder Adresse fehlen auf der Website.',
  missing_alt: 'Mindestens ein Bild hat keine Beschreibung.',
  mentions: 'Erwähnungen (@Name) stehen öffentlich im Text.',
  link_editable:
    'Das Dokument ist per Link bearbeitbar: Auch wer nur den Link hat, ändert den Text, der beim nächsten Veröffentlichen online geht.',
  own_links: 'Links auf Seiten im Grünerator fehlen auf der Website, ihr Text bleibt.',
};

function describePost(site: Site, post: SitePost, live: LiveDocument | null) {
  const url = post.status === 'published' ? publicArticleUrl(site, post.slug) : null;
  return {
    id: post.id,
    rev: post.rev,
    status: post.status === 'published' ? 'veröffentlicht' : 'Entwurf',
    ...(post.hasUnpublishedChanges ? { unveroeffentlichte_aenderungen: true } : {}),
    titel: post.title,
    adresse: post.slug,
    kurzfassung: post.excerpt,
    ...(live
      ? {
          text: docHtmlToMarkdown(live.html),
          textstand: live.hash,
          dokument: documentLink(post.documentId!),
        }
      : { text: articleDocToMarkdown(post.body) }),
    titelbild: post.coverImage,
    autorin: post.authorName,
    beschreibung: post.metaDescription,
    kategorien: post.categories.map((term) => term.name),
    schlagwoerter: post.tags.map((term) => term.name),
    ...(post.publishedAt ? { veroeffentlicht_am: post.publishedAt } : {}),
    editor_link: articleLink(site, post.id),
    ...(url ? { oeffentlich: url } : {}),
  };
}

export function makeBlogReadTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Liest den Blog einer eigenen Website (Sites, grsites.de). Ohne "artikel": die Artikel (Id, Titel, Adresse, Status, Datum, Kategorien, Schlagwörter, rev), dazu die Kategorien und Schlagwörter der Website. Mit "artikel" (Id oder Adresse): ein Artikel ganz, der Text als Markdown, mit "rev", "textstand" und "dokument" (hier bearbeitet die Person Titel und Text). Eine leere "adresse" heißt: sie entsteht beim ersten Veröffentlichen aus dem Titel.

NUTZE vor jedem Ändern, Veröffentlichen oder Löschen eines Artikels: Ids und revs kommen nur von hier oder aus der Antwort von blog_artikel_schreiben.`,
    inputSchema: z.object({
      site: SITE_REF.optional(),
      artikel: ARTICLE_REF.optional(),
      status: z.enum(['entwurf', 'veroeffentlicht']).optional(),
      suche: z.string().trim().max(100).optional().describe('Teil des Titels'),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const found = await targetSite(state, userId, args.site);
      if ('error' in found) return { error: found.error };
      const site = found.site;
      if (args.artikel) {
        const ref = await findPost(userId, site.id, args.artikel);
        if (!ref.ok) return failure(ref);
        const post = await getSitePost(userId, site.id, ref.value.id);
        if (!post.ok) return failure(post);
        let live: LiveDocument | null = null;
        if (post.value.documentId) {
          try {
            live = await readLiveDocument(post.value.documentId);
          } catch {
            return { error: UNREACHABLE };
          }
        }
        groundNote(sourceRegistry, `Artikel „${post.value.title}“`, `Artikel gelesen.`);
        return describePost(site, post.value, live);
      }
      const [list, terms] = await Promise.all([
        listSitePosts(userId, site.id, {
          ...(args.status
            ? { status: args.status === 'entwurf' ? ('draft' as const) : ('published' as const) }
            : {}),
          ...(args.suche ? { q: args.suche } : {}),
        }),
        listSiteTerms(userId, site.id),
      ]);
      if (!list.ok) return failure(list);
      if (!terms.ok) return failure(terms);
      groundNote(
        sourceRegistry,
        `Blog von ${site.subdomain}`,
        `${list.value.posts.length} Artikel gelesen.`
      );
      return {
        artikel: list.value.posts.map((post) => ({
          id: post.id,
          rev: post.rev,
          titel: post.title || '(ohne Titel)',
          adresse: post.slug,
          status: post.status === 'published' ? 'veröffentlicht' : 'Entwurf',
          ...(post.publishedAt ? { veroeffentlicht_am: post.publishedAt } : {}),
          kategorien: post.categories.map((term) => term.name),
          schlagwoerter: post.tags.map((term) => term.name),
        })),
        kategorien: terms.value.filter((t) => t.kind === 'category').map((t) => t.name),
        schlagwoerter: terms.value.filter((t) => t.kind === 'tag').map((t) => t.name),
        website_online: list.value.siteIsPublished,
        editor_link: blogLink(site),
        ...(list.value.posts.length === 0
          ? { note: 'Noch keine Artikel. blog_artikel_schreiben legt einen Entwurf an.' }
          : {}),
      };
    },
  });
}

export function makeBlogWriteTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Legt einen Blog-Artikel einer Website als Entwurf an (ohne "artikel") oder ändert einen (mit "artikel" und "rev" aus blog_lesen; für "text" zusätzlich "textstand"). Titel und Text stehen im Dokument des Artikels. Nur die genannten Felder ändern sich. Gespeichert wird der Arbeitsstand: ein Entwurf bleibt privat, bei einem veröffentlichten Artikel bleibt online der alte Stand, bis blog_artikel_veroeffentlichen ihn erneuert.

NUTZE WENN die Person einen Blogbeitrag oder Artikel für ihre Website oder ihren Blog will: leg ihn gleich als Entwurf an, statt ihn erst in den Chat zu schreiben, und frag nicht vorher, ob du ihn anlegen sollst (ein Entwurf ist privat). "site" darfst du weglassen, wenn die Person nur eine Website hat; bei mehreren nennt die Antwort sie, dann frag. Danach im Chat nur kurz sagen, was drinsteht, und den Link nennen.

So schreibst du einen neuen Artikel:
- immer "titel", "text", "kurzfassung" (ein, zwei Sätze für die Übersicht) und eine passende Kategorie in "kategorien"; vorhandene Kategorien aus blog_lesen bevorzugen.
- Der Titel steht schon über dem Text: "text" beginnt nicht mit dem Titel als Überschrift, sondern mit dem ersten Absatz.
- Fett nur für einzelne Wörter oder kurze Wendungen, nie einen ganzen Absatz.
- Keine Platzhalter wie „[Name einfügen]“: was du nicht weißt, lass weg oder formuliere allgemein, und sag es danach im Chat.
- Der Blog hat keine Kommentare: kein „Schreibt es in die Kommentare“; als Aufruf passen Kontakt, Termine oder Mitmachen.

- "bisheriger_titel" (der Titel aus blog_lesen) ist Pflicht zusammen mit "titel" bei bestehenden Artikeln.
- "textstand" aus blog_lesen ist bei bestehenden Artikeln Pflicht zusammen mit "text"; nach jeder Textänderung neu lesen. "rev" ist bei jeder Änderung Pflicht, auch an Titel oder Text, und muss aktuell sein.
- Lehnt die Antwort "text" oder "ersetzen" ab (offene Vorschläge oder Kommentare, Videos, Checklisten, Farben, Erwähnungen, verbundene Tabellenzellen …), nenn der Person den Link zum Dokument.
- "ersetzen" ändert einzelne Stellen eines bestehenden Artikels: je Eintrag "alt" wörtlich aus "text" von blog_lesen (muss genau einmal vorkommen) und "neu". Für eine überarbeitete Stelle immer "ersetzen" statt "text" — der Rest bleibt dann sicher, wie er ist.
- "text" als Markdown ersetzt den ganzen Text: Absätze, "## " und "### ", Listen, **fett**, *kursiv*, Links [Text](https://…), Zitate mit "> " (letzte Zeile "> — Name, Funktion" nennt, wer es sagt), eine Infobox mit "> [!info]" in der ersten Zeile, "---" als Trenner, Bilder als eigene Zeile ![Beschreibung](stock:<Stichwort>) oder ![Beschreibung](mediathek:<id> "Bildunterschrift"). Jedes Bild braucht eine Beschreibung. Beim Umschreiben Links, Bilder, Zitate, Infoboxen und Hervorhebungen aus blog_lesen übernehmen.
- "titelbild": stock:<Stichwort>, mediathek:<id> oder ein Bildpfad aus blog_lesen; "" entfernt es.
- "kategorien" (höchstens 5) und "schlagwoerter" (höchstens 15) als Namen; neue Namen werden angelegt, die Liste ersetzt die bisherige.
- "adresse" nur, wenn die Person eine bestimmte will; sonst entsteht sie beim ersten Veröffentlichen aus dem Titel und bleibt dann.
- "kurzfassung" steht in der Übersicht, "beschreibung" (höchstens 160 Zeichen) für Suchmaschinen.

Bei "changed" wurde der Artikel inzwischen geändert: neu lesen, mit der neuen rev wiederholen.`,
    inputSchema: z.object({
      site: SITE_REF.optional(),
      artikel: ARTICLE_REF.optional().describe('Weglassen für einen neuen Artikel'),
      rev: z.number().int().optional().describe('Pflicht beim Ändern: rev aus blog_lesen'),
      titel: z.string().optional(),
      bisheriger_titel: z
        .string()
        .optional()
        .describe('Pflicht mit "titel" beim Ändern: titel aus blog_lesen'),
      text: z.string().optional(),
      textstand: z
        .string()
        .optional()
        .describe('Pflicht mit "text" beim Ändern: textstand aus blog_lesen'),
      ersetzen: z
        .array(z.object({ alt: z.string().min(1), neu: z.string() }))
        .max(20)
        .optional()
        .describe('Einzelne Stellen ersetzen, statt den ganzen "text" zu schicken'),
      kurzfassung: z.string().optional(),
      titelbild: z.string().optional(),
      kategorien: z.array(z.string()).optional(),
      schlagwoerter: z.array(z.string()).optional(),
      autorin: z.string().optional(),
      beschreibung: z.string().optional(),
      adresse: z.string().optional(),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await targetSite(state, userId, args.site);
      if ('error' in found) return { error: found.error };
      const site = found.site;

      if (args.text !== undefined && args.ersetzen) {
        return { error: 'Entweder "text" oder "ersetzen", nicht beides.' };
      }
      if (args.ersetzen && !args.artikel) return { error: '"ersetzen" braucht "artikel".' };
      let existing: SitePostListItem | null = null;
      if (args.artikel) {
        const ref = await findPost(userId, site.id, args.artikel);
        if (!ref.ok) return failure(ref);
        existing = ref.value;
      }

      if (existing && args.rev === undefined) {
        return { error: 'Zum Ändern fehlt "rev": erst blog_lesen, dann mit dieser rev.' };
      }
      const changesText = args.text !== undefined || args.ersetzen !== undefined;
      const title = args.titel?.trim();
      // A change of title or text moves no `rev` and may skip the fields' own check of it.
      if (existing && (changesText || title !== undefined) && args.rev !== existing.rev) {
        return failure({
          ok: false,
          reason: 'conflict',
          code: SITE_POST_CHANGED_CODE,
          message: '',
        });
      }
      // The title lives in the document and a rename there moves no `rev` either.
      if (
        existing &&
        title !== undefined &&
        args.bisheriger_titel?.trim() !== existing.title.trim()
      ) {
        return {
          error:
            'Zum Umbenennen braucht es "bisheriger_titel", den aktuellen Titel. Lies den Artikel mit blog_lesen neu.',
          note: 'Nichts ist gespeichert.',
        };
      }
      // The document of an existing article that this call writes into, or null.
      let documentId: string | null = null;
      let rewrite: { html: string; hash: string } | null = null;
      let body: ArticleDoc | undefined;
      if (existing && (changesText || title !== undefined)) {
        if (!existing.documentId) return { error: NO_DOCUMENT, note: 'Nichts ist gespeichert.' };
        // The document's own rights do not count here: this door writes articles of the Website.
        const access = await siteAccess(site.id, userId, 'editor');
        if (!access.ok) return failure(access);
        if (title === '') return { error: 'Der Titel darf nicht leer sein.' };
        const parsed = createSitePostBodySchema.safeParse({ title });
        if (!parsed.success) return invalidFields(parsed.error);
        documentId = existing.documentId;
        if (changesText) {
          // Says when the document is in the Papierkorb.
          const stored = await getSitePost(userId, site.id, existing.id);
          if (!stored.ok) return failure(stored);
          const next = await rewriteText(userId, documentId, {
            text: args.text,
            ersetzen: args.ersetzen,
            textstand: args.textstand,
            title: title ?? existing.title,
          });
          if (!next.ok) return next.refused;
          rewrite = next;
        }
      } else if (!existing && args.text !== undefined) {
        const next = await textToHtml(
          userId,
          dropTitleHeading(realLineBreaks(args.text), title ?? '')
        );
        if (!next.ok) return { error: next.message, note: 'Nichts ist gespeichert.' };
        body = docHtmlToArticle(asDocumentHtml(next.html), title ?? '').body;
      }
      let coverImage: string | undefined;
      if (args.titelbild !== undefined) {
        const resolved = await resolveSiteImage(userId, args.titelbild);
        if (!resolved.ok) return { error: resolved.message, note: 'Nichts ist gespeichert.' };
        coverImage = resolved.url;
      }
      const fields = {
        title: existing ? undefined : args.titel,
        slug: args.adresse?.trim().toLowerCase(),
        excerpt: args.kurzfassung,
        body,
        coverImage,
        authorName: args.autorin,
        metaDescription: args.beschreibung,
        categories: args.kategorien,
        tags: args.schlagwoerter,
      };
      const defined = Object.fromEntries(
        Object.entries(fields).filter(([, value]) => value !== undefined)
      );

      let post: Pick<SitePost, 'id' | 'rev' | 'slug' | 'status' | 'title' | 'documentId'>;
      let fieldsSaved = false;
      // The article's own fields go first: they are refused more often than the document.
      if (!existing) {
        const parsed = createSitePostBodySchema.safeParse(defined);
        if (!parsed.success) return invalidFields(parsed.error);
        const created = await createSitePost(userId, site.id, parsed.data);
        if (!created.ok) return failure(created);
        post = created.value;
      } else if (Object.keys(defined).length > 0 || documentId === null) {
        const parsed = updateSitePostBodySchema.safeParse({ ...defined, rev: args.rev });
        if (!parsed.success) return invalidFields(parsed.error);
        const updated = await updateSitePost(userId, site.id, existing.id, parsed.data);
        if (!updated.ok) return failure(updated);
        post = updated.value;
        fieldsSaved = true;
      } else {
        post = existing;
      }

      /**
       * A write into the document failed: what is already stored stands in the error itself,
       * where no client can drop it.
       */
      const partial = (error: string, textSaved = false) => {
        const saved = [
          ...(textSaved ? ['der Text'] : []),
          ...(fieldsSaved ? [`die übrigen Angaben (neue rev ${post.rev})`] : []),
        ].join(' und ');
        return {
          error: `${error} ${saved ? `Schon gespeichert: ${saved}. Alles andere nicht.` : 'Nichts ist gespeichert.'}`,
          ...(documentId ? { dokument: documentLink(documentId) } : {}),
        };
      };
      if (documentId && rewrite) {
        try {
          await replaceDocumentHtml(documentId, rewrite.html, {
            userId,
            expectedHash: rewrite.hash,
            refuseOpenSuggestions: true,
          });
        } catch (error) {
          if (!(error instanceof DocumentWriteConflict)) return partial(UNREACHABLE);
          return partial(
            error.code === 'TEXT_CHANGED' ? TEXT_CHANGED : openSuggestions(documentId)
          );
        }
      }
      if (documentId && title !== undefined) {
        const db = getPostgresInstance();
        const renamed = await updateCollaborativeDocument(
          (sql, params) => db.query(sql, params),
          documentId,
          userId,
          DOCS_ONLY_SUBTYPES,
          { title }
        );
        if (renamed.status !== 'ok') {
          return partial('Der Titel ließ sich nicht ändern.', rewrite !== null);
        }
        post = { ...post, title };
      }
      // Id and rev in the text too: the MCP bridge passes on only the note of an `ok` answer.
      const ref = `(Id ${post.id}, rev ${post.rev}${post.slug ? `, Adresse ${post.slug}` : ''})`;
      const dokument = post.documentId ? documentLink(post.documentId) : null;
      const where = dokument ? ` Titel und Text stehen im Dokument: ${dokument}.` : '';
      const note =
        post.status === 'published'
          ? `Änderungen am Artikel „${post.title}“ ${ref} gespeichert; online steht weiter der veröffentlichte Stand, bis blog_artikel_veroeffentlichen ihn erneuert.${where}`
          : `Artikel „${post.title || 'ohne Titel'}“ ${ref} als Entwurf gespeichert: ${articleLink(site, post.id)}.${where} Online erst nach blog_artikel_veroeffentlichen.`;
      groundNote(sourceRegistry, 'Artikel gespeichert', note);
      return {
        ok: true,
        artikel: { id: post.id, rev: post.rev, adresse: post.slug, status: post.status },
        editor_link: articleLink(site, post.id),
        ...(dokument ? { dokument } : {}),
        note,
      };
    },
  });
}

/**
 * Some models escape line breaks twice in tool arguments: the text then arrives as one line with
 * the characters `\n` in it, and every paragraph, heading and picture melts into one paragraph.
 * A text without a single real line break but with `\n` is that case.
 */
export function realLineBreaks(text: string): string {
  return text.includes('\\n') && !text.includes('\n') ? text.replaceAll('\\n', '\n') : text;
}

/** „ersetzen“: each old passage must stand in the text exactly once. */
export function replacePassages(
  text: string,
  passages: readonly { alt: string; neu: string }[]
): { ok: true; text: string } | { ok: false; message: string } {
  let next = text;
  for (const passage of passages) {
    const old = realLineBreaks(passage.alt).trim();
    if (!old) return { ok: false, message: '"alt" ist leer. Nimm die Stelle wörtlich aus "text".' };
    const count = next.split(old).length - 1;
    if (count !== 1) {
      const short = old.length > 60 ? `${old.slice(0, 60)} …` : old;
      return {
        ok: false,
        message:
          count === 0
            ? `Die Stelle „${short}“ steht so nicht im Text. Lies den Artikel neu und nimm sie wörtlich.`
            : `Die Stelle „${short}“ kommt ${count}-mal vor. Nimm mehr Text dazu, bis sie eindeutig ist.`,
      };
    }
    next = next.replace(old, () => realLineBreaks(passage.neu).trim());
  }
  return { ok: true, text: next };
}

function invalidFields(error: z.ZodError) {
  const names: Record<string, string> = {
    title: 'titel',
    slug: 'adresse',
    excerpt: 'kurzfassung',
    body: 'text',
    coverImage: 'titelbild',
    authorName: 'autorin',
    metaDescription: 'beschreibung',
    categories: 'kategorien',
    tags: 'schlagwoerter',
  };
  return {
    error: 'invalid',
    issues: error.issues.map((issue) => {
      const field = String(issue.path[0] ?? '');
      return { path: names[field] ?? field, message: issue.message };
    }),
    note: 'Nichts ist gespeichert. Korrigiere die genannten Felder.',
  };
}

export function makeBlogPublishTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Veröffentlicht einen Blog-Artikel mit seinem aktuellen Arbeitsstand (veroeffentlichen=true; auch zum Erneuern eines schon veröffentlichten) oder nimmt ihn offline (false; er wird wieder Entwurf). Nur Admins der Website. Braucht "rev" aus blog_lesen bzw. blog_artikel_schreiben. Online sichtbar ist der Artikel, sobald auch die Website veröffentlicht ist.

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab. Fehlt etwas (Titel, Text) oder sind im Dokument Vorschläge offen, kommen die Hindernisse zurück. Sag der Person auch die Hinweise aus der Antwort.`,
    inputSchema: z.object({
      site: SITE_REF.optional(),
      artikel: ARTICLE_REF,
      rev: z.number().int(),
      veroeffentlichen: z.boolean(),
    }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await targetSite(state, userId, args.site);
      if ('error' in found) return { error: found.error };
      const site = found.site;
      const ref = await findPost(userId, site.id, args.artikel);
      if (!ref.ok) return failure(ref);
      const result = await publishSitePost(userId, site.id, ref.value.id, {
        action: args.veroeffentlichen ? 'publish' : 'unpublish',
        rev: args.rev,
      });
      if (!result.ok) {
        return {
          ...failure(result),
          ...(ref.value.documentId ? { dokument: documentLink(ref.value.documentId) } : {}),
        };
      }
      const post = result.value;
      if (!args.veroeffentlichen) {
        const note = `Artikel „${post.title}“ ist offline und wieder ein Entwurf (rev ${post.rev}).`;
        groundNote(sourceRegistry, 'Artikel offline', note);
        return { ok: true, rev: post.rev, note };
      }
      const siteRow = await findSite(userId, site.id);
      const siteOnline = 'site' in siteRow && siteRow.site.is_published;
      const url = publicArticleUrl(site, post.slug);
      // The publish answer carries no notices; the preview of the same text does.
      const preview = await previewSitePost(userId, site.id, post.id);
      const notices = preview.ok ? preview.value.notices.map((notice) => NOTICES[notice]) : [];
      const note = [
        siteOnline
          ? `Artikel „${post.title}“ ist veröffentlicht (rev ${post.rev})${url ? `: ${url}` : ''}.`
          : `Artikel „${post.title}“ ist veröffentlicht (rev ${post.rev}), aber die Website ist noch nicht online; sichtbar wird er mit ihr (site_veroeffentlichen).`,
        ...notices,
      ].join(' ');
      groundNote(sourceRegistry, 'Artikel veröffentlicht', note);
      return { ok: true, rev: post.rev, ...(siteOnline && url ? { oeffentlich: url } : {}), note };
    },
  });
}

export function makeBlogDeleteTool(ctx: PersonalToolCtx): Tool {
  const { state, sourceRegistry } = ctx;
  return tool({
    description: `Legt einen Blog-Artikel in den Papierkorb; ein veröffentlichter ist damit sofort offline. Aus dem Papierkorb lässt er sich 30 Tage lang als Entwurf wiederherstellen. Nur Admins der Website.

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab.`,
    inputSchema: z.object({ site: SITE_REF.optional(), artikel: ARTICLE_REF }),
    execute: async (args) => {
      const userId = requireUserId(state);
      if (!userId) return { error: NO_SESSION };
      const forbidden = refuseForbiddenAction(state);
      if (forbidden) return forbidden;
      const found = await targetSite(state, userId, args.site);
      if ('error' in found) return { error: found.error };
      const ref = await findPost(userId, found.site.id, args.artikel);
      if (!ref.ok) return failure(ref);
      const result = await trashSitePost(userId, found.site.id, ref.value.id);
      if (!result.ok) return failure(result);
      const note = `Artikel „${ref.value.title || ref.value.slug}“ liegt im Papierkorb und lässt sich dort 30 Tage lang wiederherstellen.`;
      groundNote(sourceRegistry, 'Artikel gelöscht', note);
      return { ok: true, note };
    },
  });
}
