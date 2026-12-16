/**
 * Der Blog einer Website im Chat: `blog_lesen`, `blog_artikel_schreiben`,
 * `blog_artikel_veroeffentlichen` und `blog_artikel_loeschen`.
 *
 * Artikel liegen nicht im Y.Doc der Website, sondern in `site_posts`; jede Tür (REST, Chat,
 * MCP) schreibt über dieselben Dienste (`services/sites/blog/`), mit derselben `rev`-Prüfung
 * und denselben Rollen. Schreiben ändert nur den Arbeitsstand und bleibt privat; nach außen
 * sichtbar wird erst das Veröffentlichen, und das fragt wie Löschen über das Freigabe-Gate
 * (`INTERNAL_APPROVAL_REQUIRED_TOOLS`). Website-Auswahl und Freischaltung wie `siteTools.ts`.
 */
import {
  createSitePostBodySchema,
  keepPictureDetails,
  SITE_POST_CHANGED_CODE,
  updateSitePostBodySchema,
  type ArticleDoc,
  type ArticleNode,
  type SitePost,
  type SitePostListItem,
} from '@gruenerator/contracts';
import { articleDocToMarkdown, articleMarkdownToDoc } from '@gruenerator/contracts/site-markdown';
import { tool, type Tool } from 'ai';
import { z } from 'zod';

import { type BlogFailure, type BlogResult } from '../../../services/sites/blog/blogResult.js';
import {
  createSitePost,
  getSitePost,
  listSitePosts,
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

export const BLOG_READ_TOOL = 'blog_lesen';
export const BLOG_WRITE_TOOL = 'blog_artikel_schreiben';
export const BLOG_PUBLISH_TOOL = 'blog_artikel_veroeffentlichen';
export const BLOG_DELETE_TOOL = 'blog_artikel_loeschen';

type Site = { id: string; subdomain: string };

const ARTICLE_REF = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .describe('Id oder Adresse (slug) des Artikels aus blog_lesen');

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

/** Every picture reference of a text → a URL the site accepts, or the first one that fails. */
async function resolveBodyImages(
  userId: string,
  doc: ArticleDoc
): Promise<{ ok: true; doc: ArticleDoc } | { ok: false; message: string }> {
  let refused: string | null = null;
  const walk = async (nodes: readonly ArticleNode[]): Promise<ArticleNode[]> =>
    Promise.all(
      nodes.map(async (node) => {
        const content = node.content ? await walk(node.content) : undefined;
        if (node.type !== 'image' || typeof node.attrs?.['src'] !== 'string') {
          return content ? { ...node, content } : node;
        }
        const resolved = await resolveSiteImage(userId, decodeRef(node.attrs['src']));
        if (!resolved.ok) {
          refused ??= resolved.message;
          return node;
        }
        return { ...node, attrs: { ...node.attrs, src: resolved.url } };
      })
    );
  const content = await walk(doc.content ?? []);
  return refused ? { ok: false, message: refused } : { ok: true, doc: { ...doc, content } };
}

function describePost(site: Site, post: SitePost) {
  const url = post.status === 'published' ? publicArticleUrl(site, post.slug) : null;
  return {
    id: post.id,
    rev: post.rev,
    status: post.status === 'published' ? 'veröffentlicht' : 'Entwurf',
    ...(post.hasUnpublishedChanges ? { unveroeffentlichte_aenderungen: true } : {}),
    titel: post.title,
    adresse: post.slug,
    kurzfassung: post.excerpt,
    text: articleDocToMarkdown(post.body),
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
    description: `Liest den Blog einer eigenen Website (Sites, grsites.de). Ohne "artikel": die Artikel (Id, Titel, Adresse, Status, Datum, Kategorien, Schlagwörter, rev), dazu die Kategorien und Schlagwörter der Website. Mit "artikel" (Id oder Adresse): ein Artikel ganz, der Text als Markdown, mit "rev".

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
        groundNote(sourceRegistry, `Artikel „${post.value.title}“`, `Artikel gelesen.`);
        return describePost(site, post.value);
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
    description: `Legt einen Blog-Artikel einer Website als Entwurf an (ohne "artikel") oder ändert einen (mit "artikel" und "rev" aus blog_lesen). Nur die genannten Felder ändern sich. Gespeichert wird der Arbeitsstand: ein Entwurf bleibt privat, bei einem veröffentlichten Artikel bleibt online der alte Stand, bis blog_artikel_veroeffentlichen ihn erneuert.

NUTZE WENN die Person einen Blogbeitrag oder Artikel für ihre Website oder ihren Blog will: leg ihn gleich als Entwurf an, statt ihn erst in den Chat zu schreiben, und frag nicht vorher, ob du ihn anlegen sollst (ein Entwurf ist privat). "site" darfst du weglassen, wenn die Person nur eine Website hat; bei mehreren nennt die Antwort sie, dann frag. Danach im Chat nur kurz sagen, was drinsteht, und den Link nennen.

So schreibst du einen neuen Artikel:
- immer "titel", "text", "kurzfassung" (ein, zwei Sätze für die Übersicht) und eine passende Kategorie in "kategorien"; vorhandene Kategorien aus blog_lesen bevorzugen.
- Der Titel steht schon über dem Text: "text" beginnt nicht mit dem Titel als Überschrift, sondern mit dem ersten Absatz.
- Fett nur für einzelne Wörter oder kurze Wendungen, nie einen ganzen Absatz.
- Keine Platzhalter wie „[Name einfügen]“: was du nicht weißt, lass weg oder formuliere allgemein, und sag es danach im Chat.
- Der Blog hat keine Kommentare: kein „Schreibt es in die Kommentare“; als Aufruf passen Kontakt, Termine oder Mitmachen.

- "ersetzen" ändert einzelne Stellen eines bestehenden Artikels: je Eintrag "alt" wörtlich aus "text" von blog_lesen (muss genau einmal vorkommen) und "neu". Für eine überarbeitete Stelle immer "ersetzen" statt "text" — der Rest bleibt dann sicher, wie er ist.
- "text" als Markdown ersetzt den ganzen Text: Absätze, "## " und "### ", Listen, **fett**, *kursiv*, Links [Text](https://…), Zitate mit "> " (letzte Zeile "> — Name, Funktion" nennt, wer es sagt), eine Infobox mit "> [!info]" in der ersten Zeile, "---" als Trenner, Bilder als eigene Zeile ![Beschreibung](stock:<Stichwort>) oder ![Beschreibung](mediathek:<id> "Bildunterschrift"). Jedes Bild braucht eine Beschreibung. Beim Umschreiben Links, Bilder, Zitate, Infoboxen und Hervorhebungen aus blog_lesen übernehmen.
- "titelbild": stock:<Stichwort>, mediathek:<id> oder ein Bildpfad aus blog_lesen; "" entfernt es.
- "kategorien" (höchstens 5) und "schlagwoerter" (höchstens 15) als Namen; neue Namen werden angelegt, die Liste ersetzt die bisherige.
- "adresse" nur, wenn die Person eine bestimmte will; sonst folgt sie bis zum ersten Veröffentlichen dem Titel.
- "kurzfassung" steht in der Übersicht, "beschreibung" (höchstens 160 Zeichen) für Suchmaschinen.

Bei "changed" wurde der Artikel inzwischen geändert: neu lesen, mit der neuen rev wiederholen.`,
    inputSchema: z.object({
      site: SITE_REF.optional(),
      artikel: ARTICLE_REF.optional().describe('Weglassen für einen neuen Artikel'),
      rev: z.number().int().optional().describe('Pflicht beim Ändern: rev aus blog_lesen'),
      titel: z.string().optional(),
      text: z.string().optional(),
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

      let markdown =
        args.text === undefined
          ? undefined
          : dropTitleHeading(realLineBreaks(args.text), args.titel ?? existing?.title ?? '');
      if (args.ersetzen && existing) {
        const stored = await getSitePost(userId, site.id, existing.id);
        if (!stored.ok) return failure(stored);
        const replaced = replacePassages(articleDocToMarkdown(stored.value.body), args.ersetzen);
        if (!replaced.ok) return { error: replaced.message, note: 'Nichts ist gespeichert.' };
        markdown = replaced.text;
      }

      let body: ArticleDoc | undefined;
      if (markdown !== undefined) {
        const resolved = await resolveBodyImages(
          userId,
          articleMarkdownToDoc(encodeImageRefs(markdown))
        );
        if (!resolved.ok) return { error: resolved.message, note: 'Nichts ist gespeichert.' };
        body = resolved.doc;
      }
      let coverImage: string | undefined;
      if (args.titelbild !== undefined) {
        const resolved = await resolveSiteImage(userId, args.titelbild);
        if (!resolved.ok) return { error: resolved.message, note: 'Nichts ist gespeichert.' };
        coverImage = resolved.url;
      }
      const fields = {
        title: args.titel,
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

      let result: BlogResult<SitePost>;
      if (!existing) {
        const parsed = createSitePostBodySchema.safeParse(defined);
        if (!parsed.success) return invalidFields(parsed.error);
        result = await createSitePost(userId, site.id, parsed.data);
      } else {
        if (args.rev === undefined) {
          return { error: 'Zum Ändern fehlt "rev": erst blog_lesen, dann mit dieser rev.' };
        }
        if (body) {
          // Credit and width of a picture have no Markdown form: kept from the stored text.
          const stored = await getSitePost(userId, site.id, existing.id);
          if (stored.ok) defined['body'] = keepPictureDetails(body, stored.value.body);
        }
        const parsed = updateSitePostBodySchema.safeParse({ ...defined, rev: args.rev });
        if (!parsed.success) return invalidFields(parsed.error);
        result = await updateSitePost(userId, site.id, existing.id, parsed.data);
      }
      if (!result.ok) return failure(result);
      const post = result.value;
      // Id and rev in the text too: the MCP bridge passes on only the note of an `ok` answer.
      const ref = `(Id ${post.id}, rev ${post.rev}, Adresse ${post.slug})`;
      const note =
        post.status === 'published'
          ? `Änderungen am Artikel „${post.title}“ ${ref} gespeichert; online steht weiter der veröffentlichte Stand, bis blog_artikel_veroeffentlichen ihn erneuert.`
          : `Artikel „${post.title || 'ohne Titel'}“ ${ref} als Entwurf gespeichert: ${articleLink(site, post.id)}. Online erst nach blog_artikel_veroeffentlichen.`;
      groundNote(sourceRegistry, 'Artikel gespeichert', note);
      return {
        ok: true,
        artikel: { id: post.id, rev: post.rev, adresse: post.slug, status: post.status },
        editor_link: articleLink(site, post.id),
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

/**
 * The editor shows the title above the text, so a text that opens with the title as a heading
 * shows it twice. Models do that often: such a first heading is dropped.
 */
export function dropTitleHeading(markdown: string, title: string): string {
  const match = /^\s*#{1,3}[ \t]+(.+?)[ \t]*#*[ \t]*(?:\n|$)/.exec(markdown);
  if (!match || !title.trim()) return markdown;
  const plain = (text: string) =>
    text.replace(/[*_`]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  return plain(match[1]!) === plain(title) ? markdown.slice(match[0].length).trimStart() : markdown;
}

/** „ersetzen“: each old passage must stand in the text exactly once. */
export function replacePassages(
  text: string,
  passages: readonly { alt: string; neu: string }[]
): { ok: true; text: string } | { ok: false; message: string } {
  let next = text;
  for (const passage of passages) {
    const old = realLineBreaks(passage.alt).trim();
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

Ruf es auf, wenn die Person das will, ohne vorher „Soll ich?“ zu fragen: die Oberfläche zeigt ihr den Aufruf, und sie erlaubt oder lehnt ab. Fehlt etwas (Titel, Text), kommen die Hindernisse zurück.`,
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
      if (!result.ok) return failure(result);
      const post = result.value;
      if (!args.veroeffentlichen) {
        const note = `Artikel „${post.title}“ ist offline und wieder ein Entwurf (rev ${post.rev}).`;
        groundNote(sourceRegistry, 'Artikel offline', note);
        return { ok: true, rev: post.rev, note };
      }
      const siteRow = await findSite(userId, site.id);
      const siteOnline = 'site' in siteRow && siteRow.site.is_published;
      const url = publicArticleUrl(site, post.slug);
      const note = siteOnline
        ? `Artikel „${post.title}“ ist veröffentlicht (rev ${post.rev})${url ? `: ${url}` : ''}.`
        : `Artikel „${post.title}“ ist veröffentlicht (rev ${post.rev}), aber die Website ist noch nicht online; sichtbar wird er mit ihr (site_veroeffentlichen).`;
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
